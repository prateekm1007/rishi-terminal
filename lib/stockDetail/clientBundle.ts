// lib/stockDetail/clientBundle.ts — the workspace's client-side bundle
// boundary (feat/be61079d-v88-full-universe-equity-detail).
//
// The server contract (lib/stockDetail/bundle.ts) is the source of truth
// for the SHAPE; this module is the only client code that talks to it.
// Its jobs, none of which the UI may re-derive:
//
//   - fetchStockDetailBundle: one GET per (symbol, timeframe) with an
//     AbortSignal so rapid symbol/timeframe switching cancels stale
//     requests; the response is DISCARDED WHOLESALE unless every nested
//     identity (bundle, instrument, quote, range, price_series,
//     technicals, evidence) carries the REQUESTED symbol (C34 — the
//     client backstop to the server's assertSymbolIsolation). A 503
//     UNAVAILABLE bundle is handed back as the reason carrier (its
//     limitations), never as renderable numbers. Network/parse failures
//     read generic — upstream detail never reaches the UI (Rule 10).
//   - visibleBars / sliceAligned: the chart shows the VISIBLE window;
//     the leading warm_up bars exist only to feed the indicators and
//     are excluded here, once, for chart + table + HUD alike.
//   - clampRangePosition / clampBarIndex: render-only clamps. The raw
//     52-week position stays untouched in its evidence record.
//
// `import type` from bundle.ts is erased at compile time — the
// server-only module never executes client-side.

import type { StockDetailBundle } from "./bundle";
import type { PriceSeries } from "./ohlcv";
import type { Series, Timeframe } from "./indicatorSeries";

export type { StockDetailBundle, Timeframe };

export type FetchStockDetailResult =
  | { ok: true; bundle: StockDetailBundle }
  | {
      ok: false;
      reason: string;
      status?: number;
      /** Present only for a well-formed 503 bundle (reason carrier). A
       *  symbol-mismatched or malformed body is NEVER carried. */
      bundle?: StockDetailBundle;
      aborted?: boolean;
    };

type Fetcher = (input: string, init?: { signal?: AbortSignal }) => Promise<Response>;

/** True when every identity the UI trusts carries the requested symbol. */
export function bundleMatchesSymbol(bundle: StockDetailBundle, symbol: string): boolean {
  const expect = (actual: unknown): boolean => actual === symbol;
  return (
    expect(bundle.symbol) &&
    expect(bundle.instrument?.symbol) &&
    expect(bundle.instrument?.identifiers?.symbol) &&
    expect(bundle.quote?.symbol) &&
    expect(bundle.range?.symbol) &&
    expect(bundle.price_series?.symbol) &&
    expect(bundle.technicals?.symbol) &&
    (Array.isArray(bundle.evidence) ? bundle.evidence.every((e) => expect(e?.symbol)) : false)
  );
}

// ── one URL, one request (task story-snapshot) ──────────────────────────────
// The page's workspace AND its Storybook both read the same detail bundle. The
// route answers `Cache-Control: s-maxage=60` — a shared-cache directive with no
// browser max-age — so each consumer downloaded the ~100 KB body separately (the
// Lighthouse gate on /stock/RELIANCE fell from 99 to 55). One URL is now ONE
// transport call: concurrent callers join the in-flight request, and a caller
// arriving within the TTL reads the settled result.

/** How long a successful bundle GET is shared between consumers — the route's own s-maxage. */
export const BUNDLE_SHARE_TTL_MS = 60_000;

interface InFlight<T> { transport: unknown; promise: Promise<T> }
interface Settled<T> { transport: unknown; at: number; result: T }

/**
 * A per-URL share of ONE bundle GET.
 *
 *   - Keyed by URL AND transport identity. Production always uses the module's
 *     default transport; an injected `fetcher` (tests) is its own transport, so
 *     one stub never answers another transport's call — such a caller runs its
 *     own private request.
 *   - Only `ok: true` results are kept, for the TTL. A failed, aborted or
 *     rejected request is never cached — the next consumer asks again.
 *   - The shared transport call carries NO caller's AbortSignal: a caller that
 *     aborts abandons its own await (it resolves `aborted`) while the shared
 *     request runs on for the other consumers.
 */
export class BundleRequestShare<T extends { ok: boolean }> {
  private readonly inFlight = new Map<string, InFlight<T>>();
  private readonly settled = new Map<string, Settled<T>>();

  constructor(
    private readonly ttlMs: number = BUNDLE_SHARE_TTL_MS,
    private readonly now: () => number = () => Date.now(),
  ) {}

  /** `run` performs the transport call for `url`; it receives a signal only on
   *  the private path. `aborted` is what a caller that gives up its own await
   *  resolves to. */
  request(
    url: string,
    transport: unknown,
    signal: AbortSignal | undefined,
    run: (signal?: AbortSignal) => Promise<T>,
    aborted: T,
  ): Promise<T> {
    if (signal?.aborted) return Promise.resolve(aborted); // an already-aborted caller starts nothing
    const settled = this.settled.get(url);
    if (settled && settled.transport === transport && this.now() - settled.at <= this.ttlMs) {
      return Promise.resolve(settled.result);
    }
    let entry = this.inFlight.get(url);
    if (entry && entry.transport !== transport) {
      // Another transport's request is in flight for this URL: this caller's is private.
      return this.awaitOwn(run(signal), signal, aborted);
    }
    if (!entry) {
      const promise = run().then(
        (result) => {
          this.release(url, promise);
          if (result.ok) this.settled.set(url, { transport, at: this.now(), result });
          return result;
        },
        (error: unknown) => {
          this.release(url, promise);
          throw error;
        },
      );
      entry = { transport, promise };
      this.inFlight.set(url, entry);
    }
    return this.awaitOwn(entry.promise, signal, aborted);
  }

  private release(url: string, promise: Promise<T>): void {
    if (this.inFlight.get(url)?.promise === promise) this.inFlight.delete(url);
  }

  /** Await the shared promise, but give up the moment THIS caller's signal aborts. */
  private awaitOwn(promise: Promise<T>, signal: AbortSignal | undefined, aborted: T): Promise<T> {
    if (!signal) return promise;
    return new Promise<T>((resolve, reject) => {
      const onAbort = (): void => resolve(aborted);
      signal.addEventListener("abort", onAbort, { once: true });
      promise.then(
        (result) => {
          signal.removeEventListener("abort", onAbort);
          resolve(result);
        },
        (error: unknown) => {
          signal.removeEventListener("abort", onAbort);
          reject(error);
        },
      );
    });
  }
}

/** The module's ONE default transport — a stable identity, so every production caller shares. */
const defaultTransport: Fetcher = (input, init) => fetch(input, init);
const share = new BundleRequestShare<FetchStockDetailResult>();

const abortedResult = (): FetchStockDetailResult => ({ ok: false, reason: "aborted", aborted: true });

/** The transport call and its guards for ONE bundle URL. It is the shared
 *  request, so it never carries a caller's signal (see BundleRequestShare). */
async function requestStockDetailBundle(
  url: string,
  symbol: string,
  transport: Fetcher,
  signal?: AbortSignal,
): Promise<FetchStockDetailResult> {
  let response: Response;
  try {
    response = await transport(url, { signal });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      return abortedResult();
    }
    return { ok: false, reason: "Stock detail bundle unavailable (network)" };
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return { ok: false, reason: "Stock detail bundle unavailable (malformed response)", status: response.status };
  }
  const bundle = body as StockDetailBundle;
  if (!bundle || typeof bundle !== "object" || typeof bundle.symbol !== "string") {
    return { ok: false, reason: "Stock detail bundle unavailable (malformed response)", status: response.status };
  }
  if (!bundleMatchesSymbol(bundle, symbol)) {
    // C34: another instrument's bundle is discarded WHOLE — not carried,
    // not partially rendered, not merged with the previous symbol's data.
    return { ok: false, reason: "Response symbol mismatch — discarded", status: response.status };
  }
  if (!response.ok) {
    const reason =
      bundle.quote?.limitations?.[0] ??
      bundle.price_series?.limitations?.[0] ??
      "Stock detail bundle unavailable";
    return { ok: false, reason, status: response.status, bundle };
  }
  return { ok: true, bundle };
}

export async function fetchStockDetailBundle(
  symbol: string,
  timeframe: Timeframe,
  opts: { signal?: AbortSignal; fetcher?: Fetcher } = {},
): Promise<FetchStockDetailResult> {
  const url = `/api/stock-detail/${encodeURIComponent(symbol)}?tf=${timeframe}`;
  const transport: Fetcher = opts.fetcher ?? defaultTransport;
  return share.request(
    url,
    transport,
    opts.signal,
    (signal) => requestStockDetailBundle(url, symbol, transport, signal),
    abortedResult(),
  );
}

/** One visible OHLCV bar (warm-up excluded). */
export interface DetailBar {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

const clampWarmUp = (warmUp: number, length: number): number =>
  Math.min(Math.max(0, Math.trunc(Number.isFinite(warmUp) ? warmUp : 0)), length);

/** Slice an aligned indicator Series to the visible window (nulls kept —
 *  warm-up gaps INSIDE the window stay gaps). */
export function sliceAligned(values: readonly (number | null)[], warmUp: number): Series {
  return values.slice(clampWarmUp(warmUp, values.length));
}

/** The visible bars of a price series: warm-up prefix excluded, arrays
 *  zipped row-wise so chart, table and HUD share one bar list. */
export function visibleBars(series: PriceSeries): DetailBar[] {
  const start = clampWarmUp(series.warm_up, series.timestamps.length);
  const rows: DetailBar[] = [];
  for (let i = start; i < series.timestamps.length; i += 1) {
    rows.push({
      timestamp: series.timestamps[i]!,
      open: series.open[i]!,
      high: series.high[i]!,
      low: series.low[i]!,
      close: series.close[i]!,
      volume: series.volume[i]!,
    });
  }
  return rows;
}

/** Render-only clamp for the 52-week range pin. The raw percentage is
 *  retained in the bundle and its evidence record (spec §07). */
export function clampRangePosition(pct: number | null): number | null {
  if (pct === null || !Number.isFinite(pct)) return null;
  return Math.min(100, Math.max(0, pct));
}

/** Clamp a bar-inspection index into [0, length); null on an empty series. */
export function clampBarIndex(index: number, length: number): number | null {
  if (length <= 0 || !Number.isFinite(index)) return null;
  return Math.min(length - 1, Math.max(0, Math.trunc(index)));
}
