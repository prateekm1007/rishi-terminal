/**
 * v8.8 §05 — the stock detail is ONE chart-first workspace (the v88
 * StockDetailWorkspace fed by the symbol bundle, components/stockDetail)
 * followed by distinct, single-scroll research sections with anchor
 * navigation. The former eight section tabs rendered look-alike bodies
 * (overview and fundamentals were the same verdict block + metrics table;
 * "price-action" showed quarterly results).
 * Fail-first on main: subtabs.ts exposed the eight-tab strip for /stock/*,
 * StockPageClient switched bodies on `activeTab`, and the tabbed client sat
 * on the page below a second chart workspace.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { subTabsForPath } from '../lib/shell/subtabs';
import { STOCK_DETAIL_SECTIONS, stockDetailSection } from '../components/stock/detail/stockDetailSections';

const read = (p: string) => readFileSync(p, 'utf8');
const page = read('app/stock/[symbol]/page.tsx');
const client = read('components/stock/StockPageClient.tsx');

describe('v8.8 §05 — no look-alike tabs on the stock page', () => {
  it('the shell shows no section tab strip on /stock/* (the page has its own anchor navigation)', () => {
    expect(subTabsForPath('/stock/RELIANCE')).toEqual([]);
    expect(subTabsForPath('/stock/TCS?tab=technicals')).toEqual([]);
    // CONTROL: other sections keep their strips — /lab keeps its five
    // entries and /pulse carries the locked SIX (founder TRACK A,
    // 2027-01-01: the 11/12-entry Economy Plus strip is superseded; the
    // count control still proves non-stock sections render strips)
    expect(subTabsForPath('/lab').length).toBe(5);
    expect(subTabsForPath('/pulse').length).toBe(6);
  });

  it('StockPageClient no longer switches bodies on a tab; the page is anchor nav → one chart workspace → research sections → story', () => {
    expect(client).not.toMatch(/activeTab/);
    expect(client).not.toMatch(/setActiveTab/);
    const marks = ['<AnchorNav />', '<StockDetailWorkspaceLazy', '<StockPageClient', '<section id="sd-sec-story"', '<ProDetails>'].map((m) => page.indexOf(m));
    expect(marks.every((i) => i > 0), 'every page-level mark is present').toBe(true);
    expect(marks.every((v, i, a) => i === 0 || v > a[i - 1]), 'in spec order').toBe(true);
    // exactly ONE chart workspace on the page — never a second one below the tabs
    expect(page.match(/<StockDetailWorkspaceLazy/g)).toHaveLength(1);
    expect(page.match(/<section id="sd-sec-chart"/g)).toHaveLength(1);
    // Sections 2–6 carry their ids in the client; 7 and 8 are server-rendered slots; 9 is the page's.
    const order = ['sd-sec-fundamentals', 'sd-sec-financials', 'sd-sec-shareholding', 'sd-sec-peers', 'sd-sec-wisdom'].map((id) => client.indexOf(`id="${id}"`));
    expect(order.every((i) => i > 0), 'every client-rendered section id is present').toBe(true);
    expect(order.every((v, i, a) => i === 0 || v > a[i - 1])).toBe(true);
    const evidence = client.indexOf('{evidenceSection}');
    const chat = client.indexOf('{chatSection}');
    expect(evidence).toBeGreaterThan(order[4]);
    expect(chat).toBeGreaterThan(evidence);
    for (const id of ['sd-sec-chart', 'sd-sec-evidence', 'sd-sec-chat', 'sd-sec-story']) expect(client.indexOf(`id="${id}"`)).toBe(-1);
    expect(page).toMatch(/evidenceSection=\{<EvidenceSection /);
    expect(page).toMatch(/chatSection=\{<ChatSection /);
    // Bundle ratchet: the static sections are server slots; the below-the-fold sidebar loads on demand.
    expect(client).toMatch(/import\('\.\/WisdomSidebar'\)\.then\(\(m\) => m\.WisdomSidebar\)/);
  });

  it('the section list is the single source for the anchor navigation and the headings — chart first, story last', () => {
    expect(STOCK_DETAIL_SECTIONS.map((s) => s.id)).toEqual(['sd-sec-chart', 'sd-sec-fundamentals', 'sd-sec-financials', 'sd-sec-shareholding', 'sd-sec-peers', 'sd-sec-wisdom', 'sd-sec-evidence', 'sd-sec-chat', 'sd-sec-story']);
    expect(STOCK_DETAIL_SECTIONS.map((s) => s.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(stockDetailSection('sd-sec-evidence').title).toBe('Evidence & Filings'); // the spec's own name (§05 D)
    const nav = read('components/stock/detail/AnchorNav.tsx');
    expect(nav).toMatch(/STOCK_DETAIL_SECTIONS\.map/);
    expect(nav).not.toMatch(/IntersectionObserver/); // links only — the scroll-spy loads on demand
    expect(nav).toMatch(/import\("\.\/AnchorSpy"\)\.then\(\(m\) => m\.AnchorSpy\)/);
    // deterministic scroll-spy: the last section whose top passed the sticky strip
    expect(read('components/stock/detail/AnchorSpy.tsx')).toMatch(/getBoundingClientRect\(\)\.top - HEADER_OFFSET_PX <= 8/);
    expect(read('components/stock/detail/AnchorSpy.tsx')).not.toMatch(/IntersectionObserver/);
  });

  it('legacy ?tab= links still land somewhere sensible (no route breaks)', () => {
    const spy = read('components/stock/detail/AnchorSpy.tsx');
    for (const tab of ['overview', 'fundamentals', 'technicals', 'technical', 'price-action', 'wisdom', 'chat', 'evidence', 'peers']) {
      expect(spy, `legacy tab ${tab} is unmapped`).toMatch(new RegExp(`\\n\\s+"?${tab.replace('-', '\\-')}"?: "sd-sec-[a-z]+"`));
    }
    expect(spy).toMatch(/useSearchParams\(\)\.get\("tab"\)/);
    expect(client).not.toMatch(/LegacyTabScroll|useSearchParams/);
    // every mapped target exists on the page (the two server slots name their section through the shared list)
    expect(`${page}${client}`).toContain('id="sd-sec-chart"');
    for (const id of ['sd-sec-fundamentals', 'sd-sec-financials', 'sd-sec-wisdom', 'sd-sec-peers']) expect(client, `anchor target ${id} missing`).toContain(`id="${id}"`);
    expect(read('components/stock/detail/ChatSection.tsx')).toContain('stockDetailSection("sd-sec-chat")');
    expect(read('components/stock/detail/EvidenceSection.tsx')).toContain('stockDetailSection("sd-sec-evidence")');
  });

  it('the chart workspace and every research module keep their features (nothing removed)', () => {
    expect(page).toMatch(/<StorybookIsland/);
    expect(page).toMatch(/<LedgerVerdictCard/);
    expect(page).toMatch(/<RishiCouncil/);
    expect(client).toMatch(/\{resolved \? <MetricsPanel resolved=\{resolved\} \/> : null\}/);
    expect(client).toMatch(/<PeerComparison stock=\{stock\} peers=\{detail\.peers\}/);
    expect(client).toMatch(/<QuarterlyChart symbol=\{stock\.symbol\} \/>/);
    expect(client).toMatch(/<ShareholdingChart symbol=\{stock\.symbol\} \/>/);
    expect(client).toMatch(/<ConsensusHero/);
    expect(client).toMatch(/<RishiGrid/);
  });
});

describe('v8.8 §08 — metric-level evidence entry points', () => {
  it('every §08 group has a direct entry point, and exactly one drawer per data source', () => {
    const index = read('components/stock/detail/EvidenceSection.tsx');
    for (const id of ['quote', 'technicals', 'range', 'levels', 'fundamentals', 'financials', 'shareholding', 'peers', 'verdict', 'persona', 'filings']) {
      expect(index, `evidence index lacks an entry point for ${id}`).toMatch(new RegExp(`evidence: "${id}"`));
    }
    expect(index).toMatch(/<button type="button" className="ctrl-btn" data-evidence=\{r\.evidence\}>Inspect<\/button>/);
    // Page-level groups → ResearchEvidence, built on the shared EvidenceDrawer with the registry dimensions
    const r = read('components/stock/detail/ResearchEvidence.tsx');
    expect(r).toMatch(/from "@\/components\/ui\/EvidenceDrawer"/);
    expect(r).toMatch(/document\.addEventListener\("click", onClick\)/);
    for (const g of ['fundamentals', 'financials', 'shareholding', 'peers', 'verdict', 'persona', 'filings']) expect(r, `no page-level record for ${g}`).toMatch(new RegExp(`\\n\\s+${g}: \\[r\\(`));
    for (const dim of ['Metric', 'Value', 'State', 'Provenance', 'Value type', 'Observation', 'Calculation']) expect(r, `drawer lacks the ${dim} dimension`).toContain(`<th>${dim}</th>`);
    expect(r).toContain('Known limitations');
    // The bundle's groups → the chart workspace's own drawer, through the same [data-evidence] convention
    const view = read('components/stockDetail/StockDetailWorkspaceView.tsx');
    expect(view).toMatch(/closest<HTMLElement>\("\[data-evidence\]"\)\?\.dataset\.evidence/);
    for (const key of ['quote', 'range', 'technicals', 'levels']) expect(view, `the chart workspace does not handle [data-evidence="${key}"]`).toContain(`key === "${key}"`);
    // Every research section heading offers its group's record
    for (const g of ['fundamentals', 'financials', 'shareholding', 'peers', 'verdict']) expect(client, `no evidence entry for ${g}`).toMatch(new RegExp(`evidence="${g}"`));
    // No second drawer implementation on the page
    expect(client).not.toMatch(/from '@\/components\/v81\/Drawer'/);
  });

  it('the shareholding bar carries no text inside its coloured segments (the legend below carries every value)', () => {
    const chart = read('components/stock/ShareholdingChart.tsx');
    expect(chart).toMatch(/role="img"\s+aria-label=\{`\$\{seg\.label\} \$\{seg\.value\.toFixed\(1\)\} percent`\}/);
    expect(chart).not.toMatch(/color: "#fff"/);
    expect(chart).toMatch(/bg: "var\(--pos-bg\)", fg: "var\(--pos-fg\)"/);
  });
});
