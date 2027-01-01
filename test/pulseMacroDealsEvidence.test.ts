/**
 * [pulse-macro-deals-evidence] — the Macro & Brief, Block Deals and
 * Evidence tabs of the six-tab Market Pulse, PR 3 of 3 (token
 * pulse-macro-deals-evidence; locked mockup: upload/db0d3be654e42a61/
 * rishi_market_pulse_complete_wsj_meets_storybook_interactive_mockup.html).
 *
 * Pins the defects this PR fixes on /pulse:
 *   1. Macro & Brief (?tab=macro) — the mockup's split: the World Bank
 *      annual baseline table (ANNUAL OK per stored observation) beside the
 *      withdrawn high-frequency table (Awaiting release rows + the India
 *      10Y G-Sec STALE row reusing the bond lane's one yield-curve
 *      state), the broadsheet US 3M–30Y vs India 10Y SVG (India point as
 *      the STALE diamond, US points carrying observation dates), the
 *      USD/INR shock slider whose base spot is READ from the observed
 *      snapshot (never a hardcoded 93.58; honest unavailable state when
 *      unobserved), and the 4-column archival brief tagged STATIC
 *      REFERENCE with the Friedman sentence rendered exactly once.
 *   2. Block Deals (?tab=deals) — one AS-OF stamp, KPIs whose figures
 *      match the Overview's block-deals mention EXACTLY (the same
 *      single-snapshot payload — never a second fetch), and the 7-column
 *      deals table with honest null semantics.
 *   3. Evidence (?tab=evidence) — the integrity manifesto (win rate /
 *      average forward return / verified instances all withheld as —,
 *      never 0) and the 6-state freshness table whose examples are
 *      COMPUTED from this snapshot with honest placeholders when a state
 *      has no instance; the internal "ledger" / "compile-time" jargon is
 *      gone from the tab.
 *
 * The three new seams (lib/pulse/macroBrief.ts, lib/pulse/dealsFace.ts,
 * lib/pulse/evidenceStates.ts) are imported DYNAMICALLY so the source
 * pins below still execute in the red phase — the red run shows the
 * missing seams as failed assertions, not a collection error.
 */
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const read = (rel: string) =>
  existsSync(path.join(process.cwd(), rel)) ? readFileSync(path.join(process.cwd(), rel), "utf8") : "";

const PAGE = read("app/pulse/page.tsx");
const MACRO_TAB = read("components/pulse/MacroBriefTab.tsx");
const DEALS_TAB = read("components/pulse/DealsTab.tsx");
const EVIDENCE_TAB = read("components/pulse/EvidenceTab.tsx");

const sliceBetween = (src: string, from: string, to: string) => {
  const i = src.indexOf(from);
  const j = i < 0 ? src.length : src.indexOf(to, i);
  return i < 0 ? "" : src.slice(i, j < 0 ? src.length : j);
};

// ── shared fixtures (the shapes the live payloads actually serve) ──────────

const WB_FIXTURE = {
  country: "IN",
  source: "World Bank",
  feedId: "world-bank-macro",
  attribution: "World Bank Open Data (CC BY-4.0)",
  fetchedAt: "2027-01-01T02:00:00Z",
  indicators: [
    { code: "BN.CAB.XOKA.GD.ZS", label: "Current account balance (% of GDP)", unit: "% of GDP", value: -0.52, year: 2025 },
    { code: "FP.CPI.TOTL.ZG", label: "Inflation, consumer prices (annual %)", unit: "% YoY", value: 2.4, year: 2025 },
    { code: "FR.INR.RSIN", label: "Real interest rate", unit: "%", value: 3.5, year: 2025 },
    { code: "NY.GDP.MKTP.KD.ZG", label: "GDP growth (annual %)", unit: "% YoY", value: 7.82, year: 2025 },
    { code: "SL.UEM.TOTL.ZG.NE", label: "Unemployment", unit: "%", value: 4.3, year: 2025 },
  ],
};

const WITHDRAWN_INDICATORS = [
  { label: "CPI Inflation", value: "—", unit: "%", asOf: "not sourced" },
  { label: "Core CPI", value: "—", unit: "%", asOf: "not sourced" },
  { label: "WPI Inflation", value: "—", unit: "%", asOf: "not sourced" },
  { label: "RBI Repo Rate", value: "—", unit: "%", asOf: "not sourced" },
  { label: "10Y G-Sec Yield", value: "—", unit: "%", asOf: "not sourced" },
  { label: "M3 Money Supply", value: "—", unit: "% YoY", asOf: "not sourced" },
  { label: "Govt Debt / GDP", value: "—", unit: "%", asOf: "not sourced" },
];

const BLOCKS_FIXTURE = {
  count: 2,
  timestamp: "31-Dec-2026 14:05:00",
  deals: [
    { symbol: "DIVISLAB", quantity: 65000, price: 12575.47, value: 81.74, changePct: -3.86, side: "DISTRIBUTION", series: "BL" },
    { symbol: "SHADOWFAX", quantity: 1600000, price: 325.05, value: 52.01, changePct: -2.67, side: "DISTRIBUTION", series: "BL" },
  ],
};

// ── 1. Macro & Brief ────────────────────────────────────────────────────────

describe("[pulse-macro-deals-evidence] Macro & Brief — annual vs monthly split", () => {
  it("the macro seam exists (dynamic import answers)", async () => {
    const mod = await import("@/lib/pulse/macroBrief").catch(() => null);
    expect(mod, "lib/pulse/macroBrief.ts is missing").toBeTruthy();
  });

  it("annualBaselineRows selects exactly the four World Bank series, values from the stored observations", async () => {
    const mod = await import("@/lib/pulse/macroBrief");
    const rows = mod!.annualBaselineRows(WB_FIXTURE);
    expect(rows.map((r) => r.label)).toEqual([
      "GDP Growth",
      "CPI Inflation",
      "Total Reserves",
      "Current Account",
    ]);
    const byLabel = Object.fromEntries(rows.map((r) => [r.label, r]));
    expect(byLabel["GDP Growth"].valueText).toBe("7.82% YoY");
    expect(byLabel["CPI Inflation"].valueText).toBe("2.40% YoY");
    expect(byLabel["Total Reserves"].valueText).toBe("—"); // not in the payload — honest dash
    expect(byLabel["Total Reserves"].observed).toBe(false);
    expect(byLabel["Current Account"].valueText).toBe("−0.52% GDP"); // true minus, never a hyphen
    expect(byLabel["GDP Growth"].year).toBe(2025);
    // the unemployment / real-interest series the payload also carries are NOT invented into rows
    expect(rows).toHaveLength(4);
  });

  it("an unresolved payload answers no rows — the honest unavailable state, never a guessed value", async () => {
    const mod = await import("@/lib/pulse/macroBrief");
    expect(mod!.annualBaselineRows(null)).toEqual([]);
    expect(mod!.annualBaselineRows({ indicators: [] })).toEqual([]);
  });

  it("highFrequencyRows: monthly rows await release; the 10Y row reuses the yield lane's STALE state", async () => {
    const mod = await import("@/lib/pulse/macroBrief");
    const { buildYieldCurve } = await import("@/lib/pulse/yieldCurve");
    // the same quote surface the page fetches: US tenors cached, IN10YS last held 1 Aug 2026
    const curve = buildYieldCurve(
      {
        US3MTB: { price: 4.32, status: "CACHED", source: "fred-csv", observedAt: "2026-12-29" },
        US2Y: { price: 4.83, status: "CACHED", source: "fred-csv", observedAt: "2026-12-29" },
        US10Y: { price: 5.06, status: "CACHED", source: "fred-csv", observedAt: "2026-12-29" },
        IN10YS: { price: 6.84, status: "CACHED", source: "yahoo-etf-proxy", observedAt: "2026-08-01T00:00:00Z" },
      },
      Date.UTC(2027, 0, 1),
    );
    expect(curve.in10y?.state).toBe("STALE"); // the bond lane's own verdict
    const rows = mod!.highFrequencyRows(WITHDRAWN_INDICATORS, curve.in10y);
    expect(rows.map((r) => r.label)).toEqual([
      "CPI / Core CPI / WPI",
      "RBI Repo Rate",
      "India 10Y G-Sec",
      "M3 / Govt Debt/GDP",
    ]);
    const byLabel = Object.fromEntries(rows.map((r) => [r.label, r]));
    // monthly prints: withheld, awaiting release — never an estimated figure
    for (const lbl of ["CPI / Core CPI / WPI", "RBI Repo Rate", "M3 / Govt Debt/GDP"]) {
      expect(byLabel[lbl].lastHeld, `${lbl} must not claim a held figure`).toBe("—");
      expect(byLabel[lbl].dispositionState).toBe("awaiting");
      expect(byLabel[lbl].dispositionText).toBe("Awaiting release");
    }
    // the 10Y row keeps its last-held value and the STALE tag from the ONE yield state
    expect(byLabel["India 10Y G-Sec"].lastHeld).toBe("1 Aug 2026");
    expect(byLabel["India 10Y G-Sec"].dispositionState).toBe("stale");
    expect(byLabel["India 10Y G-Sec"].dispositionText).toBe("STALE (6.84%)");
  });

  it("a fresh (non-stale) 10Y observation renders its own state, never STALE", async () => {
    const mod = await import("@/lib/pulse/macroBrief");
    const rows = mod!.highFrequencyRows(WITHDRAWN_INDICATORS, {
      yieldPct: 6.5,
      state: "CACHED",
      observedAt: "2026-12-30",
      source: "yahoo-etf-proxy",
    });
    const tenY = rows.find((r) => r.label === "India 10Y G-Sec");
    expect(tenY?.dispositionState).toBe("cached");
    expect(tenY?.dispositionText).toBe("CACHED (6.50%)");
  });

  it("no 10Y observation renders the honest awaiting state — never a guess", async () => {
    const mod = await import("@/lib/pulse/macroBrief");
    const rows = mod!.highFrequencyRows(WITHDRAWN_INDICATORS, null);
    const tenY = rows.find((r) => r.label === "India 10Y G-Sec");
    expect(tenY?.lastHeld).toBe("—");
    expect(tenY?.dispositionState).toBe("awaiting");
  });

  it("macroBriefStory is honest on missing observations — no structural claim without a source", async () => {
    const mod = await import("@/lib/pulse/macroBrief");
    const empty = mod!.macroBriefStory({ annualObserved: 0, annualYear: null, regimeEstablished: false });
    expect(empty.headline).toMatch(/No annual macro observation/i);
    expect(empty.headline).not.toMatch(/stays firm|carries \d+ sourced/i);
    const observed = mod!.macroBriefStory({ annualObserved: 4, annualYear: 2025, regimeEstablished: false });
    expect(observed.headline).toContain("4 sourced annual World Bank series");
    expect(observed.headline).toContain("2025");
    expect(observed.headline).toContain("monthly policy regime awaits fresh prints");
  });

  it("the archival brief renders 4 columns; the Friedman sentence appears exactly once (dedupe)", async () => {
    const mod = await import("@/lib/pulse/macroBrief");
    const { getDailyBrief } = await import("@/data/economyPlus/macroData");
    const cols = mod!.archivalBriefColumns(getDailyBrief());
    expect(cols.map((c: { title: string }) => c.title)).toEqual([
      "Macro pulse",
      "Monetary lens",
      "Sector spotlight",
      "Risk radar",
    ]);
    // dedupe: the Friedman money-supply sentence rides ONE column, and the
    // page's old duplicate "Economist Note" tile is gone
    const moneySupplyCols = cols.filter((c: { content: string }) => /money supply/i.test(c.content));
    expect(moneySupplyCols).toHaveLength(1);
    expect(PAGE, "the duplicate Economist Note tile must be gone").not.toContain("Economist Note (Static Reference)");
    expect(MACRO_TAB).toContain("STATIC REFERENCE");
  });

  it("the FX shock base spot is read from the observed snapshot — never a hardcoded level", async () => {
    // the honest unavailable state when USD/INR is unobserved
    expect(MACRO_TAB).toContain("USD/INR spot not observed");
    // no hardcoded market number survives in the new macro surface
    for (const src of [MACRO_TAB, read("lib/pulse/macroBrief.ts")]) {
      expect(src, "a hardcoded USD/INR level").not.toMatch(/93\.5\d/);
    }
    // the page passes the observed base (the same fxBase the lens anchor reads)
    expect(PAGE).toContain("fxBase={fxBase}");
    const { FX_SHOCK_RANGE, fxShock, clampShock } = await import("@/lib/pulse/fxShock");
    expect(FX_SHOCK_RANGE.min).toBe(-10); // the locked mockup range
    expect(FX_SHOCK_RANGE.max).toBe(15);
    expect(FX_SHOCK_RANGE.step).toBe(0.5); // owner directive: half-percent steps
    expect(clampShock(2.6)).toBe(2.5); // off-grid values snap to the 0.5 grid
    expect(fxShock([], 5, null).shockedUsdInr).toBeNull(); // no base → no shocked level
  });

  it("the macro tab rides the page under the macro key with the broadsheet sections", () => {
    expect(PAGE).toContain("<MacroBriefTab");
    expect(PAGE).toContain("tab === 'macro'");
    for (const token of [
      "Annual structural baseline",
      "High-frequency indicators",
      "Archival morning brief",
      "HEURISTIC",
    ]) {
      expect(MACRO_TAB, `macro tab missing: ${token}`).toContain(token);
    }
    // the withdrawn rows' honest disposition rides the pure seam
    expect(read("lib/pulse/macroBrief.ts")).toContain("Awaiting release");
  });

  it("the yield curve is the broadsheet SVG riding the ONE curve builder, India as the STALE diamond", () => {
    expect(MACRO_TAB).toContain("buildYieldCurve"); // one computation, never a second derivation
    expect(MACRO_TAB).toContain("US Treasury yield curve versus India 10Y G-Sec");
    expect(MACRO_TAB).toMatch(/polygon/); // the diamond marker
    expect(MACRO_TAB).toContain("IN 10Y:"); // the diamond's own label
    expect(MACRO_TAB).toContain("var(--pb-stale)"); // the stale lane's color, never a second one
    // the figcaption carries the observation dates of the plotted points
    expect(MACRO_TAB).toContain("observed");
  });

  it("owner directive: the vertical spread callout between the US 10Y and India 10Y points", () => {
    // the dashed vertical connector + the "+X bps" callout between the two
    // 10Y points, computed from the curve's own indiaUsSpread
    expect(MACRO_TAB).toContain("indiaUsSpread");
    expect(MACRO_TAB).toMatch(/Spread \{spreadBps >= 0 \? "\+" : "−"\}/);
    expect(MACRO_TAB).toContain("strokeDasharray=\"4 3\""); // the dashed connector
  });

  it("every macro table scrolls through the focusable ScrollRegion — no bare tbl-wrap", () => {
    expect(MACRO_TAB).toContain("<ScrollRegion");
    expect(MACRO_TAB).not.toMatch(/<div[^>]*className="tbl-wrap"/);
  });
});

// ── 2. Block Deals ─────────────────────────────────────────────────────────

describe("[pulse-macro-deals-evidence] Block Deals — one canonical snapshot", () => {
  it("the deals seam exists (dynamic import answers)", async () => {
    const mod = await import("@/lib/pulse/dealsFace").catch(() => null);
    expect(mod, "lib/pulse/dealsFace.ts is missing").toBeTruthy();
  });

  it("dealsFace computes the summary KPIs from the canonical payload", async () => {
    const mod = await import("@/lib/pulse/dealsFace");
    const face = mod!.dealsFace(BLOCKS_FIXTURE);
    expect(face.totalDeals).toBe(2); // the same count the Overview's mention reads
    expect(face.valuedDeals).toBe(2);
    expect(face.totalValueCr).toBe(133.75); // 81.74 + 52.01
    expect(face.distributionCount).toBe(2);
    expect(face.distributionSharePct).toBe(100);
    expect(face.series).toBe("BL");
    expect(face.asOf).toBe("31-Dec-2026 14:05:00");
  });

  it("partial valuation discloses its denominator (C36) — a null-value deal is never a zero", async () => {
    const mod = await import("@/lib/pulse/dealsFace");
    const face = mod!.dealsFace({
      count: 2,
      deals: [
        { symbol: "A", quantity: 100, price: 100, value: 1, changePct: -1, side: "DISTRIBUTION", series: "BL" },
        { symbol: "B", quantity: null, price: null, value: null, changePct: null, side: null, series: "BL" },
      ],
    });
    expect(face.valuedDeals).toBe(1);
    expect(face.totalValueCr).toBe(1); // the valued subset only…
    expect(face.distributionSharePct).toBe(50); // …disclosed over all 2 deals
  });

  it("an unresolved payload answers null — never 0; an empty observation is a real 0", async () => {
    const mod = await import("@/lib/pulse/dealsFace");
    const unresolved = mod!.dealsFace(null);
    expect(unresolved.totalDeals).toBeNull();
    expect(unresolved.totalValueCr).toBeNull();
    expect(unresolved.distributionSharePct).toBeNull();
    const empty = mod!.dealsFace({ count: 0, deals: [], timestamp: "31-Dec-2026 14:05:00" });
    expect(empty.totalDeals).toBe(0);
    expect(empty.totalValueCr).toBeNull(); // no deal was valued — not a ₹0 total
  });

  it("dealsStory: computed headline, and the honest empty states", async () => {
    const mod = await import("@/lib/pulse/dealsFace");
    const face = mod!.dealsFace(BLOCKS_FIXTURE);
    const story = mod!.dealsStory(face);
    expect(story.headline).toContain("2");
    expect(story.headline).toContain("₹133.75 Cr");
    expect(story.headline).toContain("distribution");
    const empty = mod!.dealsStory(mod!.dealsFace({ count: 0, deals: [] }));
    expect(empty.headline).toMatch(/No block-deal observation/i);
    const unresolved = mod!.dealsStory(mod!.dealsFace(null));
    expect(unresolved.headline).toMatch(/not resolved yet/i);
  });

  it("one canonical snapshot: the page fetches /api/pulse/blocks ONCE and hands the same state to both tabs", () => {
    expect((PAGE.match(/\/api\/pulse\/blocks/g) ?? []).length).toBe(1);
    expect(PAGE).toContain("<DealsTab");
    expect(PAGE).toContain("blocks={blocks}");
    // the Overview's mention and the Deals tab read the same payload (never a second fetch)
    const overviewSlice = sliceBetween(PAGE, "<OverviewTab", "/>");
    expect(overviewSlice).toContain("blocks={blocks}");
    const dealsSlice = sliceBetween(PAGE, "<DealsTab", "/>");
    expect(dealsSlice).toContain("blocks={blocks}");
  });

  it("the deals table carries the seven locked columns and the honest empty lines", () => {
    for (const token of ["Quantity", "Execution Price", "Deal Value", "Day Chg", "Flow Tag", "Series"]) {
      expect(DEALS_TAB, `deals table missing column: ${token}`).toContain(token);
    }
    expect(DEALS_TAB).toContain("No block deals in the latest provider observation");
    expect(DEALS_TAB).toContain("not resolved yet"); // the payload-has-not-landed state
    expect(DEALS_TAB).toContain("NSE Block Window");
    expect(DEALS_TAB).toContain("blocks?.timestamp"); // the provider's own as-of, never a clock guess
  });

  it("the deals table scrolls through the focusable ScrollRegion — no bare tbl-wrap", () => {
    expect(DEALS_TAB).toContain("<ScrollRegion");
    expect(DEALS_TAB).not.toMatch(/<div[^>]*className="tbl-wrap"/);
  });
});

// ── 3. Evidence ───────────────────────────────────────────────────────────

describe("[pulse-macro-deals-evidence] Evidence — the integrity contract", () => {
  it("the evidence seam exists (dynamic import answers)", async () => {
    const mod = await import("@/lib/pulse/evidenceStates").catch(() => null);
    expect(mod, "lib/pulse/evidenceStates.ts is missing").toBeTruthy();
  });

  it("the six freshness states carry the locked meanings", async () => {
    const mod = await import("@/lib/pulse/evidenceStates");
    expect(mod!.FRESHNESS_STATES.map((s: { state: string }) => s.state)).toEqual([
      "LIVE",
      "CACHED",
      "ANNUAL OK",
      "STALE",
      "SIMULATED",
      "UNAVAILABLE",
    ]);
    const meanings = mod!.FRESHNESS_STATES.map((s: { meaning: string }) => s.meaning).join(" ");
    expect(meanings).toContain("Observed within active session SLA");
    expect(meanings).toContain("never disguised as cached");
    expect(meanings).toContain("rendered as —");
  });

  it("the withheld statistics are null — never zero, never a guess", async () => {
    const mod = await import("@/lib/pulse/evidenceStates");
    expect(mod!.WITHHELD_STATISTICS).toEqual({
      winRate: null,
      averageForwardReturn: null,
      verifiedInstances: null,
    });
  });

  it("examples are computed from what the snapshot actually observes", async () => {
    const mod = await import("@/lib/pulse/evidenceStates");
    const { buildYieldCurve } = await import("@/lib/pulse/yieldCurve");
    const curve = buildYieldCurve(
      {
        US10Y: { price: 5.06, status: "CACHED", source: "fred-csv", observedAt: "2026-12-29" },
        IN10YS: { price: 6.84, status: "CACHED", source: "yahoo-etf-proxy", observedAt: "2026-08-01T00:00:00Z" },
      },
      Date.UTC(2027, 0, 1),
    );
    const ex = mod!.evidenceExamples({
      prices: { "EUR/USD": { status: "LIVE" }, "NIFTY50": { status: "CACHED" }, SPX: { status: "CACHED" } },
      annual: { year: 2025, labels: ["GDP Growth", "CPI Inflation", "Total Reserves", "Current Account"] },
      yieldCurve: curve,
      withdrawnIndicatorLabels: ["CPI Inflation", "Core CPI", "RBI Repo Rate"],
      simulatedSectorCount: 5,
    });
    expect(ex.LIVE).toContain("EUR/USD");
    expect(ex.LIVE).not.toContain("NIFTY50"); // a cached quote is not a live example
    expect(ex.CACHED).toContain("NIFTY50");
    expect(ex["ANNUAL OK"]).toContain("World Bank 2025");
    expect(ex.STALE).toContain("6.84%");
    expect(ex.STALE).toContain("1 Aug 2026");
    expect(ex.SIMULATED).toContain("shock slider");
    expect(ex.UNAVAILABLE).toContain("RBI Repo Rate");
  });

  it("a state with no instance falls back to an honest placeholder — never a fabricated example", async () => {
    const mod = await import("@/lib/pulse/evidenceStates");
    const ex = mod!.evidenceExamples({
      prices: null,
      annual: null,
      yieldCurve: null,
      withdrawnIndicatorLabels: [],
      simulatedSectorCount: null,
    });
    for (const state of ["LIVE", "CACHED", "ANNUAL OK", "STALE", "SIMULATED", "UNAVAILABLE"]) {
      expect(ex[state], `${state} placeholder must carry the em dash`).toContain("—");
      expect(ex[state], `${state} placeholder must not carry a number`).not.toMatch(/\d/);
    }
  });

  it("the evidence tab renders the manifesto and rides the page under the evidence key", () => {
    expect(PAGE).toContain("<EvidenceTab");
    expect(PAGE).toContain("tab === 'evidence'");
    expect(EVIDENCE_TAB).toContain("Zero fabricated win rates");
    expect(EVIDENCE_TAB).toContain("Win rate");
    expect(EVIDENCE_TAB).toContain("Average forward return");
    expect(EVIDENCE_TAB).toContain("Verified instances");
    expect(EVIDENCE_TAB).toContain("Per-Metric Provenance");
    // the empty correlation card wall is replaced by the locked design
    expect(PAGE).not.toContain("HISTORICAL_CORRELATIONS");
  });

  it("no internal ledger / compile-time jargon on the evidence tab", () => {
    for (const src of [EVIDENCE_TAB, read("lib/pulse/evidenceStates.ts")]) {
      expect(src, "ledger jargon on the evidence tab").not.toMatch(/ledger/i);
      expect(src, "compile-time jargon on the evidence tab").not.toMatch(/compile-time/i);
    }
    // positive control (B-18): the tab exists and carries the manifesto block
    expect(EVIDENCE_TAB).toContain("Data Confidence");
  });

  it("the freshness table scrolls through the focusable ScrollRegion — no bare tbl-wrap", () => {
    expect(EVIDENCE_TAB).toContain("<ScrollRegion");
    expect(EVIDENCE_TAB).not.toMatch(/<div[^>]*className="tbl-wrap"/);
  });
});
