/**
 * KEY METRICS chip state derives from the analytics observation time
 * (task crypto-metrics-chip, 2026-12-31).
 *
 * Live defect at `5794bfb2`: `/crypto/BTC` hero `CACHED`, KEY METRICS `LIVE`.
 * The first test is the fail-first proof against the exact expression the page
 * used (`coinAnalytics ? 'live' : 'unavailable'`): the old mapping answers
 * LIVE for every payload below except the null one, the new one must not. The
 * last test pins the page to the helper (C32 — the gate bites on the old
 * expression reappearing in either chip site).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  ANALYTICS_HISTORY_WINDOW_MS,
  ANALYTICS_QUOTE_WINDOW_MS,
  analyticsChipState,
} from '../lib/ingest/cryptoAnalyticsPresentation';

const NOW = Date.parse('2026-12-31T08:00:00.000Z');
const iso = (msAgo: number) => new Date(NOW - msAgo).toISOString();

/** The expression components/crypto/CryptoDetailClient.tsx used before this fix. */
const oldMapping = (analytics: unknown): string => (analytics ? 'live' : 'unavailable');

describe('analyticsChipState', () => {
  it('no payload → unavailable (same as before)', () => {
    expect(analyticsChipState(null, NOW)).toBe('unavailable');
    expect(analyticsChipState(undefined, NOW)).toBe('unavailable');
    expect(oldMapping(null)).toBe('unavailable');
  });

  it('fail-first: a payload is NOT automatically LIVE — the old mapping says live for every row here', () => {
    const rows: [string, { quoteAsOf: string | null }][] = [
      ['no observation time', { quoteAsOf: null }],
      ['unparsable observation time', { quoteAsOf: 'yesterday' }],
      ['future stamp', { quoteAsOf: new Date(NOW + 60_000).toISOString() }],
      ['5 hours old', { quoteAsOf: iso(5 * 60 * 60 * 1000) }],
      ['7 hours old', { quoteAsOf: iso(ANALYTICS_HISTORY_WINDOW_MS + 60_000) }],
      ['2 days old', { quoteAsOf: iso(48 * 60 * 60 * 1000) }],
    ];
    for (const [label, payload] of rows) {
      expect(oldMapping(payload), label).toBe('live');
      expect(analyticsChipState(payload, NOW), label).not.toBe('live');
    }
  });

  it('observed inside the quote window → live', () => {
    expect(analyticsChipState({ quoteAsOf: iso(0) }, NOW)).toBe('live');
    expect(analyticsChipState({ quoteAsOf: iso(ANALYTICS_QUOTE_WINDOW_MS) }, NOW)).toBe('live');
  });

  it('older than the quote window but inside the history window → cached', () => {
    expect(analyticsChipState({ quoteAsOf: iso(ANALYTICS_QUOTE_WINDOW_MS + 1) }, NOW)).toBe('cached');
    expect(analyticsChipState({ quoteAsOf: iso(ANALYTICS_HISTORY_WINDOW_MS) }, NOW)).toBe('cached');
  });

  it('no usable observation time → reference, never live or cached', () => {
    expect(analyticsChipState({ quoteAsOf: null }, NOW)).toBe('reference');
    expect(analyticsChipState({ quoteAsOf: 'not a date' }, NOW)).toBe('reference');
    expect(analyticsChipState({}, NOW)).toBe('reference');
    expect(analyticsChipState({ quoteAsOf: new Date(NOW + 1).toISOString() }, NOW)).toBe('reference');
  });

  it('older than the history window → reference', () => {
    expect(analyticsChipState({ quoteAsOf: iso(ANALYTICS_HISTORY_WINDOW_MS + 1) }, NOW)).toBe('reference');
  });
});

describe('the page uses the helper', () => {
  const PAGE = readFileSync(join(process.cwd(), 'components', 'crypto', 'CryptoDetailClient.tsx'), 'utf8');

  it('bites: the presence-equals-LIVE expression is gone from both chip sites', () => {
    expect(PAGE).not.toContain("coinAnalytics ? 'live' : 'unavailable'");
    // positive control: the key-metrics card and its chip sites still exist
    expect(PAGE).toContain('<span>KEY METRICS</span>');
    expect(PAGE).toContain('<span>TECHNICAL SIGNALS</span>');
    expect(PAGE.match(/<ProvenanceChip/g)?.length).toBeGreaterThanOrEqual(3);
  });

  it('imports and uses analyticsChipState', () => {
    expect(PAGE).toContain("from '../../lib/ingest/cryptoAnalyticsPresentation'");
    expect(PAGE).toContain('analyticsChipState(coinAnalytics');
  });
});
