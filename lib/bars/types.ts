// lib/bars/types.ts — P3-BARS-REPLAY: the /api/v1/bars wire contract.
//
// A bar is one STRICTLY CLOSED interval: `ts` is the interval's open time
// (epoch ms — the OBSERVATION time, never a fetch or serve time), `label`
// its IST clock label. An in-progress interval is never a bar here; the
// rollup (lib/bars/rollup.ts) drops it before anything is served.
export type BarsAsset = "stocks" | "crypto" | "forex" | "commodities" | "bonds";
export const BARS_ASSETS = ["stocks", "crypto", "forex", "commodities", "bonds"] as const;

export type BarsTimeframe = "10m" | "15m" | "30m" | "1H" | "4H";
export const BARS_TIMEFRAMES = ["10m", "15m", "30m", "1H", "4H"] as const;

/** Yahoo transports are DELAYED data (docs/DATA_PROVIDER_MATRIX.md) —
 *  this route has no realtime transport, so it never answers "live". */
export type BarsSource = "live" | "delayed" | "unavailable";

export interface BarEvent {
  tag: string;
  kind: string;
  story: string;
}

export interface Bar {
  ts: number;
  label: string;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
  event?: BarEvent;
}

export interface BarsResponse {
  symbol: string;
  tf: BarsTimeframe;
  source: BarsSource;
  sourceLabel: string;
  bars: Bar[];
}

/** The upstream base interval. Yahoo's chart API has no 10m interval; every
 *  served timeframe is ROLLED from these 5m bars. */
export const BASE_BAR_MINUTES = 5;
export const BASE_BAR_MS = BASE_BAR_MINUTES * 60_000;

export const TF_MINUTES: Record<BarsTimeframe, number> = {
  "10m": 10, "15m": 15, "30m": 30, "1H": 60, "4H": 240,
};
export function tfMs(tf: BarsTimeframe): number {
  return TF_MINUTES[tf] * 60_000;
}
/** Bars in one hour at a timeframe (the "−1H" control's step); at least one bar. */
export function barsInHour(tf: BarsTimeframe): number {
  return Math.max(1, Math.floor(60 / TF_MINUTES[tf]));
}
/** Honest label: the transport, the delay, and the roll — the timeframe rides verbatim. */
export function yahooSourceLabel(tf: BarsTimeframe): string {
  return `Yahoo Finance · delayed · 5m bars rolled to ${tf}`;
}
export const NO_INTRADAY_LABEL =
  "no mapped intraday instrument — intraday bars are not observed for this symbol";
export const UPSTREAM_UNAVAILABLE_LABEL =
  "Yahoo Finance · unavailable — intraday bars not observed";
