/**
 * W3.1 (master brief PR-W3) — Compare tab crash regression.
 *
 * Production evidence (26 Dec 2026 external cross-check): opening the Lab's
 * Compare tab with TCS on the watchlist crashed the whole tab on first
 * paint —
 *
 *   CompareTab crashed — Cannot read properties of null (reading 'split')
 *
 * Root cause: the slim index gates `tension`, `tensionSpread`, `topBull`
 * and `topBear` to null for a suppressed (seed-data) verdict
 * (`lib/scoring/slimIndex.ts`), and the matrix rows called
 * `.split(' ')` on those nulls unconditionally.
 *
 * Fail-first: at the base commit the "reads the seed row" test below
 * throws `TypeError: Cannot read properties of null (reading 'split')`,
 * and the source guard finds the two `.split(` call sites.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { getSlimIndex } from '@/lib/scoring/slimIndex';
import type { SlimStockRow } from '@/lib/transport/slimWire';
import { consensusRank, firstWord, meanObservedSpread } from '@/lib/lab/compareDisplay';

const COMPARE = readFileSync(join(process.cwd(), 'components', 'lab', 'CompareTab.tsx'), 'utf8');

/** The four fields the crash touched, as the slim index ships them. */
function judgementShape(row: SlimStockRow) {
  return {
    tension: row.tension,
    tensionSpread: row.tensionSpread,
    topBull: row.topBull?.full ?? null,
    topBear: row.topBear?.full ?? null,
  };
}

describe('Compare tab — a suppressed verdict never crashes the render', () => {
  const index = getSlimIndex();

  it('the seed index still contains an unscored record (the crash precondition)', () => {
    const unscored = index.filter((r) => r.tension === null || r.tensionSpread === null);
    expect(unscored.length, 'expected at least one suppressed-verdict row (TCS-class)').toBeGreaterThan(0);
  });

  it('formats every null judgement field as an em dash, never throws', () => {
    for (const row of index) {
      const shape = judgementShape(row);
      expect(() => firstWord(shape.tension)).not.toThrow();
      expect(() => firstWord(shape.topBull)).not.toThrow();
      expect(() => firstWord(shape.topBear)).not.toThrow();
      expect(firstWord(shape.tension)).toBeTypeOf('string');
      expect(firstWord(shape.tension).length).toBeGreaterThan(0);
    }
  });

  it('keeps a real first word when a verdict IS present', () => {
    expect(firstWord('Sharp division among the council')).toBe('Sharp');
    expect(firstWord('  ')).toBe('\u2014');
    expect(firstWord(undefined)).toBe('\u2014');
    expect(firstWord(null, 'n/a')).toBe('n/a');
  });

  it('reports no disagreement index when no spread was observed (never 0)', () => {
    const suppressed = index.filter((r) => r.tensionSpread === null);
    expect(suppressed.length).toBeGreaterThan(0);
    expect(meanObservedSpread(suppressed)).toBeNull();
    expect(meanObservedSpread([{ tensionSpread: null }, { tensionSpread: undefined }])).toBeNull();
    expect(meanObservedSpread([{ tensionSpread: 10 }, { tensionSpread: null }, { tensionSpread: 30 }])).toBe(20);
    expect(meanObservedSpread([])).toBeNull();
  });

  it('ranks an unscored consensus last instead of coercing it to 0', () => {
    expect(consensusRank(null)).toBe(-Infinity);
    expect(consensusRank(undefined)).toBe(-Infinity);
    expect(consensusRank(0)).toBe(0);
    const rows = [{ consensus: 12 }, { consensus: null }, { consensus: 40 }];
    const ranked = [...rows].sort((a, b) => consensusRank(b.consensus) - consensusRank(a.consensus));
    expect(ranked.map((r) => r.consensus)).toEqual([40, 12, null]);
  });
});

describe('Compare tab — source guard: no split() on a nullable judgement', () => {
  const code = COMPARE.split('\n')
    .filter((line) => !line.trim().startsWith('//') && !line.trim().startsWith('*'))
    .join('\n');

  it.each(['tension', 'topBull', 'topBear'])('never calls .split on %s directly', (field) => {
    expect(code).not.toMatch(new RegExp(`\\.${field}\\s*\\.split\\(`));
  });

  it('routes every judgement field through the shared null-safe helper', () => {
    expect(COMPARE).toContain('firstWord(e.tension)');
    expect(COMPARE).toContain('firstWord(e.topBull)');
    expect(COMPARE).toContain('firstWord(e.topBear)');
  });
});
