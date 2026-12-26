/**
 * PR-W5 (master brief) — price/chart coherence pins.
 *
 * Live audit findings this file holds down:
 *  - the chart header printed the SEED price while the series loaded
 *    (TCS → 3,600, 360ONE → 985) and then swapped to the observed close;
 *  - the 1D x-axis rendered UTC clock marks (04:00–10:00) for an IST
 *    session, and the 1Y axis clipped its last label;
 *  - the chart footer carried the bare code "AO" beside the advice line.
 *
 * The formatter is unit-tested directly; the component behaviour is pinned
 * as a source guard (this repo's convention for client components — see
 * test/portfolioNoCostBasisFallback.test.ts). Each guard names the defect.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  IST_OFFSET_MS,
  formatIstHover,
  formatIstTick,
  isIntradaySpan,
  istDayKey,
} from '@/lib/charts/istTime';

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');

describe('W5.2 — the chart time axis is IST, not UTC', () => {
  it('uses a fixed +05:30 offset (India has no DST)', () => {
    expect(IST_OFFSET_MS).toBe(5.5 * 60 * 60 * 1000);
  });

  it('a 09:15 IST session mark renders as 09:15, not 03:45', () => {
    // 2026-12-24T03:45:00Z === 09:15 IST
    const unixSeconds = Date.UTC(2026, 11, 24, 3, 45, 0) / 1000;
    expect(formatIstTick(unixSeconds, true)).toBe('09:15');
  });

  it('an intraday mark late in the session is still the IST clock', () => {
    // 15:30 IST === 10:00Z
    const unixSeconds = Date.UTC(2026, 11, 24, 10, 0, 0) / 1000;
    expect(formatIstTick(unixSeconds, true)).toBe('15:30');
  });

  it('calendar marks render the IST day, so a UTC-evening instant rolls over', () => {
    // 2026-12-24T19:00Z === 2026-12-25 00:30 IST
    const unixSeconds = Date.UTC(2026, 11, 24, 19, 0, 0) / 1000;
    expect(formatIstTick(unixSeconds, false)).toBe('25 Dec');
    expect(istDayKey(unixSeconds * 1000)).toBe('2026-12-25');
  });

  it('the hover label names its timezone', () => {
    const label = formatIstHover(Date.UTC(2026, 11, 24, 3, 45, 0));
    expect(label).toBe('24 Dec 2026 · 09:15 IST');
  });

  it('an unparseable axis value renders empty, never "NaN"', () => {
    expect(formatIstTick(undefined, true)).toBe('');
    expect(formatIstTick(Number.NaN, false)).toBe('');
  });

  it('intraday vs calendar is decided by the series span', () => {
    const hour = 60 * 60 * 1000;
    expect(isIntradaySpan([{ t: 0 }, { t: hour }])).toBe(true);
    expect(isIntradaySpan([{ t: 0 }, { t: 24 * hour }])).toBe(true);
    expect(isIntradaySpan([{ t: 0 }, { t: 49 * hour }])).toBe(false);
    expect(isIntradaySpan([{ t: 0 }])).toBe(false);
    expect(isIntradaySpan([])).toBe(false);
  });
});

describe('W5.1 — the chart never prints a seed price', () => {
  const chart = read('components/stock/PriceChart.tsx');

  it('has no `stock.price` fallback behind a loading or empty series', () => {
    expect(chart).not.toMatch(/points\[[^\]]*\]\?\.v\s*\?\?\s*stock\.price/);
    expect(chart).not.toMatch(/loading\s*\?\s*stock\.price/);
  });

  it('renders an em dash while the series loads', () => {
    expect(chart).toContain("loading || last === null ? '\\u2014'");
  });

  it('states the series\' own as-of day and flags a stale series', () => {
    expect(chart).toContain('Series close as of');
    expect(chart).toContain('the quote in the page header is a more recent observation');
  });

  it('names IST on the axis (the UTC default is overridden)', () => {
    expect(chart).toContain('istDayKey');
    const adapter = read('components/stock/LwcSeriesChart.tsx');
    expect(adapter).toContain('tickMarkFormatter');
    expect(adapter).toContain('formatIstTick');
    // the 1Y label clip fix
    expect(adapter).toContain('rightOffset');
  });
});

describe('W5.2 — no bare internal code in chart chrome', () => {
  it.each(['components/stock/PriceChart.tsx', 'components/terminal/AssetPriceChart.tsx'])(
    '%s says "Not investment advice" without the code prefix',
    (file) => {
      const src = read(file);
      expect(src).toContain('Not investment advice');
      expect(src).not.toContain('AO ·');
    },
  );
});

describe('W5.3 — the technical panel states its bar date, never "LIVE"', () => {
  const panel = read('components/stock/TechnicalIndicators.tsx');

  it('carries no hardcoded LIVE badge over a daily-close series', () => {
    expect(panel).not.toContain('>LIVE</span>');
    expect(panel).toContain('CLOSE \\u00b7');
    expect(panel).toContain('AS-OF DATE UNKNOWN');
  });

  it('the payload carries the last retained bar date, not the fetch time', () => {
    const route = read('app/api/technical/route.ts');
    expect(route).toContain('kept.push(i)');
    expect(route).toContain('timestamp?.[lastIdx]');
    expect(route).toContain('asOf,');
    expect(route).toContain('the panel used to badge that as "LIVE"');
  });

  it('the hook forwards the as-of day with the indicators', () => {
    const hook = read('hooks/useTechnicalData.ts');
    expect(hook).toContain('asOf');
    expect(hook).toContain('return { indicators, asOf, loading, error, refetch: fetchData };');
  });
});

describe('W5.3 — the wisdom rail renders the lesson once and labels its examples', () => {
  const sidebar = read('components/stock/WisdomSidebar.tsx');

  // Reconciled with PR-T (#537), which removed the PARALLEL VIEW block on
  // main while this branch was open: the dedupe now holds because the block
  // is gone, and the block that remains is PR-T's renamed one. The pins
  // below assert the OUTCOME (one render, sourced wording), not the route.
  it('renders parallel.lesson exactly once (the TCS duplicate)', () => {
    const renders = sidebar.match(/\{parallel\.lesson\}/g) ?? [];
    expect(renders.length).toBe(1);
    expect(sidebar).not.toContain('PARALLEL VIEW');
  });

  it('marks the company/year pairs as teaching examples, not audited cases', () => {
    expect(sidebar).toContain('COMPANIES FROM THE SAME HISTORICAL PARALLEL:');
    expect(sidebar).toContain('not audited case studies');
    expect(sidebar).toContain('No return is claimed');
  });
});
