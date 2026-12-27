import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { portfolioSpreadReading, spreadLabelFor } from '@/components/lab/portfolioSpread';

// Audit 2026-12-27 Task 2 regression: empty / unobserved scores must never
// render the "Strong Consensus" label (it was emitted from avg = 0).

describe('portfolio disagreement reading — empty scores never claim consensus', () => {
  it('an empty portfolio yields no average and no label', () => {
    const r = portfolioSpreadReading([]);
    expect(r).toEqual({ avg: null, observed: 0, label: null });
  });

  it('all-unobserved spreads yield no average and no label (not 0 / Strong)', () => {
    const r = portfolioSpreadReading([null, undefined, null]);
    expect(r.avg).toBeNull();
    expect(r.label).toBeNull();
    expect(r.label).not.toBe('Strong Consensus');
  });

  it('unobserved holdings are excluded, not averaged in as zero', () => {
    // Two observed spreads of 50 and 60 -> avg 55 (Moderate), NOT dragged to 37 by a phantom 0.
    const r = portfolioSpreadReading([50, null, 60]);
    expect(r.avg).toBe(55);
    expect(r.observed).toBe(2);
    expect(r.label).toBe('Moderate Disagreement');
  });

  it('a genuinely low observed spread still reads as Strong Consensus', () => {
    expect(portfolioSpreadReading([5, 10]).label).toBe('Strong Consensus');
  });

  it('label bands are unchanged', () => {
    expect(spreadLabelFor(19)).toBe('Strong Consensus');
    expect(spreadLabelFor(20)).toBe('Mild Disagreement');
    expect(spreadLabelFor(85)).toBe('Sharp Division');
  });
});

describe('IntelligenceTab wiring — no zero-coercion of unobserved spreads', () => {
  const src = readFileSync('components/lab/IntelligenceTab.tsx', 'utf8');
  it('does not coerce an unobserved tension spread to 0', () => {
    expect(src).not.toMatch(/tensionSpread:\s*row\?\.tensionSpread\s*\?\?\s*0/);
  });
  it('derives the portfolio reading from the observed-only helper', () => {
    expect(src).toMatch(/portfolioSpreadReading\(enriched\.map/);
  });
});
