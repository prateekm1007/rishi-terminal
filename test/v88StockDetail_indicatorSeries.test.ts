/**
 * V88 stock-detail contract — indicator SERIES against independent
 * references (C19/C20; fail-first per C5, raw output in the report).
 *
 * Contract pinned here (lib/stockDetail/indicatorSeries.ts):
 *   1. Every series is aligned with its input (same length); null during
 *      warm-up; short history → all null, never a fabricated default.
 *   2. Each named formula matches a reference implementation written
 *      SEPARATELY in this file (different formulation, fixed LCG series).
 *   3. The LAST element of each series equals the scalar function in
 *      lib/technical.ts EXACTLY — the rail and the chart cannot disagree.
 *   4. dropIncompleteBars filters WHOLE rows and returns the kept
 *      indexes so every series stays aligned (never column-wise).
 *   5. Hand-computed tiny cases pin the definitions (not just self-parity).
 */
import { describe, expect, it } from "vitest";
import { computeADX, computeBollinger, computeMACD, computeRSI } from "@/lib/technical";
import {
  TIMEFRAMES,
  adxSeries,
  bollingerSeries,
  dropIncompleteBars,
  macdSeries,
  rsiSeries,
  smaSeries,
} from "@/lib/stockDetail/indicatorSeries";

type Series = (number | null)[];

// ── A fixed, deterministic series (LCG — no Math.random) ──────────────────
/** Classic glibc-style LCG (exact 32-bit arithmetic via Math.imul), uniform in [0, 1). */
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1103515245, s) + 12345) >>> 0;
    return s / 4294967296;
  };
}

const N = 240;
function makeSeries() {
  const u = lcg(20261230);
  const closes: number[] = [];
  const highs: number[] = [];
  const lows: number[] = [];
  for (let i = 0; i < N; i += 1) {
    const c = 100 + 30 * Math.sin(i / 7) + 10 * Math.sin(i / 2.3) + 8 * (u() - 0.5);
    closes.push(c);
    highs.push(c + 0.5 + 3 * u());
    lows.push(c - 0.5 - 3 * u());
  }
  return { closes, highs, lows };
}

const allNull = (s: Series) => s.every((v) => v === null);
const maxAbsDiff = (a: Series, b: Series) => {
  expect(a).toHaveLength(b.length);
  let worst = 0;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i];
    const y = b[i];
    // Null pattern must agree exactly: a warm-up null is part of the contract.
    expect(y === null, `null pattern at ${i}`).toBe(x === null);
    if (x !== null && y !== null) worst = Math.max(worst, Math.abs(x - y));
  }
  return worst;
};

// ── Independent reference implementations (NOT the code under test) ──────

/** SMA via prefix sums (a different arithmetic from the windowed loop). */
function refSma(values: number[], period: number): Series {
  const prefix = [0];
  for (const v of values) prefix.push(prefix[prefix.length - 1]! + v);
  return values.map((_, i) =>
    i >= period - 1 ? (prefix[i + 1]! - prefix[i - period + 1]!) / period : null,
  );
}

/** Population σ via E[x²] − mean² (not the mean-of-squared-deviations form). */
function refBollinger(values: number[], period: number, k: number) {
  const upper: Series = [];
  const middle: Series = [];
  const lower: Series = [];
  for (let i = 0; i < values.length; i += 1) {
    if (i < period - 1) {
      upper.push(null); middle.push(null); lower.push(null);
      continue;
    }
    const w = values.slice(i - period + 1, i + 1);
    const mean = w.reduce((a, b) => a + b, 0) / period;
    const second = w.reduce((a, b) => a + b * b, 0) / period;
    const sd = Math.sqrt(Math.max(0, second - mean * mean));
    upper.push(mean + k * sd);
    middle.push(mean);
    lower.push(mean - k * sd);
  }
  return { upper, middle, lower };
}

/** Wilder RSI written over precomputed gain/loss arrays. */
function refRsi(closes: number[], period: number): Series {
  const out: Series = new Array(closes.length).fill(null);
  const gains: number[] = [0];
  const losses: number[] = [0];
  for (let i = 1; i < closes.length; i += 1) {
    const d = closes[i]! - closes[i - 1]!;
    gains.push(d > 0 ? d : 0);
    losses.push(d < 0 ? -d : 0);
  }
  if (closes.length < period + 1) return out;
  let g = gains.slice(1, period + 1).reduce((a, b) => a + b, 0) / period;
  let l = losses.slice(1, period + 1).reduce((a, b) => a + b, 0) / period;
  out[period] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
  for (let i = period + 1; i < closes.length; i += 1) {
    g = (g * (period - 1) + gains[i]!) / period;
    l = (l * (period - 1) + losses[i]!) / period;
    out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
  }
  return out;
}

/** EMA in the slope form e += k·(x − e) (a different float path from x·k + e·(1−k)). */
function refEmaSeries(data: number[], period: number): Series {
  const out: Series = new Array(data.length).fill(null);
  if (data.length < period) return out;
  const k = 2 / (period + 1);
  let e = data.slice(0, period).reduce((a, b) => a + b, 0) / period;
  out[period - 1] = e;
  for (let i = period; i < data.length; i += 1) {
    e += k * (data[i]! - e);
    out[i] = e;
  }
  return out;
}

function refMacd(closes: number[], fast: number, slow: number, signal: number) {
  const ef = refEmaSeries(closes, fast);
  const es = refEmaSeries(closes, slow);
  const macd: Series = closes.map((_, i) =>
    ef[i] !== null && es[i] !== null ? ef[i]! - es[i]! : null,
  );
  const line = macd.filter((v): v is number => v !== null);
  const sig = refEmaSeries(line, signal);
  const sigAligned: Series = macd.map((v, i) =>
    v === null || i - (slow - 1) >= sig.length || sig[i - (slow - 1)] === null ? null : sig[i - (slow - 1)]!,
  );
  const hist: Series = macd.map((v, i) =>
    v !== null && sigAligned[i] !== null ? v - sigAligned[i]! : null,
  );
  return { macd, signal: sigAligned, histogram: hist };
}

/** Wilder ADX indexed by BAR (not by true-range index), DI arrays emitted per bar. */
function refAdx(highs: number[], lows: number[], closes: number[], period: number) {
  const n = closes.length;
  const adx: Series = new Array(n).fill(null);
  const plusDi: Series = new Array(n).fill(null);
  const minusDi: Series = new Array(n).fill(null);
  if (n < 2 * period + 1) return { adx, plusDi, minusDi };
  const tr: number[] = [NaN];
  const pdm: number[] = [NaN];
  const mdm: number[] = [NaN];
  for (let i = 1; i < n; i += 1) {
    tr.push(Math.max(highs[i]! - lows[i]!, Math.abs(highs[i]! - closes[i - 1]!), Math.abs(lows[i]! - closes[i - 1]!)));
    const up = highs[i]! - highs[i - 1]!;
    const down = lows[i - 1]! - lows[i]!;
    pdm.push(up > down && up > 0 ? up : 0);
    mdm.push(down > up && down > 0 ? down : 0);
  }
  // Wilder cumulative smoothing: r_t = r_{t-1} − r_{t-1}/n + x_t, seeded with
  // the plain sum of the first n values (bars 1..n). DI is readable from bar n+1.
  let atr = 0, apdm = 0, amdm = 0;
  const dx: number[] = [];
  for (let i = 1; i < n; i += 1) {
    if (i <= period) {
      atr += tr[i]!; apdm += pdm[i]!; amdm += mdm[i]!;
    } else {
      atr -= atr / period; atr += tr[i]!;
      apdm -= apdm / period; apdm += pdm[i]!;
      amdm -= amdm / period; amdm += mdm[i]!;
    }
    if (i <= period) continue;
    const p = atr === 0 ? 0 : (apdm / atr) * 100;
    const m = atr === 0 ? 0 : (amdm / atr) * 100;
    plusDi[i] = p;
    minusDi[i] = m;
    dx.push(p + m === 0 ? 0 : (Math.abs(p - m) / (p + m)) * 100);
  }
  // ADX: plain mean of the first n DX, then Wilder's recursion — bar 2n onward.
  const firstBar = period + 1 + (period - 1);
  let a = dx.slice(0, period).reduce((x, y) => x + y, 0) / period;
  adx[firstBar] = a;
  for (let k = period; k < dx.length; k += 1) {
    a = (a * (period - 1) + dx[k]!) / period;
    adx[firstBar + (k - period) + 1] = a;
  }
  return { adx, plusDi, minusDi };
}

describe("V88 indicatorSeries — TIMEFRAMES constant", () => {
  it("is the nine-value ordered contract", () => {
    expect(TIMEFRAMES).toEqual(["1D", "1W", "1M", "3M", "6M", "1Y", "3Y", "5Y", "MAX"]);
  });
});

describe("V88 indicatorSeries — hand-computed tiny cases (definitions, not self-parity)", () => {
  it("SMA of [1..6], period 3 → [null, null, 2, 3, 4, 5]", () => {
    expect(smaSeries([1, 2, 3, 4, 5, 6], 3)).toEqual([null, null, 2, 3, 4, 5]);
  });

  it("Bollinger of [1,2,3,4], period 3, k 2 → population σ = √(2/3); bands 3 ± 1.632993", () => {
    const b = bollingerSeries([1, 2, 3, 4], 3, 2);
    expect(b.middle).toEqual([null, null, 2, 3]);
    expect(b.upper.slice(0, 2)).toEqual([null, null]);
    expect(b.upper[2]).toBeCloseTo(2 + 2 * Math.sqrt(2 / 3), 12);
    expect(b.upper[3]).toBeCloseTo(3 + 2 * Math.sqrt(2 / 3), 12); // 4.6329931616554518
    expect(b.lower[3]).toBeCloseTo(3 - 2 * Math.sqrt(2 / 3), 12); // 1.3670068383445482
  });

  it("RSI [1,2,3,2,1], period 2 → [null, null, 100, 50, 25] (Wilder by hand)", () => {
    expect(rsiSeries([1, 2, 3, 2, 1], 2)).toEqual([null, null, 100, 50, 25]);
  });

  it("MACD on a straight line with (2,3,2): macd 0.5 constant, signal 0.5 from index 3, histogram 0", () => {
    const m = macdSeries([1, 2, 3, 4, 5, 6], 2, 3, 2);
    expect(m.macd.slice(0, 2)).toEqual([null, null]);
    // EMA(2) = 2.5, 3.5, 4.5, 5.5 and EMA(3) = 3, 4, 5 from bar 3 onward → gap 0.5.
    for (const v of m.macd.slice(2)) expect(v).toBeCloseTo(0.5, 12);
    expect(m.signal.slice(0, 3)).toEqual([null, null, null]);
    for (const v of m.signal.slice(3)) expect(v).toBeCloseTo(0.5, 12);
    for (const v of m.histogram.slice(3)) expect(v).toBeCloseTo(0, 12);
  });

  it("ADX period 2 on rising bars: +DI = 56.25 at the last bar, −DI 0, ADX still null (needs 5 bars)", () => {
    // +DM = 3, 2, 2; TR = 4, 4, 4. Seed ATR 8 / +DM 5 (bars 1–2); bar 3: ATR = 8 − 4 + 4 = 8,
    // +DM = 5 − 2.5 + 2 = 4.5 → +DI = 4.5/8 × 100 = 56.25.
    const highs = [11, 14, 16, 18];
    const lows = [9, 11, 12, 14];
    const closes = [10, 13, 15, 17];
    const a = adxSeries(highs, lows, closes, 2);
    expect(a.plusDi).toEqual([null, null, null, 56.25]);
    expect(a.minusDi).toEqual([null, null, null, 0]);
    expect(a.adx).toEqual([null, null, null, null]);
    expect(computeADX(highs, lows, closes, 2)).toBeNull();
  });
});

describe("V88 indicatorSeries — independent references on the fixed LCG series", () => {
  const { closes, highs, lows } = makeSeries();

  it("SMA(20) matches the prefix-sum reference to 1e-9 and starts at index 19", () => {
    const s = smaSeries(closes, 20);
    expect(s).toHaveLength(N);
    expect(s.slice(0, 19).every((v) => v === null)).toBe(true);
    expect(s[19]).not.toBeNull();
    expect(maxAbsDiff(s, refSma(closes, 20))).toBeLessThanOrEqual(1e-9);
  });

  it("Bollinger(20, 2) matches the E[x²] reference to 1e-9; middle === smaSeries exactly", () => {
    const b = bollingerSeries(closes, 20, 2);
    const r = refBollinger(closes, 20, 2);
    expect(maxAbsDiff(b.upper, r.upper)).toBeLessThanOrEqual(1e-9);
    expect(maxAbsDiff(b.lower, r.lower)).toBeLessThanOrEqual(1e-9);
    expect(maxAbsDiff(b.middle, r.middle)).toBeLessThanOrEqual(1e-9);
    expect(b.middle).toEqual(smaSeries(closes, 20));
  });

  it("RSI(14) matches the Wilder reference to 1e-9 and starts at index 14", () => {
    const s = rsiSeries(closes, 14);
    expect(s.slice(0, 14).every((v) => v === null)).toBe(true);
    expect(s[14]).not.toBeNull();
    expect(maxAbsDiff(s, refRsi(closes, 14))).toBeLessThanOrEqual(1e-9);
  });

  it("MACD(12,26,9) matches the slope-form EMA reference to 1e-9; warm-up nulls at 25 / 33", () => {
    const m = macdSeries(closes, 12, 26, 9);
    const r = refMacd(closes, 12, 26, 9);
    expect(m.macd.slice(0, 25).every((v) => v === null)).toBe(true);
    expect(m.macd[25]).not.toBeNull();
    expect(m.signal.slice(0, 33).every((v) => v === null)).toBe(true);
    expect(m.signal[33]).not.toBeNull();
    expect(maxAbsDiff(m.macd, r.macd)).toBeLessThanOrEqual(1e-9);
    expect(maxAbsDiff(m.signal, r.signal)).toBeLessThanOrEqual(1e-9);
    expect(maxAbsDiff(m.histogram, r.histogram)).toBeLessThanOrEqual(1e-9);
  });

  it("ADX(14) matches the bar-indexed Wilder reference to 1e-9; +DI from 15, ADX from 28", () => {
    const a = adxSeries(highs, lows, closes, 14);
    const r = refAdx(highs, lows, closes, 14);
    expect(a.plusDi.slice(0, 15).every((v) => v === null)).toBe(true);
    expect(a.plusDi[15]).not.toBeNull();
    expect(a.adx.slice(0, 28).every((v) => v === null)).toBe(true);
    expect(a.adx[28]).not.toBeNull();
    expect(maxAbsDiff(a.plusDi, r.plusDi)).toBeLessThanOrEqual(1e-9);
    expect(maxAbsDiff(a.minusDi, r.minusDi)).toBeLessThanOrEqual(1e-9);
    expect(maxAbsDiff(a.adx, r.adx)).toBeLessThanOrEqual(1e-9);
  });
});

describe("V88 indicatorSeries — last element equals the scalar function EXACTLY", () => {
  const { closes, highs, lows } = makeSeries();
  const last = (s: Series) => s[s.length - 1];

  it("RSI(14): last === computeRSI", () => {
    expect(last(rsiSeries(closes, 14))).toBe(computeRSI(closes));
  });
  it("MACD(12,26,9): last macd/signal/histogram === computeMACD", () => {
    const m = macdSeries(closes);
    const scalar = computeMACD(closes);
    expect(last(m.macd)).toBe(scalar.macd);
    expect(last(m.signal)).toBe(scalar.signal);
    expect(last(m.histogram)).toBe(scalar.histogram);
  });
  it("Bollinger(20,2): last === computeBollinger", () => {
    const b = bollingerSeries(closes);
    const scalar = computeBollinger(closes);
    expect(last(b.upper)).toBe(scalar.upper);
    expect(last(b.middle)).toBe(scalar.middle);
    expect(last(b.lower)).toBe(scalar.lower);
  });
  it("ADX(14): last adx/plusDI/minusDI consistent with the exported computeADX", () => {
    const a = adxSeries(highs, lows, closes, 14);
    const scalar = computeADX(highs, lows, closes, 14);
    expect(scalar).not.toBeNull();
    expect(last(a.adx)).toBe(scalar);
    // RSI at exactly 15 points is the scalar's minimum: still an exact match.
    const fifteen = closes.slice(0, 15);
    expect(last(rsiSeries(fifteen, 14))).toBe(computeRSI(fifteen));
  });
});

describe("V88 indicatorSeries — short history and degenerate inputs", () => {
  it("short history → all null at the scalar cutoffs (SMA 20, RSI 15, MACD 35, ADX 29 bars)", () => {
    expect(allNull(smaSeries(closes10(19), 20))).toBe(true);
    expect(allNull(rsiSeries(closes10(14), 14))).toBe(true);
    // 34 closes: the scalar refuses below 35 (slow + signal), so the series does too.
    const m = macdSeries(closes10(34));
    expect(allNull(m.macd) && allNull(m.signal) && allNull(m.histogram)).toBe(true);
    const c28 = closes10(28);
    const a = adxSeries(c28.map((c) => c + 1), c28.map((c) => c - 1), c28, 14);
    expect(allNull(a.adx)).toBe(true);
    expect(a.plusDi.slice(0, 15).every((v) => v === null)).toBe(true);
    expect(a.plusDi[15]).not.toBeNull(); // +DI needs only period+1 bars
    expect(allNull(a.minusDi)).toBe(false);
    // One more bar each: the first honest values appear (35 → MACD, 29 → ADX).
    const m35 = macdSeries(closes10(35));
    expect(m35.macd[34]).not.toBeNull();
    expect(m35.signal[34]).not.toBeNull();
    const c29 = closes10(29);
    expect(adxSeries(c29.map((c) => c + 1), c29.map((c) => c - 1), c29, 14).adx[28]).not.toBeNull();
  });

  it("empty input → empty aligned output", () => {
    expect(smaSeries([])).toEqual([]);
    expect(rsiSeries([])).toEqual([]);
    const m = macdSeries([]);
    expect(m.macd).toEqual([]);
    const a = adxSeries([], [], []);
    expect(a.adx).toEqual([]);
  });

  it("non-finite input never yields NaN: recursive series go all null; windowed series null only the touched windows", () => {
    const withHole = [...closes10(60), NaN]; // NaN at the LAST index (60)
    expect(withHole).toHaveLength(61);
    expect(allNull(rsiSeries(withHole))).toBe(true);
    const m = macdSeries(withHole);
    expect(allNull(m.macd) && allNull(m.signal)).toBe(true);
    const s = smaSeries(withHole, 20);
    // only the ONE window ending at index 60 ([41..60]) contains the hole
    expect(s[59]).not.toBeNull();
    expect(s[60]).toBeNull();
    const b = bollingerSeries(withHole, 20);
    expect(b.upper[59]).not.toBeNull();
    expect(b.upper[60]).toBeNull();
    expect(b.middle[60]).toBeNull();
    const mid = [...closes10(60)];
    mid[30] = NaN; // a hole in the middle: windows [11..30] .. [30..49] are null, later ones recover
    const sm = smaSeries(mid, 20);
    expect(sm[29]).not.toBeNull();
    expect(sm.slice(30, 50).every((v) => v === null)).toBe(true);
    expect(sm[50]).not.toBeNull();
  });

  it("monotonic series: RSI 100 (up) and 0 (down) after warm-up — the Wilder cutoffs", () => {
    const up = Array.from({ length: 40 }, (_, i) => 100 + i);
    const dn = Array.from({ length: 40 }, (_, i) => 100 - i);
    expect(rsiSeries(up, 14).slice(14).every((v) => v === 100)).toBe(true);
    expect(rsiSeries(dn, 14).slice(14).every((v) => v === 0)).toBe(true);
  });

  it("ADX with mismatched lengths → all null", () => {
    const a = adxSeries([1, 2, 3], [1, 2], [1, 2, 3], 2);
    expect(allNull(a.adx) && allNull(a.plusDi)).toBe(true);
  });
});

function closes10(n: number): number[] {
  return Array.from({ length: n }, (_, i) => 10 + (i % 3));
}

describe("V88 indicatorSeries — dropIncompleteBars filters WHOLE rows", () => {
  const cols = {
    ts: [1, 2, 3, 4, 5, 6].map((t) => t * 1000),
    open: [1, 2, null, 4, 5, NaN],
    high: [1.5, 2.5, 3.5, 4.5, 5.5, 6.5],
    low: [0.5, 1.5, 2.5, 3.5, undefined, 5.5],
    close: [1.2, 2.2, 3.2, 4.2, 5.2, 6.2],
    volume: [10, 20, 30, null, 50, 60],
  };
  it("keeps only complete OHLCV rows, returns kept indexes, and the arrays stay aligned", () => {
    const { keptIndexes, bars } = dropIncompleteBars(cols);
    expect(keptIndexes).toEqual([0, 1]);
    expect(bars).toEqual([
      { ts: 1000, open: 1, high: 1.5, low: 0.5, close: 1.2, volume: 10 },
      { ts: 1000 + 1000, close: 2.2, high: 2.5, low: 1.5, open: 2, volume: 20 },
    ]);
    // index 2 (open null), 3 (volume null), 4 (low undefined), 5 (open NaN) dropped as whole bars
  });
  it("a non-positive price is not a real OHLCV bar either", () => {
    const { keptIndexes } = dropIncompleteBars({
      ts: [1000, 2000, 3000],
      open: [1, 0, 1],
      high: [2, 2, 2],
      low: [0.5, 0.5, -1],
      close: [1.5, 1.5, 1.5],
      volume: [1, 1, 1],
    });
    expect(keptIndexes).toEqual([0]);
  });
  it("ragged columns are cut to the shortest, and a bad timestamp drops the bar", () => {
    const { keptIndexes, bars } = dropIncompleteBars({
      ts: [1000, NaN, 3000],          // shortest column: 3 rows (the 4th is cut off)
      open: [1, 1, 1, 1],
      high: [2, 2, 2, 2],
      low: [0.5, 0.5, 0.5, 0.5],
      close: [1.5, 1.5, 1.5, 1.5],
      volume: [1, 1, 1, 1],
    });
    expect(keptIndexes).toEqual([0, 2]); // row 1 (NaN timestamp) dropped; row 3 never existed
    expect(bars.map((b) => b.ts)).toEqual([1000, 3000]);
  });
  it("an in-progress bar's zero volume is a real observation (kept); a missing volume is not", () => {
    const { keptIndexes } = dropIncompleteBars({
      ts: [1000, 2000],
      open: [1, 1],
      high: [2, 2],
      low: [0.5, 0.5],
      close: [1.5, 1.5],
      volume: [0, null],
    });
    expect(keptIndexes).toEqual([0]);
  });
  it("series computed on the kept closes stay aligned with the kept bars", () => {
    const kept = dropIncompleteBars({
      ts: Array.from({ length: 60 }, (_, i) => (i + 1) * 86_400_000),
      open: Array.from({ length: 60 }, (_, i) => (i % 17 === 0 ? null : 100 + i)),
      high: Array.from({ length: 60 }, (_, i) => (i % 17 === 0 ? 105 + i : 105 + i)),
      low: Array.from({ length: 60 }, (_, i) => 95 + i),
      close: Array.from({ length: 60 }, (_, i) => 100 + i),
      volume: Array.from({ length: 60 }, () => 1000),
    });
    expect(kept.bars).toHaveLength(56); // 60 − 4 bars with a null open (0, 17, 34, 51)
    const sma = smaSeries(kept.bars.map((b) => b.close), 20);
    expect(sma).toHaveLength(56);
    expect(sma.slice(0, 19).every((v) => v === null)).toBe(true);
    // index 19 of the KEPT closes = bars 0..19 kept = i ∈ {1..16, 18..21}: the dropped
    // bars (0, 17) are replaced by the next ones, never shifted out of alignment.
    const window = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 19, 20, 21];
    expect(sma[19]).toBeCloseTo(window.reduce((a, i) => a + 100 + i, 0) / 20, 12);
  });
});
