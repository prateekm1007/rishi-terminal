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
 *
 * SUPERSEDED IN PART by the founder's order of 2027-01-02 — "Rishi Stocks
 * Unified v2" (prototype `…native_single_dom_screener_full_lupin_dossier.html`
 * + "Scaling Stocks Unified v2 to All ~900 Equities" spec §4): the stock
 * detail's nine sections are now a 9-TAB dossier with `?tab=` deep links.
 * What that order keeps, and these pins still enforce: the section LIST is
 * unchanged (chart first, story last), there is exactly ONE chart workspace,
 * no look-alike bodies, every research module still present, and StockPageClient
 * owns no tab state of its own (visibility is CSS on the shell's one attribute).
 * The anchor strip itself survives unchanged for the commodity workspace.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { subTabsForPath } from '../lib/shell/subtabs';
import { STOCK_DETAIL_SECTIONS, stockDetailSection } from '../components/stock/detail/stockDetailSections';
import { DOSSIER_TABS, tabFromSearch } from '../lib/stocksUnified/dossierTabStore';

const read = (p: string) => readFileSync(p, 'utf8');
const page = read('app/stock/[symbol]/page.tsx');
const client = read('components/stock/StockPageClient.tsx');
const tabs = read('components/stocksUnified/DossierTabStrip.tsx');
const shell = read('components/stocksUnified/SuDossierShell.tsx');

describe('v8.8 §05 — no look-alike tabs on the stock page', () => {
  it('the shell shows no section tab strip on /stock/* (the page has its own anchor navigation)', () => {
    expect(subTabsForPath('/stock/RELIANCE')).toEqual([]);
    expect(subTabsForPath('/stock/TCS?tab=technicals')).toEqual([]);
    // CONTROL: other sections keep their strips
    expect(subTabsForPath('/lab').length).toBe(5);
    expect(subTabsForPath('/pulse').length).toBe(6);
  });

  it('StockPageClient owns no tab state; the page is dossier shell → tab bar → one chart workspace → research sections → story', () => {
    expect(client).not.toMatch(/activeTab/);
    expect(client).not.toMatch(/setActiveTab/);
    const marks = ['<SuDossierShell key={key}>', '<DossierTabStrip />', '<section id="sd-sec-chart"', '<StockDetailWorkspaceLazy', '<StockPageClient', '<section id="sd-sec-story"', '<ProDetails>'].map((m) => page.indexOf(m));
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

  it('the section list is the single source for the tab bar and the headings — chart first, story last', () => {
    expect(STOCK_DETAIL_SECTIONS.map((s) => s.id)).toEqual(['sd-sec-chart', 'sd-sec-fundamentals', 'sd-sec-financials', 'sd-sec-shareholding', 'sd-sec-peers', 'sd-sec-wisdom', 'sd-sec-evidence', 'sd-sec-chat', 'sd-sec-story']);
    expect(STOCK_DETAIL_SECTIONS.map((s) => s.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(stockDetailSection('sd-sec-evidence').title).toBe('Evidence & Filings'); // the spec's own name (§05 D)
    // stocks-unified-v2 (founder order 2027-01-02): the nine tabs ARE these nine sections —
    // same ids, same numbering — rendered as a role="tablist" whose state lives in the URL.
    expect(DOSSIER_TABS.map((t) => t.id)).toEqual(STOCK_DETAIL_SECTIONS.map((s) => s.id));
    expect(DOSSIER_TABS.map((t) => t.n)).toEqual(STOCK_DETAIL_SECTIONS.map((s) => s.n));
    expect(tabs).toMatch(/role="tablist"/);
    expect(tabs).toMatch(/role="tab"\s+aria-selected=/);
    expect(tabs).toMatch(/DOSSIER_TABS\.map/);
    // the strip is static content: server-rendered, zero client JS; the shell handles its clicks
    expect(tabs).not.toMatch(/^["']use client["'];?$/m);
    expect(shell).toMatch(/closest\?\.\("\[data-su-tab\]"\)/);
    // no React state or context in the controller — the strip is server-rendered and the DOM is synced imperatively
    expect(shell).not.toMatch(/createContext|useState\(/);
    expect(shell).toMatch(/root\.dataset\.suActive = active/);
    expect(shell).toMatch(/dossierTabs\.activate\(tab, \{ push: true \}\)/);
    expect(shell).toMatch(/aria-selected/); // the active tab is mirrored onto the anchors
    // ONE attribute on the shell drives every panel's visibility; the shell is keyed per instrument.
    expect(shell).toMatch(/data-su-active="chart"/); // the first-byte default; the controller adopts ?tab= on mount
    expect(shell).toMatch(/dossierTabs\.reset\(tabFromSearch\(window\.location\.search\)\)/);
    expect(shell).toMatch(/addEventListener\("popstate"/);
    // nine one-visible-panel rules in the stylesheet
    expect(read('app/v81.css').match(/\.su-dossier\[data-su-active="[a-z]+"\] \.su-panel:not\(\[data-su-panel="[a-z]+"\]\)/g)).toHaveLength(9);
    // the client-only chart islands mount on first visit of their tab (§5.4)
    for (const tab of ['financials', 'shareholding', 'wisdom']) expect(client, `no visit gate for ${tab}`).toContain(`<SuVisitGate tab="${tab}">`);
    expect(page).toContain('<SuVisitGate tab="story">');
    // every on-demand island is behind next/dynamic with ssr:false (bundle ratchet)
    const lazy = read('components/stocksUnified/SuDossierLazy.tsx');
    expect(lazy.match(/ssr: false/g)).toHaveLength(1); // ONE loadable carries every on-demand island
    // the first-load tab store carries ONLY tab state — storage/journal helpers live in suPrefs (lazy-only)
    expect(read('lib/stocksUnified/dossierTabStore.ts')).not.toMatch(/localStorage|journalKey|CLICK_PREF/);
    // the anchor strip survives, unchanged, for the commodity workspace
    expect(read('components/commodityWorkspace/CommodityAnchorNav.tsx')).toMatch(/<AnchorNav/);
    const nav = read('components/stock/detail/AnchorNav.tsx');
    expect(nav).toMatch(/STOCK_DETAIL_SECTIONS\.map/);
    expect(nav).not.toMatch(/IntersectionObserver/); // links only — the scroll-spy loads on demand
    expect(nav).toMatch(/import\("\.\/AnchorSpy"\)\.then\(\(m\) => m\.AnchorSpy\)/);
    // deterministic scroll-spy: the last section whose top passed the sticky strip
    expect(read('components/stock/detail/AnchorSpy.tsx')).toMatch(/getBoundingClientRect\(\)\.top - HEADER_OFFSET_PX <= 8/);
    expect(read('components/stock/detail/AnchorSpy.tsx')).not.toMatch(/IntersectionObserver/);
  });

  it('legacy ?tab= links still land somewhere sensible (no route breaks)', () => {
    // stocks-unified-v2: the legacy spellings are mapped by the dossier's own tab store
    // (tabFromSearch) and by the v8.8 anchor strip the commodity workspace still uses.
    // exactly the targets the v8.8 anchor strip shipped (components/stock/detail/AnchorSpy.tsx)
    const legacy: Record<string, string> = { overview: 'fundamentals', fundamentals: 'fundamentals', technicals: 'chart', technical: 'chart', 'price-action': 'financials', wisdom: 'wisdom', chat: 'chat', evidence: 'evidence', peers: 'peers' };
    for (const [tab, target] of Object.entries(legacy)) {
      expect(tabFromSearch(`?tab=${tab}`), `legacy tab ${tab}`).toBe(target);
    }
    const spy = read('components/stock/detail/AnchorSpy.tsx');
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
