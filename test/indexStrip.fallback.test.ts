import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { IndexStripPanel } from '@/components/dashboard/IndexStripPanel';
import { indexStripFallbackFace, type IndexStripRowFace } from '@/lib/markets/indexStrip';

/**
 * Audit 2026-12-27 (P0): "Nifty 50 reads 25,280.40 in one slot and 'no source
 * yet' in another on the same render."
 *
 * Root cause: the stats tile reads the shared quote cache; the Today strip
 * read ONLY the index_strip snapshot. When the warmer had not written the
 * strip yet, one page showed two answers for one number.
 *
 * Fail-first: `IndexStripPanel` had no fallback prop, so with an empty
 * snapshot the NIFTY 50 slot rendered "no NSE observation yet" no matter what
 * the quote cache held.
 */

const FACE: IndexStripRowFace = {
  symbol: 'NIFTY 50',
  valueText: '25,280.40',
  changeText: '+0.42%',
  sourceLabel: 'Source: Yahoo Finance (unofficial)',
  asOfText: '15:30 IST',
};

describe('indexStripFallbackFace — fail-closed mapping of a quote entry', () => {
  it('maps a sourced observation to a face with the transport’s own label', () => {
    const face = indexStripFallbackFace('NIFTY 50', {
      price: 25280.4,
      changePercent24h: 0.42,
      source: 'yahoo-bulk',
      lastUpdated: '2026-12-24T10:00:00.000Z',
    });
    expect(face?.valueText).toBe('25,280.40');
    expect(face?.changeText).toBe('+0.42%');
    expect(face?.sourceLabel).toBe('Source: Yahoo Finance (unofficial)');
  });

  it('uses the NSE wording when NSE actually served the value', () => {
    const face = indexStripFallbackFace('NIFTY 50', {
      price: 25280.4,
      changePercent24h: null,
      source: 'nse-movers',
      lastUpdated: '2026-12-24T10:00:00.000Z',
    });
    // sourceDisplayName already emits the letter-prescribed wording.
    expect(face?.sourceLabel).toBe('Source: NSE');
    // an undisclosed change is "—", never 0.00%
    expect(face?.changeText).toBe('—');
  });

  it('refuses to render a number without a source (FD-15)', () => {
    expect(indexStripFallbackFace('NIFTY 50', { price: 25280.4, source: null })).toBeNull();
    expect(indexStripFallbackFace('NIFTY 50', { price: 25280.4 })).toBeNull();
  });

  it('refuses absent, zero or non-finite levels', () => {
    const src = { source: 'yahoo-bulk' };
    expect(indexStripFallbackFace('NIFTY 50', null)).toBeNull();
    expect(indexStripFallbackFace('NIFTY 50', { ...src, price: null })).toBeNull();
    expect(indexStripFallbackFace('NIFTY 50', { ...src, price: 0 })).toBeNull();
    expect(indexStripFallbackFace('NIFTY 50', { ...src, price: Number.NaN })).toBeNull();
  });

  it('never invents an as-of: no observation time is disclosed as such', () => {
    const face = indexStripFallbackFace('NIFTY 50', {
      price: 25280.4,
      source: 'yahoo-bulk',
      lastUpdated: null,
    });
    expect(face?.asOfText).toBe('as-of not disclosed');
  });
});

describe('IndexStripPanel — one NIFTY 50 level per page', () => {
  it('fills the slot from the quote when the snapshot has no row', () => {
    const html = renderToStaticMarkup(
      React.createElement(IndexStripPanel, { indices: null, fallback: [FACE] }),
    );
    expect(html).toContain('25,280.40');
    expect(html).toContain('Source: Yahoo Finance (unofficial)');
    expect(html).toContain('data-index-fallback="NIFTY 50"');
    // the split-state wording must be gone for that slot
    expect(html).not.toContain('NIFTY 50 — no NSE observation yet');
    // the SENSEX slot, which has no fallback, keeps its honest empty state
    expect(html).toContain('SENSEX — no BSE observation yet');
  });

  it('prefers the strip snapshot when the warmer HAS written the row', () => {
    const html = renderToStaticMarkup(
      React.createElement(IndexStripPanel, {
        indices: {
          rows: [
            {
              symbol: 'NIFTY 50',
              source: 'nse',
              value: 25190.5,
              changePct: -0.1,
              observedAt: '2026-12-24T10:00:00.000Z',
            },
          ],
          derivation: 'nse+bse',
          writtenAt: '2026-12-24T10:00:30.000Z',
        },
        fallback: [FACE],
      }),
    );
    expect(html).toContain('25,190.50');
    expect(html).toContain('Source: NSE');
    expect(html).not.toContain('25,280.40');
    expect(html).not.toContain('data-index-fallback');
  });

  it('with neither source renders the honest empty slot and no number', () => {
    const html = renderToStaticMarkup(React.createElement(IndexStripPanel, { indices: null }));
    expect(html).toContain('no NSE observation yet');
    expect(html).toContain('no BSE observation yet');
    expect(html).not.toMatch(/\d{2},\d{3}\.\d{2}/);
  });
});
