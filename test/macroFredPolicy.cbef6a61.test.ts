/**
 * FRED policy-rate fallback (live audit 2026-12-28, token cbef6a61).
 *
 * Two defects pinned here:
 *
 * 1. MONTHLY-WINDOW BUG (root cause): fetchFredYields asked fredgraph.csv for
 *    an 11-day window on every series — but FEDFUNDS and INDIRLTLT01STM
 *    observe monthly (on the 1st), so from the 12th of each month the lane
 *    fetched ZERO policy-rate points. That is why /api/macro/live served
 *    fedFundsPct/india10yPct null on 2026-12-28 with the lane "green".
 *    Monthly series now carry a 95-day window (>= 3 observations).
 *
 * 2. ROUTE FALLBACK: /api/macro/live fills a missing stored policy rate from
 *    one bounded keyless FRED read per 10-minute window (the World Bank
 *    pattern) — stored observations always win, nulls stay null on failure.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { EMPTY_LIVE_MACRO, liveMacroFromRows, type LiveMacroRow } from '@/lib/macro/liveMacro';
import { fredPolicyFromRows, mergeFredPolicyFallback } from '@/lib/macro/fredPolicy';
import { fetchFredYields } from '@/lib/ingest/licenceSafeSources';

function fakeRes(init: { status?: number; text?: string }) {
  return new Response(init.text ?? '', { status: init.status ?? 200 });
}

function injectedFetch(bodyFor: (url: string) => { status?: number; text?: string }) {
  return ((url: string | URL | Request) =>
    Promise.resolve(fakeRes(bodyFor(String(url))))) as unknown as typeof fetch;
}

const FED_ROWS: LiveMacroRow[] = [
  { feed_id: 'fred-csv-yields', symbol: 'FEDFUNDS', period: '2026-10-01', value: 4.33, unit: 'percent_per_annum', observed_at: '2026-10-01T00:00:00.000Z', fetched_at: '2026-12-28T00:00:00.000Z' },
  { feed_id: 'fred-csv-yields', symbol: 'FEDFUNDS', period: '2026-11-01', value: 3.88, unit: 'percent_per_annum', observed_at: '2026-11-01T00:00:00.000Z', fetched_at: '2026-12-28T00:00:00.000Z' },
  { feed_id: 'fred-csv-yields', symbol: 'INDIRLTLT01STM', period: '2026-11-01', value: 7.28, unit: 'percent_per_annum', observed_at: '2026-11-01T00:00:00.000Z', fetched_at: '2026-12-28T00:00:00.000Z' },
];

describe('FRED policy fallback (cbef6a61)', () => {
  it('fredPolicyFromRows takes the LATEST period per series through the one row mapper', () => {
    // Positive control: liveMacroFromRows itself resolves the same rows.
    expect(liveMacroFromRows(FED_ROWS).fedFundsPct).toEqual({ value: 3.88, asOf: '2026-11-01' });
    const rates = fredPolicyFromRows(FED_ROWS);
    expect(rates.fedFundsPct).toEqual({ value: 3.88, asOf: '2026-11-01' });
    expect(rates.india10yPct).toEqual({ value: 7.28, asOf: '2026-11-01' });
    expect(fredPolicyFromRows([]).fedFundsPct).toBeNull();
  });

  it('merge fills ONLY the missing policy fields — a stored observation always wins', () => {
    const stored: typeof EMPTY_LIVE_MACRO = {
      ...EMPTY_LIVE_MACRO,
      fedFundsPct: { value: 4.5, asOf: '2026-12-01' },
    };
    const merged = mergeFredPolicyFallback(stored, {
      fedFundsPct: { value: 3.88, asOf: '2026-11-01' },
      india10yPct: { value: 7.28, asOf: '2026-11-01' },
    });
    expect(merged.fedFundsPct).toEqual({ value: 4.5, asOf: '2026-12-01' }); // stored wins
    expect(merged.india10yPct).toEqual({ value: 7.28, asOf: '2026-11-01' }); // null filled
    // Nothing else is touched.
    expect(merged.reservesUsdBn).toBeNull();
    expect(merged.usYields.US10Y).toBeNull();
    // A failed fallback leaves nulls as nulls.
    const none = mergeFredPolicyFallback(EMPTY_LIVE_MACRO, { fedFundsPct: null, india10yPct: null });
    expect(none.fedFundsPct).toBeNull();
    expect(none.india10yPct).toBeNull();
  });

  it('fetchFredYields widens the window for monthly series (FEDFUNDS 95d, DGS10 11d)', async () => {
    const urls: string[] = [];
    const f = injectedFetch((url) => {
      urls.push(url);
      const series = /id=([A-Z0-9]+)/.exec(url)?.[1] ?? 'DGS10';
      return { text: `observation_date,${series}\n2026-11-01,4.0\n` };
    });
    const r = await fetchFredYields(f, { series: ['DGS10', 'FEDFUNDS'], now: new Date('2026-12-28T12:00:00Z') });
    expect(r.status).toBe('LIVE');
    const dgsUrl = urls.find((u) => u.includes('id=DGS10'))!;
    const fedUrl = urls.find((u) => u.includes('id=FEDFUNDS'))!;
    // 11-day window for the daily series...
    expect(new URL(dgsUrl).searchParams.get('cosd')).toBe('2026-12-17');
    // ...and 95 days for the monthly series (2026-12-28 minus 95 days).
    expect(new URL(fedUrl).searchParams.get('cosd')).toBe('2026-09-24');
  });

  it('wires the macro route to the bounded FRED fallback (positive control: the route exists)', () => {
    const src = readFileSync('app/api/macro/live/route.ts', 'utf8');
    expect(src).toContain('fetchLiveMacro'); // positive control — the existing lane
    expect(src).toContain('mergeFredPolicyFallback');
    expect(src).toContain('fetchFredYields');
  });
});
