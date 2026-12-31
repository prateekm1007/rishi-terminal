/**
 * test/bondIn10ysStaleFields.test.ts — /bonds/IN10YS live defects
 * (task bond-in10ys-stale-and-fields, audit 2027-01-01).
 *
 *  1. STALE, not CACHED: the served observation for IN10YS was the
 *     2026-08-01 FRED monthly row (five months old at the audit) and the
 *     page badged it CACHED (C35 — an observation that old is stale).
 *  2. ONE observation: the Story hero read the 2026-08-01 row while the Pro
 *     GlobalYields card read the 2026-11-01 row — two snapshots of one
 *     field, value and date from different rows (C36).
 *  3. Instrument identity: the comparative subtitle said "US vs IN 10Y"
 *     while the series symbol WAS IN10YS — the India 10Y G-Sec page
 *     comparing the instrument with itself under a US name (C34).
 *  4. The intraday replay "LOADING BARS…" hang is NOT reproducible on this
 *     branch (verified live on the ECS deployment 2026-12-31 and in code:
 *     /api/v1/bars answers source "unavailable" and the panel wires the
 *     honest unavailable state). Pinned here as the positive control so it
 *     cannot regress silently.
 *  5. No "never risk-free" notice beside the yield presentation.
 *  6. Clean price / modified duration / convexity / DV01 / coupon / credit
 *     quality / ±100 bps rate-shock render with no why (C36 — no ingest
 *     observes any of them, so the honest outcome is per-field
 *     Unavailable + a one-line reason, never an invented number).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

import { bondQuotePresentation } from '../lib/bonds/quotePresentation';
import { fetchStoredFredYield } from '../lib/macro/liveMacroServer';
import type { LiveMacroRow } from '../lib/macro/liveMacro';
import * as assetConfig from '@/lib/storybook/assetConfig';

const { COMPARATIVE } = assetConfig;
const read = (p: string) => readFileSync(p, 'utf8');
/** The audit clock — 2026-12-31 (the page was audited on that date). */
const NOW = Date.UTC(2026, 11, 31);

describe('bond yield staleness (C35) — a five-month-old observation is STALE, never CACHED', () => {
  it('the 2026-08-01 observation on the 2026-12-31 page is STALE and still shows its number', () => {
    const p = bondQuotePresentation('cached', 6.84, '2026-08-01T00:00:00.000Z', NOW);
    expect(p.ytmState).toBe('STALE');
    expect(p.headline).toBe('STALE YIELD');
    expect(p.chipLabel).toBe('STALE');
    // the number is labelled, not hidden — it is the last stored print
    expect(p.yieldText).toBe('6.84%');
  });

  it('the boundary is the monthly release cycle: 60 days is a replay, 61 days is stale', () => {
    expect(bondQuotePresentation('cached', 7.28, '2026-11-01T00:00:00.000Z', NOW).ytmState).toBe('CACHED');
    expect(bondQuotePresentation('cached', 7.28, '2026-10-31T00:00:00.000Z', NOW).ytmState).toBe('STALE');
    expect(bondQuotePresentation('cached', 6.9, '2026-12-01T00:00:00.000Z', NOW).ytmState).toBe('CACHED');
  });

  it('a live observation stays LIVE; a replay without a disclosed date or without a display clock stays CACHED', () => {
    expect(bondQuotePresentation('live', 5.06, '2026-12-31T00:00:00.000Z', NOW).ytmState).toBe('LIVE');
    // no date at all (the #713 contract, unchanged)
    expect(bondQuotePresentation('cached', 6.84).ytmState).toBe('CACHED');
    expect(bondQuotePresentation('cached', 6.84).chipLabel).toBeUndefined();
    // a date but no display clock — no invented judgement either way
    expect(bondQuotePresentation('cached', 6.84, '2026-08-01T00:00:00.000Z').ytmState).toBe('CACHED');
  });

  it('bites: once the observation has aged out, no state is called CACHED and no headline claims a fresh replay', () => {
    for (const iso of ['2026-08-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z', '2025-06-01T00:00:00.000Z']) {
      const p = bondQuotePresentation('cached', 6.84, iso, NOW);
      expect(p.ytmState).not.toBe('CACHED');
      expect(p.headline).not.toBe('LAST OBSERVED YIELD');
      expect(p.chipLabel).toBe('STALE');
    }
    // an unparsable observation time is not evidence of anything
    expect(bondQuotePresentation('cached', 6.84, 'not-a-date', NOW).ytmState).toBe('CACHED');
  });
});

describe('one canonical observation (C36) — the latest stored period serves, not an arbitrary tie', () => {
  const row = (period: string, value: number): LiveMacroRow => ({
    feed_id: 'fred-csv-yields',
    symbol: 'INDIRLTLT01STM',
    period,
    value,
    unit: 'percent_per_annum',
    observed_at: `${period}T00:00:00.000Z`,
    fetched_at: '2026-12-26T02:19:00Z', // one ingest run — every kept point shares it
  });

  /** A faithful Postgres stand-in: order() actually sorts by the requested
   *  column, then limit(1) takes the head. The live defect was an
   *  order-by-fetched_at whose ties resolved to the 2026-08-01 row. */
  function sortingDb(rows: LiveMacroRow[]) {
    return {
      from: () => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              order: (col: string, opts: { ascending: boolean }) => ({
                limit: async () => {
                  const key = (r: LiveMacroRow) => String((r as unknown as Record<string, unknown>)[col] ?? '');
                  const sorted = [...rows].sort((a, b) => {
                    const x = key(a), y = key(b);
                    const cmp = x < y ? -1 : x > y ? 1 : 0;
                    return opts.ascending ? cmp : -cmp;
                  });
                  return { data: sorted.slice(0, 1), error: null };
                },
              }),
            }),
          }),
        }),
      }),
    };
  }

  it('the 2026-11-01 row wins when one ingest run wrote both rows at the same fetched_at', async () => {
    // insertion order is the audit's live condition: the older period first
    const y = await fetchStoredFredYield(
      'INDIRLTLT01STM',
      sortingDb([row('2026-08-01', 6.84), row('2026-11-01', 7.28)]) as never,
    );
    expect(y).toEqual({ value: 7.28, observedAt: '2026-11-01T00:00:00.000Z' });
  });

  it('a later-fetched older period never beats a newer observation period', async () => {
    const older = { ...row('2026-08-01', 6.84), fetched_at: '2026-12-30T00:00:00Z' };
    const newer = { ...row('2026-11-01', 7.28), fetched_at: '2026-12-26T02:19:00Z' };
    const y = await fetchStoredFredYield('INDIRLTLT01STM', sortingDb([older, newer]) as never);
    expect(y?.value).toBe(7.28);
  });
});

describe('comparative identity (C34) — IN10YS is the India 10Y G-Sec yield', () => {
  it('the bonds comparative is the US 10Y Treasury, never the page itself', () => {
    expect(COMPARATIVE.bonds).toMatchObject({ label: 'US 10Y', symbol: 'US10Y' });
    expect(COMPARATIVE.bonds.note).toContain('India 10Y G-Sec yield vs US 10Y Treasury yield');
    expect(COMPARATIVE.bonds.note).not.toMatch(/US vs IN/);
  });

  it('comparativeFor: the India 10Y compares against the US 10Y and vice versa', () => {
    const fn = (assetConfig as {
      comparativeFor?: (asset: string, symbol: string) => { label: string; symbol: string; note: string };
    }).comparativeFor;
    expect(fn, 'comparativeFor exists').toBeTypeOf('function');
    const in10 = fn!('bonds', 'IN10YS');
    expect(in10.symbol).toBe('US10Y');
    expect(in10.label).toBe('US 10Y');
    expect(in10.note).toContain('India 10Y G-Sec yield vs US 10Y Treasury yield');
    const us10 = fn!('bonds', 'US10Y');
    expect(us10.symbol).toBe('IN10YS');
    expect(us10.note).toContain('US 10Y Treasury yield vs India 10Y G-Sec yield');
    expect(fn!('bonds', 'IN15YS').symbol).toBe('US10Y');
    expect(fn!('crypto', 'BTC')).toEqual(COMPARATIVE.crypto);
  });
});

describe('intraday replay — the honest unavailable state (defect 4 not reproducible on this branch)', () => {
  it('the wording is wired: unavailable renders the pinned sentence, never an indefinite spinner', () => {
    const en = JSON.parse(read('messages/en.json')) as { replay: { unavailable: string; loading: string } };
    expect(en.replay.unavailable).toBe('UNAVAILABLE — intraday bars not observed');
    const panel = read('components/replay/BarReplayPanel.tsx');
    expect(panel).toContain("t('replay.unavailable')");
    expect(panel).toContain("current?.source === 'unavailable'");
    // Live probe 2026-12-31 (ECS deployment): /api/v1/bars?asset=bonds&symbol=IN10YS
    // → source "unavailable", sourceLabel "no mapped intraday instrument …" —
    // the panel renders the unavailable state, not LOADING BARS….
  });
});

describe('BondDetailClient — risk notice, staleness inputs and per-field Unavailable whys', () => {
  const PAGE = read('components/bonds/BondDetailClient.tsx');

  it('the yield presentation carries the never-risk-free notice', () => {
    expect(PAGE).toContain('Never risk-free — carries duration risk');
  });

  it('the observation time and the display clock feed the presentation', () => {
    expect(PAGE).toContain('const observedIso = livePriceData?.lastUpdated ?? null;');
    expect(PAGE).toContain('bondQuotePresentation(priceSt, displayPrice, observedIso, displayNow)');
  });

  it('every unobserved metric states why — never an invented number', () => {
    expect(PAGE).toContain("['Clean Price', `—`]");
    expect(PAGE).toContain("['Modified Duration', `—`]");
    expect(PAGE).toContain("['Coupon', `—`]");
    expect(PAGE).toContain('Unavailable — no observed clean price');
    expect(PAGE).toContain('Unavailable — no observed modified duration');
    expect(PAGE).toContain('Unavailable — no observed coupon');
    expect(PAGE).toContain('Unavailable — no observed convexity');
    expect(PAGE).toContain('Unavailable — no observed DV01');
  });

  it('the ±100 bps rate-shock table is unavailable with its reason', () => {
    expect(PAGE).toContain('±100 bps Rate Shock');
    expect(PAGE).toContain('needs an observed modified duration and convexity');
  });

  it('credit quality is the registry identity, not a CRA rating', () => {
    expect(PAGE).toContain('No observed credit quality');
  });
});

describe('Story/Pro coherence (C36) — one observation for the IN 10Y field', () => {
  it('the shell binds the IN 10Y value and its as-of to the same entry', () => {
    const SHELL = read('components/storybook/StorybookShell.tsx');
    expect(SHELL).toContain('in10yAsOf');
    expect(SHELL).toContain('comparativeFor(asset, symbol)');
  });

  it('the bond page hands the client the regeneration clock', () => {
    // the stock page's isrRenderClock() pattern — the impure-call lint rule
    // stays clean and the clock is still read once per regeneration
    expect(read('app/bonds/[symbol]/page.tsx')).toContain('renderedAtMs={isrRenderClock()}');
  });
});
