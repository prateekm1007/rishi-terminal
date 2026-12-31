/**
 * `/bonds` averages yields per currency, never across currencies (task
 * bond-avg-ytm-currency, 2026-12-31). Live defect at `5794bfb2`: `AVG YTM
 * 5.42%` = mean of IN10YS 6.84 (INR) and four US Treasury yields (USD).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  averageObservedYieldsByCurrency,
  bondCurrency,
  describeYieldAverage,
} from '../lib/bonds/yieldAggregate';

/** The five observed rows as served live on 2026-12-31. */
const LIVE_ROWS = [
  { country: 'India', ytm: 6.84, ytmIsLive: false, ytmIsCached: true },
  { country: 'USA', ytm: 5.46, ytmIsLive: false, ytmIsCached: true },
  { country: 'USA', ytm: 5.07, ytmIsLive: false, ytmIsCached: true },
  { country: 'USA', ytm: 4.89, ytmIsLive: false, ytmIsCached: true },
  { country: 'USA', ytm: 4.85, ytmIsLive: false, ytmIsCached: true },
];
const crossCurrencyMean = (rows: { ytm: number }[]) => rows.reduce((s, r) => s + r.ytm, 0) / rows.length;

describe('averageObservedYieldsByCurrency', () => {
  it('fail-first: the cross-currency mean is 5.42 — and is produced by NO group', () => {
    expect(crossCurrencyMean(LIVE_ROWS).toFixed(2)).toBe('5.42');
    const { groups } = averageObservedYieldsByCurrency(LIVE_ROWS);
    expect(groups.map((g) => g.currency)).toEqual(['INR', 'USD']);
    expect(groups.find((g) => g.currency === 'INR')!.average!.toFixed(2)).toBe('6.84');
    expect(groups.find((g) => g.currency === 'USD')!.average!.toFixed(2)).toBe('5.07');
    for (const g of groups) expect(g.average!.toFixed(2)).not.toBe('5.42');
  });

  it('each group discloses numerator and denominator and its weakest state', () => {
    const { groups } = averageObservedYieldsByCurrency(LIVE_ROWS);
    expect(groups[0]).toMatchObject({ currency: 'INR', observed: 1, live: 0, cached: 1, total: 1, weakest: 'cached' });
    expect(groups[1]).toMatchObject({ currency: 'USD', observed: 4, live: 0, cached: 4, total: 4, weakest: 'cached' });
  });

  it('a mixed pool per currency keeps unobserved bonds in the denominator only', () => {
    const { groups } = averageObservedYieldsByCurrency([
      { country: 'India', ytm: 7.0, ytmIsLive: true, ytmIsCached: false },
      { country: 'India', ytm: null, ytmIsLive: false, ytmIsCached: false },
      { country: 'India', ytm: 6.5, ytmIsLive: false, ytmIsCached: true },
      { country: 'India', ytm: 9.9, ytmIsLive: false, ytmIsCached: false }, // a number without an observation state is NOT observed
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ currency: 'INR', observed: 2, live: 1, cached: 1, total: 4, weakest: 'cached' });
    expect(groups[0].average).toBeCloseTo(6.75, 10);
  });

  it('a live-only pool stays live; a group with no observed yield has no average', () => {
    const { groups } = averageObservedYieldsByCurrency([
      { country: 'India', ytm: 7.0, ytmIsLive: true, ytmIsCached: false },
      { country: 'USA', ytm: null, ytmIsLive: false, ytmIsCached: false },
    ]);
    expect(groups[0]).toMatchObject({ currency: 'INR', weakest: 'live', average: 7.0 });
    expect(groups[1]).toMatchObject({ currency: 'USD', observed: 0, average: null, weakest: null, total: 1 });
  });

  it('bites: unknown country, NaN and non-finite yields never enter an average', () => {
    const { groups, unclassified } = averageObservedYieldsByCurrency([
      { country: 'Brazil', ytm: 12, ytmIsLive: true, ytmIsCached: false },
      { country: null, ytm: 12, ytmIsLive: true, ytmIsCached: false },
      { country: 'India', ytm: Number.NaN, ytmIsLive: true, ytmIsCached: false },
      { country: 'India', ytm: Number.POSITIVE_INFINITY, ytmIsLive: true, ytmIsCached: false },
    ]);
    expect(unclassified).toBe(2);
    expect(groups[0]).toMatchObject({ currency: 'INR', observed: 0, average: null, total: 2 });
  });

  it('bondCurrency is explicit, never guessed', () => {
    expect(bondCurrency('India')).toBe('INR');
    expect(bondCurrency('USA')).toBe('USD');
    expect(bondCurrency('IN')).toBeNull();
    expect(bondCurrency(undefined)).toBeNull();
  });
});

describe('describeYieldAverage', () => {
  it('names the numerator, denominator and currency', () => {
    const text = describeYieldAverage({ currency: 'USD', average: 5.07, observed: 4, live: 1, cached: 3, total: 6, weakest: 'cached' });
    expect(text.chip).toBe('CACHED 4/6');
    expect(text.tooltip).toContain('observed USD yields only (1 live, 3 cached) out of 6 USD bonds');
    expect(text.tooltip).toContain('other currencies are averaged separately');
  });

  it('no observation → UNAVAILABLE, with no number', () => {
    const text = describeYieldAverage({ currency: 'INR', average: null, observed: 0, live: 0, cached: 0, total: 3, weakest: null });
    expect(text.chip).toBe('UNAVAILABLE');
    expect(text.tooltip).toContain('No observed INR yield');
  });
});

describe('the bonds page uses the helper', () => {
  const PAGE = readFileSync(join(process.cwd(), 'app', 'bonds', 'page.tsx'), 'utf8');

  it('bites: the single cross-currency pool is gone', () => {
    expect(PAGE).not.toContain('[...liveYtms, ...cachedYtms]');
    expect(PAGE).toMatch(/from ['"][./@a-z]*lib\/bonds\/yieldAggregate['"]/);
    expect(PAGE).toContain('averageObservedYieldsByCurrency(');
    // positive control: the tile still renders a chip from the aggregate
    expect(PAGE).toContain('<ProvenanceChip state={stat.chipState}');
  });
});
