/**
 * The /pulse "All N tabs" badge counts the tabs that are actually rendered
 * (task pulse-tab-count, 2026-12-31). Live at `5794bfb2`: the badge read
 * `All 9 tabs` beside an 11-tab strip (Crypto and Forex had been added).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { MARKETS_TABS, subTabsForPath } from '../lib/shell/subtabs';

const PAGE = readFileSync(join(process.cwd(), 'app', 'pulse', 'page.tsx'), 'utf8');

describe('Markets tab strip count', () => {
  it('the strip the shell renders for /pulse is the exported list', () => {
    expect(MARKETS_TABS.length).toBeGreaterThanOrEqual(11);
    expect(subTabsForPath('/pulse')).toHaveLength(MARKETS_TABS.length);
    expect(MARKETS_TABS.map((t) => t.label)).toEqual(expect.arrayContaining(['Crypto', 'Forex', 'Overview']));
  });

  it('fail-first: the hard-coded "9" disagrees with the list; the badge is derived now', () => {
    expect('All 9 tabs').not.toBe(`All ${MARKETS_TABS.length} tabs`);
    expect(PAGE).not.toContain('All 9 tabs');
    // positive control: the badge still exists and reads the list length
    expect(PAGE).toContain('All {MARKETS_TABS.length} tabs');
    expect(PAGE).toContain("import { MARKETS_TABS } from '../../lib/shell/subtabs';");
  });
});
