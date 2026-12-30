/**
 * v8.8 §06 — the chart's per-bar indicator series share the formulas the
 * scalar indicators already use (one source of truth, rule 14 / C19), leave
 * warm-up bars null, and never substitute 0 for a value the series cannot
 * produce.
 */
import { describe, expect, it } from 'vitest';

import type { OhlcPoint } from '../lib/history/yahooSeries';
import {
  adxSeries,
  bollingerSeries,
  computeTimeframeIndicators,
  lastValue,
  macdSeries,
  reference,
  rsiSeries,
  smaSeries,
  vwapSeries,
} from '../lib/chart/timeframeIndicators';

/** Deterministic pseudo-random walk (seeded LCG) — no Math.random anywhere. */
function walk(n: number, seed = 42): number[] {
  let s = seed;
  const out: number[] = [2000];
  for (let i = 1; i < n; i++) {
    s = (s * 1664525 + 1013904223) >>> 0;
    out.push(out[i - 1] * (1 + ((s / 2 ** 32) - 0.5) * 0.04));
  }
  return out;
}

function bars(closes: number[], withOhlc = true, withVolume = true): OhlcPoint[] {
  return closes.map((c, i) => {
    const prev = closes[Math.max(0, i - 1)];
    const b: OhlcPoint = { t: i * 86_400_000, v: c };
    if (withOhlc) {
      b.o = prev;
      b.h = Math.max(c, prev) * 1.01;
      b.l = Math.min(c, prev) * 0.99;
    }
    if (withVolume) b.vol = 1_000_000 + i * 10_000;
    return b;
  });
}

describe('indicator series agree with the scalar formulas on the last bar (one source of truth)', () => {
  const closes = walk(120);

  it('RSI(14) series ends where computeRSI ends, and the first 14 bars are null', () => {
    const rsi = rsiSeries(closes);
    expect(rsi.length).toBe(closes.length);
    expect(rsi.slice(0, 14).every((x) => x === null)).toBe(true);
    expect(rsi[14]).not.toBeNull();
    expect(lastValue(rsi)).toBeCloseTo(reference.computeRSI(closes) as number, 10);
  });

  it('MACD(12,26,9) series ends where computeMACD ends (line, signal, histogram)', () => {
    const m = macdSeries(closes);
    const ref = reference.computeMACD(closes);
    expect(m.macd.slice(0, 25).every((x) => x === null)).toBe(true);
    expect(lastValue(m.macd)).toBeCloseTo(ref.macd as number, 10);
    expect(lastValue(m.signal)).toBeCloseTo(ref.signal as number, 10);
    expect(lastValue(m.histogram)).toBeCloseTo(ref.histogram as number, 10);
  });

  it('Bollinger(20,2) series ends where computeBollinger ends', () => {
    const bb = bollingerSeries(closes, 20, 2);
    const ref = reference.computeBollinger(closes);
    expect(bb.middle[18]).toBeNull();
    expect(bb.middle[19]).not.toBeNull();
    expect(lastValue(bb.upper)).toBeCloseTo(ref.upper as number, 10);
    expect(lastValue(bb.middle)).toBeCloseTo(ref.middle as number, 10);
    expect(lastValue(bb.lower)).toBeCloseTo(ref.lower as number, 10);
  });

  it('ADX(14) series ends where computeADX ends', () => {
    const b = bars(closes);
    const adx = adxSeries(b, 14);
    const ref = reference.computeADX(
      b.map((x) => x.h as number),
      b.map((x) => x.l as number),
      closes,
    );
    expect(lastValue(adx)).toBeCloseTo(ref as number, 10);
    expect(adx[27]).toBeNull();
    expect(adx[28]).not.toBeNull();
  });

  it('SMA(20) is the arithmetic mean of the previous 20 closes; null until then', () => {
    const sma = smaSeries(closes, 20);
    expect(sma[18]).toBeNull();
    expect(sma[19]).toBeCloseTo(closes.slice(0, 20).reduce((a, x) => a + x, 0) / 20, 10);
  });
});

describe('a value the series cannot produce is null — never 0, never a pinned last value', () => {
  it('CONTROL — close-only bars give no ADX (high/low are required) and no VWAP (volume is required)', () => {
    const closes = walk(80);
    const set = computeTimeframeIndicators(bars(closes, false, false));
    expect(set.adx14.every((x) => x === null)).toBe(true);
    expect(set.vwap.every((x) => x === null)).toBe(true);
    expect(lastValue(set.rsi14)).not.toBeNull(); // close-derived indicators still work
  });

  it('a bar without disclosed volume leaves VWAP undefined for that bar and later bars do not invent volume', () => {
    const b = bars(walk(30), true, true);
    delete b[5].vol;
    const vwap = vwapSeries(b);
    expect(vwap[4]).not.toBeNull();
    expect(vwap[5]).toBeNull();
    expect(vwap[6]).not.toBeNull(); // resumes on the next disclosed bar; bar 5 contributed nothing
  });

  it('VWAP matches a hand-computed reference on three bars', () => {
    const b: OhlcPoint[] = [
      { t: 0, v: 102, o: 100, h: 104, l: 100, vol: 100 },
      { t: 1, v: 98, o: 102, h: 100, l: 96, vol: 300 },
      { t: 2, v: 110, o: 98, h: 112, l: 108, vol: 100 },
    ];
    // tp = (h+l+c)/3 → 102, 98, 110 ; Σ(tp·vol)/Σvol = (10200 + 29400 + 11000) / 500
    expect(vwapSeries(b)).toEqual([102, (102 * 100 + 98 * 300) / 400, (102 * 100 + 98 * 300 + 110 * 100) / 500]);
  });

  it('too little history leaves every series null (warm-up is suppressed, not pinned)', () => {
    const set = computeTimeframeIndicators(bars(walk(10)));
    for (const key of Object.keys(set) as Array<keyof typeof set>) {
      if (key === 'vwap') continue; // VWAP is anchored at the first bar — it has no warm-up
      expect(set[key].every((x) => x === null), key).toBe(true);
    }
    expect(set.vwap[0]).not.toBeNull();
  });
});
