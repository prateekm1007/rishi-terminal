// lib/stockDetail/indicatorSeries.ts — v88 stock-detail contract.
//
// PURE, deterministic indicator SERIES for the stock chart/rail. Every
// function returns arrays aligned with its input (same length) and leaves
// `null` during warm-up: a value that cannot be honestly computed from the
// available bars is null, never a fabricated default (C1, C4).
//
// Scalar parity (C19): the LAST element of rsiSeries / macdSeries /
// adxSeries / bollingerSeries equals the scalar function in lib/technical.ts
// EXACTLY — the rail badge and the chart's last point can never disagree.
// That exactness is structural: each series below performs the same
// floating-point operations, in the same order, as its scalar twin. Any
// change to an operation order here or there must keep
// test/v88StockDetail_indicatorSeries.test.ts green.
//
// Conventions pinned by the scalars (not redefined here):
//   - RSI: Wilder-smoothed average gain/loss, seeded with the plain mean of
//     the first `period` changes; avgLoss === 0 → 100 (the scalar's cutoff —
//     a perfectly flat series therefore also reads 100, as computeRSI does).
//   - MACD: EMA(12) − EMA(26), both seeded with the SMA of their first
//     points; signal = EMA(9) over the FULL macd line. The scalar refuses
//     fewer than slow + signal (= 35) closes, so does the series.
//   - ADX: Wilder's — +DM/−DM/TR, Wilder smoothing seeded with the plain sum
//     of the first `period` values; DI readable from bar period + 1; ADX
//     (mean of the first `period` DX, then Wilder-smoothed) from bar
//     2·period, i.e. 2·period + 1 bars minimum.

export type Series = (number | null)[];

/** The chart timeframes the stock-detail contract accepts, in display order. */
export const TIMEFRAMES = ["1D", "1W", "1M", "3M", "6M", "1Y", "3Y", "5Y", "MAX"] as const;
export type Timeframe = (typeof TIMEFRAMES)[number];

const allFinite = (xs: readonly number[]): boolean => xs.every((v) => Number.isFinite(v));
const nulls = (n: number): Series => new Array<number | null>(n).fill(null);

/**
 * Simple moving average: arithmetic mean of the window of the last
 * `period` values ending at each index. null until `period` values exist.
 * A window containing a non-finite value is null (never NaN).
 */
export function smaSeries(values: readonly number[], period = 20): Series {
  const n = values.length;
  const out: Series = nulls(n);
  if (!Number.isInteger(period) || period < 1) return out;
  for (let i = period - 1; i < n; i += 1) {
    let sum = 0;
    let ok = true;
    for (let j = i - period + 1; j <= i; j += 1) {
      const v = values[j];
      if (!Number.isFinite(v)) { ok = false; break; }
      sum += v;
    }
    if (ok) out[i] = sum / period;
  }
  return out;
}

/**
 * Bollinger bands over the last `period` closes.
 *
 * CONVENTION: `stddev` is the POPULATION standard deviation (divide by
 * `period`, not `period − 1`) — the same convention as computeBollinger in
 * lib/technical.ts, so the chart band and the scalar agree exactly.
 * `middle` is the SMA (equal to smaSeries(values, period) element for
 * element). null until `period` values exist or when a window holds a
 * non-finite value.
 */
export function bollingerSeries(
  values: readonly number[],
  period = 20,
  k = 2,
): { upper: Series; middle: Series; lower: Series } {
  const n = values.length;
  const middle: Series = nulls(n);
  const upper: Series = nulls(n);
  const lower: Series = nulls(n);
  if (!Number.isInteger(period) || period < 1 || !Number.isFinite(k)) return { upper, middle, lower };
  for (let i = period - 1; i < n; i += 1) {
    const slice = values.slice(i - period + 1, i + 1);
    if (!allFinite(slice)) continue;
    const mean = slice.reduce((a, b) => a + b, 0) / period;
    const variance = slice.map((v) => (v - mean) ** 2).reduce((a, b) => a + b, 0) / period;
    const std = Math.sqrt(variance);
    middle[i] = mean;
    upper[i] = mean + k * std;
    lower[i] = mean - k * std;
  }
  return { upper, middle, lower };
}

/** Wilder's RSI cut-off: no losses → 100; otherwise 100 − 100/(1 + RS). */
const rsiFrom = (avgGain: number, avgLoss: number): number => {
  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
};

/**
 * Wilder RSI as a series. The first value sits at index `period` (it needs
 * period + 1 closes); a non-finite close anywhere makes the whole series
 * null, because the recursion would carry the poison forward (never NaN).
 */
export function rsiSeries(closes: readonly number[], period = 14): Series {
  const n = closes.length;
  const out: Series = nulls(n);
  if (!Number.isInteger(period) || period < 1 || n < period + 1 || !allFinite(closes)) return out;
  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i <= period; i += 1) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) avgGain += diff; else avgLoss -= diff;
  }
  avgGain /= period;
  avgLoss /= period;
  out[period] = rsiFrom(avgGain, avgLoss);
  for (let i = period + 1; i < n; i += 1) {
    const diff = closes[i] - closes[i - 1];
    avgGain = (avgGain * (period - 1) + (diff >= 0 ? diff : 0)) / period;
    avgLoss = (avgLoss * (period - 1) + (diff < 0 ? -diff : 0)) / period;
    out[i] = rsiFrom(avgGain, avgLoss);
  }
  return out;
}

/**
 * EMA series seeded with the SMA of the first `period` points — the same
 * seed and the same recursion (x·k + e·(1−k)) as the scalar's emaSeries,
 * so the values are bit-identical. null before index period − 1.
 */
function emaSeries(data: readonly number[], period: number): Series {
  const out: Series = nulls(data.length);
  if (data.length < period) return out;
  const k = 2 / (period + 1);
  let e = data.slice(0, period).reduce((a, b) => a + b, 0) / period;
  out[period - 1] = e;
  for (let i = period; i < data.length; i += 1) {
    e = data[i] * k + e * (1 - k);
    out[i] = e;
  }
  return out;
}

/**
 * MACD as aligned series: macd = EMA(fast) − EMA(slow) (from index
 * slow − 1); signal = EMA(signal) over the FULL macd line (from index
 * slow + signal − 2); histogram = macd − signal. Fewer than
 * slow + signal closes → all null, exactly like computeMACD.
 */
export function macdSeries(
  closes: readonly number[],
  fast = 12,
  slow = 26,
  signal = 9,
): { macd: Series; signal: Series; histogram: Series } {
  const n = closes.length;
  const empty = { macd: nulls(n), signal: nulls(n), histogram: nulls(n) };
  if (
    !Number.isInteger(fast) || !Number.isInteger(slow) || !Number.isInteger(signal) ||
    fast < 1 || slow < fast || signal < 1 || n < slow + signal || !allFinite(closes)
  ) {
    return empty;
  }
  const emaFast = emaSeries(closes, fast);
  const emaSlow = emaSeries(closes, slow);
  const macd: Series = nulls(n);
  const line: number[] = [];
  for (let i = slow - 1; i < n; i += 1) {
    const v = emaFast[i]! - emaSlow[i]!;
    macd[i] = v;
    line.push(v);
  }
  const signalOverLine = emaSeries(line, signal);
  const sig: Series = nulls(n);
  const hist: Series = nulls(n);
  for (let j = 0; j < line.length; j += 1) {
    const s = signalOverLine[j];
    if (s === null) continue;
    const i = slow - 1 + j;
    sig[i] = s;
    hist[i] = line[j]! - s;
  }
  return { macd, signal: sig, histogram: hist };
}

/**
 * Wilder ADX as aligned series: +DI/−DI readable from index period + 1,
 * ADX from index 2·period (it needs 2·period + 1 bars). Fewer bars, a
 * length mismatch or a non-finite input → all null.
 */
export function adxSeries(
  highs: readonly number[],
  lows: readonly number[],
  closes: readonly number[],
  period = 14,
): { adx: Series; plusDi: Series; minusDi: Series } {
  const n = closes.length;
  const empty = { adx: nulls(n), plusDi: nulls(n), minusDi: nulls(n) };
  if (
    !Number.isInteger(period) || period < 1 ||
    highs.length !== n || lows.length !== n ||
    !allFinite(closes) || !allFinite(highs) || !allFinite(lows) ||
    n - 1 < period // true-range/DI needs `period` completed intervals
  ) {
    return empty;
  }
  const tr: number[] = [];
  const pdm: number[] = [];
  const mdm: number[] = [];
  for (let i = 1; i < n; i += 1) {
    tr.push(Math.max(highs[i] - lows[i], Math.abs(highs[i] - closes[i - 1]), Math.abs(lows[i] - closes[i - 1])));
    const up = highs[i] - highs[i - 1];
    const down = lows[i - 1] - lows[i];
    pdm.push(up > down && up > 0 ? up : 0);
    mdm.push(down > up && down > 0 ? down : 0);
  }
  let atr = 0, apdm = 0, amdm = 0;
  for (let i = 0; i < period; i += 1) { atr += tr[i]; apdm += pdm[i]; amdm += mdm[i]; }
  const plusDi: Series = nulls(n);
  const minusDi: Series = nulls(n);
  const dxSeries: number[] = [];
  for (let i = period; i < tr.length; i += 1) {
    atr = atr - atr / period + tr[i];
    apdm = apdm - apdm / period + pdm[i];
    amdm = amdm - amdm / period + mdm[i];
    const plusDI = atr === 0 ? 0 : (apdm / atr) * 100;
    const minusDI = atr === 0 ? 0 : (amdm / atr) * 100;
    const sum = plusDI + minusDI;
    plusDi[i + 1] = plusDI;   // tr index i is bar index i + 1
    minusDi[i + 1] = minusDI;
    dxSeries.push(sum === 0 ? 0 : (Math.abs(plusDI - minusDI) / sum) * 100);
  }
  const adx: Series = nulls(n);
  if (dxSeries.length < period) return { adx, plusDi, minusDi };
  let a = dxSeries.slice(0, period).reduce((a, b) => a + b, 0) / period;
  adx[2 * period] = a;        // dx index period − 1 is bar index period + 1 + (period − 1)
  for (let i = period; i < dxSeries.length; i += 1) {
    a = (a * (period - 1) + dxSeries[i]) / period;
    adx[i + period + 1] = a;  // dx index i is bar index i + period + 1
  }
  return { adx, plusDi, minusDi };
}

/** One complete OHLCV observation (the shape every series is computed from). */
export interface OhlcBar {
  ts: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

/** Columnar OHLCV as it arrives from a provider: one array per field, untrusted values. */
export interface OhlcvColumns {
  ts: readonly unknown[];
  open: readonly unknown[];
  high: readonly unknown[];
  low: readonly unknown[];
  close: readonly unknown[];
  volume: readonly unknown[];
}

const realPrice = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;
const realVolume = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;
const realTs = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;

/**
 * Filter bars WHOLE (C19/C20): a row with any missing, non-finite or
 * non-positive price (open/high/low/close), a missing/negative volume or a
 * missing/invalid timestamp is dropped as a whole bar — never column by
 * column — so every series computed from the kept bars stays aligned with
 * the kept timestamps. Columns are cut to the shortest length.
 * Returns the kept ORIGINAL indexes (into the input columns, e.g. to pick
 * the matching adjclose), the typed bars in the same order, and `rows` —
 * the number of rows considered (so a caller can report how many it dropped).
 */
export function dropIncompleteBars(cols: OhlcvColumns): { keptIndexes: number[]; bars: OhlcBar[]; rows: number } {
  const n = Math.min(cols.ts.length, cols.open.length, cols.high.length, cols.low.length, cols.close.length, cols.volume.length);
  const keptIndexes: number[] = [];
  const bars: OhlcBar[] = [];
  for (let i = 0; i < n; i += 1) {
    const ts = cols.ts[i];
    const open = cols.open[i];
    const high = cols.high[i];
    const low = cols.low[i];
    const close = cols.close[i];
    const volume = cols.volume[i];
    if (
      !realTs(ts) || !realPrice(open) || !realPrice(high) || !realPrice(low) ||
      !realPrice(close) || !realVolume(volume)
    ) {
      continue;
    }
    keptIndexes.push(i);
    bars.push({ ts, open, high, low, close, volume });
  }
  return { keptIndexes, bars, rows: n };
}
