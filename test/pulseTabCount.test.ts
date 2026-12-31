/**
 * The Markets tab strip count — SUPERSEDED (founder TRACK A, locked
 * 6-tab "WSJ meets Storybook" design, 2027-01-01).
 *
 * History: the badge task (2026-12-31) made the "All N tabs" badge read
 * the rendered list (live defect: "All 9" beside an 11-tab strip). The
 * locked redesign REPLACES the fragmented 11/12-entry strip with the SIX
 * canonical tabs and REMOVES the count badge entirely (the route hint
 * `/pulse?tab=<tab>` replaces it) — so this pin now enforces the six:
 *
 *   Overview · Global · Sectors · Macro & Brief · Block Deals · Evidence
 *
 * The parity intent SURVIVES: the strip the shell renders is still the
 * exported list (subTabsForPath), and the page's tab bar renders the
 * SAME six from its own PULSE_TABS constant — three surfaces, one set.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { MARKETS_TABS, subTabsForPath } from '../lib/shell/subtabs';

const PAGE = readFileSync(join(process.cwd(), 'app', 'pulse', 'page.tsx'), 'utf8');

describe('Markets tab strip — the locked six', () => {
  it('the strip the shell renders for /pulse is the exported list of exactly SIX', () => {
    expect(MARKETS_TABS.length).toBe(6);
    expect(subTabsForPath('/pulse')).toHaveLength(MARKETS_TABS.length);
    expect(MARKETS_TABS.map((t) => t.label)).toEqual([
      'Overview', 'Global', 'Sectors', 'Macro & Brief', 'Block Deals', 'Evidence',
    ]);
    // the fragmented-era entries are gone
    expect(MARKETS_TABS.map((t) => t.label)).not.toContain('World Markets');
    expect(MARKETS_TABS.map((t) => t.href)).not.toContain('/pulse/markets');
  });

  it('the page renders the SAME six from its own constant — and NO count badge', () => {
    for (const id of ['overview', 'global', 'sectors', 'macro', 'deals', 'evidence']) {
      expect(PAGE, `page must declare the ${id} tab`).toContain(`'${id}'`);
    }
    // the "All N tabs" badge is retired with the fragmented strip
    expect(PAGE).not.toContain('All {MARKETS_TABS.length} tabs');
    expect(PAGE).not.toContain("import { MARKETS_TABS } from '../../lib/shell/subtabs';");
    // the route hint replaces it (the locked design's tab-bar note)
    expect(PAGE).toContain('/pulse?tab=');
  });
});
