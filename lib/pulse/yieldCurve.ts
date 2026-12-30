/**
 * lib/pulse/yieldCurve.ts — sovereign yield-curve points from the ONE
 * quote surface (/api/prices → quote_cache / FRED), v8.1 §4.C "Yield curve"
 * and §4.A "US/India Yield Curve".
 *
 * Yields are percent per annum. Each point keeps its own observation
 * stamp and status so the surface can badge staleness honestly — an IN
 * 10Y proxy observed months ago must never render beside a fresh FRED
 * tenor as if equally current. Pure.
 */
import { resolveProvenanceState, type Derivation, type MetricDimensions, type ProvenanceState } from "@/lib/lab/metricRegistry";

export type YieldTenor = "2Y" | "3M" | "5Y" | "10Y" | "30Y";

export interface QuoteLike {
  price?: number | string | null;
  last?: number | string | null;
  regularMarketPrice?: number | string | null;
  status?: string | null;
  source?: string | null;
  observedAt?: string | null;
}

export interface YieldPoint {
  tenor: YieldTenor;
  symbol: string;
  yieldPct: number;
  /** The registry's seven-state verdict (lib/lab/metricRegistry) — one resolver for every surface. */
  state: ProvenanceState;
  /** The wire status the provider sent (kept for the tooltip; the badge is `state`). */
  status: string | null;
  source: string | null;
  observedAt: string | null;
  derivation: Derivation;
  /** True when the observation is older than the yield freshness budget. */
  stale: boolean;
}

/** US Treasury tenors in curve order; registry symbols (data/bonds.ts). */
export const US_TENOR_SYMBOLS: ReadonlyArray<{ tenor: YieldTenor; symbol: string }> = [
  { tenor: "3M", symbol: "US3MTB" },
  { tenor: "2Y", symbol: "US2Y" },
  { tenor: "5Y", symbol: "US5Y" },
  { tenor: "10Y", symbol: "US10Y" },
  { tenor: "30Y", symbol: "US30Y" },
] as const;

/** India 10Y G-Sec registry symbol (Yahoo ETF proxy today; labelled DERIVED by the provider path). */
export const IN_10Y_SYMBOL = "IN10YS";

/** Yields are daily series; a weekend/holiday gap is normal, so the budget is 4 days. */
export const YIELD_FRESHNESS_MS = 4 * 24 * 60 * 60 * 1000;

function num(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
}

/** Parse the provider's observation stamp; `2026-12-28` (date-only) is UTC midnight. */
export function parseObservedAt(s: string | null | undefined): number | null {
  if (!s) return null;
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : null;
}

/** Wire status → the registry's freshness dimension; anything not live/delayed is cached. */
const WIRE_FRESHNESS: Record<string, MetricDimensions["freshness"]> = { LIVE: "live", DELAYED: "delayed" };
const ETF_PROXY_SOURCE = "yahoo-etf-proxy";

export function yieldPoint(
  tenor: YieldTenor,
  symbol: string,
  q: QuoteLike | null | undefined,
  nowMs: number,
  freshnessMs: number = YIELD_FRESHNESS_MS,
): YieldPoint | null {
  if (!q) return null;
  const y =
    num(q.price) ??
    num(q.last) ??
    num(q.regularMarketPrice);
  // A sovereign yield outside this band is not a yield (a price or a unit error).
  if (y === null || y <= 0 || y > 25) return null;
  const derived = q.source === ETF_PROXY_SOURCE;
  // The badge is the registry's verdict over the seven metadata dimensions —
  // a cached observation with no stamp cannot claim freshness (UNAVAILABLE),
  // and a cached observation past the budget downgrades to STALE.
  const state = resolveProvenanceState({
    dims: {
      provenance: q.source ?? "unknown",
      freshness: WIRE_FRESHNESS[(q.status ?? "").toUpperCase()] ?? "cached",
      valueType: "observed",
      cadence: "ok",
      derivation: { kind: derived ? "DERIVED" : "DIRECT", lineage: derived ? "ETF proxy price → yield (provider path)" : null },
      observationAge: q.observedAt ?? "",
      expiry: freshnessMs,
    },
    nowMs,
  });
  return {
    tenor,
    symbol,
    yieldPct: y,
    state,
    status: q.status ?? null,
    source: q.source ?? null,
    observedAt: q.observedAt ?? null,
    derivation: derived ? "DERIVED" : "DIRECT",
    stale: state === "STALE",
  };
}

export interface YieldCurve {
  us: YieldPoint[];
  in10y: YieldPoint | null;
  /** 10Y − 2Y in percentage points; null unless both are observed. */
  slope2s10s: number | null;
  /** IN 10Y − US 10Y in percentage points; null unless both are observed. */
  indiaUsSpread: number | null;
}

export function buildYieldCurve(
  quotes: Record<string, QuoteLike | undefined> | null | undefined,
  nowMs: number,
  freshnessMs: number = YIELD_FRESHNESS_MS,
): YieldCurve {
  // An UNAVAILABLE verdict (no observation stamp on a cached quote) is not an
  // observation we can vouch for, so it is not plotted and not in a spread.
  const plotted = (p: YieldPoint | null): YieldPoint | null => (p && p.state !== "UNAVAILABLE" ? p : null);
  const us = US_TENOR_SYMBOLS.map((t) => plotted(yieldPoint(t.tenor, t.symbol, quotes?.[t.symbol], nowMs, freshnessMs))).filter(
    (p): p is YieldPoint => p !== null,
  );
  const in10y = plotted(yieldPoint("10Y", IN_10Y_SYMBOL, quotes?.[IN_10Y_SYMBOL], nowMs, freshnessMs));
  const ten = (t: YieldTenor) => us.find((p) => p.tenor === t)?.yieldPct ?? null;
  const us10 = ten("10Y");
  const us2 = ten("2Y");
  return {
    us,
    in10y,
    slope2s10s: us10 !== null && us2 !== null ? Math.round((us10 - us2) * 100) / 100 : null,
    indiaUsSpread:
      us10 !== null && in10y !== null ? Math.round((in10y.yieldPct - us10) * 100) / 100 : null,
  };
}
