/**
 * The Markets tab-strip vocabulary (task pulse-tab-count, 2026-12-31;
 * updated by pulse-shell-6tab, 2027-01-01). The strip the shell renders is
 * the exported MARKETS_TABS list; the /pulse page no longer prints a
 * tab-count badge (the "All N tabs" line died with the 11-tab strip —
 * the six owner-locked tabs are labeled by the strip itself).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { MARKETS_TABS, subTabsForPath } from '../lib/shell/subtabs';

const PAGE = readFileSync(join(process.cwd(), 'app', 'pulse', 'page.tsx'), 'utf8');

describe('Markets tab strip count', () => {
  it('the strip the shell renders for /pulse is the exported list', () => {
    expect(MARKETS_TABS.length).toBe(6);
    expect(subTabsForPath('/pulse')).toHaveLength(MARKETS_TABS.length);
    expect(MARKETS_TABS.map((t) => t.label)).toEqual([
      'Overview',
      'Global',
      'Sectors',
      'Macro & Brief',
      'Block Deals',
      'Evidence',
    ]);
  });

  it('the page prints no tab-count badge (the count lives in the strip labels)', () => {
    // positive control: the surface still names itself via the i18n title
    expect(PAGE).toContain("t('pulse.title')");
    // the badge line is gone in every form
    expect(PAGE).not.toContain('MARKETS_TABS.length');
    expect(PAGE).not.toMatch(/All \d+ tabs/);
  });
});
