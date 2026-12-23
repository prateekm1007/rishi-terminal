/**
 * lib/verdicts/liveRanking — D2B prep: market-cap ranking from LIVE
 * fundamentals only.
 *
 * Ranks symbols by `marketCap` (₹ crore, the /api/fundamentals contract
 * unit) as returned by `fetchFullFundamentals` — Screener.in first,
 * Yahoo+NSE fallback, both null-safe. Seed-registry `mktcap` is NEVER
 * used here: it is unprovable placeholder data (see
 * lib/verdicts/registrySlice.ts). A symbol whose fetch fails or returns
 * null is reported in `failures`, never ranked at 0.
 *
 * NOT WIRED (C21): `VERDICT_CANDIDATES` in lib/verdicts/produce.ts still
 * holds the five founder-confirmed symbols. This ranker is the input the
 * 5 → 50 expansion consumes once #467 (C22 storage) has merged and the
 * founder approves the expansion. NSE Indices consent for the Nifty 500
 * TRI is founder-confirmed (letter pending archive,
 * NSE_INDICES_PERMISSION); the slot still renders null / "—" until a
 * TRI data source is wired.
 */

import type { FullFundamentals } from "@/lib/liveFundamentals";

export interface LiveMarketCapObservation {
  symbol: string;
  /** ₹ crore; null when no upstream reported one. Never 0. */
  marketCap: number | null;
  source: "screener" | "yahoo+nse" | "static";
}

export interface RankedMarketCap extends LiveMarketCapObservation {
  marketCap: number;
}

/** Deterministic: marketCap desc, symbol asc on ties; nulls excluded. */
export function rankByLiveMarketCap(
  observations: readonly LiveMarketCapObservation[],
  n: number,
): RankedMarketCap[] {
  if (!Number.isInteger(n) || n <= 0) return [];
  return observations
    .filter(
      (o) =>
        typeof o.symbol === "string" &&
        o.symbol.length > 0 &&
        typeof o.marketCap === "number" &&
        Number.isFinite(o.marketCap) &&
        o.marketCap > 0,
    )
    .sort((a, b) => b.marketCap! - a.marketCap! || a.symbol.localeCompare(b.symbol))
    .slice(0, n)
    .map((o) => ({ symbol: o.symbol, marketCap: o.marketCap as number, source: o.source }));
}

export interface LiveRankingResult {
  ranked: RankedMarketCap[];
  /** Symbols with no admissible live market cap — disclosed, never zeroed. */
  failures: string[];
}

type FundamentalsFetcher = (symbol: string) => Promise<FullFundamentals | null>;

/**
 * Fetch market caps with a bounded concurrency (default 3 — gentle on
 * the unofficial Screener transport, per produce.ts' candidate-set
 * rationale). Per-symbol errors and nulls are collected as failures.
 */
export async function fetchLiveMarketCapRanking(
  symbols: readonly string[],
  fetcher: FundamentalsFetcher,
  opts: { topN?: number; concurrency?: number } = {},
): Promise<LiveRankingResult> {
  const concurrency = Math.max(1, Math.min(opts.concurrency ?? 3, 10));
  const observations: LiveMarketCapObservation[] = [];
  const failures: string[] = [];
  let cursor = 0;

  async function worker(): Promise<void> {
    while (cursor < symbols.length) {
      const symbol = symbols[cursor++];
      try {
        const data = await fetcher(symbol);
        if (data && typeof data.marketCap === "number" && Number.isFinite(data.marketCap) && data.marketCap > 0) {
          observations.push({ symbol, marketCap: data.marketCap, source: data.source });
        } else {
          failures.push(symbol);
        }
      } catch {
        failures.push(symbol);
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(1, symbols.length)) }, worker));
  return { ranked: rankByLiveMarketCap(observations, opts.topN ?? 50), failures };
}
