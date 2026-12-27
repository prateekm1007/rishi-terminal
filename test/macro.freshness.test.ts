/** AUDIT 2026-12-27: a macro figure is shown only inside its release cycle. */
import { describe, expect, it } from 'vitest';
import { macroIndicatorIsFresh, applyMacroFreshness, REPO_VALID_UNTIL_MS } from '@/lib/macro/freshness';
import type { MacroIndicator } from '@/data/economyPlus/macroData';

const ind = (label: string, value: string, asOf: string): MacroIndicator => ({
  label, value, unit: '%', trend: 'up', trendValue: 'x', signal: 'neutral', description: 'd', asOf,
});
const DEC27 = Date.UTC(2026, 11, 27);

describe('macro freshness rule', () => {
  it('CPI for Nov 2026 is current on 27 Dec 2026 and stale by mid-January 2027', () => {
    const cpi = ind('CPI Inflation', '6.17', 'Nov 2026');
    expect(macroIndicatorIsFresh(cpi, DEC27)).toBe(true);
    expect(macroIndicatorIsFresh(cpi, Date.UTC(2027, 0, 20))).toBe(false);
  });

  it('October core CPI is already past its cycle on 27 Dec 2026 and is hidden', () => {
    const core = ind('Core CPI', '4.5', 'Oct 2026');
    expect(macroIndicatorIsFresh(core, DEC27)).toBe(false);
    expect(applyMacroFreshness([core], DEC27)[0].value).toBe('—');
  });

  it('GDP Q2 FY27 is current in late December and stale after mid-February 2027', () => {
    const gdp = ind('GDP Growth', '7.9', 'Q2 FY27');
    expect(macroIndicatorIsFresh(gdp, DEC27)).toBe(true);
    expect(macroIndicatorIsFresh(gdp, Date.UTC(2027, 2, 1))).toBe(false);
  });

  it('repo rate is valid until the 5 Feb 2027 MPC decision, then hidden', () => {
    const repo = ind('RBI Repo Rate', '6.00', 'Dec 2026');
    expect(macroIndicatorIsFresh(repo, DEC27)).toBe(true);
    expect(macroIndicatorIsFresh(repo, REPO_VALID_UNTIL_MS + 1)).toBe(false);
  });

  it('a figure with no as-of label or a dash is never shown', () => {
    expect(macroIndicatorIsFresh(ind('M3', '—', '—'), DEC27)).toBe(false);
    expect(macroIndicatorIsFresh(ind('X', '1', 'sometime'), DEC27)).toBe(false);
  });
});
