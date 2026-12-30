/**
 * v8.8 §06/§10 — the stock chart's series carries the provider's real
 * open/high/low/volume and quote metadata; a close-only point is never a
 * candle. Fail-first on main: the history route extracted only `close`
 * inline and returned no metadata.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { isCandle, parseYahooChart, rangePositionPct } from '../lib/history/yahooSeries';

/** A Yahoo v8 chart payload in the provider's own shape. */
function payload(over: Partial<{ open: unknown[]; high: unknown[]; low: unknown[]; volume: unknown[]; meta: Record<string, unknown> }> = {}) {
  return {
    chart: {
      result: [
        {
          timestamp: [1_767_052_800, 1_767_139_200, 1_767_225_600],
          indicators: {
            quote: [
              {
                close: [2090.1, 2105.5, 2110],
                open: over.open ?? [2118.4, 2100, 2108.2],
                high: over.high ?? [2124.9, 2111, 2115.4],
                low: over.low ?? [2084.2, 2095.1, 2102],
                volume: over.volume ?? [8_550_000, 7_100_000, 6_400_000],
              },
            ],
          },
          meta: over.meta ?? {
            currency: 'INR',
            fullExchangeName: 'NSI',
            instrumentType: 'EQUITY',
            regularMarketTime: 1_767_225_600,
            previousClose: 2122.78,
            fiftyTwoWeekHigh: 2496.3,
            fiftyTwoWeekLow: 1928.9,
            longName: 'Lupin Limited',
          },
        },
      ],
    },
  };
}

describe('v8.8 — the chart series keeps genuine OHLCV and the quote metadata of the same snapshot', () => {
  it('attaches open/high/low/volume to every coherent bar and reports an ohlc basis', () => {
    const p = parseYahooChart(payload());
    expect(p.points).toEqual([
      { t: 1_767_052_800_000, v: 2090.1, o: 2118.4, h: 2124.9, l: 2084.2, vol: 8_550_000 },
      { t: 1_767_139_200_000, v: 2105.5, o: 2100, h: 2111, l: 2095.1, vol: 7_100_000 },
      { t: 1_767_225_600_000, v: 2110, o: 2108.2, h: 2115.4, l: 2102, vol: 6_400_000 },
    ]);
    expect(p.candleCoverage).toBe(1);
    expect(p.candleBasis).toBe('ohlc');
    expect(p.points.every(isCandle)).toBe(true);
    expect(p.meta).toMatchObject({ previousClose: 2122.78, currency: 'INR', exchangeName: 'NSI', fiftyTwoWeekHigh: 2496.3, fiftyTwoWeekLow: 1928.9, longName: 'Lupin Limited' });
  });

  it('CONTROL — close-only history is reported as close, never as candles (the OHLCV rule)', () => {
    const p = parseYahooChart(payload({ open: [null, null, null], high: [null, null, null], low: [null, null, null], volume: [null, null, null] }));
    expect(p.points.map((x) => x.v)).toEqual([2090.1, 2105.5, 2110]);
    expect(p.points.every((x) => !isCandle(x) && x.vol === undefined)).toBe(true);
    expect(p.candleBasis).toBe('close');
    expect(p.candleCoverage).toBe(0);
  });

  it('a bar whose high/low contradict its open/close is kept as a close, not as a candle', () => {
    // bar 1: high below the close — incoherent
    const p = parseYahooChart(payload({ high: [2124.9, 2100, 2115.4] }));
    expect(isCandle(p.points[0])).toBe(true);
    expect(isCandle(p.points[1])).toBe(false);
    expect(p.points[1].v).toBe(2105.5);
    expect(p.candleBasis).toBe('partial');
    expect(p.candleCoverage).toBeCloseTo(2 / 3, 5);
  });

  it('a missing or unusable quote meta is null, never invented', () => {
    const p = parseYahooChart(payload({ meta: { previousClose: 0, fiftyTwoWeekHigh: -1, fiftyTwoWeekLow: 'x' } }));
    expect(p.meta.previousClose).toBeNull();
    expect(p.meta.fiftyTwoWeekHigh).toBeNull();
    expect(p.meta.fiftyTwoWeekLow).toBeNull();
    expect(p.meta.currency).toBeNull();
  });

  it('the history route uses the shared parser and returns meta + candleBasis (no inline close-only extraction)', () => {
    const route = readFileSync('app/api/history/route.ts', 'utf8');
    expect(route).toMatch(/parseYahooChart\(json\)/);
    expect(route).not.toMatch(/quote\?\.\[0\]\?\.close/);
    expect(route).toMatch(/\{ symbol: upper, tf, source, points, meta, candleBasis \}/);
  });
});

describe('v8.8 §07 — 52-week range position', () => {
  it('is (LTP − low) / (high − low) × 100, and the reference example gives 28.4', () => {
    expect(rangePositionPct(2090.1, 1928.9, 2496.3)).toBeCloseTo(28.4103, 4);
  });

  it('CONTROL — any missing input or a degenerate range is null, not 0', () => {
    expect(rangePositionPct(null, 1928.9, 2496.3)).toBeNull();
    expect(rangePositionPct(2090.1, null, 2496.3)).toBeNull();
    expect(rangePositionPct(2090.1, 2500, 2496.3)).toBeNull();
  });

  it('an LTP outside the range keeps the raw value (the pin clamps, the number does not)', () => {
    expect(rangePositionPct(2600, 1928.9, 2496.3)).toBeGreaterThan(100);
    expect(rangePositionPct(1900, 1928.9, 2496.3)).toBeLessThan(0);
  });
});
