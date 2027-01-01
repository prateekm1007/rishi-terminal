/**
 * PULSE V7 TABLES & EXPLORERS — the cross-tab hand-off params (token:
 * pulse-v7-tables-explorers). The Overview's curiosity rail and the desk
 * chrome jump with `&ca=`, `&sub=`, `&sec=`, `&sort=` and `&ev=`; the three
 * explorer tabs read them through next/navigation so the FIRST RESPONSE
 * already carries the filtered view (deep link), and write them back only
 * from event handlers (hydration-safe: the server render depends on the URL,
 * never on persisted browser state).
 *
 * next/navigation is mocked per test with a fresh URLSearchParams — the same
 * shape the App Router hands a client component.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

let mockQuery = "";
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(mockQuery),
}));

const SECTORS = {
  generatedAt: "2026-12-31T10:12:00Z",
  equityBreadth: { advances: 30, declines: 20, unchanged: 0 },
  sectors: [
    { sector: "NIFTY 50", changePct: 0.4, last: 24500.5, open: 24400, high: 24520, low: 24380, prevClose: 24402 },
    { sector: "Metal", changePct: 1.1, last: 11000, open: 10900, high: 11000, low: 10800 },
    { sector: "Realty", changePct: -0.3, last: 930, open: 935, high: 940, low: 920 },
    { sector: "Pharma", changePct: 0.9, last: 3100, open: 3080, high: 3110, low: 3070 },
  ],
};

const QUOTES = {
  WTI: { changePercent24h: 2.5, price: 70, observedAt: "2026-12-31T21:04:00Z" },
  BTC: { changePercent24h: 1.2, price: 60000 },
  NIFTY50: { changePercent24h: 0.6, price: 24000 },
  SPX: { changePercent24h: -0.4, price: 6000 },
  "USD/INR": { price: 85.5, changePercent24h: -0.1 },
};

describe("pulse-v7 tables — Sectors: &sec=rel re-centres the table on Nifty; &sort= picks the sort", () => {
  it("rel mode: the header reads vs. Nifty (pp), the benchmark row reads 0.00 pp base, rows print pp", async () => {
    mockQuery = "tab=sectors&sec=rel";
    const SectorsTab = (await import("@/components/pulse/SectorsTab")).SectorsTab;
    const html = renderToStaticMarkup(createElement(SectorsTab, { breadth: SECTORS, breadthStatus: "CACHED" }));
    expect(html).toMatch(/id="sectorChgHeader"[\s\S]{0,160}vs\. Nifty \(pp\)/);
    expect(html).not.toMatch(/id="sectorChgHeader"[\s\S]{0,160}% Chg/);
    expect(html).toContain("0.00 pp base");
    // Metal +1.10% vs Nifty +0.40% → +0.70 pp; Realty −0.30% → −0.70 pp
    expect(html).toContain("+0.70 pp");
    expect(html).toContain("−0.70 pp");
    // the Metal ROW prints pp, never its raw change (the storyboard may still quote the raw move)
    const metalAt = html.indexOf('<tr data-inspect="Metal"');
    const metal = html.slice(metalAt, metalAt + 900);
    expect(metal).toContain("+0.70 pp");
    expect(metal).not.toContain("+1.10%");
    expect(html).toMatch(/data-sec-mode="rel" aria-pressed="true"/);
    expect(html).toMatch(/data-sec-mode="abs" aria-pressed="false"/);
  });

  it("rel mode with an unobserved benchmark change withholds every relative cell (—), never a number", async () => {
    mockQuery = "tab=sectors&sec=rel";
    const SectorsTab = (await import("@/components/pulse/SectorsTab")).SectorsTab;
    const html = renderToStaticMarkup(
      createElement(SectorsTab, { breadth: { ...SECTORS, sectors: [{ sector: "NIFTY 50" }, SECTORS.sectors[1]] }, breadthStatus: null }),
    );
    expect(html).not.toContain("0.00 pp base");
    const metal = html.slice(html.indexOf('<tr data-inspect="Metal"'), html.indexOf('<tr data-inspect="Metal"') + 900);
    expect(metal).toContain("—");
    expect(metal).not.toContain(" pp");
  });

  it("&sort=rangePos sorts by close-in-range (the unobserved rows stay last); a bogus key falls back to % Chg", async () => {
    mockQuery = "tab=sectors&sort=rangePos";
    const SectorsTab = (await import("@/components/pulse/SectorsTab")).SectorsTab;
    const html = renderToStaticMarkup(createElement(SectorsTab, { breadth: SECTORS, breadthStatus: "CACHED" }));
    const order = ["Metal", "Pharma", "Realty"].map((n) => html.indexOf(`<tr data-inspect="${n}"`));
    expect(order[0]).toBeGreaterThan(-1);
    expect(order[0]).toBeLessThan(order[1]); // Metal 100% before Pharma 60%
    expect(order[1]).toBeLessThan(order[2]); // Pharma 60% before Realty 50%
    expect(html).toMatch(/data-sort="rangePos"[\s\S]{0,200}aria-sort="descending"|aria-sort="descending"[\s\S]{0,200}data-sort="rangePos"/);
    mockQuery = "tab=sectors&sort=bogus";
    const fallback = renderToStaticMarkup(createElement(SectorsTab, { breadth: SECTORS, breadthStatus: "CACHED" }));
    expect(fallback).toMatch(/aria-sort="descending"[^>]*><button type="button" class="pb-sort-btn" data-sort="chg"/);
  });
});

describe("pulse-v7 tables — Global: &ca= spotlights rows, &sub= opens a sub-view", () => {
  it("&ca=Crypto lights the Crypto pill and dims every non-crypto row to 18%", async () => {
    mockQuery = "tab=global&ca=Crypto";
    const GlobalTab = (await import("@/components/pulse/GlobalTab")).GlobalTab;
    const html = renderToStaticMarkup(createElement(GlobalTab, { prices: QUOTES }));
    expect(html).toMatch(/data-ca="Crypto" aria-pressed="true"/);
    expect(html).toMatch(/data-ca="all" aria-pressed="false"/);
    expect(html).toContain("Highlighting 3 of 15");
    // 15 rows: 3 crypto stay lit, 12 carry the dim class
    expect((html.match(/<g class="pb-svg-hover pb-svg-dim"/g) ?? []).length).toBe(12);
    expect((html.match(/<g class="pb-svg-hover" data-inspect/g) ?? []).length).toBe(3);
  });

  it("&ca=india_us keeps the India and US rows lit; a bogus value falls back to All", async () => {
    mockQuery = "tab=global&ca=india_us";
    const GlobalTab = (await import("@/components/pulse/GlobalTab")).GlobalTab;
    const html = renderToStaticMarkup(createElement(GlobalTab, { prices: QUOTES }));
    expect((html.match(/<g class="pb-svg-hover" data-inspect/g) ?? []).length).toBe(5);
    mockQuery = "tab=global&ca=bogus";
    const fallback = renderToStaticMarkup(createElement(GlobalTab, { prices: QUOTES }));
    expect(fallback).toMatch(/data-ca="all" aria-pressed="true"/);
    expect(fallback).not.toContain("pb-svg-dim");
  });

  it("&sub=forex opens the forex sub-view on the server render and marks its tab selected", async () => {
    mockQuery = "tab=global&sub=forex";
    const GlobalTab = (await import("@/components/pulse/GlobalTab")).GlobalTab;
    const html = renderToStaticMarkup(createElement(GlobalTab, { prices: QUOTES }));
    expect(html).toContain("Forex pairs table");
    expect(html).not.toContain("Crypto assets table");
    expect(html).toMatch(/aria-selected="true"[^>]*>Forex \(10\)</);
    expect(html).toMatch(/data-sub="forex"[^>]*aria-selected="true"|aria-selected="true"[^>]*data-sub="forex"/);
  });

  it("a sub-view link carries the active spotlight along (the mockup keeps it across sub-view switches)", async () => {
    mockQuery = "tab=global&ca=Crypto";
    const GlobalTab = (await import("@/components/pulse/GlobalTab")).GlobalTab;
    const html = renderToStaticMarkup(createElement(GlobalTab, { prices: QUOTES }));
    expect(html).toContain('href="/pulse?tab=global&amp;sub=forex&amp;ca=Crypto"');
    expect(html).toContain('href="/pulse?tab=global&amp;ca=Crypto"');
    mockQuery = "tab=global";
    const plain = renderToStaticMarkup(createElement(GlobalTab, { prices: QUOTES }));
    expect(plain).toContain('href="/pulse?tab=global&amp;sub=forex"');
    expect(plain).not.toContain("ca=Crypto");
  });
});

describe("pulse-v7 tables — Global: the crypto and forex rows are inspectable with a name-cell button", () => {
  it("forex and crypto rows carry data-inspect on the row and a native button in the name cell — never a nested control", async () => {
    const GlobalTab = (await import("@/components/pulse/GlobalTab")).GlobalTab;
    mockQuery = "tab=global&sub=forex";
    const fx = renderToStaticMarkup(createElement(GlobalTab, { prices: QUOTES }));
    expect(fx).toMatch(/<tr data-inspect="USD\/INR"><td><button type="button" class="pb-row-open" aria-label="Inspect USD\/INR"><strong>USD\/INR<\/strong><\/button>/);
    expect(fx).toMatch(/<button type="button" class="pin-btn" data-pin="USD\/INR" aria-label="Pin USD\/INR to My Brief">\+<\/button>/);
    expect(fx).not.toMatch(/<tr[^>]*role="button"/);
    mockQuery = "tab=global&sub=crypto";
    const crypto = renderToStaticMarkup(createElement(GlobalTab, { prices: QUOTES }));
    expect(crypto).toMatch(/<tr data-sym="BTC" data-inspect="BTC"><td><button type="button" class="pb-row-open" aria-label="Inspect BTC"><strong>BTC<\/strong>/);
    expect(crypto).toMatch(/<button type="button" class="pin-btn" data-pin="BTC" aria-label="Pin BTC to My Brief">\+<\/button>/);
    expect(crypto).toContain('id="marg-cvol"');
  });

  it("the crypto marginalia note renders hidden by attribute (the Overview's reveal mechanism), not by an .open class", async () => {
    const GlobalTab = (await import("@/components/pulse/GlobalTab")).GlobalTab;
    mockQuery = "tab=global&sub=crypto";
    const html = renderToStaticMarkup(createElement(GlobalTab, { prices: QUOTES }));
    expect(html).toMatch(/<p class="pb-marg-note" id="marg-cvol" hidden="" style="font-size:12px">/);
    expect(html).toMatch(/<button type="button" class="pb-marg-toggle" data-marg="marg-cvol" aria-expanded="false" aria-controls="marg-cvol"/);
  });
});

describe("pulse-v7 tables — Evidence: &ev= filters the explorer on the server render", () => {
  const prices = { "EUR/USD": { status: "LIVE" }, "USD/INR": { status: "CACHED" } };

  async function render(): Promise<string> {
    const EvidenceTab = (await import("@/components/pulse/EvidenceTab")).EvidenceTab;
    return renderToStaticMarkup(
      createElement(EvidenceTab, { prices, wbMacro: null, yieldQuotes: null, nowMs: 1767225600000, indicators: [], fxMatrix: [] }),
    );
  }

  it("&ev=STALE renders zero rows with the honest empty-state line and the STALE pill pressed", async () => {
    mockQuery = "tab=evidence&ev=STALE";
    const html = await render();
    expect((html.slice(html.indexOf("<tbody")).match(/<tr>/g) ?? []).length).toBe(1);
    expect(html).toMatch(/No evidence row matches/);
    expect(html).toMatch(/data-state="STALE" aria-pressed="true"/);
    expect(html).toMatch(/data-state="ALL" aria-pressed="false"/);
  });

  it("&ev=LIVE renders exactly the LIVE rows (count = roster)", async () => {
    mockQuery = "tab=evidence&ev=LIVE";
    const html = await render();
    expect((html.slice(html.indexOf("<tbody")).match(/<tr>/g) ?? []).length).toBe(1);
    expect(html).toContain("EUR/USD");
    expect(html).not.toContain("USD/INR");
  });

  it("without &ev= the explorer renders the whole roster (ALL pressed)", async () => {
    mockQuery = "tab=evidence";
    const html = await render();
    expect((html.slice(html.indexOf("<tbody")).match(/<tr>/g) ?? []).length).toBe(2);
    expect(html).toMatch(/data-state="ALL" aria-pressed="true"/);
  });
});
