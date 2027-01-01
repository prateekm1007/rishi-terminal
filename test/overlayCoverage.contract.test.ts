/**
 * Issue #688 — reproducible fundamentals-overlay coverage measurement.
 *
 * Context (already measured on a fresh `tsx --conditions react-server`
 * process): over all STOCKS keys with the NON-PERSISTENT globalThis overlay
 * empty, the tally is TOTAL 898 / OVERLAY_KEYS 0 / DQ_TALLY {"seed":898} /
 * SEED_ONLY_COUNT 898. That 898/898 seed result is the STATIC BASELINE, not
 * the warmed ECS runtime count (the overlay is populated by the ingest
 * route/warmer in the long-running server).
 *
 * This contract pins:
 *   (a) the PURE summarizer on 3 fake stocks + a fake classifier, including
 *       the seed-only count and universe-relative overlay coverage;
 *   (b) the REAL registry + REAL overlayVerdict contract: exactly 898
 *       STOCKS keys, an empty overlay keeps every verdict at dataQuality
 *       "seed", and the summary reports seedOnly 898;
 *   (c) a warmed entry is counted as covered and leaves the seed-only
 *       bucket (the "warmed overlay" path the static baseline cannot show).
 *
 * The module under test (lib/screener/overlayCoverage.ts) is pure: no I/O,
 * no globalThis — the overlay snapshot and classifier are injected.
 */
import { describe, expect, it } from 'vitest';

import { STOCKS } from '@/data/stocks';
import { overlayVerdict } from '@/lib/screener/overlayVerdict';
import { summarizeOverlayCoverage } from '@/lib/screener/overlayCoverage';
import type { FullFundamentals } from '@/lib/liveFundamentals';

/** A live-shaped observation with admissible values covering every quality
 *  field — copied from test/verdictParity.cbef6a61.test.ts so the real
 *  classifier genuinely leaves the seed gate for the warmed case. */
function liveEntry(symbol: string, pe: number, roe: number, marketCap: number): FullFundamentals {
  return {
    symbol,
    pe,
    eps: pe > 0 ? 100 : null,
    marketCap,
    roe,
    roce: roe * 0.85,
    bookValue: 112.4,
    dividendYield: 1.2,
    faceValue: 1,
    debtToEquity: 0.08,
    opm: 24.8,
    revCagr3y: 8.5,
    epsCagr: 9.2,
    promoterHolding: 71.8,
    fcf: 4500,
    roa: 22.1,
    lastUpdated: '2026-12-20T00:00:00.000Z',
    source: 'screener',
  };
}

describe('#688 summarizeOverlayCoverage — pure counting contract', () => {
  interface FakeStock {
    id: string;
  }
  interface FakeFund {
    v: number;
  }

  const fakeStocks: Record<string, FakeStock> = {
    ALPHA: { id: 'ALPHA' },
    BETA: { id: 'BETA' },
    GAMMA: { id: 'GAMMA' },
  };

  const fakeClassify = (stock: FakeStock, overlay: Map<string, FakeFund>) => ({
    report: { dataQuality: overlay.has(stock.id) ? 'live' : 'seed' },
  });

  it('counts total, universe-covered overlay keys, the DQ tally and seed-only rows', () => {
    // ALPHA + GAMMA are covered; DELTA is a stray map key absent from the
    // universe record and must NOT inflate the coverage numerator.
    const overlay = new Map<string, FakeFund>([
      ['ALPHA', { v: 1 }],
      ['GAMMA', { v: 3 }],
      ['DELTA', { v: 9 }],
    ]);

    const summary = summarizeOverlayCoverage(fakeStocks, overlay, fakeClassify);

    expect(summary).toEqual({
      total: 3,
      overlayKeys: 2,
      byDataQuality: { live: 2, seed: 1 },
      seedOnly: 1,
    });
  });

  it('an empty overlay is all seed and zero covered keys', () => {
    const summary = summarizeOverlayCoverage(fakeStocks, new Map<string, FakeFund>(), fakeClassify);
    expect(summary).toEqual({
      total: 3,
      overlayKeys: 0,
      byDataQuality: { seed: 3 },
      seedOnly: 3,
    });
  });

  it('tallies non-seed vocabulary buckets without hard-coding them', () => {
    const classifyDelayed = (stock: FakeStock, overlay: Map<string, FakeFund>) => ({
      report: { dataQuality: overlay.has(stock.id) ? 'delayed' : 'seed' },
    });
    const overlay = new Map<string, FakeFund>([['ALPHA', { v: 1 }]]);
    const summary = summarizeOverlayCoverage(fakeStocks, overlay, classifyDelayed);
    expect(summary.byDataQuality).toEqual({ delayed: 1, seed: 2 });
    expect(summary.seedOnly).toBe(2);
  });
});

describe('#688 real registry + real overlayVerdict — static baseline', () => {
  it('STOCKS has exactly 898 keys and an empty overlay makes every verdict seed', () => {
    expect(Object.keys(STOCKS)).toHaveLength(898);

    const empty = new Map<string, FullFundamentals>();
    for (const key of Object.keys(STOCKS)) {
      const verdict = overlayVerdict(STOCKS[key], empty);
      expect(verdict.report.dataQuality, `${key} must be seed with an empty overlay`).toBe('seed');
    }

    const summary = summarizeOverlayCoverage(STOCKS, empty, overlayVerdict);
    expect(summary).toEqual({
      total: 898,
      overlayKeys: 0,
      byDataQuality: { seed: 898 },
      seedOnly: 898,
    });
  }, 60_000);

  it('a warmed TCS entry is covered and moves exactly one row out of seed-only', () => {
    const warmed = new Map<string, FullFundamentals>([
      ['TCS', liveEntry('TCS', 24.2, 51.3, 1_320_000)],
    ]);

    const summary = summarizeOverlayCoverage(STOCKS, warmed, overlayVerdict);

    expect(summary.total).toBe(898);
    expect(summary.overlayKeys).toBe(1);
    expect(summary.seedOnly).toBe(897);
    expect(summary.byDataQuality.seed).toBe(897);
    const nonSeed = Object.entries(summary.byDataQuality)
      .filter(([bucket]) => bucket !== 'seed')
      .reduce((n, [, count]) => n + count, 0);
    expect(nonSeed).toBe(1);
    expect(summary.seedOnly + nonSeed).toBe(898);
  }, 60_000);
});
