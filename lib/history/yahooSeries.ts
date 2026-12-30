/**
 * Yahoo chart payload → the ONE series shape the stock chart workspace
 * consumes (v8.8 §06/§10). Pure; the route and the tests share it.
 *
 * Data-integrity rules (C1, C34–C36; v8.8 OHLCV rule):
 *   - a point exists only where the provider disclosed a finite CLOSE
 *     (unchanged from the previous route behaviour);
 *   - open/high/low are attached only when ALL THREE are finite and
 *     coherent with the close (low ≤ open, close ≤ high). A point without
 *     them is a close-only observation and is never drawn as a candle;
 *   - volume is attached only when the provider disclosed a finite value
 *     (never 0 by default);
 *   - quote metadata (previous close, 52-week range, market time, exchange,
 *     currency) comes from the SAME provider snapshot as the series, so the
 *     header, the range position and the chart share one basis.
 */

export interface OhlcPoint {
  /** Bar start, epoch ms. */
  t: number;
  /** Close (the one value every point carries). */
  v: number;
  /** Present only on a candle-capable bar. */
  o?: number;
  h?: number;
  l?: number;
  /** Present only when the provider disclosed it. */
  vol?: number;
}

export interface HistoryMeta {
  previousClose: number | null;
  currency: string | null;
  exchangeName: string | null;
  instrumentType: string | null;
  /** The provider's own observation time for the quote, epoch seconds or null. */
  regularMarketTime: number | null;
  fiftyTwoWeekHigh: number | null;
  fiftyTwoWeekLow: number | null;
  regularMarketDayHigh: number | null;
  regularMarketDayLow: number | null;
  regularMarketVolume: number | null;
  longName: string | null;
}

export type CandleBasis = "ohlc" | "partial" | "close";

export interface ParsedYahooChart {
  points: OhlcPoint[];
  meta: HistoryMeta;
  /** Share of points that carry a coherent open/high/low, 0..1. */
  candleCoverage: number;
  /** "ohlc" when every point is a candle, "partial" when some are, "close" when none. */
  candleBasis: CandleBasis;
}

export const EMPTY_HISTORY_META: HistoryMeta = {
  previousClose: null,
  currency: null,
  exchangeName: null,
  instrumentType: null,
  regularMarketTime: null,
  fiftyTwoWeekHigh: null,
  fiftyTwoWeekLow: null,
  regularMarketDayHigh: null,
  regularMarketDayLow: null,
  regularMarketVolume: null,
  longName: null,
};

function num(x: unknown): number | null {
  return typeof x === "number" && Number.isFinite(x) ? x : null;
}

function str(x: unknown): string | null {
  return typeof x === "string" && x.trim() ? x.trim() : null;
}

function positive(x: unknown): number | null {
  const n = num(x);
  return n !== null && n > 0 ? n : null;
}

export function parseYahooChart(json: unknown): ParsedYahooChart {
  const result = (json as { chart?: { result?: Array<Record<string, unknown>> } })?.chart?.result?.[0];
  const ts: unknown = result?.timestamp;
  const quote = (result?.indicators as { quote?: Array<Record<string, unknown>> })?.quote?.[0];
  const closes = Array.isArray(quote?.close) ? (quote.close as unknown[]) : [];
  const opens = Array.isArray(quote?.open) ? (quote.open as unknown[]) : [];
  const highs = Array.isArray(quote?.high) ? (quote.high as unknown[]) : [];
  const lows = Array.isArray(quote?.low) ? (quote.low as unknown[]) : [];
  const vols = Array.isArray(quote?.volume) ? (quote.volume as unknown[]) : [];
  const times = Array.isArray(ts) ? (ts as unknown[]) : [];

  const points: OhlcPoint[] = [];
  let candles = 0;
  const n = Math.min(times.length, closes.length);
  for (let i = 0; i < n; i++) {
    const close = num(closes[i]);
    const t = num(times[i]);
    if (close === null || t === null) continue;
    const p: OhlcPoint = { t: t * 1000, v: close };
    const o = num(opens[i]);
    const h = num(highs[i]);
    const l = num(lows[i]);
    if (o !== null && h !== null && l !== null && l <= o && l <= close && h >= o && h >= close) {
      p.o = o;
      p.h = h;
      p.l = l;
      candles += 1;
    }
    const vol = num(vols[i]);
    if (vol !== null && vol >= 0) p.vol = vol;
    points.push(p);
  }

  const m = (result?.meta ?? {}) as Record<string, unknown>;
  const meta: HistoryMeta = {
    previousClose: positive(m.previousClose) ?? positive(m.chartPreviousClose),
    currency: str(m.currency),
    exchangeName: str(m.fullExchangeName) ?? str(m.exchangeName),
    instrumentType: str(m.instrumentType),
    regularMarketTime: num(m.regularMarketTime),
    fiftyTwoWeekHigh: positive(m.fiftyTwoWeekHigh),
    fiftyTwoWeekLow: positive(m.fiftyTwoWeekLow),
    regularMarketDayHigh: positive(m.regularMarketDayHigh),
    regularMarketDayLow: positive(m.regularMarketDayLow),
    regularMarketVolume: num(m.regularMarketVolume),
    longName: str(m.longName) ?? str(m.shortName),
  };

  const candleCoverage = points.length === 0 ? 0 : candles / points.length;
  const candleBasis: CandleBasis = candleCoverage === 1 ? "ohlc" : candleCoverage > 0 ? "partial" : "close";
  return { points, meta, candleCoverage, candleBasis };
}

/** True when a point can be drawn as a candle (all four values present). */
export function isCandle(p: OhlcPoint): boolean {
  return p.o !== undefined && p.h !== undefined && p.l !== undefined;
}

/**
 * 52-week range position = (LTP − 52W low) / (52W high − 52W low) × 100
 * (v8.8 §07). The raw value is retained even when it lies outside 0–100;
 * callers clamp only for the pin's position and must explain the discrepancy.
 */
export function rangePositionPct(ltp: number | null, low: number | null, high: number | null): number | null {
  if (ltp === null || low === null || high === null || high <= low) return null;
  return ((ltp - low) / (high - low)) * 100;
}
