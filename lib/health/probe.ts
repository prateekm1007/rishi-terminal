/**
 * lib/health/probe.ts — the memoized single-round-trip DB probe for
 * /api/health (N8, round 3).
 *
 * The route previously ran two service-role queries per request with
 * no-store and no limit — an unauthenticated DB hammer. Now:
 *   - ONE `health_probe(...)` RPC per window (timestamps only, no row
 *     counts), with the job-name lists passed from lib/health/slo.ts so
 *     the SQL holds no copy of them;
 *   - a 12 s server-side memo (per instance, globalThis-backed so dev
 *     HMR and warm serverless instances share it): 50 rapid requests
 *     cause at most 1 round-trip per RPC per window;
 *   - a DB failure is NOT memoized as a cached body — failures re-probe
 *     on the next request (fail closed, and recoverable without waiting
 *     out a window);
 *   - `asOf` is the PROBE time (the moment the data was observed), not
 *     the response time — a cached response never claims fresh data.
 *
 * Y2 (Round 12): the same window also runs ONE `quote_cache_coverage`
 * RPC (the warmer's telemetry — fresh/total counts of the bounded
 * quote_cache rows, per class). It is BEST-EFFORT: any failure reports
 * quoteCache: null and never touches the core verdict (the warmer is
 * new infra; a cold cache must not page anyone). When the core probe
 * fails, coverage is not attempted (the DB is down — coverage would
 * fail identically, and the down body reports quoteCache: null).
 */

import { getServiceSupabase } from "@/lib/db/supabase";
import {
  FUNDAMENTALS_INGEST_JOBS,
  PRICE_INGEST_JOBS,
} from "./slo";
import { computeHealth, type HealthBody, type QuoteCacheCoverage } from "./compute";
import { SCORE_ENGINE_VERSION } from "@/lib/consensus/version";
import { STOCKS } from "@/data/stocks";
import { nonEquityTileSymbols, QUOTE_FRESH_WINDOW_S } from "@/lib/quotePath";
import { marketState } from "@/lib/marketHours";

/** Spec: 10–15 s. Short enough to bound staleness, long enough to absorb
 * bursts and monitoring polls. */
export const HEALTH_MEMO_TTL_MS = 12_000;

/** Y2: the coverage window the founder's acceptance reads — a row counts
 * as covered when its UPSTREAM observation is no older than 30 minutes.
 * ONE definition (Rule 14): the value lives in lib/quotePath
 * (QUOTE_FRESH_WINDOW_S) alongside the other snapshot-coherence checks;
 * this alias keeps the health probe's vocabulary. */
export const QUOTE_COVERAGE_WINDOW_S = QUOTE_FRESH_WINDOW_S;

interface ProbeResult {
  users_visible?: boolean;
  last_price_ingest_at?: string | null;
  last_fundamentals_ingest_at?: string | null;
}

interface MemoState {
  body: HealthBody | null;
  probedAt: number;
  inflight: Promise<HealthBody> | null;
}

const g = globalThis as unknown as { __rishiHealthMemo?: MemoState };

function memo(): MemoState {
  if (!g.__rishiHealthMemo) {
    g.__rishiHealthMemo = { body: null, probedAt: 0, inflight: null };
  }
  return g.__rishiHealthMemo;
}

/** Test hook: forget the memo (unit tests need independent windows). */
export function resetHealthMemo(): void {
  g.__rishiHealthMemo = { body: null, probedAt: 0, inflight: null };
}

function downBody(now: Date): HealthBody {
  return computeHealth({
    dbOk: false,
    now,
    ingestionRows: [],
    engineVersion: SCORE_ENGINE_VERSION,
    quoteCache: null,
  });
}

/** Y2: the coverage RPC's row shape (migration 022 + the 045 session
 *  split — session is null when the runtime predates 045). */
interface CoverageRow {
  equities?: { fresh?: unknown; session?: unknown; total?: unknown };
  tiles?: { fresh?: unknown; session?: unknown; total?: unknown };
  asOf?: unknown;
}

/** Y2: best-effort coverage telemetry — ONE RPC inside the probe window.
 *  Every failure path returns null (unknown, never zero). */
async function probeQuoteCoverage(): Promise<QuoteCacheCoverage | null> {
  // FRESHNESS SEMANTICS (owner order 2026-12-29): the NSE session date
  // rides the coverage probe (marketState owns the sourced calendar —
  // art. 14); the RPC counts both the fetch-window rows AND the rows
  // observed on the session date, so a post-close cache reports
  // fresh = 0 (honest: no intraday fetches) WITH the session-close
  // coverage — the zero-fresh incident becomes a truthful pair.
  const sessionDate = marketState().sessionDate;
  let res: { data: unknown; error: unknown };
  try {
    res = await getServiceSupabase().rpc("quote_cache_coverage", {
      p_universe: Object.keys(STOCKS),
      p_tiles: nonEquityTileSymbols(),
      p_fresh_seconds: QUOTE_COVERAGE_WINDOW_S,
      p_session_date: sessionDate,
    });
  } catch {
    // Transport-level failure — unknown, not zero.
    return null;
  }
  if (res.error || !res.data) return null;

  const r = res.data as CoverageRow;
  const num = (v: unknown): number | null =>
    typeof v === "number" && Number.isFinite(v) ? v : null;
  const eqFresh = num(r.equities?.fresh);
  const eqTotal = num(r.equities?.total);
  const tiFresh = num(r.tiles?.fresh);
  const tiTotal = num(r.tiles?.total);
  if (eqFresh === null || eqTotal === null || tiFresh === null || tiTotal === null) {
    return null; // malformed shape — unknown, never guessed
  }
  const eqSession = num(r.equities?.session);
  const tiSession = num(r.tiles?.session);
  return {
    equities: {
      fresh: eqFresh,
      // null = the runtime does not serve the session split yet (Rule 16:
      // absent is not zero); the health body marks it null, never 0.
      session: eqSession,
      total: eqTotal,
      coverage: eqTotal > 0 ? eqFresh / eqTotal : 0,
    },
    tiles: {
      fresh: tiFresh,
      session: tiSession,
      total: tiTotal,
      coverage: tiTotal > 0 ? tiFresh / tiTotal : 0,
    },
    windowSeconds: QUOTE_COVERAGE_WINDOW_S,
    asOf: typeof r.asOf === "string" ? r.asOf : new Date().toISOString(),
  };
}

async function probeOnce(now: Date): Promise<HealthBody> {
  let res: { data: unknown; error: unknown };
  try {
    res = await getServiceSupabase().rpc("health_probe", {
      p_price_jobs: PRICE_INGEST_JOBS,
      p_fundamentals_jobs: FUNDAMENTALS_INGEST_JOBS,
    });
  } catch (e) {
    // Transport-level failure — down, never memoized.
    console.error("[health] probe threw:", e instanceof Error ? e.message : e);
    return downBody(now);
  }

  // Any RPC failure (missing function, missing table, connection) is a
  // down condition.
  if (res.error || !res.data) return downBody(now);

  const r = res.data as ProbeResult;
  if (r.users_visible === false) {
    // The RPC executed but the core schema is absent — down, not ok.
    return downBody(now);
  }

  // Shape the timestamps exactly like the ingestion-log path so
  // computeHealth's SLO logic is unchanged (single consumer).
  const ingestionRows = [
    {
      job_name: PRICE_INGEST_JOBS[0] ?? "ingestPrices",
      finished_at: r.last_price_ingest_at ?? null,
    },
    {
      job_name: FUNDAMENTALS_INGEST_JOBS[0] ?? "ingestQuarterly",
      finished_at: r.last_fundamentals_ingest_at ?? null,
    },
  ];

  // Y2: the coverage telemetry rides the same window — but only when the
  // core probe succeeded (a down DB fails both; no point paying the call).
  const quoteCache = await probeQuoteCoverage();

  return computeHealth({
    dbOk: true,
    now,
    ingestionRows,
    engineVersion: SCORE_ENGINE_VERSION,
    quoteCache,
  });
}

/**
 * The health body, memoized for HEALTH_MEMO_TTL_MS. Concurrent requests
 * within a window share one probe (no thundering herd). A `down` result
 * is returned but never memoized — the next request re-probes.
 */
export async function getHealthBody(): Promise<HealthBody> {
  const m = memo();

  if (m.body !== null && Date.now() - m.probedAt < HEALTH_MEMO_TTL_MS) {
    return m.body;
  }
  if (m.inflight) return m.inflight;

  const p = (async () => {
    const body = await probeOnce(new Date());
    if (body.status === "down") {
      // Failures are not memoized: recovery does not wait out a window.
      resetHealthMemo();
    } else {
      g.__rishiHealthMemo = { body, probedAt: Date.now(), inflight: null };
    }
    return body;
  })();

  m.inflight = p;
  void p.catch(() => {
    /* probeOnce maps every failure to a down body; guard unexpected
       throws only so the inflight slot never rejects unhandled. */
    resetHealthMemo();
  });
  return p;
}
