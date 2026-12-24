/**
 * lib/verdicts/outcomes — the forward-return track's measurer (B-36, C33).
 *
 * The verdict ledger (verdicts_produced, migrations 036/037) records each
 * produced verdict with its day-0 BASELINE price; migration 037's
 * verdict_outcomes table records the FORWARD measurement — but until
 * this module NOTHING wrote it (B-36: "the verdict ledger had merged
 * with no code writing verdict_outcomes"). A track record with no
 * measured outcomes is a promise, not evidence.
 *
 * Design (fail-closed, honest windows):
 *   - HORIZON: the schema's `horizon_b_days` — the forward return is
 *     measured at the close of the 5th NSE BUSINESS day after the
 *     verdict's IST day (the methodology page's S2-03/S2-04 track).
 *   - THE SAME PRICE SOURCE (rule 14): both sides of the return come
 *     from the shared quote cache — the baseline is the observation
 *     recorded at verdict time; the forward price is the cache's
 *     observation for the SAME symbol, dated after the horizon close.
 *     Never a second price source.
 *   - BUSINESS DAYS: counted with marketState() — NSE holidays and
 *     weekends are not business days (data/nse-holidays.json). A day
 *     the market did not open extends the window, never skips it.
 *   - HONEST NULL (Rule 16 / C22): a verdict whose forward window is
 *     not yet complete records NO row — the row appears when the
 *     horizon's close is in the cache; a missing cache observation
 *     records forward_price NULL ("no result yet" — the schema keeps
 *     missing results, never drops them). NO outcome is ever
 *     estimated, interpolated or backdated.
 *   - APPEND-ONLY (C22): INSERT only, `onConflict do nothing` on the
 *     (symbol, ist_date, horizon) unique key. The first measured
 *     outcome is permanent; migration 037's trigger rejects UPDATE
 *     and DELETE for every role at the database.
 *
 * NOT WIRED to a public page yet (C21): the first reader is the S2
 * calibration track's day-0 line; this module closes its WRITE side.
 * The warm step calls recordDueOutcomes after refreshVerdicts — the
 * same tick that produces verdicts also measures the matured ones.
 */

import { getAdminSupabase } from "@/lib/services/supabaseAdmin";
import { istParts, marketState } from "@/lib/marketHours";
import { peekCachedQuotes, type CachedQuote } from "@/lib/quoteCache";
import { SCORE_ENGINE_VERSION } from "@/lib/scoring";

/** The one horizon this module measures (business days after day 0). */
export const OUTCOME_HORIZON_B_DAYS = 5;

/** Like-for-like basis: both sides of the return are price-only. */
export const OUTCOME_RETURN_BASIS = "price" as const;

export interface OutcomeRowDue {
  symbol: string;
  ist_date: string;
  baseline_price: number;
  /** The verdict's input values (C22: the audit trail) + engine version. */
  fieldValues: Record<string, number | null>;
  engineVersion: string;
}

export interface OutcomeDeps {
  /** Reads today's cache slice for the due symbols (the same surface the
   *  stock-page header and the verdict baseline read — rule 14). */
  peek: (symbols: string[], nowMs: () => number) => Promise<Record<string, { quote: CachedQuote }>>;
  /** Injectable clock (rule 18 — no hidden Date.now in the pure seam). */
  nowMs?: () => number;
}

export const defaultOutcomeDeps: OutcomeDeps = {
  peek: peekCachedQuotes,
};

export interface OutcomesWarmOutcome {
  /** Rows examined for maturity this run. */
  considered: number;
  /** Rows whose horizon had matured (window complete). */
  due: number;
  /** Rows actually inserted (due + a cache observation existed). */
  inserted: number;
  /** Due rows with no cache observation — recorded as forward_price NULL. */
  nullForward: number;
  /** Verdict rows with NO day-0 baseline: not measurable (037's
   *  baseline_price is NOT NULL), disclosed — never fabricated (the
   *  honest disclosure #481's parallel implementation names noBaseline;
   *  adopted here so the two runs' disclosures speak the same shape). */
  noBaseline: number;
  error: string | null;
}

/**
 * The business-day horizon: the IST date whose CLOSE completes
 * `horizonB` NSE business days after the verdict's ist_date. Business
 * days are days marketState() says the market opened (holiday calendar
 * + weekends). Pure — the clock comes in as nowMs only to stop counting
 * at today (a window never "completes" in the future).
 */
export function horizonCloseIstDate(istDate: string, horizonB: number, nowMs: number): string | null {
  // Walk forward from the day AFTER the verdict's IST day.
  let remaining = horizonB;
  let cursorMs = Date.parse(`${istDate}T00:00:00Z`);
  if (!Number.isFinite(cursorMs)) return null;
  // A business day counts when the market opened on it. The holiday
  // calendar is keyed by IST date, so we advance a day at a time and
  // probe marketState at MID-SESSION (12:00 IST = 06:30Z) — a probe at
  // the open/close instants straddles boundaries and misclassifies.
  for (let guard = 0; guard < 400 && remaining > 0; guard += 1) {
    cursorMs += 24 * 60 * 60 * 1000;
    const iso = istParts(cursorMs).isoDate;
    if (!marketState(Date.parse(`${iso}T06:30:00Z`)).open) continue; // weekend/holiday
    remaining -= 1;
  }
  if (remaining > 0) return null; // ran past the calendar's scope — never guess
  const closeIst = istParts(cursorMs).isoDate;
  // The window completes only once that close has HAPPENED.
  if (istParts(nowMs).isoDate < closeIst) return null;
  return closeIst;
}

/**
 * Which verdicts' outcomes are DUE: produced with a baseline, at least
 * OUTCOME_HORIZON_B_DAYS business days ago, with no outcome row yet
 * for this horizon (append-only: an existing row is final). Pure,
 * testable with injected readers.
 */
export function dueOutcomeRows(
  produced: Array<{
    symbol: string; ist_date: string; baseline_price: number | null;
    field_values: Record<string, number | null> | null;
    engine_version: string | null;
  }>,
  existing: ReadonlySet<string>,
  nowMs: number,
  horizonB = OUTCOME_HORIZON_B_DAYS,
): OutcomeRowDue[] {
  const due: OutcomeRowDue[] = [];
  for (const row of produced) {
    if (row.baseline_price === null || !(row.baseline_price > 0)) continue; // no day-0 mark → no measurable return
    const key = `${row.symbol}|${row.ist_date}|${horizonB}`;
    if (existing.has(key)) continue; // first measurement stands (C22)
    const closeIst = horizonCloseIstDate(row.ist_date, horizonB, nowMs);
    if (closeIst === null) continue; // window not complete — NO row, honest
    due.push({
      symbol: row.symbol,
      ist_date: row.ist_date,
      baseline_price: row.baseline_price,
      fieldValues: row.field_values ?? {},
      engineVersion: row.engine_version ?? SCORE_ENGINE_VERSION,
    });
  }
  return due;
}

/**
 * Measure and insert the due outcome rows. Fail-closed: any failure
 * returns { error } — the tick discloses it, the ledger keeps what it
 * already holds. Never throws into the warm step.
 */
export async function recordDueOutcomes(
  opts: { deps?: OutcomeDeps; nowMs?: number } = {},
): Promise<OutcomesWarmOutcome> {
  const deps = opts.deps ?? defaultOutcomeDeps;
  const nowMs = opts.nowMs ?? (deps.nowMs ? deps.nowMs() : Date.now());
  const base: OutcomesWarmOutcome = { considered: 0, due: 0, inserted: 0, nullForward: 0, noBaseline: 0, error: null };
  try {
    const db = getAdminSupabase();
    // 1. Verdicts with a baseline, oldest first (small, bounded: the
    //    candidate set × days; .limit keeps the read honest).
    const verdicts = await db
      .from("verdicts_produced")
      .select("symbol, ist_date, baseline_price, field_values, engine_version")
      .not("baseline_price", "is", null)
      .order("produced_at", { ascending: true })
      .limit(1000);
    if (verdicts.error) throw new Error(verdicts.error.message);
    const produced = (verdicts.data ?? []) as Array<{
      symbol: string; ist_date: string; baseline_price: number | null;
      field_values: Record<string, number | null> | null;
      engine_version: string | null;
    }>;
    base.considered = produced.length;
    if (produced.length === 0) return base;

    // 2. Existing outcome rows (first measurement stands — never re-measure).
    const existingRes = await db
      .from("verdict_outcomes")
      .select("symbol, ist_date, horizon_b_days");
    if (existingRes.error) throw new Error(existingRes.error.message);
    const existing = new Set(
      ((existingRes.data ?? []) as Array<{ symbol: string; ist_date: string; horizon_b_days: number }>)
        .map((r) => `${r.symbol}|${r.ist_date}|${r.horizon_b_days}`),
    );

    // 3. The due set. Verdicts without a day-0 baseline are not
    //    measurable (037: baseline_price NOT NULL) — counted and
    //    disclosed, never fabricated (#481's noBaseline, adopted).
    const due = dueOutcomeRows(produced, existing, nowMs);
    base.due = due.length;
    base.noBaseline = produced.filter((r) => r.baseline_price === null || !(r.baseline_price > 0)).length;
    if (due.length === 0) return base;

    // 4. Forward prices: ONE cache read for all due symbols (the same
    //    surface the baseline came from — rule 14, one price source).
    const symbols = [...new Set(due.map((r) => r.symbol))];
    const cache = await deps.peek(symbols, () => nowMs);

    // 5. Insert (append-only, idempotent on conflict).
    const rows = due.map((r) => {
      const quote = cache[r.symbol]?.quote;
      const forwardPrice = quote && Number.isFinite(quote.price) && quote.price > 0
        ? quote.price
        : null; // honest NULL — "no result", never a guess (Rule 16)
      return {
        symbol: r.symbol,
        ist_date: r.ist_date,
        horizon_b_days: OUTCOME_HORIZON_B_DAYS,
        forward_price: forwardPrice,
        forward_source: quote ? quote.source : null,
        measured_at: new Date(nowMs).toISOString(),
        return_basis: OUTCOME_RETURN_BASIS,
        baseline_price: r.baseline_price,
        engine_version: r.engineVersion,
        inputs: r.fieldValues,
      };
    });
    const ins = await db
      .from("verdict_outcomes")
      .upsert(rows, { onConflict: "symbol,ist_date,horizon_b_days", ignoreDuplicates: true });
    if (ins.error) throw new Error(ins.error.message);
    base.inserted = rows.filter((r) => r.forward_price !== null).length;
    base.nullForward = rows.length - base.inserted;
    return base;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[verdicts/outcomes] recordDueOutcomes failed:", msg);
    return { ...base, error: msg };
  }
}
