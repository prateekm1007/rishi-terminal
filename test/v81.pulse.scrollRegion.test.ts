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
  'components/pulse/FxShockSlider.tsx',
  'components/pulse/YieldCurveChart.tsx',
  'components/pulse/SectorBars.tsx',
  'components/pulse/RRGChart.tsx',
  'components/pulse/BreadthDonut.tsx',
  'components/pulse/LensReads.tsx',
  // 2027-01-01 (locked 6-tab redesign): the tab surfaces moved into
  // components — their wide tables ride the SAME focusable ScrollRegion.
  'components/pulse/sixTab/PulseOverview.tsx',
  'components/pulse/sixTab/PulseGlobal.tsx',
  'components/pulse/sixTab/PulseSectors.tsx',
  'components/pulse/sixTab/PulseMacro.tsx',
  'components/pulse/sixTab/PulseDeals.tsx',
  'components/pulse/sixTab/PulseEvidence.tsx',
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
    expect(regions).toBe(9); // FX impacts, yield curve + the six-tab surfaces: sector moves, block deals, freshness states, World Bank annuals, withdrawn indicators, crypto desk, forex desk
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
