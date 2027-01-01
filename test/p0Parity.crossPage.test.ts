/**
 * P0-PARITY (founder order, 29 Dec 2026) — cross-page data parity + layout
 * fixes. Fail-first pins: every test names the live defect it closes at
 * main @ 818502d8 (the SHA the founder's audit and this session's own
 * probes observed). The two brief items that do NOT reproduce at that SHA
 * are pinned as regression guards with the evidence in their comments:
 *   - "Today news — UNAVAILABLE": Today already reads the ONE news store
 *     /api/news serves (loadHomeNewsBento, pinned by homeNewsBento.e328).
 *   - "null .trim() crash on /commodities": no .trim() call exists in the
 *     commodities page or its snapshot provider.
 * The screener "0 of 898" likewise does not reproduce (353 of 898 rows
 * screenable, labelled illustrative); its real defect is the anonymous
 * /api/screens 401 console error, pinned below.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { marketMoodBand, selectMarketMood } from "@/lib/pulse/marketMood";
import { computePulseMood } from "@/lib/pulse/mood";

const REPO = path.resolve(__dirname, "..");
function source(relPath: string): string {
  const src = readFileSync(path.join(REPO, relPath), "utf8");
  // Positive control (C10): a pin over a missing/empty file proves nothing.
  expect(src.length, `${relPath} must exist with content`).toBeGreaterThan(200);
  return src;
}

// The live /api/pulse/breadth payload (2026-12-29T15:54Z): the home card
// printed "28 / 100 · Bearish" from equityBreadth while /pulse printed
// "BEARISH 27/100" from breadth.advanceDeclineRatio + a NIFTY leg.
const LIVE_BREADTH_PAYLOAD = {
  nifty: { last: 25274.85, changePct: -0.46 },
  breadth: { advances: 1, declines: 10, unchanged: 0, unknown: 0, total: 11, advanceDeclineRatio: 0.1 },
  equityBreadth: { advances: 14, declines: 36, unchanged: 0 },
  status: "LIVE",
};

describe("P0-PARITY — ONE market-mood selector for / and /pulse", () => {
  it("the live payload yields ONE score and ONE label for both surfaces (28 / 100 · Bearish)", () => {
    const shared = selectMarketMood(LIVE_BREADTH_PAYLOAD);
    expect(shared).toEqual({ score: 28, label: "Bearish" });
    const pulse = computePulseMood(shared);
    expect(pulse.available).toBe(true);
    expect(pulse.score).toBe(28);
    // The home card prints `{score} / 100 · {label}`; /pulse prints the
    // same label through its own upper-case readout chip.
    if (!pulse.available) throw new Error("unreachable — asserted available above");
    expect(pulse.label.toLowerCase()).toBe(shared?.label.toLowerCase());
  });

  it("a sector-index ratio or an index move ALONE never yields a score (the old formula scored 27 from them)", () => {
    expect(selectMarketMood({ breadth: { advanceDeclineRatio: 0.1 } })).toBeNull();
    expect(selectMarketMood({ breadth: { advanceDeclineRatio: 2 } })).toBeNull();
    expect(selectMarketMood({ nifty: { changePct: 1 } })).toBeNull();
    const mood = computePulseMood(null);
    expect(mood.available).toBe(false);
    expect(mood.score).toBeNull();
    expect(mood.label).toBe("UNAVAILABLE");
  });

  it("null, malformed, and zero-total constituent A/D stay unavailable — never a default score", () => {
    for (const payload of [
      null,
      undefined,
      "bearish",
      {},
      { equityBreadth: null },
      { equityBreadth: { advances: null, declines: 36 } },
      { equityBreadth: { advances: "14", declines: 36 } },
      { equityBreadth: { advances: NaN, declines: 36 } },
      { equityBreadth: { advances: -1, declines: 36 } },
      { equityBreadth: { advances: 0, declines: 0 } },
    ]) {
      expect(selectMarketMood(payload)).toBeNull();
      expect(computePulseMood(selectMarketMood(payload)).score).toBeNull();
    }
  });

  it("the home label and the pulse label come from the same band table at every score", () => {
    for (let score = 0; score <= 100; score += 1) {
      const mood = { score, label: marketMoodBand(score) };
      const pulse = computePulseMood(mood);
      if (!pulse.available) throw new Error(`score ${score} must be available`);
      expect(pulse.score).toBe(score);
      expect(pulse.label.toLowerCase()).toBe(mood.label.toLowerCase());
    }
  });

  it("both surfaces read the shared selector; neither page carries its own scoring legs", () => {
    const pulsePage = source("app/pulse/page.tsx");
    expect(pulsePage).toContain("computePulseMood(selectMarketMood(");
    // The retired two-leg formula: a sector-index ratio and an index move.
    expect(pulsePage).not.toContain("niftyChangePct");
    expect(pulsePage).not.toContain("adRatio:");
    const home = source("components/dashboard/HomeMarketCards.tsx");
    expect(home).toContain("selectMarketMood(");
    // Through the selector only — the card no longer reaches for the A/D function itself.
    expect(home).not.toContain("marketMoodFromAdvancesDeclines(");
  });
});

describe("P0-PARITY — /commodities reads the shared quote cache at regeneration", () => {
  it("the commodities layout exports the literal revalidate = 60 (ISR, the same cadence as /)", () => {
    // Live defect: the route was static, so its initialPriceSnapshot peek was
    // baked {} at build and every KPI tile / grid card rendered UNAVAILABLE
    // on first paint while / carried the same cache rows.
    expect(source("app/commodities/layout.tsx")).toMatch(/export\s+const\s+revalidate\s*=\s*60\s*;/);
  });

  it("the ISR manifest CI gate covers /commodities (the gate bites on a static bake)", () => {
    expect(source("scripts/ci/verifyIsrManifest.ts")).toContain('manifest.routes["/commodities"]');
  });

  it("the warmer keeps /commodities regenerated alongside /", () => {
    const warm = source("app/api/ingest/quotes-warm/route.ts");
    expect(warm).toMatch(/revalidatePaths\.push\("\/commodities"\)/);
    expect(warm).toContain('"/commodities"');
  });

  it("regression guard: no .trim() on possibly-null commodity inputs (the brief's crash claim does not reproduce)", () => {
    for (const f of ["app/commodities/page.tsx", "components/commodities/CommoditiesSnapshot.tsx"]) {
      expect(source(f), f).not.toMatch(/\.trim\(/);
    }
  });
});

describe("P0-PARITY — layout", () => {
  it("/pulse keeps the macro regime withheld on the locked Macro tab — the regime label renders exactly once", () => {
    // Founder TRACK A (locked 6-tab design, 2027-01-01): the legacy
    // CURRENT MACRO REGIME banner (and its historic double-render defect)
    // is superseded — the monthly regime is honestly unsourced and the
    // locked Macro & Brief tab renders its label exactly once (the
    // withdrawn section copy), never as a repeated card.
    const macroTab = source("components/pulse/sixTab/PulseMacro.tsx");
    expect(macroTab.match(/\{regimeLabel\}/g)?.length).toBe(1);
    expect(macroTab).toContain("Monthly Regime Unsourced");
    // the shell strip carries the locked Global fold (World Markets ·
    // Crypto · Forex live INSIDE ?tab=global; no strip ENTRY links the
    // standalone markets page — the "/pulse/markets redirects there"
    // docstring note is a comment, not an entry)
    expect(source("lib/shell/subtabs.ts")).toContain("/pulse?tab=global");
    expect(source("lib/shell/subtabs.ts")).not.toContain('href: "/pulse/markets"');
  });

  it("the Economy Plus disclaimer block is superseded on /pulse and the dead .page-title-note CSS is deleted", () => {
    // Founder TRACK A (2027-01-01): zero Economy Plus branding on the
    // pulse surfaces — the legacy disclaimer block is gone from the page
    // and the now-unused .page-title-note rule is deleted (rule 17); the
    // locked broadsheet carries no page-title-note anywhere.
    expect(source("app/pulse/page.tsx")).not.toContain("page-title-note");
    expect(source("app/globals.css")).not.toContain(".page-title-note");
    for (const f of ["components/pulse/sixTab/PulseOverview.tsx", "components/pulse/sixTab/PulseMacro.tsx"]) {
      expect(source(f)).not.toContain("page-title-note");
    }
  });

  it("the ticker track and both /news pill rows carry the scroll-fade mask and arrow controls", () => {
    const ticker = source("components/shell/TickerStrip.tsx");
    expect(ticker).toContain("ScrollFadeRow");
    const news = source("app/news/page.tsx");
    expect(news.match(/<ScrollFadeRow/g)?.length).toBeGreaterThanOrEqual(2);
    const css = source("app/globals.css");
    expect(css).toMatch(/\.scroll-fade-track\.has-overflow\s*\{[^}]*mask-image/);
    expect(css).toMatch(/\.scroll-fade-btn\s*\{/);
  });

  it("Today's All Markets cards stretch to equal height", () => {
    const tail = source("components/dashboard/DashboardTail.tsx");
    const start = tail.indexOf("allMarkets");
    const grid = tail.slice(start, start + 1800);
    expect(grid, "positive control: the All Markets grid is present").toContain("MARKETS.map");
    expect(grid).toMatch(/height:\s*'100%'/);
  });

  it("the anonymous screener never requests /api/screens (no 401 console error)", () => {
    const bar = source("components/screener/ScreenerQueryBar.tsx");
    expect(bar).toContain("useSupabaseAuth");
    const gate = bar.indexOf("if (!user) {");
    const fetchAt = bar.indexOf("fetch('/api/screens')");
    expect(gate, "the session gate precedes the fetch").toBeGreaterThan(-1);
    expect(fetchAt).toBeGreaterThan(gate);
    // Fail-closed is untouched: the server route still refuses anonymous calls.
    expect(source("app/api/screens/route.ts")).toContain("401");
    // The session source must be mounted in the root layout, or the gate would hide saved screens.
    expect(source("app/layout.tsx")).toContain("AuthProvider");
  });

  it("the /lab KPI grid is balanced (no orphan card on row 3)", () => {
    const tab = source("components/lab/OverviewTab.tsx");
    expect(tab).toContain('className="lab-kpi-grid"');
    expect(source("app/globals.css")).toMatch(/\.lab-kpi-grid\s*\{[^}]*grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/);
  });
});
