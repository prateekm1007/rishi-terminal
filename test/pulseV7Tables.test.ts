/**
 * PULSE V7 TABLES & EXPLORERS (token: pulse-v7-tables-explorers): the v7
 * upgrades to the Global, Sectors, Macro & Brief, Block Deals and Evidence
 * tabs of Market Pulse.
 *
 *   1. Global — the cross-asset divergence chart (#crossAssetSvg) with the
 *      0% / vs. Nifty / vs. S&P 500 baseline toggle and the spotlight pills;
 *      inspect + pin attributes on the world cards and the crypto/forex rows;
 *      the sub-nav as tab-strip links carrying &sub=.
 *   2. Sectors — the Near Session Highs KPI (rangePos ≥ 85 over the roster),
 *      inspectable rotation points, the search box + Clear, the
 *      % Chg / vs. Nifty (pp) return-mode toggle, the Open → Last column,
 *      the Close in Range column (range bar + 50% tick), the L–H column, the
 *      pinned benchmark row, the Pin column and keyboard-sortable headers.
 *   3. Macro & Brief — the FX scenario preset pills driving the shock
 *      slider, deep-only markers, data-toast on the yield-curve points.
 *   4. Block Deals — inspectable rows + the Pin column.
 *   5. Evidence — the freshness explorer (state pills with live counts,
 *      search + Clear, the &ev= deep link).
 *
 * Live-data rule (C1/C36): every figure, sentence and label is COMPUTED by
 * a pure builder in lib/pulse/* from the same observed snapshot the tab
 * already renders. The v7 mockup's figures are the 1 Jan 2027 exemplar and
 * never enter the source (the exemplar-absence scan at the bottom). An
 * unobserved input renders "—", never 0 and never a guess.
 *
 * Null is a real value: the range/intraday/relative math propagates null
 * (high = low, a missing OHLC leg, an unobserved benchmark change).
 *
 * Deterministic: no clock, no randomness; the URL params are read through
 * next/navigation (null-safe without a router) and written only in handlers.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it } from "vitest";

const read = (rel: string) => readFileSync(path.join(process.cwd(), rel), "utf8");

const GLOBAL_TAB = read("components/pulse/GlobalTab.tsx");
const SECTORS_TAB = read("components/pulse/SectorsTab.tsx");
const RRG_CHART = read("components/pulse/RRGChart.tsx");
const MACRO_TAB = read("components/pulse/MacroBriefTab.tsx");
const DEALS_TAB = read("components/pulse/DealsTab.tsx");
const EVIDENCE_TAB = read("components/pulse/EvidenceTab.tsx");

// ── 1. lib/pulse/sectorRange.ts — the range / intraday / relative math ─────

describe("pulse-v7 tables — lib/pulse/sectorRange.ts (null-safe math)", () => {
  it("the module exists with the near-high threshold the mockup names", async () => {
    const mod = await import("@/lib/pulse/sectorRange");
    expect(mod.NEAR_HIGH_PCT).toBe(85);
  });

  it("rangePos = (last − low) ÷ (high − low), clamped 0–100", async () => {
    const { rangePosition } = await import("@/lib/pulse/sectorRange");
    expect(rangePosition({ last: 95, low: 90, high: 100 })).toBeCloseTo(50, 8);
    expect(rangePosition({ last: 100, low: 90, high: 100 })).toBe(100);
    expect(rangePosition({ last: 90, low: 90, high: 100 })).toBe(0);
    // an anomalous print outside its own band clamps, never exceeds the band
    expect(rangePosition({ last: 104, low: 90, high: 100 })).toBe(100);
    expect(rangePosition({ last: 88, low: 90, high: 100 })).toBe(0);
  });

  it("a degenerate band (high = low) or a missing OHLC leg answers null — never 50, never 0", async () => {
    const { rangePosition } = await import("@/lib/pulse/sectorRange");
    expect(rangePosition({ last: 100, low: 100, high: 100 })).toBeNull();
    expect(rangePosition({ last: 100, low: 100, high: 99 })).toBeNull();
    expect(rangePosition({ last: 100, low: null, high: 110 })).toBeNull();
    expect(rangePosition({ last: 100, low: 90 })).toBeNull();
    expect(rangePosition({ low: 90, high: 110 })).toBeNull();
    expect(rangePosition({ last: "x", low: 90, high: 110 })).toBeNull();
    expect(rangePosition({})).toBeNull();
  });

  it("the intraday move is (last − open) ÷ open — null when open is missing or not positive", async () => {
    const { intradayFromOpen } = await import("@/lib/pulse/sectorRange");
    expect(intradayFromOpen({ last: 103, open: 100 })).toBeCloseTo(3, 8);
    expect(intradayFromOpen({ last: 99, open: 100 })).toBeCloseTo(-1, 8);
    expect(intradayFromOpen({ last: 103, open: 0 })).toBeNull();
    expect(intradayFromOpen({ last: 103, open: null })).toBeNull();
    expect(intradayFromOpen({ open: 100 })).toBeNull();
  });

  it("the relative return is the sector change minus the benchmark change — null propagates", async () => {
    const { relativeChangePct } = await import("@/lib/pulse/sectorRange");
    expect(relativeChangePct(1.5, 0.5)).toBeCloseTo(1, 8);
    expect(relativeChangePct(-0.25, 0.75)).toBeCloseTo(-1, 8);
    expect(relativeChangePct(1.5, null)).toBeNull();
    expect(relativeChangePct(null, 0.5)).toBeNull();
    expect(relativeChangePct(null, null)).toBeNull();
  });

  it("the near-session-high tally counts rangePos ≥ 85 over the roster it is handed", async () => {
    const { nearHighTally } = await import("@/lib/pulse/sectorRange");
    const t = nearHighTally([
      { last: 100, low: 90, high: 100 }, // 100 → near high
      { last: 98, low: 90, high: 100 }, // 80 → not
      { last: 96, low: 90, high: 100 }, // 60 → not
      { last: null, low: 90, high: 100 }, // unobserved → not counted as observed
      { last: 50, low: 50, high: 50 }, // degenerate band → unobserved
    ]);
    expect(t).toEqual({ nearHigh: 1, observed: 3, total: 5 });
  });

  it("the label prints n / roster size and withholds on an empty roster", async () => {
    const { nearHighLabel } = await import("@/lib/pulse/sectorRange");
    expect(nearHighLabel({ nearHigh: 1, observed: 3, total: 5 })).toBe("1 / 5");
    expect(nearHighLabel({ nearHigh: 0, observed: 0, total: 0 })).toBe("—");
  });

  it("the display helpers answer — for a null position or band", async () => {
    const { rangePosLabel, lowHighLabel } = await import("@/lib/pulse/sectorRange");
    expect(rangePosLabel(69.6)).toBe("70%");
    expect(rangePosLabel(null)).toBe("—");
    expect(lowHighLabel(909.2, 934.6)).toBe("909 – 935");
    expect(lowHighLabel(null, 934.6)).toBe("—");
    expect(lowHighLabel(909.2, null)).toBe("—");
  });

  it("the search is a case-insensitive substring over the sector name; a blank query matches all", async () => {
    const { sectorMatchesQuery } = await import("@/lib/pulse/sectorRange");
    expect(sectorMatchesQuery("Metal", "met")).toBe(true);
    expect(sectorMatchesQuery("IT", "it")).toBe(true);
    expect(sectorMatchesQuery("Metal", "IT")).toBe(false);
    expect(sectorMatchesQuery("Metal", "")).toBe(true);
    expect(sectorMatchesQuery("Metal", "   ")).toBe(true);
    expect(sectorMatchesQuery("Metal", "pharma")).toBe(false);
  });

  it("the sort keeps unobserved rows last regardless of direction (unobserved is not zero)", async () => {
    const { sortSectorRows } = await import("@/lib/pulse/sectorRange");
    const rows = [
      { sector: "A", last: 10, changePct: 0.5, open: 10, low: 0, high: 100 },
      { sector: "B", last: null, changePct: null },
      { sector: "C", last: 20, changePct: 2, open: 10, low: 0, high: 100 },
    ];
    // rangePos: A 10% (10 of 0–100), C 20% — descending puts C first
    expect(sortSectorRows(rows, "rangePos", -1).map((r) => r.sector)).toEqual(["C", "A", "B"]);
    expect(sortSectorRows(rows, "rangePos", 1).map((r) => r.sector)).toEqual(["A", "C", "B"]);
    expect(sortSectorRows(rows, "intraday", -1).map((r) => r.sector)).toEqual(["C", "A", "B"]);
    expect(sortSectorRows(rows, "name", 1).map((r) => r.sector)).toEqual(["A", "B", "C"]);
  });

  it("the URL hand-off parsers fail closed to the defaults", async () => {
    const mod = await import("@/lib/pulse/sectorRange");
    expect(mod.parseSectorMode("rel")).toBe("rel");
    expect(mod.parseSectorMode("abs")).toBe("abs");
    expect(mod.parseSectorMode("nonsense")).toBe("abs");
    expect(mod.parseSectorMode(null)).toBe("abs");
    expect(mod.parseSectorSort("rangePos")).toBe("rangePos");
    expect(mod.parseSectorSort("chg")).toBe("chg");
    expect(mod.parseSectorSort("name")).toBe("name");
    expect(mod.parseSectorSort("nope")).toBeNull();
    expect(mod.parseSectorSort(undefined)).toBeNull();
  });
});

// ── 2. lib/pulse/crossAsset.ts — the cross-asset divergence model ──────────

describe("pulse-v7 tables — lib/pulse/crossAsset.ts (divergence chart model)", () => {
  let mod: typeof import("@/lib/pulse/crossAsset");
  beforeAll(async () => {
    mod = await import("@/lib/pulse/crossAsset");
  });
  const crossAssetRows = (q: Parameters<typeof mod.crossAssetRows>[0]) => mod.crossAssetRows(q);
  const quotes = {
    WTI: { changePercent24h: 3.2, observedAt: "2026-12-31T21:04:00Z" },
    SILVER: { changePercent24h: -1.5 },
    ETH: { changePercent24h: 0.4 },
    BTC: { changePercent24h: null },
    NIFTY50: { changePercent24h: 0.6 },
    SPX: { changePercent24h: -0.4 },
    DJI: { changePercent24h: "not-a-number" as unknown as number },
    USD_INR_UNUSED: { changePercent24h: 9 },
  };

  it("one row per observable cross-asset print, in the mockup's order, with contract keys", () => {
    const rows = crossAssetRows(quotes);
    expect(rows.map((r) => r.key)).toEqual([
      "WTI", "SILVER", "ETH", "SOL", "GOLD", "BTC", "NIFTY 50", "SENSEX", "DAX", "HSI", "FTSE", "USD/INR", "DJI", "S&P 500", "IXIC",
    ]);
    expect(rows.map((r) => r.group)).toEqual([
      "Commodity", "Commodity", "Crypto", "Crypto", "Commodity", "Crypto", "India", "India", "Europe", "Asia", "Europe", "FX", "US", "US", "US",
    ]);
    // observed values pass through; unobserved legs stay null (never 0)
    expect(rows[0].changePct).toBe(3.2);
    expect(rows[0].observedAt).toBe("2026-12-31T21:04:00Z");
    expect(rows[4].changePct).toBeNull();
    expect(rows[5].changePct).toBeNull(); // BTC: null on the wire
    expect(rows[12].changePct).toBeNull(); // DJI: a non-numeric wire value
    expect(rows[1].observedAt).toBeNull();
  });

  it("a null snapshot yields the full roster with every value null", () => {
    const rows = crossAssetRows(null);
    expect(rows).toHaveLength(15);
    expect(rows.every((r) => r.changePct === null && r.observedAt === null)).toBe(true);
  });

  it("relative mode re-centres every bar on the chosen benchmark (value − benchmark)", () => {
    const rows = crossAssetRows(quotes);
    const nifty = mod.benchmarkChange(rows, "nifty");
    const spx = mod.benchmarkChange(rows, "spx");
    expect(nifty).toBeCloseTo(0.6, 8);
    expect(spx).toBeCloseTo(-0.4, 8);
    expect(mod.benchmarkChange(rows, "abs")).toBe(0);
    expect(mod.caValue(rows[0], "abs", 0)).toBeCloseTo(3.2, 8);
    expect(mod.caValue(rows[0], "nifty", nifty)).toBeCloseTo(2.6, 8);
    // vs. S&P 500 (−0.4%): a −1.5% print is 1.1 pp BEHIND the benchmark
    expect(mod.caValue(rows[1], "spx", spx)).toBeCloseTo(-1.1, 8);
    // the benchmark row itself reads zero against itself
    const niftyRow = rows.find((r) => r.key === "NIFTY 50")!;
    expect(mod.caValue(niftyRow, "nifty", nifty)).toBe(0);
    // null propagates: an unobserved row or an unobserved benchmark
    expect(mod.caValue(rows[5], "nifty", nifty)).toBeNull();
    expect(mod.caValue(rows[0], "nifty", null)).toBeNull();
    expect(mod.formatPp(2.6)).toBe("+2.60 pp");
    expect(mod.formatPp(-1.1)).toBe("−1.10 pp");
    expect(mod.formatPp(0)).toBe("0.00 pp");
    expect(mod.formatPp(null)).toBe("—");
  });

  it("the ranking follows the displayed value: largest first, unobserved last, re-ranked under a baseline", () => {
    const rows = crossAssetRows(quotes);
    const abs = mod.sortCrossAssetRows(rows, "abs", 0);
    expect(abs.map((r) => r.key).slice(0, 4)).toEqual(["WTI", "NIFTY 50", "ETH", "S&P 500"]);
    expect(abs.slice(0, 5).map((r) => r.key)).toEqual(["WTI", "NIFTY 50", "ETH", "S&P 500", "SILVER"]);
    // the ten unobserved prints follow in roster order
    expect(abs.slice(5).every((r) => r.changePct === null)).toBe(true);
    expect(abs.slice(5).map((r) => r.key)).toEqual(rows.filter((r) => r.changePct === null).map((r) => r.key));
    // vs. Nifty (+0.6%): WTI 2.6 pp still leads; ETH 0.4 − 0.6 = −0.2 pp now trails SPX (−0.4 − 0.6 = −1.0? no: −1.0) → ETH before SPX
    const rel = mod.sortCrossAssetRows(rows, "nifty", 0.6);
    expect(rel.slice(0, 2).map((r) => r.key)).toEqual(["WTI", "NIFTY 50"]);
    expect(rel.findIndex((r) => r.key === "ETH")).toBeLessThan(rel.findIndex((r) => r.key === "S&P 500"));
    // an unobserved benchmark leaves every relative value null: the roster order survives
    expect(mod.sortCrossAssetRows(rows, "spx", null).map((r) => r.key)).toEqual(rows.map((r) => r.key));
  });

  it("the spotlight dims non-matching rows: the match count is computed, never typed", () => {
    const rows = crossAssetRows(quotes);
    expect(mod.spotMatchCount(rows, "all")).toBe(15);
    expect(mod.spotMatchCount(rows, "Commodity")).toBe(3);
    expect(mod.spotMatchCount(rows, "Crypto")).toBe(3);
    expect(mod.spotMatchCount(rows, "india_us")).toBe(5);
    expect(mod.spotMatchCount(rows, "eu_asia")).toBe(3);
    expect(mod.caMatchesSpot(rows[0], "Commodity")).toBe(true);
    expect(mod.caMatchesSpot(rows[0], "Crypto")).toBe(false);
    expect(mod.caMatchesSpot(rows[8], "eu_asia")).toBe(true);
  });

  it("the scale is derived from the observed values (nice ticks, the zero line placed by the domain)", () => {
    const s = mod.crossAssetScale([-1.5, 3.2, 0.6, -0.4]);
    expect(s.ticks[0]).toBeLessThan(-1.5);
    expect(s.ticks[s.ticks.length - 1]).toBeGreaterThan(3.2);
    expect(s.ticks).toContain(0);
    expect(s.zeroX).toBeGreaterThan(s.ticks.indexOf(0) > 0 ? 128 : 0);
    // a wider value stretches the bar: px = |v| × pxPerPct
    expect(Math.abs(3.2) * s.pxPerPct).toBeGreaterThan(Math.abs(0.6) * s.pxPerPct);
    // all-null values still produce a usable axis around zero
    const empty = mod.crossAssetScale([null, null]);
    expect(empty.ticks).toContain(0);
    expect(empty.pxPerPct).toBeGreaterThan(0);
  });

  it("the figure title and caption are computed from the rows — never the mockup's sentences", () => {
    const rows = crossAssetRows(quotes);
    const abs = mod.crossAssetTitle(rows, "abs");
    expect(abs).toContain("Cross-asset tape");
    expect(abs).not.toContain("commodities and India rose");
    const rel = mod.crossAssetTitle(rows, "nifty");
    expect(rel).toContain("Relative to Nifty 50 (+0.60%)");
    const empty = mod.crossAssetTitle(crossAssetRows(null), "abs");
    expect(empty).toContain("no cross-asset print observed");
    const relNoBench = mod.crossAssetTitle(crossAssetRows({ WTI: { changePercent24h: 1 } }), "spx");
    expect(relNoBench).toContain("not observed");

    const cap = mod.crossAssetCaption(rows, "all");
    expect(cap).toContain("Non-simultaneous prints");
    expect(cap).toContain("5 of 15"); // observed prints (WTI, SILVER, ETH, NIFTY50, SPX)
    expect(cap).toContain("02:34 IST"); // 2026-12-31T21:04Z is 1 Jan 02:34 IST
    expect(cap).not.toContain("15:41 IST");
    const spotCap = mod.crossAssetCaption(rows, "Crypto");
    expect(spotCap).toContain("Highlighting 3 of 15");
    expect(spotCap).toContain("Crypto");
  });

  it("the URL hand-off parsers fail closed", () => {
    expect(mod.parseCaSpot("india_us")).toBe("india_us");
    expect(mod.parseCaSpot("eu_asia")).toBe("eu_asia");
    expect(mod.parseCaSpot("bogus")).toBe("all");
    expect(mod.parseCaSpot(null)).toBe("all");
    expect(mod.parseCaBase("spx")).toBe("spx");
    expect(mod.parseCaBase("nope")).toBe("abs");
  });
});

// ── 3. FX scenario presets ─────────────────────────────────────────────────

describe("pulse-v7 tables — FX scenario presets drive the existing shock slider", () => {
  it("the four mockup presets plus the base, all on the slider's 0.5 grid and inside its range", async () => {
    const mod = await import("@/lib/pulse/fxShock");
    expect(mod.FX_SCENARIO_PRESETS.map((p) => p.shockPct)).toEqual([0, -3, 3, 8, 15]);
    for (const p of mod.FX_SCENARIO_PRESETS) {
      expect((p.shockPct / mod.FX_SHOCK_RANGE.step) % 1).toBeCloseTo(0, 8);
      expect(p.shockPct).toBeGreaterThanOrEqual(mod.FX_SHOCK_RANGE.min);
      expect(p.shockPct).toBeLessThanOrEqual(mod.FX_SHOCK_RANGE.max);
      expect(p.label).toMatch(/%/);
    }
  });

  it("the active preset follows the slider: equal values light up, anything else lights nothing", async () => {
    const mod = await import("@/lib/pulse/fxShock");
    expect(mod.activeScenario(3)).toBe(3);
    expect(mod.activeScenario(15)).toBe(15);
    expect(mod.activeScenario(-3)).toBe(-3);
    expect(mod.activeScenario(0)).toBe(0);
    expect(mod.activeScenario(2.5)).toBeNull();
    expect(mod.activeScenario(-2)).toBeNull();
  });
});

// ── 4. Evidence roster — live counts equal the rendered roster ─────────────

describe("pulse-v7 tables — lib/pulse/evidenceStates.ts freshness explorer roster", () => {
  const input = {
    prices: {
      "EUR/USD": { status: "LIVE", observedAt: "2026-12-31T21:30:00Z" },
      "GBP/USD": { status: "LIVE" },
      "USD/INR": { status: "CACHED" },
      BTC: { status: "DELAYED" }, // outside the six-state vocabulary: not counted
      ETH: { status: null },
    },
    annual: { year: 2024, labels: ["GDP Growth", "CPI Inflation"] },
    yieldCurve: {
      us: [
        { tenor: "3M", state: "CACHED", yieldPct: 4.1, observedAt: "2026-12-29T00:00:00Z" },
        { tenor: "10Y", state: "STALE", yieldPct: 4.3, observedAt: "2026-12-20T00:00:00Z" },
      ],
      in10y: { tenor: "10Y", state: "STALE", yieldPct: 6.9, observedAt: "2026-08-01T00:00:00Z" },
    },
    withdrawnIndicatorLabels: ["CPI / Core CPI / WPI", "RBI Repo Rate"],
    simulatedSectorCount: 5,
  };

  it("every roster row belongs to one of the six states the tab models", async () => {
    const mod = await import("@/lib/pulse/evidenceStates");
    const rows = mod.evidenceRoster(input);
    const states = new Set(rows.map((r) => r.state));
    for (const s of states) expect(mod.FRESHNESS_STATES.map((x) => x.state)).toContain(s);
    expect(rows.map((r) => r.state)).toEqual([
      "LIVE", "LIVE", "CACHED", "CACHED", "STALE", "STALE", "ANNUAL OK", "ANNUAL OK", "UNAVAILABLE", "UNAVAILABLE", "SIMULATED",
    ]);
  });

  it("each row carries its own policy rule (the state's meaning) and an observed line", async () => {
    const mod = await import("@/lib/pulse/evidenceStates");
    const rows = mod.evidenceRoster(input);
    const usdInr = rows.find((r) => r.item === "USD/INR")!;
    expect(usdInr.rule).toBe("Last observed market print within cache window");
    const in10y = rows.find((r) => r.item === "India 10Y G-Sec")!;
    expect(in10y.observed).toContain("1 Aug 2026");
    const gdp = rows.find((r) => r.item === "GDP Growth")!;
    expect(gdp.observed).toBe("Statistical year 2024");
    const cpi = rows.find((r) => r.item === "CPI / Core CPI / WPI")!;
    expect(cpi.observed).toBe("—");
  });

  it("the pill counts equal the rendered roster — ALL is the roster size", async () => {
    const mod = await import("@/lib/pulse/evidenceStates");
    const rows = mod.evidenceRoster(input);
    const counts = mod.evidenceCounts(rows);
    expect(counts.ALL).toBe(rows.length);
    expect(counts.LIVE).toBe(2);
    expect(counts.CACHED).toBe(2);
    expect(counts["ANNUAL OK"]).toBe(2);
    expect(counts.STALE).toBe(2);
    expect(counts.SIMULATED).toBe(1);
    expect(counts.UNAVAILABLE).toBe(2);
    // every count is the number of rows that state's pill renders
    for (const st of mod.EVIDENCE_STATE_FILTERS) {
      if (st === "ALL") continue;
      expect(mod.filterEvidenceRows(rows, st, "").length).toBe(counts[st]);
    }
    expect(mod.filterEvidenceRows(rows, "ALL", "").length).toBe(counts.ALL);
  });

  it("the search is a substring over state, item, observed and rule; an empty result is honest", async () => {
    const mod = await import("@/lib/pulse/evidenceStates");
    const rows = mod.evidenceRoster(input);
    expect(mod.filterEvidenceRows(rows, "ALL", "usd").map((r) => r.item)).toEqual(["EUR/USD", "GBP/USD", "USD/INR", "USD/INR shock slider (5 sectors, heuristic)"]);
    expect(mod.filterEvidenceRows(rows, "ALL", "eur/usd").map((r) => r.item)).toEqual(["EUR/USD"]);
    expect(mod.filterEvidenceRows(rows, "ALL", "STALE").map((r) => r.item)).toEqual(["US 10Y Treasury", "India 10Y G-Sec"]);
    expect(mod.filterEvidenceRows(rows, "LIVE", "usd/inr")).toEqual([]);
    expect(mod.filterEvidenceRows(rows, "ALL", "zzz")).toEqual([]);
    // counts follow the search (faceted): LIVE rows matching "gbp"
    expect(mod.evidenceCounts(rows.filter((r) => mod.filterEvidenceRows([r], "ALL", "gbp").length > 0)).LIVE).toBe(1);
  });

  it("an empty snapshot yields an empty roster (counts 0, never fabricated rows)", async () => {
    const mod = await import("@/lib/pulse/evidenceStates");
    const rows = mod.evidenceRoster({ prices: null, annual: null, yieldCurve: null, withdrawnIndicatorLabels: [], simulatedSectorCount: null });
    expect(rows).toEqual([]);
    expect(mod.evidenceCounts(rows).ALL).toBe(0);
  });

  it("the &ev= deep link parses the six states and fails closed to ALL", async () => {
    const mod = await import("@/lib/pulse/evidenceStates");
    expect(mod.parseEvidenceState("STALE")).toBe("STALE");
    expect(mod.parseEvidenceState("ANNUAL OK")).toBe("ANNUAL OK");
    expect(mod.parseEvidenceState("ALL")).toBe("ALL");
    expect(mod.parseEvidenceState("nonsense")).toBe("ALL");
    expect(mod.parseEvidenceState(null)).toBe("ALL");
  });

  it("the &ev= deep link also accepts the desk palette's slug form (ANNUAL OK -> annual-ok), and still the raw state", async () => {
    const mod = await import("@/lib/pulse/evidenceStates");
    // the palette writes slug = state.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-")
    expect(mod.parseEvidenceState("annual-ok")).toBe("ANNUAL OK");
    expect(mod.parseEvidenceState("ANNUAL OK")).toBe("ANNUAL OK");
    expect(mod.parseEvidenceState(" annual ok ")).toBe("ANNUAL OK");
    // the single-word states resolve the same way in either form
    expect(mod.parseEvidenceState("stale")).toBe("STALE");
    expect(mod.parseEvidenceState("unavailable")).toBe("UNAVAILABLE");
    expect(mod.parseEvidenceState("all")).toBe("ALL");
    // unknown slugs still fail closed to ALL
    expect(mod.parseEvidenceState("annual")).toBe("ALL");
    expect(mod.parseEvidenceState("annual-ok-2")).toBe("ALL");
    expect(mod.parseEvidenceState("---")).toBe("ALL");
    expect(mod.parseEvidenceState("")).toBe("ALL");
    expect(mod.parseEvidenceState(undefined)).toBe("ALL");
  });
});

// ── 5. Sectors tab — render-level (no router: defaults) ────────────────────

const SECTOR_PAYLOAD = {
  generatedAt: "2026-12-31T10:12:00Z",
  equityBreadth: { advances: 30, declines: 20, unchanged: 0 },
  sectors: [
    { sector: "NIFTY 50", changePct: 0.4, last: 24500.5, open: 24400, high: 24520, low: 24380, prevClose: 24402 },
    { sector: "Metal", changePct: 1.1, last: 11000, open: 10900, high: 11000, low: 10800 },
    { sector: "Realty", changePct: -0.3, last: 930, open: 935, high: 940, low: 920 },
    { sector: "Pharma", changePct: 0.2 },
  ],
};

describe("pulse-v7 tables — the Sectors tab upgrade (render, URL defaults)", () => {
  let SectorsTab: typeof import("@/components/pulse/SectorsTab").SectorsTab;
  let html = "";
  beforeAll(async () => {
    SectorsTab = (await import("@/components/pulse/SectorsTab")).SectorsTab;
    html = renderSectors(SECTOR_PAYLOAD);
  });
  const renderSectors = (breadth: unknown): string =>
    renderToStaticMarkup(
      createElement(SectorsTab, { breadth: breadth as Parameters<typeof SectorsTab>[0]["breadth"], breadthStatus: "CACHED" }),
    );

  it("the Near Session Highs KPI counts rangePos ≥ 85 over the roster actually observed (benchmark excluded)", () => {
    // Metal closed on its high (100%); Realty at 50%; Pharma has no OHLC → unobserved
    expect(html).toContain("Near Session Highs");
    expect(html).toContain("Closed ≥ 85% of day range");
    expect(html).toMatch(/pb-kpi-val[^>]*>1 \/ 3</);
  });

  it("a null payload withholds the KPI instead of printing 0 / 0", () => {
    const none = renderSectors(null);
    const cell = none.slice(none.indexOf("Near Session Highs"));
    expect(cell.slice(0, 200)).toContain("—");
    expect(cell.slice(0, 200)).not.toContain("0 /");
  });

  it("the search box, Clear and the return-mode toggle are present", () => {
    expect(html).toContain('id="sectorSearch"');
    expect(html).toContain('id="clearSectorSearch"');
    expect(html).toContain('data-sec-mode="abs"');
    expect(html).toContain('data-sec-mode="rel"');
    expect(SECTORS_TAB).toContain('aria-label="Sector return view"');
  });

  it("the table carries the v7 columns; the change header follows the mode", () => {
    expect(html).toContain('id="sectorChgHeader"');
    expect(html).toMatch(/id="sectorChgHeader"[\s\S]{0,160}% Chg/);
    expect(html).toContain("Open → Last");
    expect(html).toContain("Close in Range");
    expect(html).toContain("Low / High");
    expect(html).toContain("<th");
    // the Pin column header
    expect(html).toMatch(/<th[^>]*>Pin<\/th>/);
  });

  it("the Close in Range column renders the range bar with the 50% tick, or an honest — without OHLC", () => {
    expect(html).toContain("pb-range-bar");
    expect(html).toContain("pb-range-tick");
    expect(html).toMatch(/pb-range-fill[^"]*" style="width:100\.0%/);
    expect(html).toContain(">100%<");
    expect(html).toContain(">50%<");
    // Pharma has no OHLC: no bar, an em dash
    const pharma = html.slice(html.indexOf('<tr data-inspect="Pharma"'));
    expect(pharma.slice(0, 700)).not.toContain("pb-range-fill");
  });

  it("the benchmark row is pinned, inspectable and reads 0.00 pp base only in relative mode", () => {
    // the row carries data-inspect; a native button in the name cell is the keyboard target
    // (no interactive control nested inside another — axe nested-interactive)
    expect(html).toMatch(/<tr class="pb-bench-row" data-inspect="NIFTY 50"><td><button type="button" class="pb-row-open" aria-label="Inspect NIFTY 50 \(Benchmark\)"><strong>NIFTY 50 \(Benchmark\)<\/strong><\/button>/);
    expect(html).not.toMatch(/<tr[^>]*role="button"/);
    expect(html).not.toContain("0.00 pp base"); // abs mode without a URL
    expect(html).toContain("+0.40%"); // the benchmark's own change in abs mode
  });

  it("every sector row is inspectable and carries a plain + pin button (the shell owns the pressed state)", () => {
    expect(html).toMatch(/<tr data-inspect="Metal"><td><button type="button" class="pb-row-open" aria-label="Inspect Metal"><strong>Metal<\/strong><\/button>/);
    const pins = html.match(/<button type="button" class="pin-btn" data-pin="([^"]+)" aria-label="Pin ([^"]+) to My Brief">\+<\/button>/g) ?? [];
    // the benchmark row first, then the body in its default % Chg descending order
    expect(pins.map((p) => p.match(/data-pin="([^"]+)"/)![1])).toEqual(["NIFTY 50", "Metal", "Pharma", "Realty"]);
    // the shell owns the pressed face: no pin button renders aria-pressed itself
    expect(html).not.toMatch(/<button type="button" class="pin-btn"[^>]*aria-pressed/);
  });

  it("the sortable headers keep aria-sort and are keyboard-operable buttons inside the column header", () => {
    expect(html).toMatch(/aria-sort="descending"/);
    expect(html).toMatch(/<th[^>]*class="pb-sortable r"[^>]*aria-sort="descending"[^>]*><button type="button" class="pb-sort-btn"/);
    expect(SECTORS_TAB).not.toMatch(/role="button"[^>]*aria-sort|aria-sort[^>]*role="button"/); // the th stays a column header
    expect(SECTORS_TAB).toContain('className="pb-sort-btn"');
  });

  it("the rotation points are inspectable (data-inspect on the svg group)", () => {
    expect(html).toMatch(/<g class="pb-svg-hover" data-inspect="Metal" tabindex="0" role="button"/);
    expect(RRG_CHART).toContain('data-inspect={p.sector}');
  });
});

// ── 6. Global tab — render-level (no router) ───────────────────────────────

describe("pulse-v7 tables — the Global tab upgrade (render, URL defaults)", () => {
  let GlobalTab: typeof import("@/components/pulse/GlobalTab").GlobalTab;
  let empty = "";
  let priced = "";
  beforeAll(async () => {
    GlobalTab = (await import("@/components/pulse/GlobalTab")).GlobalTab;
    empty = renderGlobal(null);
    priced = renderGlobal(QUOTES);
  });
  const renderGlobal = (prices: Record<string, unknown> | null): string =>
    renderToStaticMarkup(createElement(GlobalTab, { prices: prices as Parameters<typeof GlobalTab>[0]["prices"] }));
  const QUOTES = {
    WTI: { changePercent24h: 2.5, price: 70, observedAt: "2026-12-31T21:04:00Z" },
    NIFTY50: { changePercent24h: 0.6, price: 24000 },
    SPX: { changePercent24h: -0.4, price: 6000 },
    BTC: { changePercent24h: 1.2, price: 60000 },
    "USD/INR": { price: 85.5, changePercent24h: -0.1 },
  };

  it("the cross-asset figure carries its v7 ids and the baseline toggle", () => {
    for (const id of ['id="caFigTitle"', 'id="caSpotPills"', 'id="crossAssetSvg"', 'id="crossAssetCap"']) {
      expect(priced).toContain(id);
    }
    expect(priced).toContain('data-ca-base="abs"');
    expect(priced).toContain('data-ca-base="nifty"');
    expect(priced).toContain('data-ca-base="spx"');
    expect(priced).toContain('aria-label="Cross-asset baseline reference"');
  });

  it("the spotlight pills carry the five v7 spots; All shows the roster count", () => {
    expect(priced).toMatch(/data-ca="all"[^>]*>All \(15\)</);
    for (const spot of ["Commodity", "Crypto", "india_us", "eu_asia"]) expect(priced).toContain(`data-ca="${spot}"`);
    expect(priced).toContain("Commodities");
    expect(priced).toContain("India vs US");
    expect(priced).toContain("Europe &amp; Asia");
  });

  it("one inspectable svg row per roster entry; unobserved prints render no bar", () => {
    expect((priced.match(/<g class="pb-svg-hover" data-inspect="/g) ?? []).length).toBe(15);
    expect(empty).not.toContain("<rect");
    expect(priced).toContain("+2.50%");
    expect(priced).toContain("+0.60%");
    expect(priced).toContain("−0.40%");
    expect(priced).toContain("<title>WTI Crude (Commodity): +2.50% — click to inspect</title>");
  });

  it("with no observation the title withholds and the caption says so", () => {
    expect(empty).toContain("no cross-asset print observed");
    expect(empty).toContain("0 of 15");
  });

  it("the world card's keyboard target is the content block — the pin button is its sibling, never nested", () => {
    expect(priced).toMatch(/<div role="button" tabindex="0" aria-label="Inspect S&amp;P 500 \(S&amp;P 500\)"><p class="pb-index-region">US<\/p>/);
    // the content block closes BEFORE the pin button appears — a sibling, not a child
    expect(priced).toMatch(/aria-label="Inspect S&amp;P 500 \(S&amp;P 500\)"><p class="pb-index-region">US<\/p>[\s\S]*?<\/div><button type="button" class="pin-btn" data-pin="S&amp;P 500"/);
  });

  it("the world cards are inspectable and pinnable with the contract keys", () => {
    expect(priced).toMatch(/<div class="pb-index-card" data-inspect="S&amp;P 500"/);
    expect(priced).toMatch(/data-pin="S&amp;P 500" aria-label="Pin S&amp;P 500 to My Brief"/);
    expect(priced).toMatch(/data-pin="NIFTY 50" aria-label="Pin NIFTY 50 to My Brief"/);
    expect(priced).toMatch(/data-pin="DJI" aria-label="Pin DJI to My Brief"/);
  });

  it("the sub-nav is a row of tab-strip links carrying &sub=", () => {
    expect(priced).toContain('href="/pulse?tab=global&amp;sub=crypto"');
    expect(priced).toContain('href="/pulse?tab=global&amp;sub=forex"');
    expect(priced).toContain('href="/pulse?tab=global"');
    expect(priced).toContain('role="tablist"');
    expect(priced).toContain('aria-selected');
  });

  it("the correlation / regime / flow band and the crypto volume marginalia are marked deep-only", () => {
    expect(GLOBAL_TAB).toMatch(/className="pb-cols-3 pb-sec-rule-hair deep-only"/);
    expect(GLOBAL_TAB).toContain('className="pb-marg-toggle"');
    expect(GLOBAL_TAB).toContain("pb-marg-note");
    expect(GLOBAL_TAB).toContain('data-marg=');
    expect(GLOBAL_TAB).toContain('aria-expanded');
  });
});

// ── 7. Block Deals — render-level ──────────────────────────────────────────

describe("pulse-v7 tables — Block Deals rows are inspectable and pinnable", () => {
  it("each deal row is a keyboard-reachable button target with a pin button; the flow tag is unchanged", async () => {
    const DealsTab = (await import("@/components/pulse/DealsTab")).DealsTab;
    const html = renderToStaticMarkup(
      createElement(DealsTab, {
        blocks: {
          timestamp: "2026-12-31T08:35:00Z",
          deals: [{ symbol: "ACME", quantity: 1000, price: 100.5, value: 0.1005, changePct: -1.2, side: "DISTRIBUTION", series: "BL" }],
        },
      }),
    );
    expect(html).toMatch(/<tr data-inspect="ACME"><td><button type="button" class="pb-row-open" aria-label="Inspect ACME block deal"><strong>ACME<\/strong><\/button>/);
    expect(html).not.toMatch(/<tr[^>]*role="button"/);
    expect(html).toMatch(/<button type="button" class="pin-btn" data-pin="ACME" aria-label="Pin ACME to My Brief">\+<\/button>/);
    expect(html).toMatch(/<th class="r" scope="col">Pin<\/th>/);
    expect(html).toContain("DISTRIBUTION");
    // the honest empty-state rows widen to the eight columns
    expect(DEALS_TAB).not.toMatch(/colSpan=\{7\}/);
    expect((DEALS_TAB.match(/colSpan=\{8\}/g) ?? []).length).toBe(2);
    const empty = renderToStaticMarkup(createElement(DealsTab, { blocks: { deals: [], count: 0 } }));
    expect(empty).toMatch(/<td col[Ss]pan="8"/);
  });
});

// ── 8. Macro & Brief — source pins (the component reads a clock prop) ──────

describe("pulse-v7 tables — Macro & Brief: FX scenario pills, deep-only markers, yield-curve toasts", () => {
  it("the scenario pills drive the existing slider and follow it", () => {
    expect(MACRO_TAB).toContain('id="fxScenarioPills"');
    expect(MACRO_TAB).toContain("FX_SCENARIO_PRESETS");
    expect(MACRO_TAB).toContain("activeScenario");
    expect(MACRO_TAB).toContain("data-shock={p.shockPct}");
    expect(MACRO_TAB).toContain('aria-pressed');
    expect(MACRO_TAB).toContain('step={FX_SHOCK_RANGE.step}');
  });

  it("deep-only sits on the falsify checklist and the archival brief — exactly where the mockup marks them", () => {
    expect(MACRO_TAB).toMatch(/className="pb-falsify-box deep-only"/);
    expect(MACRO_TAB).toMatch(/className="pb-sec-rule-hair deep-only"/);
    expect((MACRO_TAB.match(/deep-only/g) ?? []).length).toBe(2);
  });

  it("the yield-curve points carry a computed data-toast and are keyboard-reachable", () => {
    expect((MACRO_TAB.match(/data-toast=/g) ?? []).length).toBeGreaterThanOrEqual(2);
    expect(MACRO_TAB).toContain('className="pb-svg-hover"');
    expect(MACRO_TAB).not.toContain("29 Dec 2026"); // the mockup's exemplar stamp never hardcodes
  });
});

// ── 9. Evidence — render-level (no router) ────────────────────────────────

describe("pulse-v7 tables — the Evidence freshness explorer (render, URL defaults)", () => {
  async function renderEvidence(): Promise<string> {
    const EvidenceTab = (await import("@/components/pulse/EvidenceTab")).EvidenceTab;
    return renderToStaticMarkup(
      createElement(EvidenceTab, {
        prices: { "EUR/USD": { status: "LIVE" }, "USD/INR": { status: "CACHED" } },
        wbMacro: null,
        yieldQuotes: null,
        nowMs: 1767225600000,
        indicators: [],
        fxMatrix: [],
      }),
    );
  }
  let html = "";
  beforeAll(async () => {
    html = await renderEvidence();
  });

  it("the explorer carries its v7 ids: pills with live counts, search and Clear", () => {
    expect(html).toContain('id="evidencePills"');
    expect(html).toContain('id="evidenceSearch"');
    expect(html).toContain('id="clearEvidenceSearch"');
    expect(html).toMatch(/data-state="ALL"[^>]*>All \(2\)</);
    expect(html).toMatch(/data-state="LIVE"[^>]*>LIVE \(1\)</);
    expect(html).toMatch(/data-state="CACHED"[^>]*>CACHED \(1\)</);
    expect(html).toMatch(/data-state="STALE"[^>]*>STALE \(0\)</);
    expect(html).toContain("Snapshot freshness explorer");
  });

  it("the rendered roster equals the ALL count (2 rows: EUR/USD, USD/INR)", () => {
    expect((html.slice(html.indexOf("<tbody")).match(/<tr>/g) ?? []).length).toBe(2);
    expect(html).toContain("EUR/USD");
    expect(html).toContain("USD/INR");
    expect(html).toMatch(/<th>Metric \/ Series<\/th>/);
    expect(html).toMatch(/<th>Observed<\/th>/);
    expect(html).toMatch(/<th>Policy Rule<\/th>/);
  });

  it("the storyboard panels are wired to the state filter on the tab side (no builder edit)", () => {
    expect(EVIDENCE_TAB).toContain("data-ev-jump");
    expect(EVIDENCE_TAB).toContain("data-ev-storyboard");
    expect(read("lib/pulse/storyboardPanels.ts")).not.toContain("ev-jump");
  });

  it("the explorer stays free of internal bookkeeping vocabulary", () => {
    expect(EVIDENCE_TAB).not.toMatch(/ledger|compile-time/i);
  });
});

// ── 9b. The marginalia reveal survives the merged Overview styles ──────────
//
// Integration defect (PR #768 merged with #766): both stylesheets style the
// mockup's shared marginalia classes, but #766's Overview reveals its note by
// REMOVING the `hidden` attribute while this token's stylesheet hid every
// `.pb-marg-note` with `display: none` unless it carried an `.open` class the
// Overview never adds — so the Overview's toggle updated aria-expanded and the
// note stayed hidden (Playwright smoke, pulseV7Overview.spec.ts). One reveal
// mechanism for the shared class on /pulse: the `hidden` attribute.
describe("pulse-v7 tables — the marginalia reveal survives the merged Overview styles", () => {
  const css = read("app/pulse/pulse-v7-tables.css");

  it("this stylesheet never hides a .pb-marg-note that is not [hidden] — the Overview reveals by removing `hidden`", () => {
    const overview = read("components/pulse/OverviewTab.tsx");
    // the premise of the defect, pinned so the guard cannot drift: the Overview's note uses the hidden attribute
    expect(overview).toMatch(/className="pb-marg-note"[^>]*hidden=\{/);
    // every `display` this stylesheet declares for the note must sit under a [hidden] selector
    const noteBlocks = css.match(/[^{}]*\.pb-marg-note[^{]*\{[^}]*\}/g) ?? [];
    expect(noteBlocks.length, "the stylesheet must still style the note").toBeGreaterThan(0);
    for (const block of noteBlocks) {
      const selector = block.slice(0, block.indexOf("{"));
      if (/display\s*:/.test(block)) {
        expect(selector, `display on a non-hidden note: ${selector.trim()}`).toMatch(/\[hidden\]/);
      }
    }
    expect(css).toMatch(/\.pb-marg-note\[hidden\]\s*\{\s*display:\s*none;/);
    expect(css).not.toMatch(/\.pb-marg-note\.open/);
  });

  it("the Global marginalia uses the same reveal as the Overview — the hidden attribute, not an .open class", () => {
    expect(GLOBAL_TAB).toMatch(/className="pb-marg-note"[^>]*hidden=\{!margOpen\}/);
    expect(GLOBAL_TAB).not.toContain('" open"');
    // the rendered form is pinned in test/pulseV7Tables.url.test.ts (the note sits on the &sub=crypto sub-view)
  });
});

// ── 10. Shared contract — no persisted state in render, no exemplar figures ─

describe("pulse-v7 tables — shared DOM contract and exemplar absence", () => {
  it("no clock, no randomness, no persisted state in render of the upgraded tabs", () => {
    for (const [name, src] of [
      ["GlobalTab", GLOBAL_TAB], ["SectorsTab", SECTORS_TAB], ["RRGChart", RRG_CHART], ["MacroBriefTab", MACRO_TAB],
      ["DealsTab", DEALS_TAB], ["EvidenceTab", EVIDENCE_TAB],
    ] as const) {
      expect(src, `${name} reads the clock`).not.toContain("Date.now()");
      expect(src, `${name} rolls dice`).not.toContain("Math.random()");
      if (name !== "MacroBriefTab") expect(src, `${name} touches localStorage`).not.toContain("localStorage");
    }
    // the Macro tab's one persisted read (the trigger checklist, PR #764) is
    // read inside an effect and written inside a handler — never in render
    expect(MACRO_TAB).toMatch(/useEffect\(\(\) => \{\s*try \{\s*const raw = window\.localStorage\.getItem/);
    expect(MACRO_TAB).toMatch(/const toggleFalsify = [\s\S]*window\.localStorage\.setItem/);
    // the URL is the one window touch: read through next/navigation (null-safe
    // without a router), written only inside the setUrlParam handler helper
    for (const [name, src] of [["GlobalTab", GLOBAL_TAB], ["SectorsTab", SECTORS_TAB], ["EvidenceTab", EVIDENCE_TAB]] as const) {
      expect(src, `${name} must read the hand-off params`).toContain("useSearchParams()");
      expect(src, `${name} window.history outside the handler helper`).toMatch(/function setUrlParam\([^{]*\{[^}]*window\.history\.replaceState/);
      const outside = src.replace(/function setUrlParam\([^{]*\{[\s\S]*?\n  \}/, "");
      expect(outside, `${name} touches window outside setUrlParam`).not.toMatch(/\bwindow\./);
    }
  });

  it("the new stylesheet exists and is loaded by every upgraded tab", () => {
    const css = read("app/pulse/pulse-v7-tables.css");
    expect(css).toContain(".pulse-broadsheet");
    for (const cls of [".pb-seg-toggle", ".pb-search-input", ".pb-btn-clear", ".pb-range-bar", ".pin-btn", ".pb-svg-dim", ".pb-marg-note"]) {
      expect(css).toContain(cls);
    }
    for (const [name, src] of [
      ["GlobalTab", GLOBAL_TAB], ["SectorsTab", SECTORS_TAB], ["MacroBriefTab", MACRO_TAB], ["DealsTab", DEALS_TAB], ["EvidenceTab", EVIDENCE_TAB],
    ] as const) {
      expect(src, `${name} must load the v7 tables stylesheet`).toContain("pulse-v7-tables.css");
    }
  });

  it("the mockup's exemplar figures never enter the source", () => {
    const files = [
      "components/pulse/GlobalTab.tsx", "components/pulse/SectorsTab.tsx", "components/pulse/RRGChart.tsx",
      "components/pulse/MacroBriefTab.tsx", "components/pulse/DealsTab.tsx", "components/pulse/EvidenceTab.tsx",
      "lib/pulse/globalView.ts", "lib/pulse/fxShock.ts", "lib/pulse/evidenceStates.ts",
      "lib/pulse/crossAsset.ts", "lib/pulse/sectorRange.ts", "app/pulse/pulse-v7-tables.css",
    ];
    const all = files.map((f) => read(f)).join("\n");
    // positive control (B-18): the sources exist and carry the v7 surface
    expect(all).toContain("crossAssetSvg");
    for (const exemplar of [
      "25,309.90", "+0.92", "7,265.61", "−0.90", "5.06%", "80.63", "5.59", "49,381.79", "93.5800", "133.75",
      "DIVISLAB", "11298.20", "19/100", "72/100", "commodities and India rose", "15:41 IST",
    ]) {
      expect(all, `exemplar ${exemplar} typed into the source`).not.toContain(exemplar);
    }
  });
});
