import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { STOCKS } from '@/data/stocks';
import {
  CORE_SIX,
  auditRatioDuplicates,
  renderMarkdown,
} from '../scripts/dataQuality/ratioDuplicates';

/**
 * Consultant audit 2026-12-27 (Lane B): "377 of 896 duplicate 6-ratio rows"
 * — 379 of 898 after the T8 listings (ETERNAL/JIOFIN identity-only rows
 * carry null tuples and legitimately join the duplicate census).
 * — placeholder records whose whole six-ratio tuple is identical to another
 * record's, presented beside real company data (C1/C29).
 *
 * The audit is now REPRODUCIBLE and RATCHETED:
 *   - the artifact in artifacts/data-quality/ must equal a fresh computation
 *     (so it can never go stale against the dataset);
 *   - the duplicate count may FALL, never rise (a new cloned row fails here);
 *   - the committed report says what it measured, in the same words.
 */

const ARTIFACT = resolve(process.cwd(), 'artifacts/data-quality/ratio-duplicates.json');
const REPORT = resolve(process.cwd(), 'docs/DATA_QUALITY_REPORT.md');

const stocks = STOCKS as unknown as Record<string, Record<string, unknown>>;

describe('ratio-duplicate audit', () => {
  it('measures the six core ratios the audit named', () => {
    expect([...CORE_SIX]).toEqual(['pe', 'roe', 'roce', 'de', 'opm', 'revcagr']);
  });

  it('recomputes to the committed artifact — the record is never stale', () => {
    const committed = JSON.parse(readFileSync(ARTIFACT, 'utf8'));
    const fresh = auditRatioDuplicates(stocks, committed.generatedAt);
    expect(fresh.totalRows).toBe(committed.totalRows);
    expect(fresh.duplicateRows).toBe(committed.duplicateRows);
    expect(fresh.duplicateGroups).toBe(committed.duplicateGroups);
    expect(fresh.groups.length).toBe(committed.groups.length);
  });

  it('does not allow the duplicate count to rise (ratchet on cloned fundamentals)', () => {
    const committed = JSON.parse(readFileSync(ARTIFACT, 'utf8'));
    const fresh = auditRatioDuplicates(stocks);
    expect(fresh.duplicateRows).toBeLessThanOrEqual(committed.duplicateRows);
  });

  it('counts every duplicated row exactly once and never a singleton', () => {
    const report = auditRatioDuplicates(stocks);
    const flat = report.groups.flatMap((g) => g.symbols);
    expect(new Set(flat).size).toBe(flat.length); // no row counted twice
    for (const g of report.groups) expect(g.symbols.length).toBeGreaterThan(1);
    expect(report.largestGroup).toBe(Math.max(...report.groups.map((g) => g.symbols.length)));
  });

  it('bites: a purpose-built cloned row is detected', () => {
    const fixture = {
      AAA: { pe: 10, roe: 20, roce: 25, de: 0.5, opm: 18, revcagr: 12 },
      BBB: { pe: 10, roe: 20, roce: 25, de: 0.5, opm: 18, revcagr: 12 },
      CCC: { pe: 11, roe: 20, roce: 25, de: 0.5, opm: 18, revcagr: 12 },
    };
    const report = auditRatioDuplicates(fixture, '2026-12-27T00:00:00.000Z');
    expect(report.duplicateRows).toBe(2);
    expect(report.duplicateGroups).toBe(1);
    expect(report.groups[0].symbols).toEqual(['AAA', 'BBB']);
    expect(report.totalRows).toBe(3);
  });

  it('the committed report states the count, the definition and the honest conclusion', () => {
    const committed = JSON.parse(readFileSync(ARTIFACT, 'utf8'));
    const md = readFileSync(REPORT, 'utf8');
    expect(md).toContain('six core ratios');
    expect(md).toContain(`${committed.duplicateRows}`);
    expect(md).toContain(`${committed.totalRows}`);
    expect(md).toContain('not company measurements');
    // the report is generated, not hand-edited
    expect(md).toBe(renderMarkdown(committed));
  });
});

describe('Nifty 50 universe coverage (audit 2026-12-27, Lane B)', () => {
  it('tracks the constituents the audit found missing', () => {
    for (const symbol of ['ETERNAL', 'JIOFIN', 'SHRIRAMFIN', 'TMPV', 'BAJAJ-AUTO']) {
      expect(STOCKS[symbol], `${symbol} must be a registry row`).toBeTruthy();
    }
  });

  it('carries the current names, not the pre-rename ones', () => {
    expect(STOCKS.TMPV.name).toBe('Tata Motors Passenger Vehicles');
    expect(STOCKS.SHRIRAMFIN.name).toBe('Shriram Finance');
    // the retired NSE symbols still resolve to the live rows
    const aliases = JSON.parse(readFileSync(resolve(process.cwd(), 'lib/registry/tickerAliases.json'), 'utf8'));
    expect(aliases.TATAMOTORS).toBe('TMPV');
    expect(aliases.BAJAJAUTO).toBe('BAJAJ-AUTO');
    expect(aliases.SRTRANSFIN).toBe('SHRIRAMFIN');
    expect(aliases.ZOMATO).toBe('ETERNAL');
  });
});
