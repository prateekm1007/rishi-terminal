// lib/commodityDetail/clientBundle.ts — the commodity workspace's client-side
// boundary (v8.8.4 Commodity instrument research workspace).
//
// The server contract (lib/commodityDetail/bundle.ts) is the source of truth
// for the VALUES; the SHAPES live in ./types (client-safe), so the provenance
// audit's import walk never reaches the server-only builder from a page.
// This module is the only client code that talks to the API.
//
//   - fetchCommodityDetailBundle: one GET per (symbol, timeframe) with an
//     AbortSignal so rapid switching cancels stale requests; the response is
//     DISCARDED WHOLESALE unless every nested identity (bundle, instrument,
//     quote, price_series, technicals, volume, range_52w, contract_label,
//     every unavailable section, evidence) carries the REQUESTED symbol
//     (C34 — the client backstop to the server's assertSymbolIsolation). A
//     503 UNAVAILABLE bundle is handed back as the reason carrier, never as
//     renderable numbers.
//   - visibleCommodityBars: the chart shows the VISIBLE window; the leading
//     warm_up bars exist only to feed the indicators (lib/stockDetail's one
//     implementation).
//   - evidenceKey: the v8.8.4 blueprint's document-level `[data-evidence]`
//     key — `${type}:${key}:${metric}` — so the shared drawer listener works.

import type { CommodityDetailBundle, CommodityPriceSeries } from "./types";
import { COMMODITY_TIMEFRAMES, type CommodityTimeframe } from "./constants";
import { BundleRequestShare, sliceAligned, visibleBars, type DetailBar } from "@/lib/stockDetail/clientBundle";
import type { PriceSeries } from "@/lib/stockDetail/ohlcv";

export type { CommodityDetailBundle, CommodityPriceSeries, DetailBar, CommodityTimeframe };

export type FetchCommodityDetailResult =
  | { ok: true; bundle: CommodityDetailBundle }
  | {
      ok: false;
      reason: string;
      status?: number;
      /** Present only for a well-formed 503 bundle (reason carrier). A symbol-mismatched or malformed body is NEVER carried. */
      bundle?: CommodityDetailBundle;
      aborted?: boolean;
    };

type Fetcher = (input: string, init?: { signal?: AbortSignal }) => Promise<Response>;

/** The class's chart intervals, for the client (one declaration). */
export const COMMODITY_CHART_INTERVALS = COMMODITY_TIMEFRAMES;

/** True when every identity the UI trusts carries the requested symbol. */
export function bundleMatchesSymbol(bundle: CommodityDetailBundle, symbol: string): boolean {
  const expect = (actual: unknown): boolean => actual === symbol;
  const sections = bundle.unavailable;
  const sectionsOk =
    sections &&
    [sections.spot, sections.futures_curve, sections.expiry, sections.roll, sections.inventory].every(
      (s) => s === undefined || (expect(s.symbol) && s.status === "UNAVAILABLE" && typeof s.reason === "string"),
    );
  return (
    !!sectionsOk &&
    expect(bundle.symbol) &&
    expect(bundle.instrument?.instrument_id) &&
    expect(bundle.instrument?.symbol) &&
    expect(bundle.instrument?.identifiers?.registry_symbol) &&
    // the ticker Yahoo echoed must be the requested contract (or absent)
    (bundle.instrument?.identifiers?.yahoo_meta_symbol == null ||
      bundle.instrument?.identifiers?.yahoo_meta_symbol === bundle.instrument?.identifiers?.yahoo_symbol) &&
    expect(bundle.quote?.symbol) &&
    expect(bundle.price_series?.symbol) &&
    expect(bundle.technicals?.symbol) &&
    expect(bundle.volume?.symbol) &&
    expect(bundle.range_52w?.symbol) &&
    expect(bundle.contract_label?.symbol) &&
    // a bundle with no evidence records at all is not this contract (every real bundle carries ≥24)
    (Array.isArray(bundle.evidence) && bundle.evidence.length > 0 ? bundle.evidence.every((e) => expect(e?.symbol)) : false)
  );
}

/** The timeframe label a bundle's series must carry for the request it answers (a late answer to another interval is discarded). */
export function bundleAnswersTimeframe(bundle: CommodityDetailBundle, timeframe: CommodityTimeframe): boolean {
  return bundle?.price_series?.timeframe === timeframe;
}

// ── one URL, one request (task story-snapshot) ──────────────────────────────
// The page's workspace AND its Storybook both read this bundle; the share in
// lib/stockDetail/clientBundle makes one URL ONE transport call (concurrent
// callers join the in-flight request; a later caller within the TTL reads the
// settled result; only `ok` results are kept; no caller's signal reaches the
// shared transport). The stock and commodity boundaries keep separate shares.

/** The module's ONE default transport — a stable identity, so every production caller shares. */
const defaultTransport: Fetcher = (input, init) => fetch(input, init);
const share = new BundleRequestShare<FetchCommodityDetailResult>();

const abortedResult = (): FetchCommodityDetailResult => ({ ok: false, reason: "aborted", aborted: true });

/** The transport call and its guards for ONE bundle URL. It is the shared
 *  request, so it never carries a caller's signal (see BundleRequestShare). */
async function requestCommodityDetailBundle(
  url: string,
  symbol: string,
  timeframe: CommodityTimeframe,
  transport: Fetcher,
  signal?: AbortSignal,
): Promise<FetchCommodityDetailResult> {
  let response: Response;
  try {
    response = await transport(url, { signal });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") return abortedResult();
    return { ok: false, reason: "Commodity detail bundle unavailable (network)" };
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return { ok: false, reason: "Commodity detail bundle unavailable (malformed response)", status: response.status };
  }
  const bundle = body as CommodityDetailBundle;
  if (!bundle || typeof bundle !== "object" || typeof bundle.symbol !== "string") {
    return { ok: false, reason: "Commodity detail bundle unavailable (malformed response)", status: response.status };
  }
  if (!bundleMatchesSymbol(bundle, symbol)) {
    // C34: another instrument's bundle is discarded WHOLE — not carried, not partially rendered, not merged.
    return { ok: false, reason: "Response symbol mismatch — discarded", status: response.status };
  }
  if (!bundleAnswersTimeframe(bundle, timeframe)) {
    // A late answer for another interval would draw the wrong window under the new label.
    return { ok: false, reason: "Response timeframe mismatch — discarded", status: response.status };
  }
  if (!response.ok) {
    const reason = bundle.quote?.limitations?.[0] ?? bundle.price_series?.limitations?.[0] ?? "Commodity detail bundle unavailable";
    return { ok: false, reason, status: response.status, bundle };
  }
  return { ok: true, bundle };
}

export async function fetchCommodityDetailBundle(
  symbol: string,
  timeframe: CommodityTimeframe,
  opts: { signal?: AbortSignal; fetcher?: Fetcher } = {},
): Promise<FetchCommodityDetailResult> {
  const url = `/api/commodity-detail/${encodeURIComponent(symbol)}?tf=${timeframe}`;
  const transport: Fetcher = opts.fetcher ?? defaultTransport;
  return share.request(
    url,
    transport,
    opts.signal,
    (signal) => requestCommodityDetailBundle(url, symbol, timeframe, transport, signal),
    abortedResult(),
  );
}

/** The visible bars of a commodity series: warm-up prefix excluded (the
 *  stock-detail implementation reads only bars + warm_up; the commodity
 *  series carries those unchanged, only its interval label differs). */
export function visibleCommodityBars(series: CommodityPriceSeries): DetailBar[] {
  const barsOnly: Pick<PriceSeries, "warm_up" | "timestamps" | "open" | "high" | "low" | "close" | "volume"> = series;
  // The one cast in this module: visibleBars reads exactly the picked fields.
  return visibleBars(barsOnly as PriceSeries);
}

/** Indicator series sliced to the visible window (nulls kept — warm-up gaps stay gaps). */
export function sliceVisible(values: readonly (number | null)[], series: CommodityPriceSeries): (number | null)[] {
  return sliceAligned(values, series.warm_up);
}

/** The blueprint's document-level evidence key: `${type}:${key}:${metric}`. */
export function evidenceKey(type: string, key: string, metric: string): string {
  return `${type}:${key}:${metric}`;
}

/** The (type, key, metric) an evidence key names — or null when malformed. */
export function parseEvidenceKey(key: string): { type: string; key: string; metric: string } | null {
  const parts = key.split(":");
  if (parts.length !== 3 || parts.some((p) => p.length === 0)) return null;
  return { type: parts[0]!, key: parts[1]!, metric: parts[2]! };
}

export { applyCanonicalQuote, type CanonicalQuoteLike } from "./canonicalQuote";
