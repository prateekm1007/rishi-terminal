// lib/quotePath.ts — U2 (founder round 7): the shared-cache PRICE PATH.
//
// ONE classification + ONE serving surface for the shared quote cache
// (lib/quoteCache, migration 016/017):
//
//   classifyPriceSymbols() — which symbols belong to the shared NSE-equity
//   cache path. It reads livePrice's OWN routing sets (YAHOO_INDEX_SYMBOLS,
//   CRYPTO_SYMBOLS, the commodity tables, isBondSymbol) instead of a second
//   hand-written exclusion list — any symbol fetchLivePrice would route to a
//   non-equity branch stays on the direct path; everything else is an NSE
//   equity and serves from the shared cache. The batch route's previous
//   inline lists were the SAME classification maintained twice (Rule 14).
//
//   serveQuote() — the single-symbol surface: cachedQuote with the canonical
//   live-price path as the refresher, state mapped to wire status honestly:
//     stale-revalidated → LIVE (a fresh upstream observation just landed)
//     fresh | stale-served → CACHED (served from the shared cache)
//     miss → null (the caller renders explicit UNAVAILABLE)
//   The NSE market state (open / freshness / session date) rides on every
//   result so the client hook can adapt its polling cadence.
//
//   bulkRefreshQuotes() — the batch refresher wired into cachedQuoteBatch:
//   the Yahoo-bulk transport becomes the ONE upstream sweep for exactly the
//   symbols this request claimed (its 60 s instance cache + measurement
//   ledger keep working unchanged).

import { cachedQuote, cachedQuoteBatch, peekCachedQuote, peekCachedQuotes, type CachedQuote, type QuoteCacheBatchResult } from "@/lib/quoteCache";
import type { MarketState } from "@/lib/marketHours";
import { TOP_CRYPTO, WORLD_MARKETS, TICKER_SYMS } from "@/lib/dashboardSymbols";
import { CRYPTO_SYMBOL_SET } from "@/lib/registry/cryptoSymbols"; // PR-1
import {
  fetchLivePrice,
  isBondSymbol,
  YAHOO_INDEX_SYMBOLS,
  YAHOO_COMMODITY_SYMBOLS,
  COMMODITY_NSE_SYMBOLS,
  COMMODITY_STATIC_USD,
  STOCK_ALIASES,
  MCX_DERIVED_SYMBOLS,
  MCX_NO_BENCHMARK_SYMBOLS,
} from "@/lib/livePrice";

/** NSE-equity predicate: everything fetchLivePrice would NOT route to a
 *  non-equity branch. Do not add symbol lists here — add them to the
 *  corresponding livePrice routing set so both stay one source of truth. */
export function isEquitySymbol(symbol: string): boolean {
  return (
    !symbol.includes("/") &&
    !YAHOO_INDEX_SYMBOLS[symbol] &&
    !CRYPTO_SYMBOL_SET.has(symbol) &&
    !YAHOO_COMMODITY_SYMBOLS[symbol] &&
    !COMMODITY_NSE_SYMBOLS[symbol] &&
    !COMMODITY_STATIC_USD[symbol] &&
    // #619 P1-9: MCX ids derive from futures × USD/INR (livePrice 4c) —
    // they must never fall through to the equity research fills.
    !MCX_DERIVED_SYMBOLS[symbol] &&
    // Commodities unified v4: MCX rows without a benchmark (livePrice 4d)
    // are unavailable commodities, never equities.
    !MCX_NO_BENCHMARK_SYMBOLS[symbol] &&
    !isBondSymbol(symbol)
  );
}

export function classifyPriceSymbols(symbols: string[]): {
  equities: string[];
  others: string[];
} {
  const equities: string[] = [];
  const others: string[] = [];
  for (const s of symbols) {
    (isEquitySymbol(s) ? equities : others).push(s);
  }
  return { equities, others };
}

/** ISR60 (founder round-55 order, 13 Oct 2026 — "Fix the regeneration so
 *  the page updates within 60 seconds"): the equity symbols the warmer
 *  refreshes EVERY minute tick, and whose stock pages it revalidates and
 *  re-renders within the same tick, so the served HTML for these pages
 *  never sits un-regenerated the way /stock/SBIN did on 13 Oct (edge age
 *  1591 s, observation 29 minutes old in an open session).
 *
 *  Composition (labelled per Rule 3 — this is NOT the confirmed demo
 *  roster; the #418 company checkboxes are founder-pending):
 *   - the post-deploy probe's stock symbols (RELIANCE, SBIN,
 *     BANKBARODA) — the probe's open-session freshness rule (≤15 min)
 *     must hold with margin on exactly the pages it checks;
 *   - the demo-path proposal set (TCS, INFOSYS, ITC, HDFCBANK) — the
 *     #418 proposal's large caps; they ride the same 60 s mechanism so
 *     the demo pages cannot regress the same way before 22 Oct.
 *
 *  ONE derivation (Rule 14): the warmer sweeps exactly this set and the
 *  ping loop re-renders exactly this set; test/isr60.quoteWarm.test.ts
 *  pins the probe-symbol subset contract (the probe mirrors it — plain
 *  .mjs, same discipline as the NSE bounds). */
export function quickRefreshSymbols(): string[] {
  // Registry keys (NSE tickers — INFY is Infosys; the membership test
  // pins every entry to a real STOCKS key after "INFOSYS" slipped in
  // on the first draft and the route's guard would have dropped it).
  return ["RELIANCE", "SBIN", "BANKBARODA", "TCS", "INFY", "ITC", "HDFCBANK"];
}

/** Y2 (Round 12): the NON-EQUITY tile set the warmer keeps fresh — the
 *  dashboard's world-market + crypto tiles, the index aliases the search
 *  and registry surfaces accept, and gold. ONE derivation (Rule 14): the
 *  warmer sweeps exactly this set, and /api/health's coverage denominator
 *  counts exactly this set — the two can never disagree. Derived from the
 *  same routing sets isEquitySymbol reads, so a symbol can never be both
 *  an equity and a tile.
 *
 *  P0 (live audit 2026-12-28): the shell ticker (components/shell/
 *  TickerStrip — TICKER_SYMS) renders on EVERY route, so its non-equity
 *  members are part of this set by definition. SILVER and WTI lived in
 *  the commodity routing tables only, so the warmer never wrote them and
 *  the ticker's first paint said "no source yet" for two of fifteen
 *  slots. The set now derives from TICKER_SYMS as well — a future ticker
 *  symbol cannot fall through the gap again. */
export function nonEquityTileSymbols(): string[] {
  const out = new Set<string>();
  for (const m of WORLD_MARKETS) out.add(m.sym);
  for (const c of TOP_CRYPTO) out.add(c.symbol);
  for (const idx of Object.keys(YAHOO_INDEX_SYMBOLS)) out.add(idx);
  for (const sym of TICKER_SYMS) out.add(sym);
  // Gold explicitly (the founder's tile list): it lives in the commodity
  // tables, not YAHOO_INDEX_SYMBOLS — add the canonical key.
  out.add("GOLD");
  return [...out];
}

export interface ServedQuote {
  symbol: string;
  price: number;
  /** Percent change when the source disclosed it; null is NOT 0 (Rule 16). */
  change: number | null;
  /** Native absolute move when the source disclosed one; null otherwise. */
  changeAbs?: number | null;
  /** 24h volume when the upstream disclosed one, else null — NOT 0. */
  volume24h: number | null;
  source: string;
  status: "LIVE" | "CACHED";
  /** The upstream's own observation time, or null when it disclosed none —
   *  never the fetch/serve time. */
  observedAt: string | null;
  lastUpdated: string | null;
  /** NSE session state at serve time — lets the client hook stop/slow
   *  polling honestly (server decides, Rule 7). */
  marketOpen: boolean;
  marketFreshness: "live-delayed" | "close";
  sessionDate: string;
}

/**
 * The quote-cache freshness window (seconds): an observation younger
 * than this belongs to the current snapshot family — the same bound
 * /api/health's coverage probe counts quotes as fresh by
 * (QUOTE_COVERAGE_WINDOW_S in lib/health/probe re-exports this value).
 * ONE definition (Rule 14): snapshot-coherence checks elsewhere (the
 * stock page's P/B operand, the verdicts producer) must not invent a
 * second window.
 */
export const QUOTE_FRESH_WINDOW_S = 1800;

/**
 * True iff an upstream observation time is present, parseable, and
 * within the freshness window ending at `nowMs`. A missing/unparseable
 * observation time is NEVER fresh (fail-closed, Rules 2/16 — serve
 * time must not impersonate observation time, C35), and a future
 * timestamp is not fresh either (clock-skewed provenance proves
 * nothing about the current snapshot).
 */
export function isQuoteFresh(observedAt: string | null | undefined, nowMs: number): boolean {
  if (typeof observedAt !== "string" || !observedAt) return false;
  const t = Date.parse(observedAt);
  if (!Number.isFinite(t)) return false;
  const ageMs = nowMs - t;
  return ageMs >= 0 && ageMs <= QUOTE_FRESH_WINDOW_S * 1000;
}

export interface ServeQuoteDeps {
  /** Overrides the canonical live-price refresher (tests inject stubs). */
  fetchUpstream?: (symbol: string) => Promise<CachedQuote | null>;
  nowMs?: () => number;
}

/** The canonical per-symbol refresher: fetchLivePrice's observation mapped
 *  into the cache row shape. Only genuine observations are written through
 *  (LIVE/CACHED statuses carry real upstream provenance; a STATIC/DERIVED
 *  value must never enter the shared cache — it would masquerade as a
 *  market observation for a full TTL window). */
async function fetchLivePriceAsCached(symbol: string): Promise<CachedQuote | null> {
  const p = await fetchLivePrice(symbol);
  if (!p || !Number.isFinite(p.price) || p.price <= 0) return null;
  if (p.status === "STATIC" || p.status === "DERIVED") return null;
  return {
    symbol,
    price: p.price,
    change: p.change ?? null,
    changeAbs: p.changeAbs ?? null,
    currency: "INR",
    source: p.source,
    observedAt: p.observedAt ?? null,
    refreshedAt: new Date().toISOString(), // cache metadata, NOT the observation time
    volume24h: p.volume24h ?? null,
  };
}

/** Shared row→wire mapping for the serving surfaces (serveQuote and the
 *  X3 peek below). The status is the CALLER's honest claim about how this
 *  value was produced. */
function toServedQuote(
  symbol: string,
  q: CachedQuote,
  market: MarketState,
  status: "LIVE" | "CACHED",
): ServedQuote {
  return {
    symbol,
    price: q.price,
    change: q.change,
    changeAbs: q.changeAbs ?? null,
    volume24h: q.volume24h,
    source: q.source,
    status,
    observedAt: q.observedAt,
    lastUpdated: q.observedAt,
    marketOpen: market.open,
    marketFreshness: market.freshness,
    sessionDate: market.sessionDate,
  };
}

export async function serveQuote(
  rawSymbol: string,
  deps: ServeQuoteDeps = {},
): Promise<ServedQuote | null> {
  // LP3 (round 21): the cache key is the REQUESTED registry symbol — the
  // provider-identifier aliasing happens INSIDE the refreshers
  // (fetchLivePrice's own entry, bulkRefreshQuotes for the bulk path), and
  // results are re-keyed to the requested symbol. One instrument, one row,
  // one key shape across the single and batch paths, and the /api/health
  // coverage RPC (p_universe = STOCKS keys) keeps counting every row.
  const symbol = rawSymbol;
  const r = await cachedQuote(symbol, {
    fetchUpstream: deps.fetchUpstream ?? fetchLivePriceAsCached,
    ...(deps.nowMs ? { nowMs: deps.nowMs } : {}),
  });
  if (!r.quote) return null;
  return toServedQuote(symbol, r.quote, r.market, r.state === "stale-revalidated" ? "LIVE" : "CACHED");
}

/**
 * X3 (Round 11): the SSR PEEK — the last cached quote, read-only.
 * No refresh claim, no upstream fetch, no write: the first byte renders
 * whatever the shared cache already holds (with its own observation time)
 * or nothing at all. The client hook's /api/prices call (the full
 * serveQuote path) is what warms the cache.
 */
export async function serveCachedQuote(rawSymbol: string): Promise<ServedQuote | null> {
  // LP3: rows are keyed by the requested registry symbol (see serveQuote).
  const symbol = rawSymbol;
  const r = await peekCachedQuote(symbol);
  if (!r) return null;
  return toServedQuote(symbol, r.quote, r.market, "CACHED");
}

/** Batch peek (X3): ONE cache read for the whole SSR symbol list. Only
 *  symbols with a usable cached row are present in the result. */
export async function serveCachedQuotes(rawSymbols: string[]): Promise<Record<string, ServedQuote>> {
  // LP3: rows are keyed by the requested registry symbols (see serveQuote).
  const rows = await peekCachedQuotes(rawSymbols);
  const out: Record<string, ServedQuote> = {};
  for (const [symbol, r] of Object.entries(rows)) {
    out[symbol] = toServedQuote(symbol, r.quote, r.market, "CACHED");
  }
  return out;
}

/** Batch refresher wired into cachedQuoteBatch (production wiring): the
 *  Yahoo-bulk transport sweeps exactly the claimed symbols in one pass.
 *  A symbol the upstream had nothing for maps to null — honest miss. */
export async function bulkRefreshQuotes(
  symbols: string[],
): Promise<Record<string, CachedQuote | null>> {
  const { fetchBulkPricesForSymbols } = await import("@/lib/nse/bulkFetch");
  // LP3 (round 21): the transport is queried under the symbol YAHOO serves
  // today (STOCK_ALIASES — the provider-identifier map), and every result
  // is re-keyed to the REQUESTED registry symbol, so quote_cache rows stay
  // registry-keyed. Renamed instruments (BAJAJAUTO -> BAJAJ-AUTO class)
  // become priceable without ever faking a row: an upstream miss for the
  // current symbol is an honest null, exactly as before.
  const providerOf = (sym: string): string => STOCK_ALIASES[sym] ?? sym;
  const providerSymbols = [...new Set(symbols.map(providerOf))];
  const bulk =
    providerSymbols.length > 0 ? await fetchBulkPricesForSymbols(providerSymbols) : {};
  const out: Record<string, CachedQuote | null> = {};
  for (const symbol of symbols) {
    const b = bulk[providerOf(symbol)];
    out[symbol] =
      b && Number.isFinite(b.price) && b.price > 0
        ? {
            symbol,
            price: b.price,
            change: b.change ?? null,
            changeAbs: b.changeAbs ?? null,
            currency: "INR",
            source: "yahoo-bulk",
            observedAt: b.observedAt ?? null,
            refreshedAt: new Date().toISOString(),
            volume24h: b.volume ?? null,
          }
        : null;
  }
  return out;
}

export function cachedQuoteBatchForEquities(
  symbols: string[],
  nowMs?: () => number,
): Promise<QuoteCacheBatchResult> {
  return cachedQuoteBatch(symbols, {
    fetchUpstreamBatch: bulkRefreshQuotes,
    ...(nowMs ? { nowMs } : {}),
  });
}
