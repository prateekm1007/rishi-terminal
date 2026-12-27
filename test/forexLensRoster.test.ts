import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { FOREX_MACRO_RISHI_NAMES, FOREX_MACRO_RISHIS } from '@/lib/forex/roster';
import { FOREX_LENS_NAMES, forexLensDisclosure, scoreMacroRishi } from '@/lib/forex/macroLens';

/**
 * Audit 2026-12-27 (P1): the USD/INR pair detail displayed a roster without
 * Ray Dalio while naming Dalio in its consensus disclosure, its PPP prose and
 * its carry prose — a Rishi the product does not show, quoted as if it did.
 * The lens table and the disclosure are now generated from
 * `lib/forex/roster.ts`, and these gates keep them locked to it.
 */

const INPUT = {
  baseCurrency: 'USD',
  quoteCurrency: 'INR',
  spotRate: 88.4,
  pppValue: 84.0,
  interestDiff: 1.75,
  volatility: 4.2,
  change24h: 0.35,
};

describe('forex lens ↔ canonical roster', () => {
  it('has exactly one lens per roster Rishi — no orphan lens, no borrowed formula', () => {
    expect([...FOREX_LENS_NAMES].sort()).toEqual([...FOREX_MACRO_RISHI_NAMES].sort());
  });

  it('gives every roster Rishi a verdict on observed inputs', () => {
    for (const name of FOREX_MACRO_RISHI_NAMES) {
      const r = scoreMacroRishi(INPUT, name);
      expect(r.score, `${name} should score`).not.toBeNull();
      expect(r.signal).not.toBe('UNAVAILABLE');
      expect(r.comps).toHaveLength(4);
    }
  });

  it('does NOT serve cloned scores: different lenses produce different numbers', () => {
    // Before the fix every name other than Soros/Dalio fell through one
    // generic `else` branch, so Tudor Jones and Rajan were identical.
    const scores = FOREX_MACRO_RISHI_NAMES.map((n) => scoreMacroRishi(INPUT, n).score);
    expect(new Set(scores).size).toBeGreaterThan(1);
    expect(scoreMacroRishi(INPUT, 'Paul Tudor Jones').score).not.toBe(
      scoreMacroRishi(INPUT, 'Raghuram Rajan').score,
    );
  });

  it('refuses a name that is not in the roster — including Dalio', () => {
    const dalio = scoreMacroRishi(INPUT, 'Ray Dalio');
    expect(dalio.score).toBeNull();
    expect(dalio.signal).toBe('UNAVAILABLE');
    expect(dalio.reasoning).toContain('No forex macro lens');
  });

  it('returns null (never 0) when an input is unobserved', () => {
    for (const patch of [
      { spotRate: null },
      { pppValue: null },
      { pppValue: 0 },
      { interestDiff: null },
      { volatility: null },
    ]) {
      const r = scoreMacroRishi({ ...INPUT, ...patch }, 'George Soros');
      expect(r.score).toBeNull();
      expect(r.signal).toBe('UNAVAILABLE');
      expect(r.comps).toEqual([]);
    }
  });

  it('keeps an unobserved 24h change out of the prose (never "+0.00%")', () => {
    const r = scoreMacroRishi({ ...INPUT, change24h: null }, 'Stanley Druckenmiller');
    expect(r.score).not.toBeNull();
    expect(r.reasoning).toContain('unobserved');
    expect(r.reasoning).not.toContain('null');
  });

  it('generates the disclosure from the roster, first names only', () => {
    const line = forexLensDisclosure();
    for (const r of FOREX_MACRO_RISHIS) {
      expect(line).toContain(r.name.split(' ')[0]);
    }
    expect(line).not.toContain('Dalio');
    expect(line).toContain('are real analysts');
    expect(line).toContain('NOT their views');
  });
});

describe('the pair-detail component cannot reintroduce the contradiction', () => {
  const source = readFileSync(resolve(process.cwd(), 'components/forex/ForexDetailClient.tsx'), 'utf8');

  it('names no Rishi in prose and no Rishi outside the roster', () => {
    // Positive control: the file IS the pair detail and does render the
    // roster cards, so the absence checks below are not vacuous.
    expect(source).toContain('MACRO_RISHIS.map');
    expect(source).toContain('forexLensDisclosure()');
    expect(source).not.toMatch(/Dalio/);
    // No hardcoded "3 MACRO RISHI" count either — it is derived now.
    expect(source).not.toMatch(/\d+ MACRO RISHI CONSENSUS/);
    expect(source).toContain('{MACRO_RISHIS.length} MACRO RISHI CONSENSUS');
  });
});
