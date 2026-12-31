/**
 * The Compare philosophy row crowns a winner only from observed, positive
 * scores (task lab-compare-winner, 2026-12-31). Live defect: every all-null
 * Rishi row printed `WINNER: TCS` (the find matched `null === null`), and
 * the heatmap rendered a real `D/E: 0.00` (zero debt) as `—` because its
 * observed-test required `val > 0`.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { rowWinner } from '../components/lab/compareMatrixFormat';

describe('rowWinner', () => {
  it('fail-first: an all-null row crowns NOBODY — the old find defaulted it to the first symbol', () => {
    const row = [
      { sym: 'TCS', score: null },
      { sym: '360ONE', score: null },
    ];
    const old = row.find((r) => r.score === (row.map((x) => x.score).filter((s) => typeof s === 'number').length ? Math.max(...(row.map((x) => x.score).filter((s) => typeof s === 'number'))) : null));
    expect(old?.sym).toBe('TCS'); // the defect, reproduced
    expect(rowWinner(row)).toBeNull();
  });

  it('a row with observed scores crowns the max (ties go to the first)', () => {
    expect(rowWinner([{ sym: 'TCS', score: 61 }, { sym: '360ONE', score: 48 }])).toEqual({ sym: 'TCS', score: 61 });
    expect(rowWinner([{ sym: 'TCS', score: 48 }, { sym: '360ONE', score: 61 }])).toEqual({ sym: '360ONE', score: 61 });
    expect(rowWinner([{ sym: 'TCS', score: 55 }, { sym: '360ONE', score: 55 }])).toEqual({ sym: 'TCS', score: 55 });
  });

  it('bites: a single observed zero, or all zeros, crowns nobody (a 0 is no verdict)', () => {
    expect(rowWinner([{ sym: 'TCS', score: 0 }, { sym: '360ONE', score: null }])).toBeNull();
    expect(rowWinner([{ sym: 'TCS', score: 0 }, { sym: '360ONE', score: 0 }])).toBeNull();
  });

  it('an empty row crowns nobody', () => {
    expect(rowWinner([])).toBeNull();
  });
});

describe('the Compare tab uses the helper and the honest zero', () => {
  const TAB = readFileSync(join(process.cwd(), 'components', 'lab', 'CompareTab.tsx'), 'utf8');

  it('bites: the null === null find is gone; the heatmap observed-test no longer requires > 0', () => {
    expect(TAB).not.toContain('row.find(r => r.score === maxScore)');
    expect(TAB).toContain('const winner = rowWinner(row);');
    expect(TAB).not.toContain('Number.isFinite(c.val) && c.val > 0');
    // positive control: the philosophy table and heatmap still render
    expect(TAB).toContain("winner?.sym ?? '—'");
    expect(TAB).toContain('heatBg(');
  });
});
