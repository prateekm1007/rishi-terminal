// lib/stockDetail/client/chartSnapshot.ts — v88 Stock Detail workspace (PURE, client-safe).
//
// ONE series snapshot feeds every pane, the HUD and the rail (spec §06 OHLCV
// RULE: "warm-up bars must be excluded from the visible chart … All chart HUD,
// technical rail, evidence values and active timeframe must update from the same
// series snapshot").
//
// This module SLICES the bundle's own aligned series from the first visible bar
// (`price_series.warm_up`): it never recomputes an indicator, so a pane's last
// value is bit-identical to `technicals.last_valid_value` and to the rail. The
// only value computed here is the period VWAP (not carried by the bundle).
// `import type` only — the server-only bundle module is never reached at runtime.

import type { StockDetailBundle } from "@/lib/stockDetail/bundle";
import type { WorkspaceSnapshot } from "./workspaceStore";
import { periodVwap } from "./technicalPulse";

export interface ChartBar {
  /** The bar's open time, epoch ms (ascending). */
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

type Series = (number | null)[];

export interface ChartHud {
  timeframe: string;
  symbol: string;
  interval: StockDetailBundle["price_series"]["interval"];
  cadence: StockDetailBundle["price_series"]["cadence"];
  barsShown: number;
  /** The leading bars excluded from the chart (indicator warm-up inputs). */
  warmUpBars: number;
  lastClose: number | null;
  /** The last VISIBLE close against the one before it — both from this snapshot. */
  lastChangeAbs: number | null;
  lastChangePct: number | null;
  lastBarVolume: number | null;
  /** Mean volume of the last 20 bars of THIS series (null with fewer than 20). */
  avgVolume20: number | null;
  periodHigh: number | null;
  periodLow: number | null;
  /** The upstream observation time — never the fetch time. */
  observedAtMs: number | null;
  status: StockDetailBundle["price_series"]["status"];
  adjustmentNote: string;
  warmUpNote: string;
  warmUpLimitations: string[];
  /** Rail values: the bundle's own last points (identical to the pane's last points). */
  rsi14: number | null;
  adx14: number | null;
  macdLine: number | null;
  macdSignal: number | null;
  macdHistogram: number | null;
  sma20: number | null;
  bollingerUpper: number | null;
  bollingerLower: number | null;
  vwap: number | null;
  plusDi14: number | null;
  minusDi14: number | null;
  computable: Record<string, boolean>;
}

export interface ChartSnapshot {
  timeframe: string;
  symbol: string;
  /** VISIBLE bars only — every array below is aligned to this one, same length. */
  bars: ChartBar[];
  sma20: Series;
  bollinger: { upper: Series; middle: Series; lower: Series };
  vwap: Series;
  volume: number[];
  rsi14: Series;
  macd: { macd: Series; signal: Series; histogram: Series };
  hud: ChartHud;
}

/** Mean of the LAST 20 values; null with fewer than 20 (never a subset average — C36). */
export function averageVolume(volumes: readonly number[]): number | null {
  const n = volumes.length;
  if (n < 20) return null;
  const last = volumes.slice(n - 20);
  let sum = 0;
  for (const v of last) {
    if (!Number.isFinite(v)) return null;
    sum += v;
  }
  return sum / 20;
}

const finite = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);
const lastOf = (s: readonly (number | null)[]): number | null => {
  const v = s.length > 0 ? s[s.length - 1] : undefined;
  return finite(v) ? v : null;
};
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Build the one snapshot. Null unless the store holds a READY bundle for the key. */
export function buildChartSnapshot(snapshot: WorkspaceSnapshot | null): ChartSnapshot | null {
  if (!snapshot || snapshot.phase !== "ready" || !snapshot.bundle) return null;
  const bundle: StockDetailBundle = snapshot.bundle;
  const series = bundle.price_series;
  const tech = bundle.technicals;
  const n = series.close.length;
  const warmUp = Math.max(0, Math.min(n, num(series.warm_up) ?? 0));

  // The kept VISIBLE bars: from the first NON-warm-up bar to the end (the
  // leading `warm_up` bars are warm-up and are excluded), whole rows only
  // (a row with any missing field is skipped as a whole, never column-wise).
  const kept: number[] = [];
  const bars: ChartBar[] = [];
  for (let i = warmUp; i < n; i += 1) {
    const o = series.open[i];
    const h = series.high[i];
    const l = series.low[i];
    const c = series.close[i];
    const v = series.volume[i];
    const t = series.timestamps[i];
    if (!finite(o) || !finite(h) || !finite(l) || !finite(c) || !finite(v) || !finite(t)) continue;
    kept.push(i);
    bars.push({ time: t, open: o, high: h, low: l, close: c, volume: v });
  }
  /** Align a bundle series to the kept bars (same element, not recomputed). */
  const align = (s: readonly (number | null)[]): Series => kept.map((i) => (finite(s[i]) ? (s[i] as number) : null));

  const sma20 = align(tech.series.sma20);
  const boll = { upper: align(tech.series.bollinger.upper), middle: align(tech.series.bollinger.middle), lower: align(tech.series.bollinger.lower) };
  const rsi14 = align(tech.series.rsi14);
  const macd = { macd: align(tech.series.macd.macd), signal: align(tech.series.macd.signal), histogram: align(tech.series.macd.histogram) };
  const typical = bars.map((b) => (b.high + b.low + b.close) / 3);
  const vwap = periodVwap(typical, bars.map((b) => b.volume));

  const lv = tech.last_valid_value ?? {};
  const closes = bars.map((b) => b.close);
  const lastClose = lastOf(closes);
  const prevClose = closes.length > 1 ? closes[closes.length - 2] : null;
  const abs = lastClose !== null && prevClose !== null ? lastClose - prevClose : null;
  const highs = bars.map((b) => b.high);
  const lows = bars.map((b) => b.low);
  const volumes = bars.map((b) => b.volume);

  return {
    timeframe: tech.timeframe,
    symbol: bundle.symbol,
    bars,
    sma20,
    bollinger: boll,
    vwap,
    volume: volumes,
    rsi14,
    macd,
    hud: {
      timeframe: tech.timeframe,
      symbol: bundle.symbol,
      interval: series.interval,
      cadence: series.cadence,
      barsShown: bars.length,
      warmUpBars: warmUp,
      lastClose,
      lastChangeAbs: abs,
      lastChangePct: abs !== null && prevClose !== null && prevClose !== 0 ? (abs / prevClose) * 100 : null,
      lastBarVolume: lastOf(volumes),
      avgVolume20: averageVolume(volumes),
      periodHigh: highs.length > 0 ? Math.max(...highs) : null,
      periodLow: lows.length > 0 ? Math.min(...lows) : null,
      observedAtMs: num(series.observed_at),
      status: series.status,
      adjustmentNote: series.adjustment_note ?? "",
      warmUpNote: tech.warm_up_policy?.note ?? "",
      warmUpLimitations: tech.warm_up_policy?.limitations ?? [],
      rsi14: num(lv.rsi14),
      adx14: num(lv.adx14),
      macdLine: num(lv.macd),
      macdSignal: num(lv.macd_signal),
      macdHistogram: num(lv.macd_histogram),
      sma20: num(lv.sma20),
      bollingerUpper: num(lv.bollinger_upper),
      bollingerLower: num(lv.bollinger_lower),
      vwap: lastOf(vwap),
      plusDi14: num(lv.plus_di14),
      minusDi14: num(lv.minus_di14),
      computable: { ...(tech.warm_up_policy?.computable ?? {}) },
    },
  };
}
