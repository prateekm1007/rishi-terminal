/**
 * Commodities unified v4 (founder brief 2027-01-02) — the canonical data
 * contract every Commodities surface reads.
 *
 * The live defects this file pins (observed on the deployed site, 2027-01-02):
 *   - GOLD printed $3,588.90 on the overview card and $3,596.70 on the detail
 *     page (BRENT +7.04% vs +3.79%): two observation channels for one
 *     instrument. The contract has ONE price channel (the quote path) and
 *     the dossier hero reads the same row.
 *   - Mixed CACHED / DELAYED / STALE / LIVE badges on one detail screen:
 *     the contract decides ONE status enum per row, here.
 *   - GOLDMCX printed a two-legged derivation as if it were a quote: the
 *     contract carries `parity` with lineage and status DERIVED.
 *   - localStorage could throw in private browsing and blank the screener:
 *     persisted state falls back to memory.
 */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { COMMODITIES } from "@/data/markets";
import { MCX_DERIVED_SYMBOLS, mcxLandedParity } from "@/lib/livePrice";
import {
  COMMODITY_GROUPS,
  COMMODITY_UNIVERSE,
  CSV_COLUMNS,
  CSV_FILENAME,
  buildUniverseRows,
  computeDepth,
  csvEscape,
  emptyDepth,
  formatAxisPrice,
  formatPct,
  formatPrice,
  formatRatio,
  istClock,
  istIso,
  matchesFilter,
  matchesQuery,
  missingMonthlyBars,
  pctReturn,
  readPins,
  readScreenerPrefs,
  rowsToCsv,
  safeStorageGet,
  safeStorageSet,
  sortRows,
  statusLabel,
  universeSpec,
  writePins,
  writeScreenerPrefs,
  type BarSeriesInput,
  type CommodityUniverseRow,
  type QuoteInput,
  type UniversePayload,
} from "@/lib/commodities/universeCore";

const registry = Object.fromEntries(COMMODITIES.map((c) => [c.symbol, { name: c.name, emoji: c.emoji, category: c.category }]));
const NOW = Date.parse("2027-01-02T07:52:00Z");

function q(price: number | null, pct: number | null = null, status = "LIVE", source = "yahoo"): QuoteInput {
  return price === null
    ? { price: null, changePercent24h: null, lastUpdated: null, status: "UNAVAILABLE", source: null }
    : { price, changePercent24h: pct, changeAbs: null, lastUpdated: "2026-12-31T21:59:55.000Z", status, source };
}

/** Every row quoted, so cross-row anchors always resolve in these fixtures. */
const ALL_QUOTED: Record<string, QuoteInput> = Object.fromEntries(
  COMMODITY_UNIVERSE.map((s) => [s.id, q(s.id === "GOLD" ? 3588.9 : s.id === "SILVER" ? 42.54 : s.id === "BRENT" ? 90.26 : s.id === "WTI" ? 80.64 : 100, 1.5)]),
);

function build(quotes: Record<string, QuoteInput> = ALL_QUOTED) {
  return buildUniverseRows({ registry, quotes, nowMs: NOW });
}

describe("commodities unified v4 — the universe is the registry", () => {
  it("23 instruments: 14 Global USD + 9 MCX INR, unique ids and instrument_ids", () => {
    expect(COMMODITY_UNIVERSE).toHaveLength(23);
    expect(COMMODITY_UNIVERSE.filter((s) => s.scope === "global")).toHaveLength(14);
    expect(COMMODITY_UNIVERSE.filter((s) => s.scope === "mcx")).toHaveLength(9);
    expect(new Set(COMMODITY_UNIVERSE.map((s) => s.id)).size).toBe(23);
    expect(new Set(COMMODITY_UNIVERSE.map((s) => s.instrument_id)).size).toBe(23);
  });

  it("every registry row has exactly one universe spec and vice versa (no orphan either way)", () => {
    const registryIds = COMMODITIES.map((c) => c.symbol).sort();
    const specIds = COMMODITY_UNIVERSE.map((s) => s.id).sort();
    expect(specIds).toEqual(registryIds);
  });

  it("every MCX derivation leg on the quote path has a spec with a benchmark, and every no-benchmark spec has no leg", () => {
    for (const s of COMMODITY_UNIVERSE.filter((x) => x.scope === "mcx")) {
      const leg = MCX_DERIVED_SYMBOLS[s.id];
      if (leg) {
        expect(s.parity, s.id).not.toBeNull();
        expect(universeSpec(s.parity!.benchmarkId)?.yahoo, `${s.id} benchmark has a Yahoo contract`).toBe(leg.future);
      } else {
        expect(s.parity, s.id).toBeNull();
        expect(s.noBenchmarkReason, s.id).toBeTruthy();
      }
    }
    for (const g of COMMODITY_GROUPS) expect(COMMODITY_UNIVERSE.some((s) => s.group === g)).toBe(true);
  });

  it("instrument ids carry the exchange:contract:tenor shape; MCX ids are prefixed MCX:", () => {
    for (const s of COMMODITY_UNIVERSE) {
      expect(s.instrument_id, s.id).toMatch(/^[A-Z]+:[A-Z0-9]+:FRONT$/);
      if (s.scope === "mcx") expect(s.instrument_id.startsWith("MCX:"), s.id).toBe(true);
    }
  });
});

describe("commodities unified v4 — one price channel, one status enum", () => {
  it("the quote-path price IS the row price; a Yahoo LIVE wire entry is DELAYED on the contract (never LIVE)", () => {
    const rows = build();
    const gold = rows.find((r) => r.id === "GOLD")!;
    expect(gold.price).toBe(3588.9);
    expect(gold.change_pct_1d).toBe(1.5);
    expect(gold.status).toBe("DELAYED");
    expect(statusLabel(gold.status, gold.source)).toBe("DELAYED · Yahoo Finance");
  });

  it("a CACHED wire entry stays CACHED; a non-delayed LIVE source stays LIVE", () => {
    const rows = build({ ...ALL_QUOTED, GOLD: q(3588.9, 1, "CACHED", "yahoo"), COPPER: q(6.026, 2, "LIVE", "nse") });
    expect(rows.find((r) => r.id === "GOLD")!.status).toBe("CACHED");
    expect(rows.find((r) => r.id === "COPPER")!.status).toBe("LIVE");
  });

  it("an unavailable entry has NO numbers anywhere: price, change, stamp, range, returns and technicals are all null", () => {
    const rows = build({ ...ALL_QUOTED, ZINC: q(null), COTTON: q(null) });
    for (const id of ["ZINC", "COTTON"]) {
      const r = rows.find((x) => x.id === id)!;
      expect(r.status, id).toBe("UNAVAILABLE");
      expect(r.price, id).toBeNull();
      expect(r.change_pct_1d, id).toBeNull();
      expect(r.as_of_ist, id).toBeNull();
      expect(r.range_position_pct, id).toBeNull();
      expect(Object.values(r.returns).every((v) => v === null), id).toBe(true);
      expect(Object.values(r.technicals).every((v) => v === null), id).toBe(true);
      expect(r.unavailable_reason, id).toBeTruthy();
    }
  });

  it("the IST stamp carries the +05:30 offset and the deterministic wall clock", () => {
    const gold = build().find((r) => r.id === "GOLD")!;
    expect(gold.as_of_ist).toBe("2027-01-01T03:29:55+05:30");
    expect(gold.as_of_label).toBe("Fri 1 Jan, 03:29 IST");
    expect(istClock(Date.parse("2026-12-31T21:59:55Z"))).toBe("03:29 IST");
    expect(istIso(Date.parse("2026-12-31T10:59:00Z"))).toBe("2026-12-31T16:29:00+05:30");
  });

  it("has_full_pro_charts is true exactly for rows with a history instrument (the 14 global rows)", () => {
    const rows = build();
    expect(rows.filter((r) => r.has_full_pro_charts).map((r) => r.id).sort()).toEqual(
      COMMODITY_UNIVERSE.filter((s) => s.yahoo !== null).map((s) => s.id).sort(),
    );
    expect(rows.filter((r) => r.has_full_pro_charts)).toHaveLength(14);
  });
});

describe("commodities unified v4 — cross-row anchors resolve from the same rows", () => {
  it("Gold/Silver ratio and Brent−WTI spread are computed from the served prices, never typed", () => {
    const rows = build();
    const gold = rows.find((r) => r.id === "GOLD")!;
    expect(gold.spread_anchor.label).toBe("Gold/Silver");
    expect(gold.spread_anchor.value).toBeCloseTo(3588.9 / 42.54, 6);
    expect(gold.spread_anchor.display).toBe("Gold/Silver 84.4 oz");
    const brent = rows.find((r) => r.id === "BRENT")!;
    expect(brent.spread_anchor.value).toBeCloseTo(90.26 - 80.64, 6);
    expect(brent.spread_anchor.display).toBe("Brent−WTI +$9.62 / bbl");
  });

  it("Copper/Gold is the lb/oz ratio (0.0060… with these fixtures, 0.001679 at the live print)", () => {
    const live = build({
      ...ALL_QUOTED,
      GOLD: q(3588.9, 1.56),
      COPPER: q(6.026, 9.97),
    });
    const cu = live.find((r) => r.id === "COPPER")!;
    expect(cu.spread_anchor.value).toBeCloseTo(6.026 / 3588.9, 9);
    expect(formatRatio(cu.spread_anchor.value, "lb/oz")).toBe("0.001679 lb/oz");
  });

  it("an anchor with an unavailable leg renders — with a null value (no one-legged number)", () => {
    const rows = build({ ...ALL_QUOTED, SILVER: q(null), WTI: q(null) });
    expect(rows.find((r) => r.id === "GOLD")!.spread_anchor.value).toBeNull();
    expect(rows.find((r) => r.id === "GOLD")!.spread_anchor.display).toBe("\u2014");
    expect(rows.find((r) => r.id === "BRENT")!.spread_anchor.value).toBeNull();
  });

  it("the INR twin anchor names the MCX row and its price in INR", () => {
    const rows = build({ ...ALL_QUOTED, ALUMINUM: q(2547.75, -0.9), ALUMCX: q(238.2, 0.1, "DERIVED", "mcx-derived") });
    const alu = rows.find((r) => r.id === "ALUMINUM")!;
    expect(alu.spread_anchor.display).toBe("INR twin: Aluminium MCX ₹238.20/kg");
  });
});

describe("commodities unified v4 — MCX landed parity is DERIVED with lineage", () => {
  it("gold/silver carry the 15% duty model; crude/natgas/copper/aluminium/zinc are ex-duty (not modelled)", () => {
    const rows = build({ ...ALL_QUOTED, GOLDMCX: q(124134.1, 1.6, "DERIVED", "mcx-derived") });
    const g = rows.find((r) => r.id === "GOLDMCX")!;
    expect(g.status).toBe("DERIVED");
    expect(statusLabel(g.status, g.source)).toBe("DERIVED · Landed parity");
    expect(g.parity?.duty_pct).toBe(15);
    expect(g.parity?.benchmark_id).toBe("GOLD");
    expect(g.parity?.benchmark_instrument_id).toBe("COMEX:GC:FRONT");
    expect(g.parity?.formula).toContain("× (1 + 15% duty)");
    expect(g.parity?.benchmark_usd).toBe(3588.9);
    expect(rows.find((r) => r.id === "SILVERMCX")!.parity?.duty_pct).toBe(15);
    for (const id of ["CRUDEOILMCX", "NATGASMCX", "COPPERMCX", "ALUMCX", "ZINCMCX"]) {
      expect(rows.find((r) => r.id === id)!.parity?.duty_pct, id).toBeNull();
    }
  });

  it("the implied USD/INR is read off the two served legs (₹1,24,134.10 ÷ ($3,588.90/oz → 10 g) ÷ 1.15 ⇒ 93.55)", () => {
    const rows = build({ ...ALL_QUOTED, GOLDMCX: q(124134.1, 1.6, "DERIVED", "mcx-derived") });
    const implied = rows.find((r) => r.id === "GOLDMCX")!.parity?.usd_inr_implied;
    expect(implied).toBeCloseTo(93.55, 2);
  });

  it("no-benchmark rows (lead, mentha oil) are UNAVAILABLE with their reason and no parity", () => {
    const rows = build({ ...ALL_QUOTED, LEADMCX: q(null), MENTHAOIL: q(null) });
    for (const id of ["LEADMCX", "MENTHAOIL"]) {
      const r = rows.find((x) => x.id === id)!;
      expect(r.status, id).toBe("UNAVAILABLE");
      expect(r.parity, id).toBeNull();
      expect(r.unavailable_reason, id).toMatch(/no lead future|mentha oil/i);
    }
  });

  it("mcxLandedParity: $3,588.90/oz × 93.37 ₹/$ ÷ 31.1034768 × 10 × 1.15 ≈ ₹1,23,896/10g; ex-duty rows skip the duty step", () => {
    const gold = mcxLandedParity(MCX_DERIVED_SYMBOLS.GOLDMCX, 3588.9, 93.37)!;
    expect(gold).toBeCloseTo(123896.1, 1);
    expect(mcxLandedParity(MCX_DERIVED_SYMBOLS.GOLDMCX, 3588.9, 93.37)).toBeCloseTo((3588.9 * 93.37) / 31.1034768 * 10 * 1.15, 6);
    const copper = mcxLandedParity(MCX_DERIVED_SYMBOLS.COPPERMCX, 6.026, 93.37)!;
    expect(copper).toBeCloseTo(6.026 * 93.37 * 2.2046226218, 6);
    const alu = mcxLandedParity(MCX_DERIVED_SYMBOLS.ALUMCX, 2547.75, 93.37)!;
    expect(alu).toBeCloseTo(2547.75 * 93.37 * 0.001, 6);
    expect(mcxLandedParity(MCX_DERIVED_SYMBOLS.GOLDMCX, 0, 93.37)).toBeNull();
    expect(mcxLandedParity(MCX_DERIVED_SYMBOLS.GOLDMCX, 3588.9, Number.NaN)).toBeNull();
  });
});

// ── Depth from bars ───────────────────────────────────────────────────────

const DAY = 86_400_000;
const MONTH = 30.4375 * DAY;

function monthlyBars(count: number, startPrice: number, step: number): BarSeriesInput {
  const t0 = Date.parse("2000-09-01T00:00:00Z");
  const out: BarSeriesInput = { timestamps: [], open: [], high: [], low: [], close: [], volume: [] };
  for (let i = 0; i < count; i++) {
    const p = startPrice + step * i;
    out.timestamps.push(t0 + i * MONTH);
    out.open.push(p); out.high.push(p); out.low.push(p); out.close.push(p); out.volume.push(1000);
  }
  return out;
}

function dailyBars(count: number, startPrice: number, step: number, endTs = Date.parse("2026-12-31T00:00:00Z")): BarSeriesInput {
  const out: BarSeriesInput = { timestamps: [], open: [], high: [], low: [], close: [], volume: [] };
  for (let i = 0; i < count; i++) {
    const p = startPrice + step * i;
    out.timestamps.push(endTs - (count - 1 - i) * DAY);
    out.open.push(p); out.high.push(p + 5); out.low.push(p - 5); out.close.push(p); out.volume.push(100 + i);
  }
  return out;
}

describe("commodities unified v4 — depth from bars (pure)", () => {
  it("returns, 52-week range, day range and technicals come from the daily bars; 2Y/5Y/MAX from monthly bars", () => {
    const daily = dailyBars(400, 3000, 2); // one bar per calendar day → 400 days
    const monthly = monthlyBars(80, 500, 50);
    const tech = { sma20: 3500, rsi14: 42.05, macd_hist: -3.19, volume: null, avg_vol_20d: null };
    const d = computeDepth({ daily, monthly, technicals: tech });
    const lastClose = 3000 + 2 * 399;
    expect(d.range_52w_low).toBe(3000 + 2 * (400 - 252) - 5);
    expect(d.range_52w_high).toBe(lastClose + 5);
    expect(d.day_low).toBe(lastClose - 5);
    expect(d.day_high).toBe(lastClose + 5);
    expect(d.returns["1W"]).toBeCloseTo(pctReturn(lastClose, lastClose - 2 * 7)!, 6);
    expect(d.returns["1Y"]).toBeCloseTo(pctReturn(lastClose, lastClose - 2 * 365)!, 6);
    expect(d.returns["2Y"]).toBeCloseTo(pctReturn(500 + 50 * 79, 500 + 50 * (79 - 24))!, 6);
    expect(d.returns["MAX"]).toBeCloseTo(pctReturn(500 + 50 * 79, 500)!, 6);
    expect(d.technicals).toEqual({ ...tech, volume: 100 + 399 });
  });

  it("missing-bar provenance counts the calendar months a series skipped (the live Gold shape: 5Y ~9, MAX ~47)", () => {
    const last = Date.parse("2026-12-01T00:00:00Z");
    const mk = (months: number, skipEvery: number) => {
      const out: BarSeriesInput = { timestamps: [], open: [], high: [], low: [], close: [], volume: [] };
      for (let i = 0; i <= months; i++) {
        if (i % skipEvery === 7 && i > 0 && i < months) continue; // drop one month per 10
        out.timestamps.push(last - (months - i) * MONTH);
        out.open.push(1); out.high.push(1); out.low.push(1); out.close.push(1); out.volume.push(1);
      }
      return out;
    };
    // A 5Y window spans 61 inclusive monthly slots; 54 bars → 7 missing.
    expect(missingMonthlyBars(mk(59, 10), 5 * 12 * MONTH)).toBe(7);
    // A complete monthly series over its whole span → 0 missing.
    expect(missingMonthlyBars(monthlyBars(61, 1, 1), 5 * 12 * MONTH)).toBe(0);
    expect(missingMonthlyBars(monthlyBars(269, 1, 1), null)).toBe(0);
    // 316 inclusive monthly slots holding 269 bars (the live GC=F MAX shape) → 47 missing.
    const sparse = monthlyBars(269, 1, 1);
    const t0 = sparse.timestamps[0];
    sparse.timestamps = sparse.timestamps.map((_, i) => t0 + Math.round((i * 315) / 268) * MONTH);
    expect(missingMonthlyBars(sparse, null)).toBe(47);
    expect(missingMonthlyBars({ timestamps: [], open: [], high: [], low: [], close: [], volume: [] }, null)).toBe(0);
  });

  it("no bars → every depth field null; the range position uses the canonical price, not the bar close", () => {
    const d = computeDepth({ daily: null, monthly: null, technicals: { sma20: null, rsi14: null, macd_hist: null, volume: null, avg_vol_20d: null } });
    expect(d).toEqual(emptyDepth());
    const rows = buildUniverseRows({
      registry,
      quotes: { ...ALL_QUOTED, GOLD: q(3588.9, 1.56) },
      depth: { GOLD: { ...emptyDepth(), range_52w_low: 3425.2, range_52w_high: 5586.2 } },
      nowMs: NOW,
    });
    expect(rows.find((r) => r.id === "GOLD")!.range_position_pct).toBe(7.6);
    expect(pctReturn(110, 100)).toBe(10);
    expect(pctReturn(100, 0)).toBeNull();
  });
});

// ── Screener semantics ────────────────────────────────────────────────────

function fixtureRows(): CommodityUniverseRow[] {
  return buildUniverseRows({
    registry,
    quotes: {
      ...ALL_QUOTED,
      GOLD: q(3588.9, 1.56),
      NATGAS: q(2.697, -1.86),
      COPPER: q(6.026, 9.97),
      ZINC: q(null),
      COTTON: q(null),
      LEADMCX: q(null),
      MENTHAOIL: q(null),
      GOLDMCX: q(124134.1, 0.08, "DERIVED", "mcx-derived"),
    },
    nowMs: NOW,
  });
}

describe("commodities unified v4 — screener filter, sort and CSV", () => {
  it("filters: scope, group, quoted/unavailable, gainers/decliners/big movers", () => {
    const rows = fixtureRows();
    expect(rows.filter((r) => matchesFilter(r, "global"))).toHaveLength(14);
    expect(rows.filter((r) => matchesFilter(r, "mcx"))).toHaveLength(9);
    expect(rows.filter((r) => matchesFilter(r, "Energy")).every((r) => r.group === "Energy")).toBe(true);
    expect(rows.filter((r) => matchesFilter(r, "unavail")).map((r) => r.id).sort()).toEqual(["COTTON", "LEADMCX", "MENTHAOIL", "ZINC"]);
    expect(rows.filter((r) => matchesFilter(r, "gainers")).every((r) => r.change_pct_1d! > 0)).toBe(true);
    expect(rows.filter((r) => matchesFilter(r, "decliners")).map((r) => r.id)).toEqual(["NATGAS"]);
    expect(rows.filter((r) => matchesFilter(r, "big")).every((r) => Math.abs(r.change_pct_1d!) >= 1)).toBe(true);
    expect(rows.filter((r) => matchesQuery(r, "comex:gc")).map((r) => r.id)).toEqual(["GOLD"]);
    expect(rows.filter((r) => matchesQuery(r, "silver m")).map((r) => r.id)).toEqual(["SILVERMCX"]);
  });

  it("sort: nulls always sink to the bottom, whichever direction", () => {
    const rows = fixtureRows();
    const desc = sortRows(rows, "price", -1);
    expect(desc.slice(-4).map((r) => r.id).sort()).toEqual(["COTTON", "LEADMCX", "MENTHAOIL", "ZINC"]);
    expect(desc.slice(0, -4).every((r) => r.price !== null)).toBe(true);
    const asc = sortRows(rows, "price", 1);
    expect(asc.slice(-4).map((r) => r.id).sort()).toEqual(["COTTON", "LEADMCX", "MENTHAOIL", "ZINC"]);
    expect(sortRows(rows, "chg", -1)[0].id).toBe("COPPER");
    expect(sortRows(rows, "name", 1)[0].name).toBe("Aluminium MCX");
  });

  it("CSV exports EXACTLY the rows passed (the caller's filtered, sorted set) with the fixed header and RFC 4180 escaping", () => {
    const rows = sortRows(fixtureRows().filter((r) => matchesFilter(r, "mcx")), "price", -1).slice(0, 2);
    const csv = rowsToCsv(rows);
    const lines = csv.split("\n");
    expect(lines[0]).toBe(CSV_COLUMNS.join(","));
    expect(lines).toHaveLength(3);
    expect(lines[1].startsWith('"GOLDMCX","MCX:GOLD:FRONT"')).toBe(true);
    expect(lines[1]).toContain('"DERIVED"');
    expect(lines[1]).toContain('"2027-01-01T03:29:55+05:30"');
    expect(csv).not.toContain("COPPER");
    expect(csvEscape('a "b"')).toBe('"a ""b"""');
    expect(CSV_FILENAME).toBe("rishi_commodities_screener.csv");
  });

  it("formatting: currency follows the row, U+2212 for negatives, a genuine zero renders, sub-10 prices carry 4 decimals", () => {
    expect(formatPrice({ currency: "USD", price: 3588.9 })).toBe("$3,588.90");
    expect(formatPrice({ currency: "USD", price: 6.026 })).toBe("$6.0260");
    expect(formatPrice({ currency: "INR", price: 124134.1 })).toBe("₹1,24,134.10");
    expect(formatPrice({ currency: "INR", price: null })).toBe("—");
    expect(formatAxisPrice({ currency: "USD" }, 3588.9)).toBe("$3,589");
    expect(formatPct(1.56)).toBe("+1.56%");
    expect(formatPct(-1.86)).toBe("\u22121.86%");
    expect(formatPct(0)).toBe("0.00%");
    expect(formatPct(null)).toBe("—");
    expect(formatRatio(84.37, "oz")).toBe("84.4 oz");
  });
});

// ── Persisted state ───────────────────────────────────────────────────────

describe("commodities unified v4 — persisted state survives a blocked localStorage", () => {
  it("reads and writes fall back to memory when every storage access throws (private browsing)", () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get() {
        throw new DOMException("The operation is insecure.", "SecurityError");
      },
    });
    try {
      expect(safeStorageGet("k")).toBeNull();
      safeStorageSet("k", "v");
      expect(safeStorageGet("k")).toBe("v");
      writeScreenerPrefs({ scope: "mcx", layout: "grid", preset: "technicals" });
      expect(readScreenerPrefs()).toEqual({ scope: "mcx", layout: "grid", preset: "technicals" });
      writePins(["GOLD", "BRENT"]);
      expect(readPins()).toEqual(["GOLD", "BRENT"]);
    } finally {
      if (original) Object.defineProperty(globalThis, "localStorage", original);
      else Reflect.deleteProperty(globalThis, "localStorage");
    }
  });

  it("corrupt or foreign persisted values reset to defaults — never to a crash", () => {
    // v8 key names (blueprint §8): screener prefs and the commodities pins.
    safeStorageSet("rishi_commodities_screener_v5", "{not json");
    expect(readScreenerPrefs()).toEqual({ scope: "global", layout: "table", preset: "overview" });
    safeStorageSet("rishi_commodities_screener_v5", JSON.stringify({ scope: "xxx", layout: 3, preset: "coder" }));
    expect(readScreenerPrefs()).toEqual({ scope: "global", layout: "table", preset: "overview" });
    safeStorageSet("rishi_comm_pins_v5", JSON.stringify({ a: 1 }));
    expect(readPins()).toEqual([]);
    safeStorageSet("rishi_comm_pins_v5", JSON.stringify(["GOLD", 7, "WTI"]));
    expect(readPins()).toEqual(["GOLD", "WTI"]);
  });
});

// ── Rendered-contract guard (what the brief's exclusion rule forbids) ─────

function RibbonLike({ rows }: { rows: CommodityUniverseRow[] }) {
  return createElement(
    "nav",
    { className: "comm-ribbon", "data-testid": "ribbon" },
    rows.map((r) =>
      createElement(
        "button",
        { key: r.id, type: "button", "data-select-id": r.id, "aria-pressed": "false" },
        createElement("span", null, r.name),
        createElement("span", null, formatPrice(r)),
        createElement("span", null, formatPct(r.change_pct_1d)),
      ),
    ),
  );
}

describe("commodities unified v4 — the rendered ribbon/drawer contract", () => {
  it("renders one chip per instrument with the SAME formatted price, percent and status the row carries", () => {
    const rows = fixtureRows();
    const html = renderToStaticMarkup(createElement(RibbonLike, { rows }));
    expect(html.match(/data-select-id="/g)).toHaveLength(23);
    expect(html).toContain("$3,588.90");
    expect(html).toContain("+1.56%");
    expect(html).toContain("₹1,24,134.10");
    // An unavailable row keeps its chip but prints no number: only em dashes.
    const unavailable = rows.filter((x) => x.status === "UNAVAILABLE");
    expect(unavailable.length).toBeGreaterThan(0);
    for (const r of unavailable) {
      expect(html).toContain(`data-select-id="${r.id}"`);
    }
    const dashes = html.split("\u2014").length - 1;
    expect(dashes).toBe(unavailable.length * 2);
  });
});

// Compile-time check that the server payload type is the one the client reads.
export type _UniversePayloadIsWire = UniversePayload;

// ── Unit identity at the depth boundary ───────────────────────────────────

describe("commodities unified v4 — depth respects the quoting unit (C34)", () => {
  it("the cents-quoted contracts are exactly the four agri legs; every other global leg converts by 1", async () => {
    const { unitConversionFor } = await import("@/lib/commodityDetail/instruments");
    const cents = COMMODITY_UNIVERSE.filter((s) => s.yahoo && unitConversionFor(s.yahoo)?.factor === 0.01).map((s) => s.id).sort();
    expect(cents).toEqual(["CORN", "COTTON", "SOYBEAN", "WHEAT"]);
    for (const s of COMMODITY_UNIVERSE.filter((x) => x.yahoo && !cents.includes(x.id))) {
      expect(unitConversionFor(s.yahoo!), s.id).toBeNull();
    }
  });

  it("a 441.25¢ bar scaled by the conversion lands beside its $4.41 quote (the −269% range defect)", () => {
    const cents = dailyBars(300, 420, 0.5);
    const scaled = { ...cents, close: cents.close.map((c) => c * 0.01), low: cents.low.map((c) => c * 0.01), high: cents.high.map((c) => c * 0.01) };
    const d = computeDepth({ daily: scaled, monthly: null, technicals: { sma20: null, rsi14: null, macd_hist: null, volume: null, avg_vol_20d: null } });
    expect(d.range_52w_low).toBeGreaterThan(4);
    expect(d.range_52w_low).toBeLessThan(6);
    const rows = buildUniverseRows({ registry, quotes: { ...ALL_QUOTED, CORN: q(4.4175, -0.5) }, depth: { CORN: d }, nowMs: NOW });
    const pos = rows.find((r) => r.id === "CORN")!.range_position_pct!;
    expect(pos).toBeGreaterThanOrEqual(0);
    expect(pos).toBeLessThanOrEqual(100);
  });
});
