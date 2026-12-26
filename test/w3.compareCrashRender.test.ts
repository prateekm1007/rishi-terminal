// PR-W3 (external consultant cross-check, 2026-12-26): /lab → Compare
// crashed on tab load with
//   "Cannot read properties of null (reading 'split')"
// The compare table rendered `e.tension.split(' ')[0]`, and EVERY row in the
// shipped 896-row slim index carries `tension: null` — so the tab did not
// crash on TCS specifically, it crashed on every symbol.
//
// The pre-existing "compare crash" suites (test/pr-s.compareCrash.test.ts,
// test/pr-s.compareNullRender.test.ts) re-implemented the aggregation math and
// never exercised this render expression, so they stayed green while the tab
// was unusable. This suite pins the actual crash site.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { tensionLead, tensionSpreadText } from '@/components/lab/helpers';
import { getSlimIndex } from '@/lib/scoring/slimIndex';

const COMPARE_SRC = readFileSync(
  resolve(__dirname, '..', 'components/lab/CompareTab.tsx'),
  'utf8',
);

describe('PR-W3: Compare renders verdict-less rows without crashing', () => {
  it('fixture is real: the whole seed universe carries tension: null', () => {
    const rows = getSlimIndex();
    expect(rows.length).toBeGreaterThan(0);
    const nullTension = rows.filter((r) => r.tension === null).length;
    // The consultant's crash was not one bad row — 896/896 were null.
    expect(nullTension).toBe(rows.length);
  });

  it('RED-first: the OLD expression throws on the shipped fixture', () => {
    const row = getSlimIndex().find((r) => r.symbol === 'TCS');
    // Exactly the removed code path: (row.tension as string).split(' ')[0]
    expect(() => (row!.tension as unknown as string).split(' ')).toThrow(
      /Cannot read properties of null/,
    );
  });

  it('tensionLead is null-safe for every missing shape', () => {
    expect(tensionLead(null)).toBe('—');
    expect(tensionLead(undefined)).toBe('—');
    expect(tensionLead('')).toBe('—');
    expect(tensionLead('   ')).toBe('—');
  });

  it('tensionLead keeps a real observation (first word)', () => {
    expect(tensionLead('High council tension')).toBe('High');
    expect(tensionLead('Sharp')).toBe('Sharp');
  });

  it('a missing spread renders — while a real 0 stays 0 (unanimous council)', () => {
    expect(tensionSpreadText(null)).toBe('—');
    expect(tensionSpreadText(undefined)).toBe('—');
    expect(tensionSpreadText(Number.NaN)).toBe('—');
    expect(tensionSpreadText(0)).toBe('0');
    expect(tensionSpreadText(42)).toBe('42');
  });

  it('the component source has no unguarded .tension.split( left', () => {
    expect(COMPARE_SRC).not.toMatch(/e\.tension\.split\(/);
    expect(COMPARE_SRC).toMatch(/tensionLead\(e\.tension\)/);
    expect(COMPARE_SRC).toMatch(/tensionSpreadText\(e\.tensionSpread\)/);
  });
});
