/**
 * Commodities unified v8 — sprint 2 screener helpers (token:
 * commodities-unified-v8-screener).
 *
 * The pure layer behind the v8 screener's new desks (lib/commodities/screenerV8.ts):
 *   - breadth counts over the FILTERED rows (never the whole universe);
 *   - heat buckets at the prototype's thresholds, with an honest neutral
 *     bucket for a withheld row;
 *   - column visibility, saved screens and density persisted under the v8
 *     keys — corrupt JSON is ignored, never thrown; a blocked localStorage
 *     falls back to memory;
 *   - the Spreads & Ratios Desk, built ONLY from spread definitions that are
 *     already in the universe (no new fetches), naming both legs with their
 *     instrument_ids, the freshness of the WORSE leg, and UNAVAILABLE with the
 *     missing leg's own reason;
 *   - the compare tray's 2–3 cap and the not-comparable rule.
 *
 * Every expected number below is hand-computed from the fixture quotes (C19).
 */
import { describe, expect, it } from "vitest";
import { COMMODITIES } from "@/data/markets";
import {
  buildUniverseRows,
  safeStorageSet,
  type CommodityUniverseRow,
  type QuoteInput,
} from "@/lib/commodities/universeCore";
import {
  COMPARE_MAX,
  COLUMN_PREFS_STORAGE,
  DENSITY_STORAGE,
  SAVED_SCREENS_STORAGE,
  SAVED_SCREEN_NAME_MAX,
  SAVED_SCREENS_MAX,
  SCREENER_COLUMNS,
  addSavedScreen,
  breadthCounts,
  breadthShares,
  buildSpreadDesk,
  comparability,
  defaultColumnPrefs,
  groupHeatTiles,
  heatBucket,
  isColumnVisible,
  readColumnPrefs,
  readDensity,
  readSavedScreens,
  removeSavedScreen,
  statusWorse,
  toggleCompare,
  writeColumnPrefs,
  writeDensity,
  writeSavedScreens,
  type SavedScreen,
} from "@/lib/commodities/screenerV8";

const registry = Object.fromEntries(COMMODITIES.map((c) => [c.symbol, { name: c.name, emoji: c.emoji, category: c.category }]));
const NOW = Date.parse("2027-01-02T07:52:00Z");

function q(price: number | null, pct: number | null = null, status = "LIVE", stamp = "2026-12-31T21:59:55.000Z", source = "yahoo"): QuoteInput {
  return price === null
    ? { price: null, changePercent24h: null, lastUpdated: null, status: "UNAVAILABLE", source: null }
    : { price, changePercent24h: pct, changeAbs: null, lastUpdated: stamp, status, source: status === "DERIVED" ? "mcx-derived" : source };
}

/** Hand-picked quotes: GOLD 2000, SILVER 20 → Gold/Silver = 100 exactly. */
const QUOTES: Record<string, QuoteInput> = {
  // A non-delayed source, so the row stays LIVE (the repo's rule demotes a yahoo-sourced LIVE entry to DELAYED).
  GOLD: q(2000, 1.56, "LIVE", "2026-12-31T21:59:55.000Z", "fixture-direct"),
  // Silver is DELAYED and stamped LATER than gold: it is the worse leg by status, not by time.
  SILVER: q(20, -0.42, "DELAYED", "2026-12-31T22:30:00.000Z"),
  COPPER: q(6, 9.97, "LIVE"),
  // Brent and WTI share a status; Brent carries the OLDER stamp, so it is the worse leg by time.
  BRENT: q(90, 1.2, "LIVE", "2026-12-31T20:00:00.000Z"),
  WTI: q(80, -1.1, "LIVE", "2026-12-31T21:00:00.000Z"),
  PLATINUM: q(1600, 0, "LIVE"),
  // GOLDMCX = 2000 USD/oz × (10 g ÷ 31.1034768 g/oz) × 1.15 duty × 80 INR/USD = ₹59,157.36 per 10 g.
  GOLDMCX: q(59157.36, 0.08, "DERIVED"),
};

function fixtureRows(): CommodityUniverseRow[] {
  return buildUniverseRows({ registry, quotes: QUOTES, nowMs: NOW });
}

const row = (id: string) => fixtureRows().find((r) => r.id === id)!;
const pick = (id: string) => {
  const r = row(id);
  return { status: r.status, change_pct_1d: r.change_pct_1d };
};

// ── Breadth ───────────────────────────────────────────────────────────────

describe("v8 screener — breadth is counted over the rows it is given", () => {
  it("counts advancing / declining / flat / unavailable over the FILTERED set and sums to its total", () => {
    const rows = fixtureRows();
    const all = breadthCounts(rows);
    // Quoted: GOLD +, SILVER −, COPPER +, BRENT +, WTI −, PLATINUM 0.00, GOLDMCX + → 4 / 2 / 1; the other 16 are withheld.
    expect(all).toEqual({ advancing: 4, declining: 2, flat: 1, unavailable: 16, total: 23 });
    expect(all.advancing + all.declining + all.flat + all.unavailable).toBe(all.total);

    // The same rows filtered to Energy (WTI, Brent, NatGas, Crude MCX, NatGas MCX → BRENT +, WTI −, three withheld) → 1 / 1 / 0 / 3 of 5.
    const energy = breadthCounts(rows.filter((r) => r.group === "Energy"));
    expect(energy).toEqual({ advancing: 1, declining: 1, flat: 0, unavailable: 3, total: 5 });
  });

  it("a quoted row whose percent was not disclosed is flat, never unavailable or advancing", () => {
    const quotedNoPct = { status: "CACHED" as const, change_pct_1d: null };
    expect(breadthCounts([quotedNoPct])).toEqual({ advancing: 0, declining: 0, flat: 1, unavailable: 0, total: 1 });
  });

  it("an empty set yields zero counts and zero-width shares (no division by zero)", () => {
    const empty = breadthCounts([]);
    expect(empty).toEqual({ advancing: 0, declining: 0, flat: 0, unavailable: 0, total: 0 });
    expect(breadthShares(empty)).toEqual({ advancing: 0, declining: 0, flat: 0, unavailable: 0 });
  });

  it("shares are proportional and sum to 100 for a non-empty set", () => {
    const shares = breadthShares(breadthCounts(fixtureRows()));
    expect(shares.advancing).toBeCloseTo((4 / 23) * 100, 10);
    expect(shares.unavailable).toBeCloseTo((16 / 23) * 100, 10);
    expect(shares.advancing + shares.declining + shares.flat + shares.unavailable).toBeCloseTo(100, 10);
  });
});

// ── Heat buckets ──────────────────────────────────────────────────────────

describe("v8 screener — heat buckets follow the prototype's heatStyle thresholds", () => {
  const at = (chg: number | null, status: CommodityUniverseRow["status"] = "DELAYED") => heatBucket({ status, change_pct_1d: chg });

  it("up: ≥5 surge, ≥1.5 rally, >0 mild-up; down: ≤−1 selloff, <0 mild-down; 0 flat", () => {
    expect(at(5)).toBe("surge");
    expect(at(9.97)).toBe("surge");
    expect(at(1.5)).toBe("rally");
    expect(at(1.4999)).toBe("mild-up");
    expect(at(0.01)).toBe("mild-up");
    expect(at(0)).toBe("flat");
    expect(at(-0.0001)).toBe("mild-down");
    expect(at(-0.9999)).toBe("mild-down");
    expect(at(-1)).toBe("selloff");
    expect(at(-12)).toBe("selloff");
  });

  it("a withheld row, or a row with no disclosed move, is the neutral unavailable bucket", () => {
    expect(at(null)).toBe("unavailable");
    expect(at(3, "UNAVAILABLE")).toBe("unavailable");
    expect(heatBucket(pick("ZINC"))).toBe("unavailable");
  });

  it("buckets the fixture rows as expected and groups tiles by asset group in universe order", () => {
    expect(heatBucket(pick("COPPER"))).toBe("surge");
    expect(heatBucket(pick("GOLD"))).toBe("rally");
    expect(heatBucket(pick("BRENT"))).toBe("mild-up");
    expect(heatBucket(pick("GOLDMCX"))).toBe("mild-up");
    expect(heatBucket(pick("PLATINUM"))).toBe("flat");
    expect(heatBucket(pick("SILVER"))).toBe("mild-down");
    expect(heatBucket(pick("WTI"))).toBe("selloff");

    const groups = groupHeatTiles(fixtureRows());
    // Every row — withheld ones included — lands in exactly one group; groups follow the universe's order.
    expect(groups.map((g) => g.group)).toEqual(["Precious Metals", "Energy", "Base Metals", "Agriculture"]);
    expect(groups.flatMap((g) => g.tiles).length).toBe(23);
    expect(groups[0].tiles.map((r) => r.id)).toEqual(["GOLD", "SILVER", "PLATINUM", "PALLADIUM", "GOLDMCX", "SILVERMCX"]);
  });

  it("the group order follows the incoming (sorted) order and the group heading order follows the universe", () => {
    const reversed = [...fixtureRows()].reverse();
    const groups = groupHeatTiles(reversed);
    expect(groups.map((g) => g.group)).toEqual(["Precious Metals", "Energy", "Base Metals", "Agriculture"]);
    expect(groups[1].tiles.map((r) => r.id)).toEqual(["NATGASMCX", "CRUDEOILMCX", "NATGAS", "BRENT", "WTI"]);
  });
});

// ── Column preferences ────────────────────────────────────────────────────

describe("v8 screener — column visibility (rishi_scr_cols_v6)", () => {
  it("names the hideable columns per preset; the anchor column is never among them", () => {
    expect(SCREENER_COLUMNS.overview.map((c) => c.id)).toEqual(["group", "unitVenue", "price", "chg", "status", "range", "action"]);
    expect(SCREENER_COLUMNS.performance.map((c) => c.id)).toEqual(["price", "chg", "m1", "m3", "y1", "action"]);
    expect(SCREENER_COLUMNS.technicals.map((c) => c.id)).toEqual(["price", "sma20", "rsi14", "macdHist", "volume", "range", "action"]);
    for (const cols of Object.values(SCREENER_COLUMNS)) expect(cols.map((c) => String(c.id)).includes("instrument")).toBe(false);
  });

  it("round-trips a written preference; an absent column is visible", () => {
    const prefs = { ...defaultColumnPrefs(), overview: { group: false, status: false } };
    writeColumnPrefs(prefs);
    const read = readColumnPrefs();
    expect(read.overview).toEqual({ group: false, status: false });
    expect(isColumnVisible(read, "overview", "group")).toBe(false);
    expect(isColumnVisible(read, "overview", "price")).toBe(true);
    // Visibility is per preset: a hidden Overview column never hides another preset's column.
    expect(isColumnVisible(read, "performance", "price")).toBe(true);
    expect(isColumnVisible(read, "technicals", "status")).toBe(true);
    expect(COLUMN_PREFS_STORAGE).toBe("rishi_scr_cols_v6");
  });

  it("corrupt or foreign stored JSON is ignored — never thrown", () => {
    safeStorageSet(COLUMN_PREFS_STORAGE, "{not json");
    expect(readColumnPrefs()).toEqual(defaultColumnPrefs());
    safeStorageSet(COLUMN_PREFS_STORAGE, JSON.stringify({ overview: "nope", performance: { group: 3 }, technicals: { bogus: false } }));
    expect(readColumnPrefs()).toEqual(defaultColumnPrefs());
    // A column that belongs to another preset is dropped; a non-boolean value is dropped.
    safeStorageSet(COLUMN_PREFS_STORAGE, JSON.stringify({ overview: { m1: false }, performance: { group: false, m3: "no" }, technicals: { rsi14: false } }));
    expect(readColumnPrefs()).toEqual({ overview: {}, performance: {}, technicals: { rsi14: false } });
    safeStorageSet(COLUMN_PREFS_STORAGE, JSON.stringify([1, 2, 3]));
    expect(readColumnPrefs()).toEqual(defaultColumnPrefs());
  });

  it("survives a blocked localStorage through the in-memory fallback", () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get() {
        throw new DOMException("The operation is insecure.", "SecurityError");
      },
    });
    try {
      writeColumnPrefs({ ...defaultColumnPrefs(), overview: { range: false } });
      expect(readColumnPrefs().overview).toEqual({ range: false });
      writeDensity("compact");
      expect(readDensity()).toBe("compact");
      writeSavedScreens([{ name: "Energy", filter: "Energy", query: "", sortKey: "chg", sortDir: -1 }]);
      expect(readSavedScreens().map((s) => s.name)).toEqual(["Energy"]);
    } finally {
      if (original) Object.defineProperty(globalThis, "localStorage", original);
      else Reflect.deleteProperty(globalThis, "localStorage");
    }
  });
});

// ── Density ───────────────────────────────────────────────────────────────

describe("v8 screener — density (rishi_scr_density_v5)", () => {
  it("reads compact only when stored exactly; anything else is comfortable", () => {
    expect(DENSITY_STORAGE).toBe("rishi_scr_density_v5");
    writeDensity("compact");
    expect(readDensity()).toBe("compact");
    writeDensity("comfortable");
    expect(readDensity()).toBe("comfortable");
    safeStorageSet(DENSITY_STORAGE, " Compact ");
    expect(readDensity()).toBe("comfortable");
    safeStorageSet(DENSITY_STORAGE, "{broken");
    expect(readDensity()).toBe("comfortable");
  });
});

// ── Saved screens ─────────────────────────────────────────────────────────

describe("v8 screener — saved screen presets (rishi_scr_presets_v6)", () => {
  const screen = (name: string): SavedScreen => ({ name, filter: "Energy", query: "brent", sortKey: "chg", sortDir: -1 });

  it("round-trips the list and keeps the exact filter / search / sort it was saved with", () => {
    expect(SAVED_SCREENS_STORAGE).toBe("rishi_scr_presets_v6");
    writeSavedScreens([screen("Energy shock"), { name: "Withheld", filter: "unavail", query: "", sortKey: "name", sortDir: 1 }]);
    expect(readSavedScreens()).toEqual([screen("Energy shock"), { name: "Withheld", filter: "unavail", query: "", sortKey: "name", sortDir: 1 }]);
  });

  it("caps the name at 40 characters and trims it; an empty name is not saved", () => {
    expect(SAVED_SCREEN_NAME_MAX).toBe(40);
    const long = "x".repeat(60);
    const { list, added } = addSavedScreen([], screen(`  ${long}  `));
    expect(added).toBe(true);
    expect(list[0].name).toBe("x".repeat(40));
    expect(addSavedScreen([], screen("   ")).added).toBe(false);
    expect(addSavedScreen([], screen("   ")).list).toEqual([]);
  });

  it("caps the list at 12; a 13th save is refused and leaves the list untouched", () => {
    expect(SAVED_SCREENS_MAX).toBe(12);
    let list: SavedScreen[] = [];
    for (let i = 1; i <= 12; i++) list = addSavedScreen(list, screen(`S${i}`)).list;
    expect(list).toHaveLength(12);
    const thirteenth = addSavedScreen(list, screen("S13"));
    expect(thirteenth.added).toBe(false);
    expect(thirteenth.list).toEqual(list);
    // … and never mutates the input.
    expect(list.map((s) => s.name)).toEqual(Array.from({ length: 12 }, (_, i) => `S${i + 1}`));
  });

  it("deletes by index and leaves other entries in order", () => {
    const list = [screen("A"), screen("B"), screen("C")];
    expect(removeSavedScreen(list, 1).map((s) => s.name)).toEqual(["A", "C"]);
    expect(removeSavedScreen(list, 9)).toEqual(list);
    expect(removeSavedScreen(list, -1)).toEqual(list);
    expect(list.map((s) => s.name)).toEqual(["A", "B", "C"]);
  });

  it("corrupt stored JSON, a non-array and entries with unknown filters or sort keys are dropped — never thrown", () => {
    safeStorageSet(SAVED_SCREENS_STORAGE, "{not json");
    expect(readSavedScreens()).toEqual([]);
    safeStorageSet(SAVED_SCREENS_STORAGE, JSON.stringify({ nope: true }));
    expect(readSavedScreens()).toEqual([]);
    safeStorageSet(SAVED_SCREENS_STORAGE, JSON.stringify([
      screen("ok"),
      { name: "bad filter", filter: " coder ", query: "", sortKey: "chg", sortDir: -1 },
      { name: "bad sort", filter: "all", query: "", sortKey: "priceNum", sortDir: -1 },
      { name: "bad dir", filter: "all", query: "", sortKey: "chg", sortDir: 0 },
      { name: 7, filter: "all", query: "", sortKey: "chg", sortDir: 1 },
      { name: "bad query", filter: "all", query: 3, sortKey: "chg", sortDir: -1 },
      "not an object",
      null,
    ]));
    expect(readSavedScreens().map((s) => s.name)).toEqual(["ok"]);
    // Over-long stored names are cut to the cap on read.
    safeStorageSet(SAVED_SCREENS_STORAGE, JSON.stringify([screen("y".repeat(50))]));
    expect(readSavedScreens()[0].name).toBe("y".repeat(40));
  });
});

// ── Spreads & Ratios Desk ─────────────────────────────────────────────────

describe("v8 screener — the Spreads & Ratios Desk is built only from spread specs already in the universe", () => {
  it("lists exactly the universe's spread definitions: 3 cross-spreads (deduplicated across their two carrier rows) + 7 landed-parity anchors", () => {
    const desk = buildSpreadDesk(fixtureRows());
    expect(desk.map((d) => d.key)).toEqual([
      "ratio:GOLD:SILVER",
      "difference:BRENT:WTI",
      "ratio:COPPER:GOLD",
      "parity:GOLDMCX",
      "parity:SILVERMCX",
      "parity:CRUDEOILMCX",
      "parity:NATGASMCX",
      "parity:COPPERMCX",
      "parity:ALUMCX",
      "parity:ZINCMCX",
    ]);
    for (const d of desk) {
      expect(d.legs).toHaveLength(2);
      for (const leg of d.legs) expect(leg.instrument_id).toMatch(/^[A-Z]+:[A-Z0-9]+:FRONT$/);
    }
    // No new fetches: every leg is a universe row.
    const ids = new Set(fixtureRows().map((r) => r.id));
    for (const d of desk) for (const leg of d.legs) expect(ids.has(leg.id)).toBe(true);
  });

  it("Gold/Silver: 2000 ÷ 20 = 100 oz (hand-computed), the same number the universe's own spread anchor carries", () => {
    const rows = fixtureRows();
    const au = buildSpreadDesk(rows).find((d) => d.key === "ratio:GOLD:SILVER")!;
    expect(au.legs.map((l) => l.instrument_id)).toEqual(["COMEX:GC:FRONT", "COMEX:SI:FRONT"]);
    expect(au.value).toBeCloseTo(100, 10);
    expect(au.unit).toBe("oz");
    expect(au.display).toBe("Gold/Silver 100.0 oz");
    expect(au.unavailableReason).toBeNull();
    expect(au.value).toBe(rows.find((r) => r.id === "GOLD")!.spread_anchor.value);
  });

  it("Brent−WTI: 90 − 80 = +$10.00 / bbl (hand-computed); Copper/Gold: 6 ÷ 2000 = 0.003000 lb/oz", () => {
    const rows = fixtureRows();
    const desk = buildSpreadDesk(rows);
    const bz = desk.find((d) => d.key === "difference:BRENT:WTI")!;
    expect(bz.value).toBeCloseTo(10, 10);
    expect(bz.display).toBe("Brent−WTI +$10.00 / bbl");
    expect(bz.value).toBe(rows.find((r) => r.id === "BRENT")!.spread_anchor.value);
    const cu = desk.find((d) => d.key === "ratio:COPPER:GOLD")!;
    expect(cu.value).toBeCloseTo(0.003, 10);
    expect(cu.unit).toBe("lb/oz");
    expect(cu.display).toBe("Copper/Gold 0.003000 lb/oz");
    expect(cu.value).toBe(rows.find((r) => r.id === "COPPER")!.spread_anchor.value);
  });

  it("the freshness is the WORSE leg's: by status first, then by the older stamp", () => {
    const desk = buildSpreadDesk(fixtureRows());
    // GOLD is LIVE, SILVER is DELAYED (though stamped later) → SILVER is worse.
    const au = desk.find((d) => d.key === "ratio:GOLD:SILVER")!;
    expect(au.worseLeg.id).toBe("SILVER");
    expect(au.freshness).toContain("DELAYED");
    // BRENT and WTI share a status (both DELAYED under the repo's yahoo rule); Brent carries the older
    // stamp (20:00Z = 01:30 IST) → Brent is worse, and the freshness label is Brent's own.
    const bz = desk.find((d) => d.key === "difference:BRENT:WTI")!;
    expect(bz.worseLeg.id).toBe("BRENT");
    expect(bz.freshness).toBe("DELAYED · Yahoo Finance · Fri 1 Jan, 01:30 IST");
    // Status ranking: UNAVAILABLE is worse than DERIVED, which is worse than DELAYED, CACHED and LIVE.
    expect(statusWorse("LIVE", "CACHED")).toBe("CACHED");
    expect(statusWorse("CACHED", "DELAYED")).toBe("DELAYED");
    expect(statusWorse("DELAYED", "DERIVED")).toBe("DERIVED");
    expect(statusWorse("DERIVED", "UNAVAILABLE")).toBe("UNAVAILABLE");
    expect(statusWorse("LIVE", "LIVE")).toBe("LIVE");
  });

  it("a missing leg renders UNAVAILABLE with that leg's own reason — never a one-legged number", () => {
    const rows = fixtureRows();
    const desk = buildSpreadDesk(rows);
    const ag = desk.find((d) => d.key === "parity:SILVERMCX")!;
    expect(ag.value).toBeNull();
    expect(ag.display).toBe("UNAVAILABLE");
    expect(ag.unavailableReason).toContain("SILVERMCX");
    expect(ag.unavailableReason).toContain(rows.find((r) => r.id === "SILVERMCX")!.unavailable_reason!);
    expect(ag.worseLeg.id).toBe("SILVERMCX");
    // Both legs missing: both are named.
    const zn = desk.find((d) => d.key === "parity:ZINCMCX")!;
    expect(zn.unavailableReason).toContain("ZINCMCX");
    expect(zn.unavailableReason).toContain("ZINC");
    expect(zn.display).toBe("UNAVAILABLE");
  });

  it("a landed-parity anchor's value is the universe's disclosed implied USD/INR (hand-computed), with the disclosed formula", () => {
    const rows = fixtureRows();
    const gp = buildSpreadDesk(rows).find((d) => d.key === "parity:GOLDMCX")!;
    // 2000 USD/oz × (10 g ÷ 31.1034768 g/oz) = 643.014934 USD per 10 g
    // × (1 + 15 % duty)                 = 739.467174 USD per 10 g landed
    // ₹59,157.36 ÷ 739.467174            = ₹80.00 per USD (implied)
    expect(gp.value).toBe(80);
    expect(gp.unit).toBe("USD/INR");
    expect(gp.display).toBe("USD/INR ≈ 80.00 (implied)");
    expect(gp.value).toBe(rows.find((r) => r.id === "GOLDMCX")!.parity!.usd_inr_implied);
    expect(gp.formula).toBe("GOLD (USD) USD/oz ÷ 31.1034768 g × 10 g × USD/INR × (1 + 15% duty)");
    expect(gp.legs.map((l) => l.instrument_id)).toEqual(["MCX:GOLD:FRONT", "COMEX:GC:FRONT"]);
    // The derived leg is the weaker one by status.
    expect(gp.worseLeg.id).toBe("GOLDMCX");
  });
});

// ── Compare ───────────────────────────────────────────────────────────────

describe("v8 screener — compare tray and the not-comparable rule", () => {
  it("toggles membership, caps the tray at 3 and never mutates its input", () => {
    expect(COMPARE_MAX).toBe(3);
    const one = toggleCompare([], "GOLD");
    expect(one).toEqual(["GOLD"]);
    const three = toggleCompare(toggleCompare(one, "SILVER"), "WTI");
    expect(three).toEqual(["GOLD", "SILVER", "WTI"]);
    expect(toggleCompare(three, "BRENT")).toEqual(three);
    expect(toggleCompare(three, "SILVER")).toEqual(["GOLD", "WTI"]);
    expect(three).toEqual(["GOLD", "SILVER", "WTI"]);
  });

  it("flags instruments quoted in different units or currencies as not comparable; same unit is comparable", () => {
    const rows = fixtureRows();
    const gold = rows.find((r) => r.id === "GOLD")!;
    const silver = rows.find((r) => r.id === "SILVER")!;
    const goldMcx = rows.find((r) => r.id === "GOLDMCX")!;
    expect(comparability([gold, silver]).comparable).toBe(true);
    expect(comparability([gold, silver]).units).toEqual(["USD / troy oz"]);
    const mixed = comparability([gold, goldMcx]);
    expect(mixed.comparable).toBe(false);
    expect(mixed.currenciesDiffer).toBe(true);
    expect(mixed.unitsDiffer).toBe(true);
    expect(mixed.units).toEqual(["USD / troy oz", "INR / 10g"]);
    // Same currency, different unit (USD / lb vs USD / troy oz) is still not comparable.
    const copper = rows.find((r) => r.id === "COPPER")!;
    const cuAu = comparability([copper, gold]);
    expect(cuAu.comparable).toBe(false);
    expect(cuAu.currenciesDiffer).toBe(false);
    expect(cuAu.unitsDiffer).toBe(true);
  });
});
