// lib/stockDetail/client/technicalPulse.ts — v88 Stock Detail workspace (PURE, client-safe).
//
// The right rail's words and the chart's period VWAP. Everything here reads the
// bundle's OWN series (computed server-side in the same snapshot the chart
// shows) — nothing is re-derived from prices except the VWAP, which the bundle
// does not carry and which is defined by spec §06 from the SAME visible bars.
//
// Thresholds (standard Wilder readings, stated in the UI next to the word):
//   RSI(14): above 70 = Overbought, below 30 = Oversold, otherwise Neutral.
//   ADX(14): 25 or above = Strong trend, otherwise Weak trend — ADX measures
//   trend STRENGTH, never direction (spec §06 "explain thresholds in UI").
//
// Loaded by the lazy blocks only (the rail, the chart, the Evidence drawer) —
// never by the page's first load.

import type { StockDetailBundle } from "@/lib/stockDetail/bundle";

export const RSI_OVERBOUGHT = 70;
export const RSI_OVERSOLD = 30;
export const ADX_STRONG = 25;

export type RsiWording = "Overbought" | "Oversold" | "Neutral";
export type AdxWording = "Strong trend" | "Weak trend";

const finite = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);

export function rsiWording(rsi: number | null | undefined): RsiWording | null {
  if (!finite(rsi)) return null;
  if (rsi > RSI_OVERBOUGHT) return "Overbought";
  if (rsi < RSI_OVERSOLD) return "Oversold";
  return "Neutral";
}

export function adxWording(adx: number | null | undefined): AdxWording | null {
  if (!finite(adx)) return null;
  return adx >= ADX_STRONG ? "Strong trend" : "Weak trend";
}

/**
 * Period VWAP = Σ(typical price × volume) / Σ(volume), anchored at the FIRST
 * VISIBLE bar (spec §06: session reset on 1D — whose window is the current
 * session — and an explicit first-visible-bar anchor on every higher interval).
 * `typical[i] = (high + low + close) / 3` is passed in by the caller from the
 * same bars. A zero-volume prefix yields null (nothing has traded yet); a
 * zero-volume bar later keeps the running value (Σ does not change).
 */
export function periodVwap(typical: readonly number[], volume: readonly number[]): (number | null)[] {
  const n = Math.min(typical.length, volume.length);
  const out: (number | null)[] = new Array<number | null>(Math.max(typical.length, volume.length)).fill(null);
  let pv = 0;
  let vv = 0;
  for (let i = 0; i < n; i += 1) {
    const tp = typical[i];
    const v = volume[i];
    if (!Number.isFinite(tp) || !Number.isFinite(v)) continue;
    pv += tp * v;
    vv += v;
    out[i] = vv > 0 ? pv / vv : null;
  }
  return out;
}

/**
 * The bundle's period VWAP as ONE number: periodVwap over the VISIBLE bars of
 * the bundle's own series (warm-up excluded), last value. The rail shows it and
 * the Evidence drawer vouches for it — the same function, so they can never
 * disagree. No series, no visible bar, or nothing traded yet → null.
 */
export function bundleVwap(series: StockDetailBundle["price_series"] | null | undefined): number | null {
  if (!series || series.close.length === 0) return null;
  const from = Math.max(0, Math.min(series.close.length, finite(series.warm_up) ? series.warm_up : 0));
  const typical: number[] = [];
  const volume: number[] = [];
  for (let i = from; i < series.close.length; i += 1) {
    const h = series.high[i];
    const l = series.low[i];
    const c = series.close[i];
    const v = series.volume[i];
    if (!finite(h) || !finite(l) || !finite(c) || !finite(v)) continue;
    typical.push((h + l + c) / 3);
    volume.push(v);
  }
  const out = periodVwap(typical, volume);
  return out.length > 0 ? (out[out.length - 1] ?? null) : null;
}
