// lib/technical.ts
// Real technical indicators computed from OHLCV data.
//
// F004 (consultant audit P1-1, 2026-12-22): the three headline defects
// this rewrite removes —
//   - MACD signal was a SIMPLE average of the last 9 MACD values (on the
//     consultant's series: −0.047 vs +0.014 standard, opposite sign);
//     now it is a 9-period EMA seeded over the FULL MACD series.
//   - "ADX" was a single unsmoothed DX; now it is Wilder's ADX (smoothed
//     +DI/−DI, DX series, 14-period Wilder average of DX).
//   - RSI skipped Wilder smoothing; now it is Wilder-smoothed.
//   - Short histories returned fabricated defaults (RSI 50, ADX 20,
//     MACD 0, Bollinger ±5% of price); every not-honestly-computable
//     field is now null (rule 16) and consumers render "—".

export interface TechnicalIndicators {
  rsi: number | null;
  macd: number | null;
  macdSignal: number | null;
  macdHistogram: number | null;
  bollingerUpper: number | null;
  bollingerMiddle: number | null;
  bollingerLower: number | null;
  adx: number | null;
  priceChange1d: number | null;
  priceChange5d: number | null;
  volumeSMA: number | null;
  lastPrice: number | null;
}

/** EMA over a series, returned as the full series of EMA values
 *  (seed: SMA of the first `period` points). */
function emaSeries(data: number[], period: number): number[] {
  if (data.length < period) return [];
  const k = 2 / (period + 1);
  const out: number[] = [];
  let e = data.slice(0, period).reduce((a, b) => a + b, 0) / period;
  out.push(e);
  for (let i = period; i < data.length; i++) {
    e = data[i] * k + e * (1 - k);
    out.push(e);
  }
  return out;
}

/** Wilder RSI (default 14). Requires period+1 points; null otherwise. */
export function computeRSI(closes: number[], period = 14): number | null {
  if (closes.length < period + 1) return null;
  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) avgGain += diff; else avgLoss -= diff;
  }
  avgGain /= period;
  avgLoss /= period;
  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    avgGain = (avgGain * (period - 1) + (diff >= 0 ? diff : 0)) / period;
    avgLoss = (avgLoss * (period - 1) + (diff < 0 ? -diff : 0)) / period;
  }
  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

/** MACD (12,26,9) — signal is a 9-EMA over the full MACD series. */
export function computeMACD(closes: number[]): { macd: number | null; signal: number | null; histogram: number | null } {
  if (closes.length < 35) return { macd: null, signal: null, histogram: null };
  const ema12 = emaSeries(closes, 12);
  const ema26 = emaSeries(closes, 26);
  // emaSeries indexes values from data index period-1 onward; the value
  // at data index i is out[i - (period - 1)].
  const at12 = (i: number) => ema12[i - 11];
  const at26 = (i: number) => ema26[i - 25];
  // MACD is defined from index 25 (when EMA26 exists) onward.
  const macdLine: number[] = [];
  for (let i = 25; i < closes.length; i++) {
    macdLine.push(at12(i) - at26(i));
  }
  if (macdLine.length < 9) return { macd: null, signal: null, histogram: null };
  const signalLine = emaSeries(macdLine, 9);
  const macd = macdLine[macdLine.length - 1];
  const signal = signalLine[signalLine.length - 1];
  return { macd, signal, histogram: macd - signal };
}

/** Bollinger Bands (20, 2). Requires 20 points; null otherwise. */
export function computeBollinger(closes: number[]): { upper: number | null; middle: number | null; lower: number | null } {
  if (closes.length < 20) return { upper: null, middle: null, lower: null };
  const period = 20;
  const slice = closes.slice(-period);
  const mean = slice.reduce((a, b) => a + b, 0) / period;
  const variance = slice.map((v) => (v - mean) ** 2).reduce((a, b) => a + b, 0) / period;
  const std = Math.sqrt(variance);
  return { upper: mean + 2 * std, middle: mean, lower: mean - 2 * std };
}

/** Wilder ADX (14): smoothed +DI/−DI, DX series, 14-period Wilder
 *  average of DX. Requires 2*period+1 points; null otherwise.
 *  Exported for lib/stockDetail (series/last-element parity, v88). */
export function computeADX(highs: number[], lows: number[], closes: number[], period = 14): number | null {
  const minPoints = 2 * period + 1;
  if (closes.length < minPoints || highs.length !== closes.length || lows.length !== closes.length) {
    return null;
  }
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
  let atr = 0, apdm = 0, amdm = 0;
  for (let i = 0; i < period; i++) { atr += tr[i]; apdm += pdm[i]; amdm += mdm[i]; }
  const dxSeries: number[] = [];
  for (let i = period; i < tr.length; i++) {
    atr = atr - atr / period + tr[i];
    apdm = apdm - apdm / period + pdm[i];
    amdm = amdm - amdm / period + mdm[i];
    const plusDI = atr === 0 ? 0 : (apdm / atr) * 100;
    const minusDI = atr === 0 ? 0 : (amdm / atr) * 100;
    const sum = plusDI + minusDI;
    dxSeries.push(sum === 0 ? 0 : (Math.abs(plusDI - minusDI) / sum) * 100);
  }
  if (dxSeries.length < period) return null;
  let adx = dxSeries.slice(0, period).reduce((a, b) => a + b, 0) / period;
  for (let i = period; i < dxSeries.length; i++) {
    adx = (adx * (period - 1) + dxSeries[i]) / period;
  }
  return adx;
}

export function computeIndicators(
  closes: number[],
  highs: number[],
  lows: number[],
  volumes: number[]
): TechnicalIndicators {
  const lastPrice = closes.length > 0 ? closes[closes.length - 1] : null;
  const priceChange1d =
    closes.length >= 2 && closes[closes.length - 2] !== 0
      ? ((closes[closes.length - 1] - closes[closes.length - 2]) / closes[closes.length - 2]) * 100
      : null;
  const priceChange5d =
    closes.length >= 6 && closes[closes.length - 6] !== 0
      ? ((closes[closes.length - 1] - closes[closes.length - 6]) / closes[closes.length - 6]) * 100
      : null;
  const volumeSMA =
    volumes.length >= 20
      ? volumes.slice(-20).reduce((a, b) => a + b, 0) / 20
      : null;

  const rsi = computeRSI(closes);
  const { macd, signal, histogram } = computeMACD(closes);
  const bollinger = computeBollinger(closes);
  const adx = computeADX(highs, lows, closes);

  const round = (v: number | null, dp: number): number | null =>
    v === null ? null : Number(v.toFixed(dp));

  return {
    rsi: round(rsi, 1),
    macd: round(macd, 4),
    macdSignal: round(signal, 4),
    macdHistogram: round(histogram, 4),
    bollingerUpper: round(bollinger.upper, 2),
    bollingerMiddle: round(bollinger.middle, 2),
    bollingerLower: round(bollinger.lower, 2),
    adx: round(adx, 1),
    priceChange1d: round(priceChange1d, 2),
    priceChange5d: round(priceChange5d, 2),
    volumeSMA: round(volumeSMA, 0),
    lastPrice,
  };
}
