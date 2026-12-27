import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  isNseTransport,
  resolveSymbolQuote,
  sessionCandidateFor,
} from '@/lib/quoteResolution';

/**
 * Audit 2026-12-27 (P0): production served TWO prices for one stock on one
 * day — ADANIENT ₹2,286.8 on the homepage (NSE 24 Dec snapshot) and ₹2,674.5
 * from /api/prices (Yahoo, observed 23 Nov); GRASIM ₹3,123.4 vs ₹3,076.4.
 * The homepage read the movers snapshot, the stock page read the quote cache,
 * and nothing decided between them.
 *
 * Fail-first: with the pre-fix inputs below the two surfaces disagreed; the
 * resolver does not exist on `origin/main`.
 */

const WINDOW = 1800;
const NOW = Date.parse('2026-12-24T10:30:00.000Z');

const SESSION = { value: 2286.8, asOf: '2026-12-24T10:00:00.000Z', source: 'nse-movers' };
const STALE_CACHE = { value: 2674.5, asOf: '2026-11-23T09:42:00.000Z', source: 'yahoo-bulk' };

describe('resolveSymbolQuote — the newest observation wins', () => {
  it('picks the NSE session row over a month-old cache row (ADANIENT)', () => {
    const r = resolveSymbolQuote({ session: SESSION, cache: STALE_CACHE }, { nowMs: NOW, freshWindowS: WINDOW });
    expect(r.value).toBe(2286.8);
    expect(r.source).toBe('nse-movers');
    expect(r.asOf).toBe('2026-12-24T10:00:00.000Z');
    expect(r.authority).toBe('nse');
  });

  it('picks the fresher cache row when the snapshot is the older one (GRASIM, reversed)', () => {
    const r = resolveSymbolQuote(
      {
        session: { value: 3123.4, asOf: '2026-11-23T09:45:00.000Z', source: 'nse-movers' },
        cache: { value: 3076.4, asOf: '2026-12-24T10:00:00.000Z', source: 'yahoo-bulk' },
      },
      { nowMs: NOW, freshWindowS: WINDOW },
    );
    expect(r.value).toBe(3076.4);
    expect(r.authority).toBe('unofficial');
  });

  it('prefers a timestamped observation over an undated one', () => {
    const r = resolveSymbolQuote(
      {
        session: { value: 100, asOf: null, source: 'nse-movers' },
        cache: { value: 101, asOf: '2026-12-24T10:00:00.000Z', source: 'yahoo-bulk' },
      },
      { nowMs: NOW, freshWindowS: WINDOW },
    );
    expect(r.value).toBe(101);
  });

  it('breaks a timestamp tie in favour of the licensed NSE transport', () => {
    const asOf = '2026-12-24T10:00:00.000Z';
    const r = resolveSymbolQuote(
      {
        session: { value: 200, asOf, source: 'nse-movers' },
        cache: { value: 201, asOf, source: 'yahoo-bulk' },
      },
      { nowMs: NOW, freshWindowS: WINDOW },
    );
    expect(r.value).toBe(200);
    expect(r.authority).toBe('nse');
  });

  it('is order-independent (same answer whichever way the inputs are named)', () => {
    const a = resolveSymbolQuote({ session: STALE_CACHE, cache: SESSION }, { nowMs: NOW, freshWindowS: WINDOW });
    const b = resolveSymbolQuote({ session: SESSION, cache: STALE_CACHE }, { nowMs: NOW, freshWindowS: WINDOW });
    expect(a.value).toBe(b.value);
    expect(a.source).toBe(b.source);
  });

  it('returns unavailable — never 0 — when nothing usable was observed', () => {
    for (const input of [
      {},
      { session: null, cache: null },
      { session: { value: null, asOf: null, source: null }, cache: { value: 0, asOf: null, source: 'yahoo-bulk' } },
      { session: { value: Number.NaN, asOf: null, source: null } },
      { session: { value: -5, asOf: '2026-12-24T10:00:00.000Z', source: 'nse-movers' } },
    ]) {
      const r = resolveSymbolQuote(input, { nowMs: NOW, freshWindowS: WINDOW });
      expect(r.value).toBeNull();
      expect(r.status).toBe('unavailable');
      expect(r.authority).toBe('none');
    }
  });

  it('labels freshness from the observation’s age, never from the serve time', () => {
    const fresh = resolveSymbolQuote({ session: SESSION }, { nowMs: NOW, freshWindowS: WINDOW });
    expect(fresh.status).toBe('fresh');
    const old = resolveSymbolQuote(
      { cache: STALE_CACHE },
      { nowMs: NOW, freshWindowS: WINDOW },
    );
    expect(old.status).toBe('delayed');
    // a future timestamp is not fresh (clock-skewed provenance proves nothing)
    const future = resolveSymbolQuote(
      { cache: { value: 10, asOf: '2027-01-01T00:00:00.000Z', source: 'yahoo-bulk' } },
      { nowMs: NOW, freshWindowS: WINDOW },
    );
    expect(future.status).toBe('delayed');
  });

  it('recognises the licensed NSE transport ids only', () => {
    expect(isNseTransport('nse')).toBe(true);
    expect(isNseTransport('nse-movers')).toBe(true);
    expect(isNseTransport('nse_quote')).toBe(true);
    expect(isNseTransport('yahoo-bulk')).toBe(false);
    expect(isNseTransport('wns-nse')).toBe(false);
    expect(isNseTransport(null)).toBe(false);
    expect(isNseTransport(undefined)).toBe(false);
  });
});

describe('sessionCandidateFor — reads the pick and every panel row', () => {
  const row = (symbol: string, price: number) => ({
    symbol,
    price,
    source: 'nse-movers',
    observedAt: '2026-12-24T10:00:00.000Z',
  });

  it('finds a symbol in gainers, losers, movers or the pick', () => {
    const snap = {
      gainers: [row('ADANIENT', 2286.8)],
      losers: [row('GRASIM', 3123.4)],
      movers: [row('TCS', 4000)],
      pick: row('RELIANCE', 1218.5),
    };
    expect(sessionCandidateFor('ADANIENT', snap)?.value).toBe(2286.8);
    expect(sessionCandidateFor('GRASIM', snap)?.value).toBe(3123.4);
    expect(sessionCandidateFor('TCS', snap)?.value).toBe(4000);
    expect(sessionCandidateFor('RELIANCE', snap)?.value).toBe(1218.5);
    expect(sessionCandidateFor('INFY', snap)).toBeNull();
    expect(sessionCandidateFor('ADANIENT', null)).toBeNull();
  });

  it('is case-insensitive on the symbol', () => {
    const snap = { gainers: [row('ADANIENT', 2286.8)], losers: [], movers: [], pick: null };
    expect(sessionCandidateFor('adanient', snap)?.value).toBe(2286.8);
  });
});

describe('every price surface runs through the ONE rule', () => {
  const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

  it('/api/prices resolves equity quotes through it', () => {
    const src = read('app/api/prices/route.ts');
    expect(src).toContain('resolveSymbolQuote');
    expect(src).toContain('sessionCandidateFor');
    expect(src).toContain('recordServe'); // positive control: the route is intact
  });

  it('the stock page resolves its hero/peer quote through it', () => {
    const src = read('app/stock/[symbol]/page.tsx');
    expect(src).toContain('resolveSymbolQuote');
    expect(src).toContain('sessionCandidateFor');
    expect(src).toContain('serveCachedQuotes'); // positive control
  });
});
