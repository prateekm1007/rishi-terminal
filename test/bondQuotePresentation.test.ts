/**
 * The bond detail page labels its observation as a YIELD and binds the YTM
 * block to it (task bond-yield-label, 2026-12-31). Live defect at
 * `5794bfb2`: `/bonds/IN10YS` — `LAST OBSERVED PRICE 6.84` beside
 * `YTM · UNAVAILABLE —`.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { bondQuotePresentation, formatYieldPercent } from '../lib/bonds/quotePresentation';

describe('bondQuotePresentation', () => {
  it('a cached observation is a YIELD and is also the YTM', () => {
    const p = bondQuotePresentation('cached', 6.84);
    expect(p.headline).toBe('LAST OBSERVED YIELD');
    expect(p.yieldText).toBe('6.84%');
    expect(p.ytmState).toBe('CACHED');
  });

  it('a live observation', () => {
    const p = bondQuotePresentation('live', 5.07);
    expect(p.headline).toBe('LIVE YIELD');
    expect(p.ytmState).toBe('LIVE');
  });

  it('bites: nothing is called a price', () => {
    for (const state of ['live', 'cached', 'delayed', 'unavailable', 'static', 'derived', 'research'] as const) {
      expect(bondQuotePresentation(state, 6.84).headline).not.toMatch(/price/i);
    }
  });

  it('bites: a state without a number, or a number without an observation state, yields no YTM', () => {
    expect(bondQuotePresentation('live', null)).toMatchObject({ yieldText: '—', ytmState: 'UNAVAILABLE' });
    expect(bondQuotePresentation('cached', Number.NaN)).toMatchObject({ yieldText: '—', ytmState: 'UNAVAILABLE' });
    // a static/derived number is not an observed yield
    expect(bondQuotePresentation('static', 7.2)).toMatchObject({ yieldText: '—', ytmState: 'UNAVAILABLE', headline: 'YIELD UNAVAILABLE' });
    expect(bondQuotePresentation('unavailable', 7.2).ytmState).toBe('UNAVAILABLE');
  });

  it('the change unit is percentage points, never percent', () => {
    expect(bondQuotePresentation('live', 5).changeUnit).toBe('pp');
    expect(formatYieldPercent(6.846)).toBe("6.85%");
    expect(formatYieldPercent(null)).toBe('—');
  });
});

describe('BondDetailClient uses the helper', () => {
  const PAGE = readFileSync(join(process.cwd(), 'components', 'bonds', 'BondDetailClient.tsx'), 'utf8');

  it('bites: no price wording and no hard-coded YTM placeholder remain', () => {
    expect(PAGE).not.toContain("'LAST OBSERVED PRICE'");
    expect(PAGE).not.toContain("'LIVE PRICE'");
    expect(PAGE).not.toContain("'PRICE UNAVAILABLE'");
    expect(PAGE).not.toContain("YTM <span style={{ color: '#94A3B8' }}>· UNAVAILABLE</span>");
    expect(PAGE).not.toContain("['YTM', `—`]");
    // positive control: the quote header and the YTM block still exist
    expect(PAGE).toContain('quote.headline');
    expect(PAGE).toContain('YTM · {quote.ytmState}');
    // the YTM label carries the state ONCE (header block); the metric grid row is the plain label
    expect(PAGE).toContain('YTM · {quote.ytmState}');
    expect(PAGE).toContain("['YTM', quote.yieldText]");
    expect(PAGE.match(/YTM · /g)?.length).toBe(1);
    // the day's move reads the bond feed's yield-point delta, not the percent field
    expect(PAGE).toContain('const displayChange: number | null = livePriceData?.change ?? null;');
    expect(PAGE).not.toContain('livePriceData?.changePercent24h ?? null;');
  });

  it('imports bondQuotePresentation', () => {
    expect(PAGE).toMatch(/bondQuotePresentation[,} ].*from ['"][./@a-z]*lib\/bonds\/quotePresentation['"]/);
  });
});
