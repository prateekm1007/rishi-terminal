/**
 * Token: pulse-v7-storyboard. The v7 Scott McCloud pass on the Market
 * Pulse broadsheet: every one of the six tabs opens with a three-panel
 * storyboard strip (one observed stat + copy + pure hairline micro-
 * diagram per panel), and Macro & Brief paces Act I → Act II → Act III
 * with its gutters — the steelman pair and the trigger checklist inside
 * Act III, the curve + FX simulator inside Act II.
 *
 * What this pins:
 *   - exactly ONE .pb-storyboard-3 with exactly THREE .pb-sb-panel
 *     children per tab, in all six tabs;
 *   - every panel stat is DERIVED from the payload that tab already
 *     renders — fixture figures appear, the locked mockup's exemplar
 *     figures never do (the pulse-remove-legacy-board precedent);
 *   - a missing payload renders "—" and drops the decorative diagram —
 *     nothing is estimated to fill a shape (C36);
 *   - Macro & Brief's act order is I → II → III in DOM order, with the
 *     yield curve + FX simulator inside Act II and the steelman +
 *     checklist inside Act III (the v7 handoff's blocking pacing bug,
 *     fixed at birth here);
 *   - the v7 vocabulary (storyboard / act gutter / micro-diagrams) has
 *     its CSS in app/pulse/pulse-broadsheet.css, scoped to
 *     .pulse-broadsheet, and the page passes the payloads MacroBriefTab
 *     needs.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CURRENCY_SENSITIVITY, MACRO_INDICATORS } from "@/data/economyPlus/macroData";
import { OverviewTab } from "@/components/pulse/OverviewTab";
import { GlobalTab } from "@/components/pulse/GlobalTab";
import { SectorsTab } from "@/components/pulse/SectorsTab";
import { MacroBriefTab } from "@/components/pulse/MacroBriefTab";
import { DealsTab } from "@/components/pulse/DealsTab";
import { EvidenceTab } from "@/components/pulse/EvidenceTab";

const read = (rel: string) => readFileSync(path.join(process.cwd(), rel), "utf8");
const CSS = read("app/pulse/pulse-broadsheet.css");
const PAGE = read("app/pulse/page.tsx");

/** The locked mockup's exemplar figures — never typed into a render path. */
const MOCKUP_LITERALS = [
  "25,309.90", "82,115.24", "62,959.55", "7,265.61", "49,520.78", "24,493.17",
  "26,585.06", "10,960.29", "22,773.48", "93.58", "98.95", "118.78",
  "$1.79T", "$559.8B", "55.56%", "2.57", "+5.59%", "▲ 0.92%", "▼ 0.90%",
];

const NOW = Date.parse("2027-01-01T10:00:00Z");

/** Fixture quotes — deliberately DIFFERENT from the mockup's exemplars. */
const PRICES = {
  NIFTY50: { price: 24112.4, changePercent24h: 1.1, observedAt: "2027-01-01T09:55:00Z", status: "CACHED" },
  SENSEX: { price: 79410.2, changePercent24h: 0.8, observedAt: "2027-01-01T09:55:00Z", status: "CACHED" },
  SPX: { price: 6810.15, changePercent24h: -0.75, observedAt: "2027-01-01T08:30:00Z", status: "CACHED" },
  USDINR: { price: 91.4123, changePercent24h: -0.12, observedAt: "2027-01-01T09:55:00Z", status: "CACHED" },
  "USD/INR": { price: 91.4123, changePercent24h: -0.12, observedAt: "2027-01-01T09:55:00Z", status: "CACHED" },
  GOLD: { price: 3410.5, changePercent24h: 0.9, observedAt: "2027-01-01T08:10:00Z", status: "CACHED" },
  WTI: { price: 77.42, changePercent24h: 2.2, observedAt: "2027-01-01T08:10:00Z", status: "LIVE" },
  BTC: { price: 51020.75, changePercent24h: 1.3, observedAt: "2027-01-01T09:50:00Z", status: "CACHED" },
  DAX: { price: 24180.5, changePercent24h: 0.3, observedAt: "2026-12-31T22:30:00Z", status: "CACHED" },
  FTSE: { price: 10240.25, changePercent24h: 0.15, observedAt: "2026-12-31T21:58:00Z", status: "CACHED" },
  HSI: { price: 21050.6, changePercent24h: 0.21, observedAt: "2026-12-31T09:38:00Z", status: "CACHED" },
  DJI: { price: 46210.4, changePercent24h: -0.6, observedAt: "2027-01-01T08:30:00Z", status: "CACHED" },
  IXIC: { price: 22110.9, changePercent24h: -0.85, observedAt: "2027-01-01T08:30:00Z", status: "CACHED" },
  SILVER: { price: 38.9, changePercent24h: 1.7, observedAt: "2027-01-01T08:10:00Z", status: "CACHED" },
};

/** Sector rows with OHLC bands — range positions fully derivable. */
const SECTORS = [
  { sector: "NIFTY 50", last: 24112.4, open: 23900.0, high: 24112.4, low: 23860.0, prevClose: 23872.3, changePct: 1.1 },
  { sector: "Metal", last: 10420.5, open: 10280.0, high: 10430.0, low: 10270.0, prevClose: 10215.2, changePct: 2.0 },
  { sector: "Realty", last: 845.3, open: 830.0, high: 846.0, low: 829.0, prevClose: 829.4, changePct: 1.9 },
  { sector: "IT", last: 29110.0, open: 28920.0, high: 29130.0, low: 28900.0, prevClose: 28875.5, changePct: 0.8 },
  { sector: "Pharma", last: 28480.6, open: 28890.0, high: 28920.0, low: 28440.0, prevClose: 28903.1, changePct: -1.4 },
];

const BREADTH = {
  sectors: SECTORS,
  equityBreadth: { advances: 30, declines: 20, unchanged: 0 },
  generatedAt: "2027-01-01T09:55:00Z",
};

const YIELD_QUOTES = {
  US3MTB: { price: 4.1, observedAt: "2026-12-30T00:00:00Z", status: "CACHED" },
  US2Y: { price: 4.55, observedAt: "2026-12-30T00:00:00Z", status: "CACHED" },
  US5Y: { price: 4.62, observedAt: "2026-12-30T00:00:00Z", status: "CACHED" },
  US10Y: { price: 4.9, observedAt: "2026-12-30T00:00:00Z", status: "CACHED" },
  US30Y: { price: 5.3, observedAt: "2026-12-30T00:00:00Z", status: "CACHED" },
  IN10YS: { price: 6.71, observedAt: "2026-08-01T00:00:00Z", status: "CACHED", source: "yahoo-etf-proxy" },
};

const WB_MACRO = {
  attribution: "World Bank indicator API (fixture)",
  indicators: [
    { code: "NY.GDP.MKTP.KD.ZG", label: "GDP Growth", unit: "%", value: 6.4, year: 2024 },
    { code: "FP.CPI.TOTL.ZG", label: "CPI Inflation", unit: "%", value: 3.1, year: 2024 },
    { code: "FI.RES.TOTL.CD", label: "Total Reserves", unit: "$", value: 610.4, year: 2024 },
    { code: "BN.CAB.XOKA.GD.ZS", label: "Current Account", unit: "%", value: -0.9, year: 2024 },
  ],
};

const BLOCKS = {
  timestamp: "2027-01-01T08:35:00Z",
  deals: [
    { symbol: "TESTA", quantity: 50000, price: 412.5, value: 20.63, changePct: -1.4, side: "DISTRIBUTION", series: "BL" },
    { symbol: "TESTB", quantity: 10000, price: 210.25, value: 21.03, changePct: -0.8, side: "DISTRIBUTION", series: "BL" },
  ],
};

const LENS_CONTEXT = {
  us10yPct: null, us2yPct: null, usdinr: null, usdinrChangePct: null,
  moodScore: null, topSector: null, worstSector: null,
};

const stripCount = (html: string) => (html.match(/class="pb-storyboard-3"/g) ?? []).length;
const panelCount = (html: string) => (html.match(/pb-sb-panel\b/g) ?? []).length;

describe("pulse-v7-storyboard: the three-panel opening strip on every tab", () => {
  it("Overview renders one strip with three panels, stats derived from the observed snapshot", () => {
    const html = renderToStaticMarkup(
      createElement(OverviewTab, {
        prices: PRICES as never,
        breadth: BREADTH,
        blocks: { count: 2, timestamp: BLOCKS.timestamp },
        mood: { label: "Risk-On", score: 60 },
        breadthStatus: "CACHED",
        lensContext: LENS_CONTEXT,
      }),
    );
    expect(stripCount(html)).toBe(1);
    expect(panelCount(html)).toBe(3);
    // the India Equities panel reads NIFTY's observed change, breadth face states its universe
    expect(html).toContain("▲ 1.10%");
    expect(html).toContain("30 advancing vs 20 declining");
    // the US Repricing panel reads SPX's observed change
    expect(html).toContain("▼ 0.75%");
    // the Real Assets panel reads WTI's observed change
    expect(html).toContain("▲ 2.20%");
    // deep links ride the URL contract
    expect(html).toContain('href="/pulse?tab=global"');
    // no mockup exemplar figure is typed anywhere in the render
    for (const lit of MOCKUP_LITERALS) expect(html, lit).not.toContain(lit);
  });

  it("Global renders one strip with three panels (US / Europe-Asia / Commodities)", () => {
    const html = renderToStaticMarkup(createElement(GlobalTab, { prices: PRICES as never }));
    expect(stripCount(html)).toBe(1);
    expect(panelCount(html)).toBe(3);
    expect(html).toContain("US</span>");
    expect(html).toContain("Europe / Asia");
    expect(html).toContain("Commodities");
    expect(html).toContain("Mean of the 3 observed US benchmark moves");
    expect(html).toContain("WTI crude is the widest commodity move");
    for (const lit of MOCKUP_LITERALS) expect(html, lit).not.toContain(lit);
  });

  it("Sectors renders one strip with three panels (Leaders / Breadth-Range / Lone Laggard)", () => {
    const html = renderToStaticMarkup(
      createElement(SectorsTab, { breadth: BREADTH, breadthStatus: "CACHED" }),
    );
    expect(stripCount(html)).toBe(1);
    expect(panelCount(html)).toBe(3);
    // the leader/laggard stats read the observed sector rows' own changes
    expect(html).toContain("▲ 2.00%");
    expect(html).toContain("▼ 1.40%");
    // the range bullet is derived from the row's own OHLC band
    expect(html).toContain("closing at 94% of its day range");
    for (const lit of MOCKUP_LITERALS) expect(html, lit).not.toContain(lit);
  });

  it("Macro renders one strip with three panels (Structural / Yield Curve / Withheld)", () => {
    const html = renderToStaticMarkup(
      createElement(MacroBriefTab, {
        indicators: MACRO_INDICATORS,
        wbMacro: WB_MACRO,
        wbDone: true,
        yieldQuotes: YIELD_QUOTES,
        nowMs: NOW,
        fxMatrix: CURRENCY_SENSITIVITY,
        fxBase: 91.4123,
        fxBaseObservedAt: "2027-01-01T09:55:00Z",
        regimeEstablished: false,
        breadth: BREADTH,
        blocks: BLOCKS,
        prices: PRICES as never,
      }),
    );
    expect(stripCount(html)).toBe(1);
    expect(panelCount(html)).toBe(3);
    // the structural panel reads the observed World Bank GDP row (fixture value)
    expect(html).toContain("6.40 %");
    // the curve panel reads the fixture slope (4.90 − 4.55 = +35 bps)
    expect(html).toContain("+35 bps");
    // the withheld panel carries the bond lane's verdict, never CACHED
    expect(html).toContain("STALE");
    for (const lit of MOCKUP_LITERALS) expect(html, lit).not.toContain(lit);
  });

  it("Deals renders one strip with three panels (Largest Print / Flow Skew / Window)", () => {
    const html = renderToStaticMarkup(createElement(DealsTab, { blocks: BLOCKS }));
    expect(stripCount(html)).toBe(1);
    expect(panelCount(html)).toBe(3);
    // the largest print is the fixture's larger valued deal, share derived
    expect(html).toContain("₹21.03 Cr");
    expect(html).toContain("50% of the window&#x27;s value");
    expect(html).toContain("100% Dist.");
    expect(html).toContain("2 / 2");
    for (const lit of MOCKUP_LITERALS) expect(html, lit).not.toContain(lit);
  });

  it("Evidence renders one strip with three panels counting REAL snapshot examples", () => {
    const html = renderToStaticMarkup(
      createElement(EvidenceTab, {
        prices: PRICES as never,
        wbMacro: WB_MACRO,
        yieldQuotes: YIELD_QUOTES,
        nowMs: NOW,
        indicators: MACRO_INDICATORS,
        fxMatrix: CURRENCY_SENSITIVITY,
      }),
    );
    expect(stripCount(html)).toBe(1);
    expect(panelCount(html)).toBe(3);
    // LIVE + CACHED both have real instances in the fixture payload
    expect(html).toContain("2 / 2 states");
    // the strip counts what the snapshot actually evidences
    expect(html).toContain("LIVE and CACHED each carry a real snapshot example");
  });
});

describe("pulse-v7-storyboard: the withheld state degrades honestly", () => {
  it("Overview with no payload renders — stats and NO decorative diagram, zero invented figures", () => {
    const html = renderToStaticMarkup(
      createElement(OverviewTab, {
        prices: null,
        breadth: null,
        blocks: null,
        mood: { label: "Unavailable", score: null },
        breadthStatus: null,
        lensContext: LENS_CONTEXT,
      }),
    );
    expect(stripCount(html)).toBe(1);
    expect(panelCount(html)).toBe(3);
    // the storyboard's stats answer "—" (the strip, not the whole page)
    const strip = html.slice(html.indexOf('class="pb-storyboard-3"'));
    expect(strip.slice(0, strip.indexOf("pb-tape"))).toContain("—");
    expect(strip.slice(0, strip.indexOf("pb-tape"))).not.toContain("▲");
    expect(strip.slice(0, strip.indexOf("pb-tape"))).not.toContain("▼");
    // no micro-diagram is drawn when nothing is observed
    expect(strip.slice(0, strip.indexOf("pb-tape"))).not.toContain("pb-micro-");
    for (const lit of MOCKUP_LITERALS) expect(html, lit).not.toContain(lit);
  });

  it("Deals with no payload renders — stats and NO decorative diagram", () => {
    const html = renderToStaticMarkup(createElement(DealsTab, { blocks: null }));
    expect(stripCount(html)).toBe(1);
    expect(panelCount(html)).toBe(3);
    const strip = html.slice(html.indexOf('class="pb-storyboard-3"'), html.indexOf('class="pb-kpi-strip"'));
    expect(strip).toContain("No valued deal in the latest provider observation");
    expect(strip).not.toContain("pb-micro-");
    expect(strip).not.toContain("₹");
  });
});

describe("pulse-v7-storyboard: Macro & Brief paces Act I → Act II → Act III", () => {
  const render = () =>
    renderToStaticMarkup(
      createElement(MacroBriefTab, {
        indicators: MACRO_INDICATORS,
        wbMacro: WB_MACRO,
        wbDone: true,
        yieldQuotes: YIELD_QUOTES,
        nowMs: NOW,
        fxMatrix: CURRENCY_SENSITIVITY,
        fxBase: 91.4123,
        fxBaseObservedAt: "2027-01-01T09:55:00Z",
        regimeEstablished: false,
        breadth: BREADTH,
        blocks: BLOCKS,
        prices: PRICES as never,
      }),
    );

  it("the three gutters exist and appear in order I, II, III", () => {
    const html = render();
    const i1 = html.indexOf("Act I</span>");
    const i2 = html.indexOf("Act II</span>");
    const i3 = html.indexOf("Act III</span>");
    expect(i1).toBeGreaterThan(-1);
    expect(i2).toBeGreaterThan(i1);
    expect(i3).toBeGreaterThan(i2);
  });

  it("the yield curve and FX simulator sit inside Act II (before the Act III gutter)", () => {
    const html = render();
    const i2 = html.indexOf("Act II</span>");
    const i3 = html.indexOf("Act III</span>");
    const act2 = html.slice(i2, i3);
    expect(act2).toContain("pb-fig-title");
    expect(act2).toContain('aria-label="US Treasury yield curve versus India 10Y G-Sec"');
    expect(act2).toContain("pb-shock-slider");
    expect(act2).toContain("HEURISTIC");
    // the steelman belongs to Act III, not Act II
    expect(act2).not.toContain("Constructive case");
  });

  it("Act III carries the steelman pair and the trigger checklist", () => {
    const html = render();
    const i3 = html.indexOf("Act III</span>");
    const act3 = html.slice(i3);
    expect(act3).toContain("DERIVED SNAPSHOT");
    expect(act3).toContain("Constructive case (observed evidence)");
    expect(act3).toContain("Cautious case &amp; flip triggers");
    // the steelman legs derive from the fixture payload, never the mockup
    expect(act3).toContain("3 of 4 NSE sector indices advanced");
    expect(act3).toContain("US 10Y at 4.90%");
    expect(act3).toContain("91.4123");
    // four persisted trigger checkboxes
    expect((act3.match(/type="checkbox"/g) ?? []).length).toBe(4);
    expect(act3).toContain("STATIC REFERENCE");
  });

  it("the steelman withholds when every input is unobserved", () => {
    const html = renderToStaticMarkup(
      createElement(MacroBriefTab, {
        indicators: MACRO_INDICATORS,
        wbMacro: null,
        wbDone: true,
        yieldQuotes: {},
        nowMs: NOW,
        fxMatrix: CURRENCY_SENSITIVITY,
        fxBase: null,
        regimeEstablished: false,
        breadth: null,
        blocks: null,
        prices: {},
      }),
    );
    expect(html).toContain("stays empty rather than manufactured");
  });
});

describe("pulse-v7-storyboard: the CSS vocabulary and the page wiring", () => {
  it("pulse-broadsheet.css carries the v7 classes, scoped to .pulse-broadsheet", () => {
    expect(CSS).toMatch(/\.pulse-broadsheet \.pb-storyboard-3\s*\{[^}]*grid-template-columns:\s*repeat\(3/);
    expect(CSS).toMatch(/\.pulse-broadsheet \.pb-sb-panel\s*\{[^}]*border-top:\s*2px solid var\(--pb-hair-strong\)/);
    expect(CSS).toMatch(/\.pulse-broadsheet \.pb-act-gutter\s*\{[^}]*border-top:\s*2px solid var\(--pb-hair-strong\)/);
    for (const cls of [
      ".pb-micro-split",
      ".pb-micro-zero",
      ".pb-micro-zero-tick",
      ".pb-micro-zero-bar",
      ".pb-micro-range",
      ".pb-micro-range-fill",
      ".pb-micro-range-mid",
      ".pb-micro-range-dot",
      ".pb-steelman",
      ".pb-falsify",
    ]) {
      expect(CSS).toContain(cls);
    }
    // the strip collapses to one column on narrow screens
    expect(CSS).toMatch(/@media \(max-width: 900px\)[\s\S]*\.pulse-broadsheet \.pb-storyboard-3\s*\{\s*grid-template-columns:\s*1fr/);
    // nothing leaks app-wide: every v7 rule rides the wrapper
    expect(CSS).not.toMatch(/^\.(?!pulse-broadsheet)/m);
  });

  it("the page passes the payloads MacroBriefTab's storyboard and Act III read", () => {
    const pane = PAGE.slice(PAGE.indexOf("tab === 'macro'"), PAGE.indexOf("tab === 'sectors'"));
    expect(pane).toContain("breadth={breadth}");
    expect(pane).toContain("blocks={blocks}");
    expect(pane).toContain("prices={prices}");
  });
});
