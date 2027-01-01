/**
 * [pulse-global-sectors] — the Global and Sectors tabs of the six-tab
 * Market Pulse (PR 2 of 3). The locked mockup (upload/db0d3be654e42a61/
 * rishi_market_pulse_complete_wsj_meets_storybook_interactive_mockup.html)
 * is the authoritative target; PR 1 (pulse-shell-6tab) built the shell and
 * the Overview tab.
 *
 * Pins the defects this PR fixes on /pulse:
 *   1. ?tab=global is a placeholder that links out to /pulse/markets — it
 *      becomes the three-sub-view Global desk (World Markets (8) /
 *      Crypto (12) / Forex (10)) with the mockup's sub-nav, region pills,
 *      index cards (date + regime line), Cross-Market Correlation, Global
 *      Regime Map and Capital Flow Analysis — all from the observed
 *      payload, the ONE regime classifier, never the mockup's example
 *      values.
 *   2. The crypto sub-view rides the /crypto data layer (useLivePrices +
 *      /api/crypto/analytics) with the #750 tracked-subset volume
 *      disclosure, and the blank "Crypto Philosophers" dev block is
 *      deleted. The forex sub-view rides the /forex conventions (#755:
 *      INR/G10 pills, aria-pressed, computed counts) plus the
 *      non-simultaneous-print disclosure.
 *   3. ?tab=sectors rendered Breadth + Rotation as two panes with a
 *      duplicate sector table and a withdrawn philosopher table — it
 *      becomes ONE merged tab: the KPI strip (Sector Advancing / Declining
 *      with the benchmark excluded, Nifty-50 A/D Ratio and Advance Share
 *      as separate labeled truths per #742's vocabulary), the SIMULATED
 *      rotation map REUSING rrgLabelLayout via RRGChart (no second layout
 *      engine), and one sortable sector table with the NIFTY 50
 *      (Benchmark) row separated from the sector rows.
 *
 * The new seams are imported DYNAMICALLY so the source pins below still
 * execute in the red phase (missing modules surface as failed
 * assertions, not collection errors — the pulse-shell-6tab convention).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const read = (rel: string) => readFileSync(path.join(process.cwd(), rel), "utf8");

const PAGE = read("app/pulse/page.tsx");
const CSS = read("app/pulse/pulse-broadsheet.css");

const GLOBAL_TAB_REL = "components/pulse/GlobalTab.tsx";
const SECTORS_TAB_REL = "components/pulse/SectorsTab.tsx";

/** The mockup's example values are banned as literals in the new panes —
 *  every number renders from the observed payload (rule 4 / C1). */
const MOCKUP_LITERALS = [
  "25,309.90", "82,115.24", "62,959.55", "7,265.61", "49,520.78", "24,493.17",
  "26,585.06", "10,960.29", "22,773.48", "93.58", "98.95", "118.78",
  "$1.79T", "$559.8B", "55.56%", "45.6", "$46B", "2.57", "72%",
];

const paneSlice = (src: string, key: string) => {
  const i = src.indexOf(`tab === '${key}'`);
  expect(i, `the page must mount a pane under tab === '${key}'`).toBeGreaterThan(-1);
  return src.slice(i, i + 600);
};

describe("[pulse-global-sectors] the panes mount the rebuilt components", () => {
  it("the global pane mounts GlobalTab (the out-link placeholder is gone)", () => {
    expect(paneSlice(PAGE, "global")).toContain("<GlobalTab");
    expect(PAGE).not.toContain("World Markets Command Center is a distinct route");
  });

  it("the sectors pane mounts SectorsTab (one merged pane, not two)", () => {
    expect(paneSlice(PAGE, "sectors")).toContain("<SectorsTab");
    // the second legacy sectors block (the breadth pane) is gone
    expect(PAGE.indexOf("tab === 'sectors'")).toBe(PAGE.lastIndexOf("tab === 'sectors'"));
  });

  it("the placeholder-era unused WorldMarketsGrid import leaves the page", () => {
    expect(PAGE).not.toContain("WorldMarketsGrid");
  });
});

describe("[pulse-global-sectors] the Global tab model (lib/pulse/globalView.ts)", () => {
  it("the module exists and owns the three sub-views", async () => {
    const mod = await import("@/lib/pulse/globalView").catch(() => null);
    expect(mod, "lib/pulse/globalView.ts is missing").toBeTruthy();
    expect(mod!.GLOBAL_SUBVIEWS).toEqual(["world", "crypto", "forex"]);
  });

  it("the world roster is the eight observed indices across four regions", async () => {
    const mod = await import("@/lib/pulse/globalView");
    const roster = mod!.WORLD_ROSTER;
    expect(roster.map((r: { sym: string }) => r.sym)).toEqual([
      "SPX", "DJI", "IXIC", "DAX", "FTSE", "HSI", "NIFTY50", "SENSEX",
    ]);
    const regions = new Set(roster.map((r: { region: string }) => r.region));
    for (const region of ["US", "Europe", "Asia", "India"]) {
      expect(regions.has(region), `region ${region} missing from the roster`).toBe(true);
    }
    // every region filter answers a non-empty slice (an empty group is a bug)
    for (const region of ["US", "Europe", "Asia", "India"] as const) {
      expect(mod!.filterWorldByRegion(roster, region)).toHaveLength(
        roster.filter((r: { region: string }) => r.region === region).length,
      );
    }
    expect(mod!.filterWorldByRegion(roster, "All")).toHaveLength(roster.length);
  });

  it("the crypto roster is the /crypto universe (12) and categories come from its data", async () => {
    const { CRYPTO_ASSETS } = await import("@/data/crypto");
    const mod = await import("@/lib/pulse/globalView");
    expect(CRYPTO_ASSETS).toHaveLength(12);
    // the /crypto category vocabulary — one mapping, not a second opinion
    expect(mod!.cryptoCategoryOf("Smart Contract Platform")).toBe("Layer 1");
    expect(mod!.cryptoCategoryOf("Store of Value")).toBe("Layer 1");
    expect(mod!.cryptoCategoryOf("Interoperability")).toBe("Layer 1");
    expect(mod!.cryptoCategoryOf("DeFi")).toBe("DeFi");
    expect(mod!.cryptoCategoryOf("Exchange Token")).toBe("Exchange Token");
    expect(mod!.cryptoCategoryOf("Layer 2")).toBe("Layer 2");
    expect(mod!.cryptoCategoryOf("Oracle")).toBe("Oracle");
    // every tracked asset maps to a non-empty category (pill counts are honest)
    for (const a of CRYPTO_ASSETS) {
      expect(mod!.cryptoCategoryOf(a.sector).length).toBeGreaterThan(0);
    }
  });

  it("the forex roster is the ten /forex pairs: 4 INR crosses, 6 G10 majors", async () => {
    const { FOREX_PAIRS } = await import("@/data/forex");
    const mod = await import("@/lib/pulse/globalView");
    expect(FOREX_PAIRS).toHaveLength(10);
    const groups = FOREX_PAIRS.map((p) => mod!.forexGroupOf(p));
    expect(groups.filter((g: string) => g === "INR")).toHaveLength(4);
    expect(groups.filter((g: string) => g === "G10")).toHaveLength(6);
    // the #755 rule: an INR cross has INR on either leg; everything else is G10
    expect(mod!.forexGroupOf({ baseCurrency: "USD", quoteCurrency: "INR" })).toBe("INR");
    expect(mod!.forexGroupOf({ baseCurrency: "EUR", quoteCurrency: "USD" })).toBe("G10");
  });
});

describe("[pulse-global-sectors] Global — ticker parity (owner directive, 2027-01-01)", () => {
  it("the Global tab renders from the pulse's ONE snapshot — no quote fetch of its own", () => {
    const src = read(GLOBAL_TAB_REL);
    // the parity rule: no useLivePrices, no /api/prices call — the page's
    // single snapshot is the only quote source (a second fetch could serve
    // a different observation than the shell ticker).
    expect(src).not.toContain("useLivePrices(");
    expect(src).not.toContain("fetch('/api/prices");
    expect(src).not.toContain('fetch("/api/prices');
    // the snapshot arrives as a prop
    expect(src).toContain("prices: Readonly<Record<string, PulseQuoteEntry>> | null");
    // the ONE fetch it does make is the aggregates wire (CMC/F&G/RSI —
    // not ticker quote values)
    expect(src).toContain("/api/crypto/analytics");
  });

  it("the page's ONE /api/prices fetch requests the pulse snapshot symbols", () => {
    expect(PAGE).toContain("pulseSnapshotSymbols().join(',')");
    expect(PAGE).toContain("<GlobalTab prices=");
  });

  it("the snapshot covers every shell-ticker parity symbol (16)", async () => {
    const mod = await import("@/lib/pulse/globalView");
    const snapshot = new Set(mod!.pulseSnapshotSymbols());
    for (const sym of mod!.TICKER_PARITY_SYMBOLS) {
      expect(snapshot.has(sym), `parity symbol ${sym} missing from the pulse snapshot`).toBe(true);
    }
    // the desks' rosters ride the same snapshot (no second fetch to fill them)
    const { CRYPTO_ASSETS } = await import("@/data/crypto");
    const { FOREX_PAIRS } = await import("@/data/forex");
    for (const a of CRYPTO_ASSETS) {
      expect(snapshot.has(a.symbol), `crypto symbol ${a.symbol} missing`).toBe(true);
    }
    for (const p of FOREX_PAIRS) {
      expect(snapshot.has(p.pair), `forex pair ${p.pair} missing`).toBe(true);
    }
  });

  it("the snapshot list passes the /api/prices registry gate (no 400)", async () => {
    // the page's fetch rides ?symbols= — parseSymbolsList is the exact
    // gate the route applies; an unregistered symbol would 400 the whole
    // snapshot and every pane would render dashes.
    const mod = await import("@/lib/pulse/globalView");
    const { parseSymbolsList } = await import("@/lib/registry/validateInput");
    const r = parseSymbolsList(mod!.pulseSnapshotSymbols().join(","));
    expect(r.ok, r.ok ? "" : `rejected: ${r.error}`).toBe(true);
    if (r.ok) expect(r.symbols.length).toBe(mod!.pulseSnapshotSymbols().length);
  });
});

describe("[pulse-global-sectors] Global — world sub-view", () => {
  it("rides the ONE regime classifier and the shared flow helpers — no second classifier", async () => {
    const src = read(GLOBAL_TAB_REL);
    expect(src).toContain("classifyMarketRegime");
    expect(src).toContain("flowForRegime");
    expect(src).toContain("summarizeFlows");
    expect(src).toContain("netFlowLabel");
    // the cross-market correlation comes from the shared regime module too
    expect(src).toContain("crossMarketCorrelation");
  });

  it("region pills follow the pill convention (aria-pressed, computed counts)", () => {
    const src = read(GLOBAL_TAB_REL);
    for (const pill of ["All Regions", "US", "Europe", "Asia", "India"]) {
      expect(src, `region pill ${pill} missing`).toContain(pill);
    }
    expect(src).toContain("aria-pressed");
  });

  it("index cards carry region, name, price, change and the date + regime line", () => {
    const src = read(GLOBAL_TAB_REL);
    expect(src).toContain("formatAsOfIST");
    expect(src).toContain("pb-index-card");
    expect(src).toMatch(/regime/i);
    expect(src).toContain("flowForRegime");
  });
});

describe("[pulse-global-sectors] Global — crypto sub-view", () => {
  it("rides the /crypto data layer (analytics wire for the aggregates)", () => {
    const src = read(GLOBAL_TAB_REL);
    expect(src).toContain("/api/crypto/analytics");
    expect(src).toContain("CRYPTO_ASSETS");
  });

  it("per-row freshness tags: crypto rows and forex rows carry their own state tag", () => {
    const src = read(GLOBAL_TAB_REL);
    // every crypto table row renders a pb-tag with its presentation state
    // (CACHED when the transport replayed a cache — the honest per-row
    // state, never a global guess); every forex row carries its LIVE/CACHED
    // state the same way.
    expect(src.match(/feedTag\(presentationState\(/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(src).toContain("pb-tag");
    // a state with no tag (unavailable/loading) renders the honest dash,
    // never a fabricated state
    expect(read("lib/pulse/globalView.ts")).toContain("never a fabricated state");
  });

  it("the KPI strip carries the six mockup cells", () => {
    const src = read(GLOBAL_TAB_REL);
    for (const label of ["Total Market Cap", "Global 24H Vol", "BTC Dominance", "Avg RSI", "Fear &amp; Greed", "Coverage"]) {
      expect(src, `KPI cell ${label} missing`).toContain(label);
    }
  });

  it("the #750 tracked-subset volume disclosure rides the Global 24H Vol cell", () => {
    const src = read(GLOBAL_TAB_REL);
    expect(src).toMatch(/Global total — all crypto|Tracked-universe subtotal/);
    // the disclosure names its numerator and denominator (C36 partial aggregate)
    expect(src).toMatch(/with observed volume/);
  });

  it("category pills are computed from the roster — never a static category list", () => {
    const src = read(GLOBAL_TAB_REL);
    expect(src).toContain("cryptoCategoryOf");
    // the /crypto presence pattern (P2-7/P1): pills exist only for
    // categories the tracked list actually contains.
    expect(src).toContain("presentCategories");
  });

  it("the blank Crypto Philosophers dev block is deleted from the Global desk", () => {
    const src = read(GLOBAL_TAB_REL);
    expect(src).not.toMatch(/Philosopher|Guru|guru/);
    expect(PAGE).not.toMatch(/Crypto Philosophers/);
  });
});

describe("[pulse-global-sectors] Global — forex sub-view", () => {
  it("the KPI strip carries Tracked Pairs and the three INR crosses", () => {
    const src = read(GLOBAL_TAB_REL);
    for (const label of ["Tracked Pairs", "USD/INR", "EUR/INR", "GBP/INR"]) {
      expect(src, `forex KPI ${label} missing`).toContain(label);
    }
  });

  it("INR/G10 pills follow the #755 convention (aria-pressed, computed counts, explicit empty state)", () => {
    const src = read(GLOBAL_TAB_REL);
    for (const label of ["All Pairs", "INR Crosses", "G10 Majors"]) {
      expect(src, `forex pill ${label} missing`).toContain(label);
    }
    expect(src).toContain("aria-pressed");
    expect(src).toContain("forexGroupOf");
    // an empty group is rendered as an explicit empty state, never a hidden one
    expect(src).toMatch(/No (?:INR crosses|G10 majors) in the tracked pairs roster/);
  });

  it("the non-simultaneous-print disclosure is present", () => {
    const src = read(GLOBAL_TAB_REL);
    expect(src).toContain("Non-simultaneous print");
    expect(src).toMatch(/indicative spot/);
  });
});

describe("[pulse-global-sectors] Sectors — the merged Breadth + Rotation tab", () => {
  it("the KPI strip carries the four mockup metrics in #742's vocabulary", () => {
    const src = read(SECTORS_TAB_REL);
    for (const label of ["Sector Advancing", "Sector Declining", "Nifty-50 A/D Ratio", "Advance Share"]) {
      expect(src, `sectors KPI ${label} missing`).toContain(label);
    }
    // the universe is named on every ratio/share (one formula per label)
    expect(src).toContain("advancing ÷");
    expect(src).toContain("÷");
  });

  it("sector counts exclude the NIFTY 50 benchmark (the ONE shared helper)", async () => {
    const src = read(SECTORS_TAB_REL);
    expect(src).toContain("sectorBreadthCounts");
    const { sectorBreadthCounts } = await import("@/lib/pulse/overviewStory");
    // the benchmark row never counts as a sector: 9 up / 1 down, never 10/1
    const counts = sectorBreadthCounts([
      { sector: "Metal", changePct: 2.15 },
      { sector: "Realty", changePct: 1.98 },
      { sector: "Pharma", changePct: -1.05 },
      { sector: "NIFTY 50", changePct: 0.92 },
    ]);
    expect(counts).toEqual({ advancing: 2, declining: 1, unobserved: 0, total: 3 });
    // a sector with no disclosed change is unobserved, never flat
    expect(sectorBreadthCounts([{ sector: "IT", changePct: null }])).toEqual({
      advancing: 0, declining: 0, unobserved: 1, total: 1,
    });
  });

  it("A/D ratio and Advance Share are separate truths from the same payload (#742)", async () => {
    const { constituentBreadthFace } = await import("@/lib/pulse/overviewStory");
    // the mockup's example numbers used ONLY as a formula pin:
    // 36/14 = 2.5714 (A/D) while 36/50 = 0.72 (share) — different numbers,
    // never aliased (B-41 class).
    const f = constituentBreadthFace({ advances: 36, declines: 14, unchanged: 0 });
    if (f === null || f.adRatio === null || f.advanceShare === null) {
      throw new Error("the face must be present for 36/14/0 counts");
    }
    expect(f.adRatio).toBeCloseTo(36 / 14, 10);
    expect(f.advanceShare).toBeCloseTo(36 / 50, 10);
    expect(f.adRatio).not.toBeCloseTo(f.advanceShare, 6);
    // missing counts answer null — no face, never zeros
    expect(constituentBreadthFace(null)).toBeNull();
    expect(constituentBreadthFace({ advances: null, declines: 2 })).toBeNull();
  });

  it("the rotation map REUSES rrgLabelLayout via RRGChart — no second layout engine", () => {
    const src = read(SECTORS_TAB_REL);
    expect(src).toContain('from "@/components/pulse/RRGChart"');
    // no direct layout calls and no private candidate list — the layout
    // lives in ONE place (lib/pulse/rrg.ts, rendered by RRGChart).
    expect(src).not.toMatch(/rrgLabelLayout[ \t]*\(/); // same-line call check — a call, not a comment mention
    expect(src).not.toContain("LABEL_CANDIDATES");
    expect(src).not.toContain("textInkBox");
  });

  it("the sortable table separates the NIFTY 50 (Benchmark) row from the sector rows", () => {
    const src = read(SECTORS_TAB_REL);
    expect(src).toContain("NIFTY 50 (Benchmark)");
    expect(src).toContain("pb-bench-row");
    expect(src).toContain("aria-sort");
    // the three mockup sort keys, click-driven
    for (const key of ["name", "last", "chg"]) {
      expect(src, `sort key ${key} missing`).toContain(`"${key}"`);
    }
  });

  it("the duplicate sector table and the withdrawn philosopher table are gone", () => {
    expect(PAGE).not.toContain("SECTOR_ROTATION");
    expect(PAGE).not.toContain("Sector moves table");
    // the dead breadth visuals leave the page with the merged pane
    expect(PAGE).not.toContain("BreadthDonut");
    expect(PAGE).not.toContain("SectorBars");
  });

  it("the honest unavailable line survives the merge (no observation = no counts)", () => {
    const src = read(SECTORS_TAB_REL);
    expect(src).toMatch(/No advance\/decline observation|nothing is estimated/);
  });
});

describe("[pulse-global-sectors] honesty — the mockup's example values never hardcode", () => {
  it("the Global tab carries no mockup literal", () => {
    const src = read(GLOBAL_TAB_REL);
    for (const literal of MOCKUP_LITERALS) {
      expect(src, `mockup literal ${literal} hardcoded in GlobalTab`).not.toContain(literal);
    }
  });

  it("the Sectors tab carries no mockup literal", () => {
    const src = read(SECTORS_TAB_REL);
    for (const literal of MOCKUP_LITERALS) {
      expect(src, `mockup literal ${literal} hardcoded in SectorsTab`).not.toContain(literal);
    }
  });

  it("no clock, no randomness in the new render paths", () => {
    for (const rel of [GLOBAL_TAB_REL, SECTORS_TAB_REL]) {
      const src = read(rel);
      expect(src, `${rel} reads the clock in render`).not.toContain("Date.now()");
      expect(src, `${rel} rolls dice in render`).not.toContain("Math.random()");
    }
  });
});

describe("[pulse-global-sectors] no internal-only controls ship on the pulse surfaces", () => {
  // Owner directive (2027-01-01): competitor research, the Full Audit list
  // and the defect/QA drawers are INTERNAL tooling (v8.7 §07 — the shell
  // keeps them off the customer surfaces; the Full Audit list lives at
  // /methodology/audit, the raw registry behind the #metric-registry
  // fragment). None of that vocabulary may render on /pulse.
  const PULSE_SURFACES = [
    "app/pulse/page.tsx",
    "app/pulse/layout.tsx",
    "components/pulse/GlobalTab.tsx",
    "components/pulse/SectorsTab.tsx",
    "components/pulse/OverviewTab.tsx",
    "components/pulse/RRGChart.tsx",
  ];

  it("no internal-only control vocabulary on any pulse surface", () => {
    for (const rel of PULSE_SURFACES) {
      const src = read(rel);
      for (const banned of ["vs Competitors", "Full Audit", "defect drawer", "QA drawer"]) {
        expect(src, `${rel} ships the internal-only control "${banned}"`).not.toContain(banned);
      }
    }
  });

  it("positive control: the customer controls DO exist on the same surfaces", () => {
    // B-18: an absence check without a positive control proves nothing —
    // the interactive controls a customer actually gets are pinned here.
    const globalTab = read("components/pulse/GlobalTab.tsx");
    const sectorsTab = read("components/pulse/SectorsTab.tsx");
    // the sub-nav across the three sub-views
    expect(globalTab).toContain('role="tablist"');
    expect(globalTab).toContain('aria-selected');
    // the filter pills (region / category / group)
    expect(globalTab).toContain("aria-pressed");
    // the sortable sector headers
    expect(sectorsTab).toContain("aria-sort");
    // the theme toggle ships in the shell (the customer control)
    expect(read("components/shell/AppShell.tsx")).toContain("ThemeToggle");
  });
});

describe("[pulse-global-sectors] broadsheet theme carries the new locked classes", () => {
  it("the sub-nav, pills, KPI strip, index grid, table and honest tags are styled", () => {
    for (const cls of [
      ".pb-sub-nav", ".pb-sub-btn", ".pb-pill", ".pb-kpi-strip", ".pb-kpi-cell",
      ".pb-kpi-label", ".pb-index-grid", ".pb-index-card", ".pb-table", ".pb-bench-row",
      ".pb-tag-live", ".pb-tag-sim",
    ]) {
      expect(CSS, `${cls} missing from pulse-broadsheet.css`).toContain(cls);
    }
  });
});
