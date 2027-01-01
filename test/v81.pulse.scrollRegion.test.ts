/**
 * WCAG 2.2 AA — axe `scrollable-region-focusable` on the Pulse tabs.
 *
 * The 36-combo Pulse probe (nine tabs × 1440/390 × light/dark) found four
 * scrollable regions at 390 px that keyboard users could not reach
 * (overview, currency ×2, breadth, blocks); 1440 px was clean, so the
 * desktop-only CI axe smoke never saw them. Fail-first on the pre-fix
 * branch: every wide table sat in a bare `<div className="tbl-wrap">`.
 */
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { ScrollRegion } from '../components/pulse/ScrollRegion';

const PULSE_FILES = [
  'app/pulse/page.tsx',
  // PR 3 (pulse-macro-deals-evidence) replaced FxShockSlider / YieldCurveChart
  // with the rebuilt Macro & Brief / Block Deals / Evidence tabs; PR 2
  // (pulse-global-sectors) replaced SectorBars and the legacy breadth panes
  // with GlobalTab / SectorsTab. Every Pulse file that renders a table today
  // is listed — the deleted files left the tree, they are not skipped.
  'components/pulse/MacroBriefTab.tsx',
  'components/pulse/DealsTab.tsx',
  'components/pulse/EvidenceTab.tsx',
  'components/pulse/GlobalTab.tsx',
  'components/pulse/SectorsTab.tsx',
  'components/pulse/RRGChart.tsx',
  'components/pulse/LensReads.tsx',
];

describe('Pulse scroll containers are keyboard-reachable (scrollable-region-focusable)', () => {
  it('FAIL-FIRST: no Pulse file opens a scroll container without the focusable ScrollRegion', () => {
    for (const f of PULSE_FILES) {
      const src = readFileSync(f, 'utf8');
      expect(src, `${f} has a bare tbl-wrap div`).not.toMatch(/<div[^>]*className="tbl-wrap"/);
    }
  });

  it('every tbl-wrap in the Pulse tab files is a ScrollRegion (labelled, region, tabIndex 0)', () => {
    let regions = 0;
    for (const f of PULSE_FILES) {
      const src = readFileSync(f, 'utf8');
      regions += (src.match(/<ScrollRegion\b/g) ?? []).length;
      expect(src, `${f} uses tbl-wrap outside ScrollRegion`).not.toMatch(/className=\{?[^\n]*tbl-wrap/);
    }
    // Verbatim count on the merged tree (PR 2 + PR 3 of the six-tab stack):
    // crypto + forex tables (GlobalTab), sector table (SectorsTab), annual
    // baseline, high-frequency, FX impacts (MacroBriefTab), block deals
    // (DealsTab), freshness states (EvidenceTab).
    expect(regions).toBe(8);
  });

  it('ScrollRegion renders role=region, an aria-label and tabIndex=0, keeping the tbl-wrap class and style', () => {
    // vitest collects *.test.ts only (no JSX): the same tree via createElement.
    const html = renderToStaticMarkup(
      createElement(
        ScrollRegion,
        { label: 'Currency sensitivity matrix', style: { marginTop: 8 } },
        createElement('table', { className: 'tbl' }, createElement('tbody', null, createElement('tr', null, createElement('td', null, 'x')))),
      ),    );
    expect(html).toMatch(/^<div class="tbl-wrap" role="region" aria-label="Currency sensitivity matrix — scrolls horizontally" tabindex="0" style="margin-top:8px" data-scroll-region="true">/);
    expect(html).toContain('<table class="tbl">');
  });

  it('the focus ring is styled so a keyboard user can see which region scrolls', () => {
    expect(readFileSync('app/v81.css', 'utf8')).toMatch(/\.v81 \.tbl-wrap:focus-visible \{ outline: 2px solid var\(--accent\)/);
  });
});
