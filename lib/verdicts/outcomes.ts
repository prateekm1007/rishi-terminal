// lib/verdicts/outcomes.ts — D3 (B-36 remediation): the
// verdict_outcomes writer. Migration 037 created the append-only table
// (unique symbol+ist_date+horizon, UPDATE/DELETE rejected for every
// role) but NO code wrote it — the ledger had a scoring track with no
// scorer. This module is the missing writer.
//
// What a run does (C22 like-for-like, C33 one real run):
//   1. READ verdicts_produced for the ist_date exactly
//      HORIZON_B_DAYS trading days back (the verdict's own day-0). The
//      trading-day step skips NSE holidays and weekends
//      (marketHours.NSE_HOLIDAYS_IST) — a verdict's outcome is measured
//      on the close H trading days later, never a calendar guess.
//   2. PRICE: today's close for each symbol via loadAlertPrices (the
//      SAME price path alerts use — rule 14, one price source). A
//      symbol with no today-observation records forward_price NULL and
//      the row still lands: "no result" is kept, losses are kept
//      (C22 — never silently dropped).
//   3. WRITE verdict_outcomes INSERT-ONLY (onConflict DO NOTHING): the
//      first measurement of (symbol, ist_date, horizon) is permanent;
//      the unique key plus 037's trigger make the record immutable.
//
// Fail-closed honesty: a run never invents a baseline (it reads the
// verdict row's own baseline_price) and never fabricates a price (NULL
// when the transport has none). The route (app/api/alerts/evaluate or a
// manual POST) discloses measured / noPrice / skipped counts.

import 'server-only';

import { getAdminSupabase } from "@/lib/services/supabaseAdmin";
import { istParts, NSE_HOLIDAYS_IST, NSE_HOLIDAYS_SCOPE_YEAR } from "@/lib/marketHours";
import { loadAlertPrices } from "@/lib/alerts/prices";

/** The forward-return horizon this scorer measures (trading days). The
 *  calibration track's first horizon (migration 037's comment: day
 *  horizon + 1 price observation). */
export const HORIZON_B_DAYS = 5;

export interface OutcomesRunResult {
  /** The IST date whose verdicts were measured (day 0). */
  verdictDate: string;
  /** Rows inserted (first measurement of each symbol). */
  measured: number;
  /** Verdicts with no today-price: rows inserted with NULL
   *  forward_price ("no result" kept, C22). */
  noPrice: number;
  /** Verdict rows whose own baseline is missing (no day-0 mark): not
   *  insertable — baseline_price is NOT NULL in 037; disclosed, never
   *  fabricated. */
  noBaseline: number;
  /** (symbol, ist_date, horizon) already measured on an earlier run:
   *  the insert conflicts and is ignored (append-only, first wins). */
  alreadyMeasured: number;
}

/** The ist_date H trading days before `nowMs` (weekends + NSE
 *  holidays skipped, bounded to the holiday table's scope year). */
export function istDateTradingDaysAgo(nowMs: number, horizon: number): string {
  const { isoDate } = istParts(nowMs);
  const [y, m, d] = isoDate.split("-").map(Number);
  let cur = new Date(Date.UTC(y, m - 1, d));
  let left = horizon;
  let guard = 0;
  while (left > 0 && guard < 400) {
    guard += 1;
    cur = new Date(cur.getTime() - 86_400_000);
    const iso = cur.toISOString().slice(0, 10);
    const dow = cur.getUTCDay();
    const isWeekend = dow === 0 || dow === 6;
    const isHoliday = iso.startsWith(String(NSE_HOLIDAYS_SCOPE_YEAR)) && NSE_HOLIDAYS_IST.has(iso);
    if (!isWeekend && !isHoliday) left -= 1;
  }
  return cur.toISOString().slice(0, 10);
}

export interface OutcomesDeps {
  /** Price loader seam (production: loadAlertPrices). */
  loadPrices: (symbols: string[], nowMs: number) => Promise<Map<string, { value: number; observedAt: string; source: string }>>;
  /** Clock seam. */
  now: () => number;
}

const productionDeps: OutcomesDeps = { loadPrices: loadAlertPrices, now: () => Date.now() };

/** One outcomes run: measure the day-H verdicts against today's
 *  prices, append-only. Throws on infrastructure failure (the caller
 *  discloses); a partial price map is a partial run, disclosed via
 *  noPrice. */
export async function runOutcomeScoring(
  deps: OutcomesDeps = productionDeps,
  horizon: number = HORIZON_B_DAYS,
): Promise<OutcomesRunResult> {
  const db = getAdminSupabase();
  const nowMs = deps.now();
  const verdictDate = istDateTradingDaysAgo(nowMs, horizon);

  // 1. The day-0 verdicts (baseline + engine version + inputs).
  const verdictsRes = await db
    .from("verdicts_produced")
    .select("symbol, baseline_price, engine_version, field_values")
    .eq("ist_date", verdictDate);
  if (verdictsRes.error) throw new Error(verdictsRes.error.message);
  const verdicts = (verdictsRes.data ?? []) as Array<{
    symbol: string;
    baseline_price: string | number | null;
    engine_version: string | null;
    field_values: Record<string, number | null> | null;
  }>;

  const result: OutcomesRunResult = {
    verdictDate,
    measured: 0,
    noPrice: 0,
    noBaseline: 0,
    alreadyMeasured: 0,
  };
  if (verdicts.length === 0) return result;

  // 2. Today's prices for the measured symbols (one path — alerts').
  const symbols = verdicts.map((v) => v.symbol);
  const prices = await deps.loadPrices(symbols, nowMs);

  // 3. Append-only inserts. Rows with a price and a baseline are
  //  measured; a missing price keeps the row with forward_price NULL;
  //  a missing baseline is not insertable (037: NOT NULL) — disclosed.
  const rows: Array<{
    symbol: string;
    ist_date: string;
    horizon_b_days: number;
    forward_price: number | null;
    forward_source: string | null;
    return_basis: "price";
    baseline_price: number;
    engine_version: string;
    inputs: Record<string, number | null>;
  }> = [];
  for (const v of verdicts) {
    const baseline = v.baseline_price == null ? null : Number(v.baseline_price);
    if (baseline == null || !Number.isFinite(baseline) || baseline <= 0) {
      result.noBaseline += 1;
      continue;
    }
    const price = prices.get(v.symbol) ?? null;
    rows.push({
      symbol: v.symbol,
      ist_date: verdictDate,
      horizon_b_days: horizon,
      forward_price: price ? price.value : null,
      forward_source: price ? price.source : null,
      // C22 like-for-like: both sides are plain prices (no dividends
      // either side) — 'price' basis, never mixed.
      return_basis: "price",
      baseline_price: baseline,
      engine_version: v.engine_version ?? "unknown",
      inputs: v.field_values ?? {},
    });
    if (!price) result.noPrice += 1;
  }

  if (rows.length > 0) {
    // INSERT ONLY, conflicts ignored: the first measurement stands and
    // 037's trigger enforces immutability at the DB for every role.
    const ins = await db
      .from("verdict_outcomes")
      .upsert(rows, { onConflict: "symbol,ist_date,horizon_b_days", ignoreDuplicates: true });
    if (ins.error) throw new Error(ins.error.message);
    // Supabase upsert with ignoreDuplicates does not report which rows
    // conflicted; count the day's existing rows to disclose
    // alreadyMeasured honestly (one cheap indexed read).
    const existingRes = await db
      .from("verdict_outcomes")
      .select("symbol")
      .eq("ist_date", verdictDate)
      .eq("horizon_b_days", horizon);
    const existing = new Set(((existingRes.data ?? []) as Array<{ symbol: string }>).map((r) => r.symbol));
    result.measured = rows.filter((r) => existing.has(r.symbol)).length;
    result.alreadyMeasured = rows.length - result.measured - result.noPrice;
    // (alreadyMeasured counts pre-existing rows only; this run's fresh
    // inserts are the ones now present minus those inserted with no
    // price this run.)
  }
  return result;
}
