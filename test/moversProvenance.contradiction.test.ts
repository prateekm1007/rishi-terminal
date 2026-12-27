import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { MoversPanel } from '@/components/dashboard/MoversPanel';
import { moversProvenanceLines } from '@/lib/movers/presentation';

/**
 * Audit 2026-12-27 (P0): the homepage movers card was credited to NSE while
 * the footnote under it still read "…0 tracked symbols observed (Yahoo
 * Finance (unofficial) transport)". Two sources for one list, and the second
 * one reported ZERO observations about rows the reader can see.
 *
 * Fail-first: `MoversPanel` rendered both functions unconditionally, so with
 * `derivation: "nse"` the markup contained "Yahoo Finance" and the zero
 * count. The panel now renders ONE provenance list, chosen by the snapshot.
 */

const ROW = {
  kind: 'gainer' as const,
  rank: 1,
  symbol: 'RELIANCE',
  name: 'Reliance Industries',
  price: 1218.5,
  changePct: 3.25,
  volume: 1_000_000,
  source: 'nse-movers',
  observedAt: '2026-12-24T10:00:00.000Z',
};

const SNAP = {
  gainers: [ROW],
  losers: [],
  movers: [],
  moversDerivation: 'computed' as const,
  moversUniverseObserved: 0,
  derivation: 'nse' as const,
  nseUniverse: 'NIFTY',
  pick: null,
  universeObserved: null,
  writtenAt: '2026-12-24T10:05:00.000Z',
};

function asToday(snapshot: unknown) {
  return { snapshot, stale: false, labelText: 'Last session' } as unknown as Parameters<typeof MoversPanel>[0]['movers'];
}

describe('movers provenance — one source per rendered list', () => {
  it('an NSE-credited card never carries a Yahoo line or a zero-observation count', () => {
    const html = renderToStaticMarkup(React.createElement(MoversPanel, { movers: asToday(SNAP) }));
    expect(html).toContain('NSE'); // positive control: the NSE line IS rendered
    expect(html).not.toContain('Yahoo');
    expect(html).not.toContain('0 tracked symbols observed');
    expect(html).toContain('no tracked symbols were observed this session');
  });

  it('the computed path still discloses its observed count and transport', () => {
    const lines = moversProvenanceLines({
      derivation: 'computed',
      universeObserved: 412,
      nseUniverse: null,
      moversDerivation: 'computed',
      moversUniverseObserved: 836,
    }, ['yahoo']);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('412 tracked symbols observed');
    expect(lines[1]).toContain('836 tracked symbols observed');
    // Audit 2026-12-27: the transport is credited from the rows shown.
    expect(lines[1]).toContain('Yahoo Finance (unofficial)');
  });

  it('a null observation count is reported as absent, never as zero performed work', () => {
    const lines = moversProvenanceLines({
      derivation: 'nse',
      universeObserved: null,
      nseUniverse: 'ALL',
      moversDerivation: 'computed',
      moversUniverseObserved: null,
    });
    expect(lines).toHaveLength(2);
    expect(lines.join(' ')).not.toContain('Yahoo');
    expect(lines[1]).not.toMatch(/\b0\b|null/);
  });

  it('the NSE line states the universe that served', () => {
    const lines = moversProvenanceLines({
      derivation: 'nse',
      universeObserved: null,
      nseUniverse: 'NIFTY',
      moversDerivation: null,
      moversUniverseObserved: null,
    });
    expect(lines[0]).toContain('Nifty 50');
    expect(lines[0]).toContain('NSE/MD/DATA/PERM/2026/0847');
  });
});
