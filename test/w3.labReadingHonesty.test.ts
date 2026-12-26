/**
 * PR-W3 (master brief, continuation) — /lab reading honesty pins.
 *
 * Live audit findings held down here:
 *  - "0/100 Low Conviction" beside "Spread: 0 · Strong Consensus" on a
 *    portfolio whose every holding is seed data (two tabs coercing null
 *    to 0, with two DIFFERENT band tables);
 *  - a rupee mark that rendered as an empty string ("Rs 1.20 Cr" beside
 *    a bare "20,000"), and a loss printed as "₹-1,234";
 *  - Stress Test labelling a zero-impact scenario "Loss: ₹0";
 *  - the bull/bear cards reading "Avg: 0" when no rishi had scored.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { readSpread, SPREAD_BANDS, SPREAD_UNAVAILABLE_LABEL } from '@/lib/lab/spread';
import { formatCurrency } from '@/components/lab/helpers';
import { stressImpactLabel } from '@/lib/portfolio/valuation';

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');

const OVERVIEW = read('components/lab/OverviewTab.tsx');
const INTEL = read('components/lab/IntelligenceTab.tsx');
const HOLDINGS = read('components/lab/HoldingsTab.tsx');
const XRAY = read('components/portfolio/PortfolioXRay.tsx');

describe('W3.4 — one spread reading, and no spread is not "Strong Consensus"', () => {
  it('a null mean is unavailable with no label claim and no verdict', () => {
    const r = readSpread(null);
    expect(r.available).toBe(false);
    expect(r.value).toBeNull();
    expect(r.label).toBe(SPREAD_UNAVAILABLE_LABEL);
    expect(r.verdict).toBeNull();
    expect(readSpread(undefined).available).toBe(false);
    expect(readSpread(Number.NaN).available).toBe(false);
  });

  it('a genuinely observed zero spread may still read Strong Consensus', () => {
    const r = readSpread(0);
    expect(r.available).toBe(true);
    expect(r.label).toBe('Strong Consensus');
  });

  it('bands are monotone by threshold', () => {
    for (let i = 1; i < SPREAD_BANDS.length; i++) {
      expect(SPREAD_BANDS[i]!.below).toBeGreaterThan(SPREAD_BANDS[i - 1]!.below);
    }
    const labels = [5, 20, 40, 60, 90].map((v) => readSpread(v).label);
    expect(labels).toEqual([
      'Strong Consensus',
      'Mild Disagreement',
      'Moderate Disagreement',
      'Significant Disagreement',
      'Sharp Division',
    ]);
  });

  it('both lab tabs read the SAME band owner', () => {
    expect(OVERVIEW).toContain("from '@/lib/lab/spread'");
    expect(INTEL).toContain("from '@/lib/lab/spread'");
    // the Intelligence tab's own band table is gone
    expect(INTEL).not.toMatch(/spread\s*<\s*80\s*\?/);
    // and Overview no longer carries its own thresholds
    expect(OVERVIEW).not.toMatch(/avgSpread\s*<\s*15\s*\?/);
  });

  it('a suppressed verdict is null on Intelligence, never 0', () => {
    expect(INTEL).not.toContain('row?.consensus ?? 0');
    expect(INTEL).not.toContain('row?.tensionSpread ?? 0');
    expect(INTEL).toContain('meanObservedSpread');
  });

  it('an all-unscored book makes no "all clear" claim', () => {
    expect(INTEL).toContain('hasObservedVerdict');
    expect(INTEL).toContain('nothing to assess');
  });

  it('the bull/bear cards never print a fabricated average', () => {
    expect(INTEL).not.toMatch(/portfolioBull\?\.avg \?\? 0/);
    expect(INTEL).not.toMatch(/portfolioBear\?\.avg \?\? 0/);
  });
});

describe('W3.5 — one rupee formatter with a correct sign', () => {
  it('renders the rupee mark, and the sign before it', () => {
    expect(formatCurrency(20000)).toBe('₹20,000');
    expect(formatCurrency(-1234)).toBe('−₹1,234');
    expect(formatCurrency(0)).toBe('₹0');
  });

  it('a missing value is an em dash, never ₹0', () => {
    expect(formatCurrency(null)).toBe('—');
    expect(formatCurrency(undefined)).toBe('—');
    expect(formatCurrency(Number.NaN)).toBe('—');
  });

  it('no lab surface keeps its own ASCII money formatter', () => {
    expect(HOLDINGS).not.toMatch(/return 'Rs '/);
    expect(HOLDINGS).toContain('formatCurrency as formatLabCurrency');
    // price cells carry the mark too
    expect(HOLDINGS).toContain("'\\u20B9' + h.avgPrice.toLocaleString('en-IN')");
  });

  it('the X-Ray cost-basis line carries the mark', () => {
    expect(XRAY).toContain("'₹' + analysis.totalCost.toLocaleString");
  });
});

describe('W3.3 — a zero-impact scenario is "Impact: ₹0", never "Loss:"', () => {
  it('the label helper separates gain, loss and no change', () => {
    expect(stressImpactLabel(981)).toBe('Gain');
    expect(stressImpactLabel(-245)).toBe('Loss');
    expect(stressImpactLabel(0)).toBe('No change');
  });

  it('the card renders the zero case as Impact', () => {
    expect(XRAY).toContain('impactLabel === "No change" ? "Impact" : impactLabel');
  });
});
