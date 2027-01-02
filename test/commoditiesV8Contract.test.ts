/**
 * Commodities unified v8 — sprint 1 contract extension (founder brief
 * 2027-01-02, blueprint §4). The v4 wire contract (`CommodityUniverseRow`)
 * gains — additively, no existing key renamed — what the unified shell and
 * the command palette need:
 *
 *   - `derived`      — a QUALIFIER on top of a status, never a status of its
 *                      own (blueprint §4: "NOT an 8th FreshnessState"); true
 *                      exactly for the MCX landed-parity scope;
 *   - `has_curve_series` / `has_spot_series` — both false today, each with the
 *                      reason it is unavailable (the founder rule: unavailable
 *                      WITH the reason, never a silent gap);
 *   - `last_bar_low` / `last_bar_high` — the range of the LATEST DAILY BAR the
 *                      depth pass loaded (the quote path has no day low/high;
 *                      nothing may be presented as "today's range");
 *   - `short_name`, `currency` (derived from the unit, never typed twice) and
 *                      a data-grounded `summary_note` assembled from the row's
 *                      own fields;
 *   - the v8 storage key names (blueprint §8).
 *
 * The ZS collision the blueprint's P0 gate names (zinc COMEX:ZNC:FRONT vs
 * soybeans CBOT:ZS:FRONT) is pinned here as a uniqueness check on the 23
 * instrument ids.
 */
import { describe, expect, it } from "vitest";
import { COMMODITIES } from "@/data/markets";
import {
  COMMODITY_UNIVERSE,
  PINS_KEY,
  SCREENER_PREFS_KEY,
  buildUniverseRows,
  computeDepth,
  currencyForUnit,
  emptyDepth,
  formatPrice,
  readPins,
  readScreenerPrefs,
  safeStorageSet,
  writePins,
  writeScreenerPrefs,
  type BarSeriesInput,
  type CommodityUniverseRow,
  type QuoteInput,
} from "@/lib/commodities/universeCore";

const registry = Object.fromEntries(COMMODITIES.map((c) => [c.symbol, { name: c.name, emoji: c.emoji, category: c.category }]));
const NOW = Date.parse("2027-01-02T07:52:00Z");
const DAY = 86_400_000;

function q(price: number | null, pct: number | null = null, status = "LIVE", source = "yahoo"): QuoteInput {
  return price === null
    ? { price: null, changePercent24h: null, lastUpdated: null, status: "UNAVAILABLE", source: null }
    : { price, changePercent24h: pct, changeAbs: null, lastUpdated: "2026-12-31T21:59:55.000Z", status, source };
}

/** Every row quoted, so cross-row anchors always resolve in these fixtures. */
const ALL_QUOTED: Record<string, QuoteInput> = Object.fromEntries(
  COMMODITY_UNIVERSE.map((s) => [s.id, q(s.id === "GOLD" ? 3588.9 : s.id === "SILVER" ? 42.54 : s.id === "BRENT" ? 90.26 : s.id === "WTI" ? 80.64 : 100, 1.5)]),
);

/** 60 daily bars ending 31 Dec 2026; bar i spans [p-5, p+5] around p. */
function dailyBars(count: number, startPrice: number, step: number, endTs = Date.parse("2026-12-31T00:00:00Z")): BarSeriesInput {
  const out: BarSeriesInput = { timestamps: [], open: [], high: [], low: [], close: [], volume: [] };
  for (let i = 0; i < count; i++) {
    const p = startPrice + step * i;
    out.timestamps.push(endTs - (count - 1 - i) * DAY);
    out.open.push(p); out.high.push(p + 5); out.low.push(p - 5); out.close.push(p); out.volume.push(100 + i);
  }
  return out;
}

const NO_TECH = { sma20: null, rsi14: null, macd_hist: null, volume: null, avg_vol_20d: null };

function build(quotes: Record<string, QuoteInput> = ALL_QUOTED, depth: Parameters<typeof buildUniverseRows>[0]["depth"] = undefined) {
  return buildUniverseRows({ registry, quotes, depth, nowMs: NOW });
}

const byId = (rows: CommodityUniverseRow[], id: string) => {
  const r = rows.find((x) => x.id === id);
  if (!r) throw new Error(`no row ${id}`);
  return r;
};

/** The keys the v4 wire contract already served — every one must survive the v8 extension. */
const V4_ROW_KEYS = [
  "id", "instrument_id", "name", "emoji", "scope", "group", "venue", "unit", "currency", "price",
  "change_pct_1d", "change_abs_1d", "status", "source", "as_of_ist", "as_of_label", "day_low", "day_high",
  "range_52w_low", "range_52w_high", "range_position_pct", "returns", "technicals", "spread_anchor", "parity",
  "unavailable_reason", "missing_bar_warning", "has_full_pro_charts", "yahoo",
] as const;

describe("commodities unified v8 — derived is a qualifier, never a status", () => {
  it("derived is true for the 9 MCX rows and false for the 14 global rows", () => {
    const rows = build({ ...ALL_QUOTED, GOLDMCX: q(124134.1, 1.6, "DERIVED", "mcx-derived") });
    const derived = rows.filter((r) => r.derived).map((r) => r.id).sort();
    const mcx = rows.filter((r) => r.scope === "mcx").map((r) => r.id).sort();
    expect(derived).toHaveLength(9);
    expect(derived).toEqual(mcx);
    expect(rows.filter((r) => !r.derived)).toHaveLength(14);
    expect(rows.filter((r) => !r.derived).every((r) => r.scope === "global")).toBe(true);
  });

  it("a derived row that prints a number always carries its parity lineage; the two no-benchmark rows are derived AND withheld", () => {
    const rows = build({ ...ALL_QUOTED, LEADMCX: q(null), MENTHAOIL: q(null), GOLDMCX: q(124134.1, 1.6, "DERIVED", "mcx-derived") });
    for (const r of rows.filter((x) => x.derived && x.price !== null)) {
      expect(r.parity, r.id).not.toBeNull();
      expect(r.parity?.benchmark_instrument_id, r.id).toMatch(/^[A-Z]+:[A-Z0-9]+:FRONT$/);
    }
    for (const id of ["LEADMCX", "MENTHAOIL"]) {
      const r = byId(rows, id);
      expect(r.derived, id).toBe(true);
      expect(r.status, id).toBe("UNAVAILABLE");
      expect(r.price, id).toBeNull();
      expect(r.parity, id).toBeNull();
    }
  });

  it("the v4 status vocabulary is unchanged: a derived wire entry still reads DERIVED and an unavailable one UNAVAILABLE", () => {
    const rows = build({ ...ALL_QUOTED, GOLDMCX: q(124134.1, 1.6, "DERIVED", "mcx-derived"), LEADMCX: q(null) });
    expect(byId(rows, "GOLDMCX").status).toBe("DERIVED");
    expect(byId(rows, "GOLD").status).toBe("DELAYED");
    expect(byId(rows, "LEADMCX").status).toBe("UNAVAILABLE");
  });
});

describe("commodities unified v8 — curve and spot series are unavailable WITH a reason", () => {
  it("has_curve_series and has_spot_series are false for all 23 rows, each with a non-empty reason", () => {
    const rows = build();
    expect(rows).toHaveLength(23);
    for (const r of rows) {
      expect(r.has_curve_series, r.id).toBe(false);
      expect(r.has_spot_series, r.id).toBe(false);
      expect(r.curve_unavailable_reason.trim().length, r.id).toBeGreaterThan(20);
      expect(r.spot_unavailable_reason.trim().length, r.id).toBeGreaterThan(20);
    }
  });

  it("the reason names the real gap per scope: global rows serve a front-month continuous contract, MCX rows have no history instrument at all", () => {
    const rows = build();
    const gold = byId(rows, "GOLD");
    expect(gold.spot_unavailable_reason).toMatch(/front-month continuous contract/i);
    expect(gold.curve_unavailable_reason).toMatch(/dated contract/i);
    for (const id of ["GOLDMCX", "LEADMCX"]) {
      const r = byId(rows, id);
      expect(r.spot_unavailable_reason, id).toMatch(/MCX/i);
      expect(r.curve_unavailable_reason, id).toMatch(/MCX/i);
    }
  });
});

describe("commodities unified v8 — currency, short name and the last-bar range", () => {
  it("currency follows the quoting unit: every USD unit → USD, every INR unit → INR, and nothing else is accepted", () => {
    const rows = build();
    expect(rows.filter((r) => r.currency === "USD").map((r) => r.scope)).toEqual(new Array(14).fill("global"));
    expect(rows.filter((r) => r.currency === "INR").map((r) => r.scope)).toEqual(new Array(9).fill("mcx"));
    for (const r of rows) expect(r.currency, r.id).toBe(r.unit.startsWith("INR") ? "INR" : "USD");
    expect(currencyForUnit("USD / troy oz")).toBe("USD");
    expect(currencyForUnit("INR / 10g")).toBe("INR");
    expect(() => currencyForUnit("XAU / oz")).toThrow(/currency/i);
  });

  it("short_name is never empty, unique across the universe, and shortens exactly the long registry names", () => {
    const rows = build();
    for (const r of rows) expect(r.short_name.trim().length, r.id).toBeGreaterThan(0);
    expect(new Set(rows.map((r) => r.short_name)).size).toBe(23);
    expect(Object.fromEntries(rows.filter((r) => r.short_name !== r.name).map((r) => [r.id, `${r.name} → ${r.short_name}`]))).toEqual({
      WTI: "Crude Oil WTI → WTI",
      BRENT: "Brent Crude → Brent",
      NATGAS: "Natural Gas → NatGas",
      CRUDEOILMCX: "Crude Oil MCX → Crude MCX",
      NATGASMCX: "Natural Gas MCX → NatGas MCX",
      ALUMCX: "Aluminium MCX → Alum MCX",
      MENTHAOIL: "Mentha Oil MCX → Mentha MCX",
    });
  });

  it("last_bar_low / last_bar_high / last_bar_date are the LATEST daily bar the depth pass loaded", () => {
    const bars = dailyBars(60, 3000, 2);
    const depth = computeDepth({ daily: bars, monthly: null, technicals: NO_TECH });
    const rows = build(ALL_QUOTED, { GOLD: depth });
    const gold = byId(rows, "GOLD");
    const n = bars.close.length;
    expect(gold.last_bar_low).toBe(bars.low[n - 1]);
    expect(gold.last_bar_high).toBe(bars.high[n - 1]);
    expect(gold.last_bar_date).toBe("2026-12-31");
    // The v4 day_low / day_high names stay untouched and read the same bar.
    expect(gold.day_low).toBe(gold.last_bar_low);
    expect(gold.day_high).toBe(gold.last_bar_high);
  });

  it("the last-bar range is null when no series was loaded, null for MCX rows, and null on an UNAVAILABLE row (no numbers anywhere)", () => {
    const bars = dailyBars(60, 3000, 2);
    const depth = computeDepth({ daily: bars, monthly: null, technicals: NO_TECH });
    const rows = build({ ...ALL_QUOTED, ZINC: q(null) }, { GOLD: depth, ZINC: depth, GOLDMCX: depth });
    for (const id of ["SILVER", "ZINC", "GOLDMCX", "LEADMCX"]) {
      const r = byId(rows, id);
      expect(r.last_bar_low, id).toBeNull();
      expect(r.last_bar_high, id).toBeNull();
      expect(r.last_bar_date, id).toBeNull();
    }
    expect(emptyDepth().last_bar_ts).toBeNull();
    expect(computeDepth({ daily: null, monthly: null, technicals: NO_TECH })).toEqual(emptyDepth());
  });
});

describe("commodities unified v8 — summary_note is assembled from the row's own fields", () => {
  const rowFor = (quotes: Record<string, QuoteInput>) => buildUniverseRows({ registry, quotes, nowMs: NOW });

  it("one non-empty sentence per row that never carries the row's own price (a spread anchor may quote its twin's)", () => {
    const rows = build({ ...ALL_QUOTED, ZINC: q(null), GOLDMCX: q(124134.1, 1.6, "DERIVED", "mcx-derived") });
    for (const r of rows) {
      expect(r.summary_note.length, r.id).toBeGreaterThan(20);
      expect(r.summary_note.endsWith("."), r.id).toBe(true);
      if (r.price !== null) expect(r.summary_note, r.id).not.toContain(formatPrice(r));
    }
  });

  it("a withheld row states its unavailable reason; a derived row names its benchmark; a quoted row carries its spread anchor", () => {
    const rows = build({ ...ALL_QUOTED, ZINC: q(null), LEADMCX: q(null), GOLDMCX: q(124134.1, 1.6, "DERIVED", "mcx-derived") });
    expect(byId(rows, "ZINC").summary_note).toContain(byId(rows, "ZINC").unavailable_reason!);
    expect(byId(rows, "LEADMCX").summary_note).toMatch(/no lead future/i);
    const goldMcx = byId(rows, "GOLDMCX");
    expect(goldMcx.summary_note).toContain("GOLD");
    expect(goldMcx.summary_note).toMatch(/not an MCX observation/i);
    const gold = byId(rows, "GOLD");
    expect(gold.summary_note).toContain(gold.spread_anchor.display);
    // A one-legged anchor is described as unavailable, never as a number.
    const oneLegged = rowFor({ ...ALL_QUOTED, SILVER: q(null) });
    expect(byId(oneLegged, "GOLD").summary_note).toMatch(/anchor .*unavailable/i);
    expect(byId(oneLegged, "GOLD").summary_note).not.toContain("84.");
  });
});

describe("commodities unified v8 — instrument identity (the blueprint's ZS collision gate)", () => {
  it("all 23 instrument_ids are unique; zinc and soybeans never collide on their loose symbols", () => {
    const ids = COMMODITY_UNIVERSE.map((s) => s.instrument_id);
    expect(new Set(ids).size).toBe(23);
    expect(new Set(ids.map((x) => x.toLowerCase())).size).toBe(23);
    expect(ids.filter((x) => /:ZS:/.test(x))).toEqual(["CBOT:ZS:FRONT"]);
    expect(ids.filter((x) => /:ZNC:/.test(x))).toEqual(["COMEX:ZNC:FRONT"]);
    const rows = build();
    expect(new Set(rows.map((r) => r.instrument_id)).size).toBe(23);
    // The exchange prefix is what keeps the two apart: strip it and they differ.
    expect(byId(rows, "ZINC").instrument_id).not.toBe(byId(rows, "SOYBEAN").instrument_id);
  });
});

describe("commodities unified v8 — the API response stays additive", () => {
  it("every v4 wire key is still present on every row, plus the v8 keys", () => {
    const rows = build();
    for (const r of rows) {
      for (const k of V4_ROW_KEYS) expect(k in r, `${r.id}.${k}`).toBe(true);
      for (const k of ["short_name", "derived", "summary_note", "has_curve_series", "curve_unavailable_reason", "has_spot_series", "spot_unavailable_reason", "last_bar_low", "last_bar_high", "last_bar_date"]) {
        expect(k in r, `${r.id}.${k}`).toBe(true);
      }
    }
  });
});

describe("commodities unified v8 — storage keys (blueprint §8)", () => {
  it("screener prefs and commodities pins live under the v8 names", () => {
    expect(SCREENER_PREFS_KEY).toBe("rishi_commodities_screener_v5");
    expect(PINS_KEY).toBe("rishi_comm_pins_v5");
    safeStorageSet(SCREENER_PREFS_KEY, "{not json");
    expect(readScreenerPrefs()).toEqual({ scope: "global", layout: "table", preset: "overview" });
    writeScreenerPrefs({ scope: "mcx", layout: "grid", preset: "technicals" });
    expect(readScreenerPrefs()).toEqual({ scope: "mcx", layout: "grid", preset: "technicals" });
    safeStorageSet(PINS_KEY, JSON.stringify({ a: 1 }));
    expect(readPins()).toEqual([]);
    writePins(["GOLD", "BRENT"]);
    expect(readPins()).toEqual(["GOLD", "BRENT"]);
  });

  it("the commodities desk no longer reads the v4 prefs key or the Pulse desk's shared pins key", () => {
    // The in-memory fallback store carries values across tests in this file;
    // start from a blank v5 entry so only the legacy keys are exercised.
    safeStorageSet(SCREENER_PREFS_KEY, "{}");
    safeStorageSet("rishi_commodities_screener_v4", JSON.stringify({ scope: "mcx", layout: "grid", preset: "technicals" }));
    expect(readScreenerPrefs()).toEqual({ scope: "global", layout: "table", preset: "overview" });
    safeStorageSet(PINS_KEY, "[]");
    safeStorageSet("rishi_pulse_pins_v3", JSON.stringify(["WTI"]));
    expect(readPins()).toEqual([]);
  });
});
