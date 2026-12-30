/**
 * v8.8 §05 — the stock detail is a chart-first workspace with distinct,
 * single-scroll sections and anchor navigation. The former eight section
 * tabs rendered look-alike bodies (overview and fundamentals were the same
 * verdict block + metrics table; "price-action" showed quarterly results).
 * Fail-first on main: subtabs.ts exposed the eight-tab strip for /stock/*,
 * StockPageClient switched bodies on `activeTab`, and the Storybook island
 * came first.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { subTabsForPath } from '../lib/shell/subtabs';
import { STOCK_DETAIL_SECTIONS } from '../components/stock/detail/StockWorkspace';

const read = (p: string) => readFileSync(p, 'utf8');

describe('v8.8 §05 — no look-alike tabs on the stock page', () => {
  it('the shell shows no section tab strip on /stock/* (the workspace has its own anchor navigation)', () => {
    expect(subTabsForPath('/stock/RELIANCE')).toEqual([]);
    expect(subTabsForPath('/stock/TCS?tab=technicals')).toEqual([]);
    // CONTROL: other sections keep their strips
    expect(subTabsForPath('/lab').length).toBe(5);
    expect(subTabsForPath('/pulse').length).toBe(11);
  });

  it('StockPageClient no longer switches bodies on a tab and renders the workspace, the anchor nav and the sections in spec order', () => {
    const c = read('components/stock/StockPageClient.tsx');
    expect(c).not.toMatch(/activeTab/);
    expect(c).not.toMatch(/setActiveTab/);
    expect(c).toMatch(/<StockChartArea stock=\{stock\} quote=\{quote\} valuation=\{valuation\} verdict=\{verdictFace\} \/>/);
    expect(c).toMatch(/<AnchorNav \/>/);
    const order = STOCK_DETAIL_SECTIONS.map((s) => c.indexOf(`id="${s.id}"`));
    const inClient = order.slice(0, 7);
    expect(inClient.every((i) => i > 0), 'every section id is present').toBe(true);
    expect([...inClient].sort((a, b) => a - b)).toEqual(inClient);
  });

  it('legacy ?tab= links still land somewhere sensible (no route breaks)', () => {
    const c = read('components/stock/StockPageClient.tsx');
    for (const tab of ['overview', 'fundamentals', 'technicals', 'technical', 'price-action', 'wisdom', 'chat', 'evidence', 'peers']) {
      expect(c, `legacy tab ${tab} is unmapped`).toMatch(new RegExp(`\\n\\s+'?${tab.replace('-', '\\-')}'?: 'sd-sec-[a-z]+'`));
    }
  });

  it('the chart workspace is first and the Storybook shell is the last section (nothing removed)', () => {
    const page = read('app/stock/[symbol]/page.tsx');
    const client = page.indexOf('<StockPageClient');
    const story = page.indexOf('<section id="sd-sec-story"');
    const island = page.indexOf('<StorybookIsland');
    const pro = page.indexOf('<ProDetails>');
    expect(client).toBeGreaterThan(-1);
    expect(client, 'StockPageClient (workspace + sections) must come first').toBeLessThan(story);
    expect(story).toBeLessThan(island);
    expect(island).toBeLessThan(page.indexOf('</section>', island));
    expect(page.indexOf('</section>', island)).toBeLessThan(pro);
    expect(page).toMatch(/<LedgerVerdictCard/);
    expect(page).toMatch(/<RishiCouncil/);
  });

  it('the chart area loads on demand and the server still renders the research sections (first-byte content, bundle ratchet)', () => {
    const c = read('components/stock/StockPageClient.tsx');
    expect(c).toMatch(/import\('\.\/detail\/StockWorkspace'\)\.then\(\(m\) => m\.StockChartArea\)/);
    expect(c).toMatch(/ssr: false, loading: \(\) => <div className="sd-chart-area-loading"/);
    expect(c).toMatch(/\{resolved \? <MetricsPanel resolved=\{resolved\} \/> : null\}/);
    expect(c).toMatch(/<PeerComparison stock=\{stock\} peers=\{detail\.peers\}/);
  });
});

describe('v8.8 §08 — metric-level evidence entry points', () => {
  it('every key metric group has a [data-evidence] entry point that opens the shared drawer', () => {
    const w = read('components/stock/detail/StockWorkspace.tsx');
    const c = read('components/stock/StockPageClient.tsx');
    for (const id of ['quote', 'range', 'technicals', 'fundamentals', 'verdict']) {
      expect(`${w}${c}`, `no evidence entry for ${id}`).toMatch(new RegExp(`data-evidence="${id}"`));
    }
    expect(w).toMatch(/document\.addEventListener\("click", onClick\)/);
    expect(w).toMatch(/<Drawer open onClose=\{\(\) => setOpenEvidence\(null\)\}/);
    // seven dimensions in the record, six shown per row + metric name
    for (const dim of ['Value', 'Provenance', 'Freshness', 'Value type', 'Observation', 'Calculation', 'Known limitations']) {
      expect(w, `evidence drawer lacks the ${dim} dimension`).toMatch(new RegExp(`<td>${dim}`));
    }
  });

  it('candles are offered only when every bar is genuine OHLC (the OHLCV rule)', () => {
    const w = read('components/stock/detail/StockWorkspace.tsx');
    expect(w).toMatch(/const candlesAvailable = series\.candleBasis === "ohlc";/);
    expect(w).toMatch(/disabled=\{!candlesAvailable\} data-sd-mode-btn="candles"/);
    expect(w).toMatch(/close-only series — shown as a line, never as candles/);
    expect(w).toMatch(/some bars lack open\/high\/low — shown as a line, never as candles/);
  });
});
