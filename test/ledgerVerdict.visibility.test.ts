import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { LedgerVerdictCard } from '@/components/stock/LedgerVerdictCard';
import type { ProducedVerdict } from '@/lib/verdicts/types';

/**
 * Audit 2026-12-27 (P0): "The homepage reports 3 verdicts on live data, while
 * stock pages compute verdicts only from seed data (so those 3 never appear)."
 *
 * Fail-first: before this round no stock page read the ledger at all — the
 * card, `readVerdictForSymbol` and the mount do not exist on origin/main, so
 * each assertion below fails there.
 */

const VERDICT: ProducedVerdict = {
  symbol: 'INFY',
  name: 'Infosys',
  consensus: 63,
  category: 'Balanced Risk-Reward',
  dataQuality: 'delayed',
  fieldSources: { pe: 'live', roe: 'live' },
  fieldValues: { pe: 24.1, roe: 31 },
  engineVersion: 'rishi-merit-v1',
  fundamentalsSource: 'Screener.in (unofficial)',
  baseline: { price: 1500.5, source: 'yahoo-bulk', observedAt: '2026-12-27T05:00:00.000Z' },
  producedAt: '2026-12-27T05:31:00.000Z',
  istDate: '2026-12-27',
};

describe('LedgerVerdictCard — the record the home page counted, on the page itself', () => {
  const html = renderToStaticMarkup(React.createElement(LedgerVerdictCard, { verdict: VERDICT }));

  it('renders the ledger’s own consensus, category and day', () => {
    expect(html).toContain('data-ledger-verdict-symbol="INFY"');
    expect(html).toContain('>63<');
    expect(html).toContain('Balanced Risk-Reward');
    expect(html).toContain('2026-12-27');
  });

  it('names the transport that served the inputs, official or not', () => {
    expect(html).toContain('Screener.in (unofficial)');
    expect(html).toContain('engine rishi-merit-v1');
  });

  it('states plainly that the number is not recomputed from this page’s seed data', () => {
    expect(html).toContain('illustrative seed data');
    expect(html).toContain('does not recompute a verdict');
    expect(html).toContain('not investment advice');
  });

  it('renders an em dash — never a guess — for an absent transport', () => {
    const html2 = renderToStaticMarkup(
      React.createElement(LedgerVerdictCard, { verdict: { ...VERDICT, fundamentalsSource: null, engineVersion: 'unrecorded' } }),
    );
    expect(html2).toContain('fundamentals via —');
    expect(html2).not.toContain('null');
  });

  it('is a server component (zero first-load JS)', () => {
    const src = readFileSync(resolve(process.cwd(), 'components/stock/LedgerVerdictCard.tsx'), 'utf8');
    expect(src.startsWith("'use client'")).toBe(false);
    expect(src).toContain('import "server-only"');
  });
});

describe('the stock page mounts it exactly when its own verdicts are suppressed', () => {
  const page = readFileSync(resolve(process.cwd(), 'app/stock/[symbol]/page.tsx'), 'utf8');

  it('reads the permanent record for this symbol', () => {
    expect(page).toContain('readVerdictForSymbol');
    // positive control: the seed path is still there, so the absence checks bite
    expect(page).toContain('InsufficientDataRecord');
  });

  it('gates the card on the page’s own verdict gate', () => {
    expect(page).toContain('showLedgerVerdict');
    expect(page).toContain('!verdictsAllowed(consensus.dataQuality)');
    expect(page).toContain('<LedgerVerdictCard verdict={ledgerVerdict} />');
  });

  it('does not recompute the ledger score from page metrics', () => {
    // The card's value is the recorded consensus — the page must not pass a
    // freshly computed score into it.
    expect(page).not.toMatch(/<LedgerVerdictCard[^>]*consensus=/);
  });
});
