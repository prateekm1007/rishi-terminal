/**
 * Per-bar technical series for the stock chart workspace (v8.8 §06).
 *
 * One source of truth: the chart overlays, the bar HUD and the right rail
 * all read THESE arrays, so every visible technical value derives from the
 * active timeframe's series. The formulas are the ones lib/technical.ts
 * already uses for the scalar indicators (Wilder RSI(14), MACD(12,26,9),
 * Bollinger(20,2) population variance, Wilder ADX(14)); the series versions
 * share its emaSeries and are pinned to agree with the scalar functions on
 * the last bar (test/v88.timeframeIndicators.test.ts).
 *
 * Warm-up bars are null, never pinned or overwritten; a value that cannot be
 * computed from the series is null, never 0.
 */
import { computeADX, computeBollinger, computeMACD, computeRSI, emaSeries } from '@/lib/technical';
import type { OhlcPoint } from '@/lib/history/yahooSeries';

export type Indicators = 'rsi' | 'macd' | 'bollinger' | 'adx' | 'vwap' | 'sma';

export interface TimeframeIndicatorSet {
  /** SMA(20) of close; null until 20 bars. */
  sma20: Array<number | null>;
  bollingerUpper: Array<number | null>;
  bollingerMiddle: Array<number | null>;
  bollingerLower: Array<number | null>;
  rsi14: Array<number | null>;
  macd: Array<number | null>;
  macdSignal: Array<number | null>;
  macdHistogram: Array<number | null>;
  /** Wilder ADX(14); needs high/low — null on close-only bars. */
  adx14: Array<number | null>;
  /** Volume-weighted average price anchored at the first visible bar; null until a disclosed volume. */
  vwap: Array<number | null>;
}

export function smaSeries(values: number[], period: number): Array<number | null> {
  let sum = 0;
  return values.map((v, i) => {
    sum += v;
    if (i >= period) sum -= values[i - period];
    return i >= period - 1 ? sum / period : null;
  });
}

export function bollingerSeries(values: number[], period = 20, mult = 2) {
  const middle = smaSeries(values, period);
  const upper: Array<number | null> = [];
  const lower: Array<number | null> = [];
  for (let i = 0; i < values.length; i++) {
    const m = middle[i];
    if (m === null) {
      upper.push(null);
      lower.push(null);
      continue;
    }
    let acc = 0;
    for (let j = i - period + 1; j <= i; j++) acc += (values[j] - m) ** 2;
    const std = Math.sqrt(acc / period);
    upper.push(m + mult * std);
    lower.push(m - mult * std);
  }
  return { middle, upper, lower };
}

/** Wilder RSI as a series; identical recurrence to computeRSI. */
export function rsiSeries(closes: number[], period = 14): Array<number | null> {
  const out: Array<number | null> = new Array(closes.length).fill(null);
  if (closes.length < period + 1) return out;
  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) avgGain += diff;
    else avgLoss -= diff;
  }
  avgGain /= period;
  avgLoss /= period;
  const value = () => {
    if (avgLoss === 0) return 100;
    const rs = avgGain / avgLoss;
    return 100 - 100 / (1 + rs);
  };
  out[period] = value();
  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    avgGain = (avgGain * (period - 1) + (diff >= 0 ? diff : 0)) / period;
    avgLoss = (avgLoss * (period - 1) + (diff < 0 ? -diff : 0)) / period;
    out[i] = value();
  }
  return out;
}

/** MACD(12,26,9) as series; the signal is the 9-EMA over the full MACD line, as in computeMACD. */
export function macdSeries(closes: number[]) {
  const macd: Array<number | null> = new Array(closes.length).fill(null);
  const signal: Array<number | null> = new Array(closes.length).fill(null);
  const histogram: Array<number | null> = new Array(closes.length).fill(null);
  if (closes.length < 35) return { macd, signal, histogram };
  const ema12 = emaSeries(closes, 12);
  const ema26 = emaSeries(closes, 26);
  const line: Array<{ i: number; v: number }> = [];
  for (let i = 25; i < closes.length; i++) {
    const v = ema12[i - 11] - ema26[i - 25];
    macd[i] = v;
    line.push({ i, v });
  }
  const signalEma = emaSeries(
    line.map((x) => x.v),
    9,
  );
  line.forEach((x, k) => {
    if (k >= 8) {
      signal[x.i] = signalEma[k - 8];
      histogram[x.i] = x.v - signalEma[k - 8];
    }
  });
  return { macd, signal, histogram };
}

/** Wilder ADX(14) as series; needs candle-capable bars (high/low). */
export function adxSeries(bars: OhlcPoint[], period = 14): Array<number | null> {
  const out: Array<number | null> = new Array(bars.length).fill(null);
  const usable = bars.every((b) => b.h !== undefined && b.l !== undefined);
  if (!usable || bars.length < 2 * period + 1) return out;
  const highs = bars.map((b) => b.h as number);
  const lows = bars.map((b) => b.l as number);
  const closes = bars.map((b) => b.v);
  const tr: number[] = [];
  const pdm: number[] = [];
  const mdm: number[] = [];
  for (let i = 1; i < closes.length; i++) {
    tr.push(Math.max(highs[i] - lows[i], Math.abs(highs[i] - closes[i - 1]), Math.abs(lows[i] - closes[i - 1])));
    const up = highs[i] - highs[i - 1];
    const down = lows[i - 1] - lows[i];
    pdm.push(up > down && up > 0 ? up : 0);
    mdm.push(down > up && down > 0 ? down : 0);
  }
  let atr = 0;
  let apdm = 0;
  let amdm = 0;
  for (let i = 0; i < period; i++) {
    atr += tr[i];
    apdm += pdm[i];
    amdm += mdm[i];
  }
  const dxSeries: Array<{ i: number; v: number }> = [];
  for (let i = period; i < tr.length; i++) {
    atr = atr - atr / period + tr[i];
    apdm = apdm - apdm / period + pdm[i];
    amdm = amdm - amdm / period + mdm[i];
    const plusDI = atr === 0 ? 0 : (apdm / atr) * 100;
    const minusDI = atr === 0 ? 0 : (amdm / atr) * 100;
    const sum = plusDI + minusDI;
    dxSeries.push({ i: i + 1, v: sum === 0 ? 0 : (Math.abs(plusDI - minusDI) / sum) * 100 });
  }
  if (dxSeries.length < period) return out;
  let adx = dxSeries.slice(0, period).reduce((a, b) => a + b.v, 0) / period;
  out[dxSeries[period - 1].i] = adx;
  for (let k = period; k < dxSeries.length; k++) {
    adx = (adx * (period - 1) + dxSeries[k].v) / period;
    out[dxSeries[k].i] = adx;
  }
  return out;
}

/** Period VWAP anchored at the first visible bar: Σ(tp × volume) / Σ(volume), tp = (h + l + c) / 3. */
export function vwapSeries(bars: OhlcPoint[]): Array<number | null> {
  const out: Array<number | null> = new Array(bars.length).fill(null);
  let pv = 0;
  let vol = 0;
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    if (b.vol !== undefined && b.h !== undefined && b.l !== undefined) {
      const tp = (b.h + b.l + b.v) / 3;
      pv += tp * b.vol;
      vol += b.vol;
      out[i] = vol > 0 ? pv / vol : null;
    }
  }
  return out;
}

export function computeTimeframeIndicators(bars: OhlcPoint[]): TimeframeIndicatorSet {
  const closes = bars.map((b) => b.v);
  const bb = bollingerSeries(closes, 20, 2);
  const macd = macdSeries(closes);
  return {
    sma20: smaSeries(closes, 20),
    bollingerUpper: bb.upper,
    bollingerMiddle: bb.middle,
    bollingerLower: bb.lower,
    rsi14: rsiSeries(closes, 14),
    macd: macd.macd,
    macdSignal: macd.signal,
    macdHistogram: macd.histogram,
    adx14: adxSeries(bars, 14),
    vwap: vwapSeries(bars),
  };
}

/** The last non-null value of a series, or null. */
export function lastValue(series: Array<number | null>): number | null {
  for (let i = series.length - 1; i >= 0; i--) if (series[i] !== null) return series[i];
  return null;
}

/** Independent reference points for the parity tests (the scalar functions). */
export const reference = { computeRSI, computeMACD, computeBollinger, computeADX };
