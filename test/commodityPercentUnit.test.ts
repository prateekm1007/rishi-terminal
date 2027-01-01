/**
 * A percent-formatted metric carries no "%" unit (task
 * commodity-percent-unit, 2026-12-31). Live defect: `/commodities/WTI`
 * rendered `−3.26% %` (day's change) and `32.3% %` (52-week position) —
 * `fmtSigned(_, true)`/`fmtPct1` already append "%", and the metric row set
 * `unit: "%"`, which the renderer prints after the value.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const VIEW = readFileSync(join(process.cwd(), 'components', 'commodityWorkspace', 'CommodityWorkspaceView.tsx'), 'utf8');

describe('the percent metrics carry no % unit', () => {
  it('bites: no metric row pairs a percent-formatted value with a "%" unit', () => {
    expect(VIEW).not.toContain('fmtSigned(quote.percentage_change, true), unit: "%"');
    expect(VIEW).not.toContain('fmtPct1(range.range_position_pct), unit: "%"');
    // and no metric row anywhere pairs a %-appending formatter with a "%" unit
    expect(VIEW).not.toMatch(/fmtSigned\([^)]*, true\), unit: "%"/);
    expect(VIEW).not.toMatch(/fmtPct1\([^)]*\), unit: "%"/);
  });

  it('positive control: the rows exist and the renderer appends the unit only when set', () => {
    expect(VIEW).toContain('fmtSigned(quote.percentage_change, true), unit: null');
    expect(VIEW).toContain('fmtPct1(range.range_position_pct), unit: null');
    expect(VIEW).toContain('{m.value}{m.unit ? ` ${m.unit}` : ""}');
  });

  it('the unit-carrying rows keep theirs (price rows keep the quote unit)', () => {
    expect(VIEW).toMatch(/changeAbs[\s\S]{0,120}fmtSigned\(quote\.absolute_change, false\), unit,/);
    expect(VIEW).toMatch(/low52w[\s\S]{0,120}fmt2\(range\.low_52w\), unit,/);
  });
});
