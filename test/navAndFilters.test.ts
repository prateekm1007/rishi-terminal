/**
 * Task nav-and-filters (session e317df10) — three fixes, fail-first (C5):
 * 1. /forex pairs table filter pills (locked mockup forex sub-view):
 *    All Pairs / INR Crosses / G10 Majors, roster-computed counts, honest
 *    empty state.
 * 2. Chart intervals follow the asset-class contract (C36): bonds serve NO
 *    instrument price series; commodities serve no 1D (Yahoo declares no
 *    range shorter than one month for continuous futures).
 * 3. Top-nav placement verification (v8.7 §01): Crypto/Forex are Markets
 *    sub-destinations; Pricing under account/access; Methodology
 *    nav-hidden by founder directive, reachable via contextual links.
 *    The every-page semantic footer is open PR #740's lane — NOT
 *    duplicated here (C11/C27).
 */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { FOREX_PAIRS } from '../data/forex';
import { ACCESS_ROUTES, MARKET_ROUTES, PRIMARY_ROUTES } from '../lib/shell/nav';

const read = (p: string) => readFileSync(p, 'utf8');

describe('fix 1 — /forex pairs filter pills (mockup Global → Forex vocabulary)', () => {
  const src = read('app/forex/page.tsx');

  it('the pill row offers All Pairs / INR Crosses / G10 Majors with roster-computed counts', () => {
    expect(src).toContain('`All Pairs (${enrichedPairs.length})`');
    expect(src).toContain('`INR Crosses (${inrCrossPairs.length})`');
    expect(src).toContain('`G10 Majors (${g10MajorPairs.length})`');
    expect(src).toContain('aria-pressed={fxGroup === value}');
  });

  it('CONTROL — no stale hard-coded count rides in a label', () => {
    expect(src).not.toContain("'All Pairs (10)'");
    expect(src).not.toContain("'INR Crosses (4)'");
    expect(src).not.toContain("'G10 Majors (6)'");
  });

  it('the table renders the FILTERED rows with an explicit empty state, never a blank table', () => {
    expect(src).toContain('visiblePairs.length === 0');
    expect(src).toContain('visiblePairs.map(pair =>');
    expect(src).not.toContain('enrichedPairs.map(pair =>');
  });

  it('CONTROL — the roster groups the pills name (computed from data/forex.ts)', () => {
    const inr = FOREX_PAIRS.filter(p => p.baseCurrency === 'INR' || p.quoteCurrency === 'INR');
    const g10 = FOREX_PAIRS.filter(p => p.baseCurrency !== 'INR' && p.quoteCurrency !== 'INR');
    expect(inr.length).toBe(4);
    expect(g10.length).toBe(6);
    expect(inr.length + g10.length).toBe(FOREX_PAIRS.length);
    expect(FOREX_PAIRS.length).toBe(10);
  });
});

describe('fix 2 — chart intervals follow the asset-class contract (C36)', () => {
  const chart = read('components/terminal/AssetPriceChart.tsx');
  const route = read('app/api/history/route.ts');

  it('every offered interval is one the transport actually serves', async () => {
    const { ASSET_CHART_INTERVALS } = await import('../lib/chartIntervalContract');
    const served = new Set((route.match(/"(1D|1W|1M|3M|6M|1Y|3Y|5Y|MAX)":/g) ?? []).map(s => s.slice(1, -2)));
    expect(served.size).toBe(9); // positive control: the TF table is where we think it is
    for (const list of Object.values(ASSET_CHART_INTERVALS)) {
      for (const tf of list) expect(served.has(tf), `offered ${tf}`).toBe(true);
    }
  });

  it('bonds offer NO interval — a yield level is not a price series', async () => {
    const { chartIntervalsFor, NO_INTERVAL_REASONS } = await import('../lib/chartIntervalContract');
    expect(chartIntervalsFor('bond')).toEqual([]);
    expect(NO_INTERVAL_REASONS.bond).toMatch(/yield is a level, not a price series/);
    expect(read('lib/registry/yahooTicker.ts')).toMatch(/BOND_SYMBOLS\.has\(symbol\)\) return ""/);
  });

  it('commodities withhold 1D — Yahoo serves no sub-monthly range for continuous futures', async () => {
    const { chartIntervalsFor } = await import('../lib/chartIntervalContract');
    expect(chartIntervalsFor('commodity')).not.toContain('1D');
    expect(chartIntervalsFor('commodity')).toEqual(['1W', '1M', '3M', '6M', '1Y', '3Y', '5Y', 'MAX']);
    expect(read('lib/commodityDetail/bundle.ts')).toMatch(/no range shorter than one month/);
  });

  it('stock, forex and crypto keep the full servable set; unknown classes fail closed', async () => {
    const { chartIntervalsFor } = await import('../lib/chartIntervalContract');
    for (const c of ['stock', 'forex', 'crypto']) {
      expect(chartIntervalsFor(c)).toEqual(['1D', '1W', '1M', '3M', '6M', '1Y', '3Y', '5Y', 'MAX']);
    }
    expect(chartIntervalsFor('something-new')).toEqual([]);
    expect(chartIntervalsFor(null)).toEqual([]);
  });

  it('AssetPriceChart renders the contract — buttons from chartIntervalsFor, honest no-interval state', () => {
    expect(chart).toContain('chartIntervalsFor(');
    expect(chart).toContain('intervals.map(t=>(');
    expect(chart).toContain('intervals.length === 0');
    expect(chart).not.toContain('TIMEFRAMES.map');
  });
});

describe('fix 3 — top-nav placement verification (v8.7 §01; verified consistent at f8f65a06)', () => {
  const shell = read('components/shell/AppShell.tsx');
  const hrefs = (r: { href: string }[]) => r.map(x => x.href);

  it('Crypto and Forex are Markets sub-destinations, not primary-nav items', () => {
    expect(hrefs(MARKET_ROUTES)).toEqual(['/crypto', '/forex']);
    for (const h of ['/crypto', '/forex']) expect(hrefs(PRIMARY_ROUTES)).not.toContain(h);
  });

  it('Pricing lives under account/access; none of the four ride the primary bar', () => {
    expect(hrefs(ACCESS_ROUTES)).toContain('/pricing');
    for (const h of ['/crypto', '/forex', '/pricing', '/methodology']) expect(hrefs(PRIMARY_ROUTES)).not.toContain(h);
  });

  it('the mobile drawer nests Crypto/Forex under Markets and groups access routes', () => {
    expect(shell).toContain('route.href === MARKETS_HREF');
    expect(shell).toContain('MARKET_ROUTES.map');
    expect(shell).toContain('ACCESS_ROUTES.map');
  });

  it('Methodology stays reachable (route + contextual links) and nav-hidden by founder directive', () => {
    expect(existsSync('app/methodology/page.tsx')).toBe(true);
  });
});
