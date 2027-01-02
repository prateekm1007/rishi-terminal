/**
 * Commodities unified v8 — sprint 3 dossier modules' pure logic (token:
 * commodities-unified-v8-dossier): the 60-Sec Brief builder, the
 * asset-driver storyboard, the contract-structure gating, the technicals
 * matrix rows and the falsification-note store.
 *
 * Expected values were hand-computed from the fixture BEFORE the
 * implementation existed (C19). The fixture numbers are test inputs, never
 * market values. Constitution rules pinned here:
 *   - the brief and the matrix READ the bundle's own values; no indicator is
 *     recomputed on the client;
 *   - a gated contract view carries the ROW's reason (never a hardcoded one);
 *   - blocked localStorage must not throw (memory fallback);
 *   - notes are plain text and never grow beyond the stated caps.
 */
import { afterEach, describe, expect, it } from "vitest";
import type { CommodityUniverseRow } from "@/lib/commodities/universeCore";
import { NULL_RETURNS, safeStorageSet } from "@/lib/commodities/universeCore";
import type { CommodityDetailBundle } from "@/lib/commodityDetail/types";
import { COMMODITY_MODES } from "@/lib/commodityDetail/constants";
import {
  buildSixtySecBrief,
  storyboardSteps,
  STORYBOARD_SEQUENCES,
  contractUnavailableReason,
  technicalsRows,
  fillTemplate,
} from "@/lib/commodities/dossierModules";
import {
  FALSIFY_STORAGE,
  MAX_NOTE_LENGTH,
  MAX_NOTES,
  readFalsificationNotes,
  writeFalsificationNotes,
  appendFalsificationNote,
  clearFalsificationNotes,
} from "@/lib/commodities/falsificationNotes";

/* ── Fixture row (every field explicit — the independent reference) ─────── */

function makeRow(over: Partial<CommodityUniverseRow> = {}): CommodityUniverseRow {
  return {
    id: "GOLD",
    instrument_id: "COMEX:GC:FRONT",
    name: "Gold",
    emoji: "",
    scope: "global",
    group: "Precious Metals",
    venue: "COMEX / Global",
    unit: "USD / troy oz",
    currency: "USD",
    price: 3588.9,
    change_pct_1d: 1.56,
    change_abs_1d: 55.1,
    status: "DELAYED",
    source: "yahoo",
    as_of_ist: "2027-01-01T03:29:55+05:30",
    as_of_label: "Fri 1 Jan, 03:29 IST",
    day_low: 3550,
    day_high: 3601.2,
    range_52w_low: 3000,
    range_52w_high: 4000,
    // (3588.9 − 3000) ÷ (4000 − 3000) × 100 = 58.89
    range_position_pct: 58.89,
    returns: { ...NULL_RETURNS, "1W": 1.1, "1M": 2.5, "6M": 4, "1Y": 12.3 },
    technicals: { sma20: 3500.12, rsi14: 61.5, macd_hist: 1.1, volume: 120_000, avg_vol_20d: 100_000 },
    spread_anchor: { label: "Gold/Silver", value: 84.4, unit: "oz", display: "84.4 oz" },
    parity: null,
    unavailable_reason: null,
    missing_bar_warning: {},
    has_full_pro_charts: true,
    yahoo: "GC=F",
    short_name: "Gold",
    derived: false,
    summary_note: "",
    has_curve_series: false,
    curve_unavailable_reason: "Futures curve unavailable — no dated contract-level observations.",
    has_spot_series: false,
    spot_unavailable_reason: "Spot unavailable — no separate spot observation.",
    last_bar_low: 3550,
    last_bar_high: 3601.2,
    last_bar_date: "2026-12-30",
    ...over,
  };
}

/* ── Fixture bundle (the builder's shape; the values the UI must READ) ──── */

function makeBundle(over: Partial<CommodityDetailBundle> = {}): CommodityDetailBundle {
  const symbol = "GOLD";
  return {
    symbol,
    instrument: {
      instrument_id: symbol, symbol, name: "Gold", category: "Precious Metals", unit: "USD / troy oz", currency: "USD",
      instrument_kind: "continuous_front_month_future", yahoo_instrument: "GC=F", requires_cents_normalisation: false,
      identifiers: { instrument_id: symbol, registry_symbol: symbol, yahoo_symbol: "GC=F", yahoo_meta_symbol: "GC=F" },
    },
    quote: {
      symbol, status: "DELAYED", value_type: "observed", observed_at: Date.parse("2026-12-30T00:00:00Z"), ltp: 3588.9, previous_close: 3533.8,
      absolute_change: 55.1, percentage_change: 1.56, unit: "USD / troy oz", currency: "USD", derivation: null, limitations: [],
    },
    price_series: {
      symbol, timeframe: "1M", timeframe_fetched: "1M", yahoo_symbol: "GC=F", yahoo_meta_symbol: "GC=F", interval: "1d", range: "1mo", cadence: "daily",
      provider_meta: null, unit_conversion: null, adjustment_basis: "unadjusted", observed_at: Date.parse("2026-12-30T00:00:00Z"), fetched_at: 0, source: "yahoo",
      status: "DELAYED", timestamps: [0, 86_400_000], open: [1, 1], high: [1, 1], low: [1, 1], close: [1, 1], volume: [1, 1],
      warm_up: 0, visible_bars: 2, bars_dropped: 0, freshness: { state: "DELAYED", expires_at: null }, limitations: [],
    },
    technicals: {
      symbol, timeframe: "1M", status: "DELAYED", observed_at: 0, bars: 60,
      parameters: { sma20: { period: 20 }, bollinger20: { period: 20, k: 2, stddev_convention: "population" }, rsi14: { period: 14, smoothing: "wilder" }, macd: { fast: 12, slow: 26, signal: 9 } },
      sma20: [], bollinger: { upper: [], middle: [], lower: [] }, rsi14: [], macd: { macd: [], signal: [], histogram: [] },
      last_valid_value: { sma20: 3500.12, rsi14: 61.5, macd: 4.2, macd_signal: null, macd_histogram: null },
      limitations: [],
    },
    volume: { symbol, status: "DELAYED", latest: 120_000, avg_20d: 100_000, cadence: "daily", limitations: [] },
    range_52w: { symbol, status: "DELAYED", low_52w: 3000, high_52w: 4000, as_of: 0, bars_used: 250, range_position_pct: 58.89, limitations: [] },
    contract_label: { symbol, label: null, status: "DELAYED", note: "", reason: null },
    unavailable: {
      spot: { symbol, status: "UNAVAILABLE", reason: "no separate spot observation" },
      futures_curve: { symbol, status: "UNAVAILABLE", reason: "no dated contract-level observations" },
      expiry: { symbol, status: "UNAVAILABLE", reason: "no dated contract-level observations" },
      roll: { symbol, status: "UNAVAILABLE", reason: "no dated contract-level observations" },
      inventory: { symbol, status: "UNAVAILABLE", reason: "no exchange stock report" },
    },
    evidence: [],
    modes: COMMODITY_MODES,
    generated_at: "2027-01-02T00:00:00.000Z",
    ...over,
  };
}

/* ── 60-Sec Brief ───────────────────────────────────────────────────────── */

describe("buildSixtySecBrief — deterministic text from the canonical row + the current bundle", () => {
  it("carries the row's price, day move, stamp and status verbatim", () => {
    const b = buildSixtySecBrief(makeRow(), makeBundle());
    expect(b.price).toBe("$3,588.90");
    expect(b.change1d).toBe("+1.56%");
    expect(b.stamp).toBe("Fri 1 Jan, 03:29 IST");
    expect(b.status).toBe("DELAYED · Yahoo Finance");
    expect(b.instrumentId).toBe("COMEX:GC:FRONT");
  });

  it("carries the 52-week position and the 1M / 1Y returns", () => {
    const b = buildSixtySecBrief(makeRow(), makeBundle());
    expect(b.rangePosition).toBe("58.89%");
    expect(b.rangeBand).toBe("$3,000 – $4,000");
    expect(b.return1m).toBe("+2.50%");
    expect(b.return1y).toBe("+12.30%");
  });

  it("reads its one technicals line from the bundle's own last valid values — nothing recomputed", () => {
    const b = buildSixtySecBrief(makeRow(), makeBundle());
    expect(b.technicals).toEqual({ sma20: 3500.12, rsi14: 61.5, macdHistogram: null, timeframe: "1M" });
    // the ROW's technicals say macd_hist 1.1 — the brief must not borrow them for the bundle line
    expect(b.technicals.macdHistogram).not.toBe(1.1);
  });

  it("lists what is unavailable: the two gated contract views, plus every bundle section that is UNAVAILABLE", () => {
    expect(buildSixtySecBrief(makeRow(), makeBundle()).unavailable).toEqual(["spot", "futures_curve"]);
    const oneDay = makeBundle({
      price_series: { ...makeBundle().price_series, status: "UNAVAILABLE", timeframe: "1D", cadence: "intraday", unavailable_reason: "1-day history unavailable" },
      technicals: { ...makeBundle().technicals, status: "UNAVAILABLE", timeframe: "1D", last_valid_value: null, unavailable_reason: "1-day history unavailable" },
      volume: { ...makeBundle().volume, status: "UNAVAILABLE", latest: null, avg_20d: null, cadence: null, unavailable_reason: "1-day history unavailable" },
    });
    expect(buildSixtySecBrief(makeRow(), oneDay).unavailable).toEqual(["spot", "futures_curve", "price_series", "technicals", "volume"]);
    // the technicals line falls to — with the bundle, never back to the row's numbers
    expect(buildSixtySecBrief(makeRow(), oneDay).technicals).toEqual({ sma20: null, rsi14: null, macdHistogram: null, timeframe: "1D" });
  });

  it("names the timeframe the bundle answered for", () => {
    expect(buildSixtySecBrief(makeRow(), makeBundle({ technicals: { ...makeBundle().technicals, timeframe: "1Y" } })).technicals.timeframe).toBe("1Y");
  });

  it("renders an UNAVAILABLE row as dashes with its reason — never a zero", () => {
    const row = makeRow({ price: null, change_pct_1d: null, status: "UNAVAILABLE", source: null, as_of_label: null, range_position_pct: null, returns: { ...NULL_RETURNS }, unavailable_reason: "No observation on the configured transport." });
    const b = buildSixtySecBrief(row, null);
    expect(b.price).toBe("—");
    expect(b.change1d).toBe("—");
    expect(b.stamp).toBeNull();
    expect(b.status).toBe("UNAVAILABLE");
    expect(b.rangePosition).toBeNull();
    expect(b.return1m).toBeNull();
    expect(b.technicals).toEqual({ sma20: null, rsi14: null, macdHistogram: null, timeframe: null });
    // the quote, the two gated contract views and the series (no bundle) — the same rule as a quoted row
    expect(b.unavailable).toEqual(["quote", "spot", "futures_curve", "price_series"]);
    expect(b.reason).toBe("No observation on the configured transport.");
  });

  it("with no bundle (an MCX-derived row has no history instrument) the technicals line is — and the series joins the unavailable list", () => {
    const b = buildSixtySecBrief(makeRow(), null);
    expect(b.technicals.sma20).toBeNull();
    expect(b.unavailable).toEqual(["spot", "futures_curve", "price_series"]);
  });

  it("is deterministic — the same inputs give the same brief", () => {
    expect(buildSixtySecBrief(makeRow(), makeBundle())).toEqual(buildSixtySecBrief(makeRow(), makeBundle()));
  });
});

/* ── Asset-driver storyboard ────────────────────────────────────────────── */

describe("storyboardSteps — four steps per group, each paired with this instrument's live numbers or —", () => {
  it("declares the brief's four sequences in order", () => {
    expect(STORYBOARD_SEQUENCES["Precious Metals"]).toEqual(["debasement", "realYields", "centralBankBuying", "indiaLandedPrice"]);
    expect(STORYBOARD_SEQUENCES.Energy).toEqual(["chokepoints", "opecSupply", "sprBuffer", "indiaCadCpi"]);
    expect(STORYBOARD_SEQUENCES["Base Metals"]).toEqual(["electrification", "oreGrades", "smeltingEnergy", "inventory"]);
    expect(STORYBOARD_SEQUENCES.Agriculture).toEqual(["acreageCycle", "weather", "storageCarry", "calorieDemand"]);
  });

  it("gives exactly four steps, numbered 1–4, keyed by the row's group", () => {
    const steps = storyboardSteps(makeRow({ group: "Energy" }));
    expect(steps).toHaveLength(4);
    expect(steps.map((s) => s.n)).toEqual([1, 2, 3, 4]);
    expect(steps.map((s) => s.narrativeKey)).toEqual(["chokepoints", "opecSupply", "sprBuffer", "indiaCadCpi"]);
    expect(steps.every((s) => s.group === "Energy")).toBe(true);
  });

  it("pairs the steps with returns, technicals, the spread anchor and the range position of THIS row", () => {
    const steps = storyboardSteps(makeRow());
    // step 1 — the long-horizon driver: 1Y and 3M returns (3M is null on this row → an explicit —)
    expect(steps[0].metrics.map((m) => [m.slot, m.value])).toEqual([["return_1y", "+12.30%"], ["return_3m", null]]);
    expect(steps[1].metrics.map((m) => [m.slot, m.value])).toEqual([["return_1m", "+2.50%"]]);
    expect(steps[2].metrics.map((m) => [m.slot, m.value])).toEqual([["rsi14", "61.50"], ["sma20", "$3,500"]]);
    expect(steps[3].metrics.map((m) => [m.slot, m.value])).toEqual([["spread_anchor", "84.4 oz"], ["range_position", "58.89%"]]);
  });

  it("renders every metric as an explicit null on an UNAVAILABLE row — never a zero or a placeholder", () => {
    const row = makeRow({ price: null, status: "UNAVAILABLE", returns: { ...NULL_RETURNS }, technicals: { sma20: null, rsi14: null, macd_hist: null, volume: null, avg_vol_20d: null }, range_position_pct: null, spread_anchor: { label: "—", value: null, unit: null, display: "—" } });
    const values = storyboardSteps(row).flatMap((s) => s.metrics.map((m) => m.value));
    expect(values).toHaveLength(7);
    expect(values.every((v) => v === null)).toBe(true);
  });

  it("never names a commodity the row is not (the spread anchor is the row's own)", () => {
    const steps = storyboardSteps(makeRow({ id: "NATGAS", instrument_id: "NYMEX:NG:FRONT", name: "Natural Gas", group: "Energy", spread_anchor: { label: "—", value: null, unit: null, display: "—" } }));
    expect(steps[3].metrics[0].value).toBeNull();
  });
});

/* ── Contract-structure gating ──────────────────────────────────────────── */

describe("contractUnavailableReason — a gated view carries the ROW's reason", () => {
  it("Spot and Futures Curve are gated on the row's flags and quote the row's own reason", () => {
    const row = makeRow();
    expect(contractUnavailableReason(row, "spot")).toBe(row.spot_unavailable_reason);
    expect(contractUnavailableReason(row, "curve")).toBe(row.curve_unavailable_reason);
  });

  it("a flag turned true lifts the gate (null reason)", () => {
    expect(contractUnavailableReason(makeRow({ has_spot_series: true, spot_unavailable_reason: "stale text" }), "spot")).toBeNull();
    expect(contractUnavailableReason(makeRow({ has_curve_series: true, curve_unavailable_reason: "stale text" }), "curve")).toBeNull();
  });

  it("Front Month is the served series; it is gated only by the row having a history instrument", () => {
    expect(contractUnavailableReason(makeRow(), "front")).toBeNull();
    expect(contractUnavailableReason(makeRow({ has_full_pro_charts: false, unavailable_reason: "no history instrument for MCX-derived rows" }), "front")).toBe("no history instrument for MCX-derived rows");
  });
});

/* ── Technicals matrix rows ─────────────────────────────────────────────── */

describe("technicalsRows — read from the bundle, — outside the warm-up", () => {
  it("returns the bundle's last valid values and the volume pair", () => {
    const rows = technicalsRows(makeBundle());
    const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
    expect(byId.sma20.value).toBe(3500.12);
    expect(byId.rsi14.value).toBe(61.5);
    expect(byId.macd.value).toBe(4.2);
    // omitted by this fixture → null (the UI prints —)
    expect(byId.macd_signal.value).toBeNull();
    expect(byId.macd_histogram.value).toBeNull();
    expect(byId.volume_vs_avg.latest).toBe(120_000);
    expect(byId.volume_vs_avg.avg).toBe(100_000);
    expect(byId.volume_vs_avg.ratio).toBeCloseTo(1.2, 10);
    expect(rows.map((r) => r.id)).toEqual(["sma20", "rsi14", "macd", "macd_signal", "macd_histogram", "volume_vs_avg"]);
  });

  it("states the warm-up each indicator needs and whether the bundle had the bars", () => {
    const rows = technicalsRows(makeBundle());
    expect(rows.find((r) => r.id === "sma20")?.warmupBars).toBe(20);
    expect(rows.find((r) => r.id === "rsi14")?.warmupBars).toBe(15);
    expect(rows.find((r) => r.id === "macd")?.warmupBars).toBe(35);
    expect(rows.find((r) => r.id === "macd_signal")?.warmupBars).toBe(35);
    expect(rows.find((r) => r.id === "macd_histogram")?.warmupBars).toBe(35);
    expect(rows.find((r) => r.id === "volume_vs_avg")?.warmupBars).toBe(20);
    expect(rows.every((r) => r.bars === 60 && r.warming === false)).toBe(true);
  });

  it("a short bundle is inside the warm-up: every value null, warming true", () => {
    const short = makeBundle({ technicals: { ...makeBundle().technicals, bars: 12, last_valid_value: null }, volume: { ...makeBundle().volume, latest: 500, avg_20d: null } });
    const rows = technicalsRows(short);
    expect(rows.every((r) => r.id !== "volume_vs_avg" ? r.value === null : r.latest === 500 && r.avg === null && r.ratio === null)).toBe(true);
    expect(rows.every((r) => r.warming)).toBe(true);
    expect(rows.every((r) => r.bars === 12)).toBe(true);
  });

  it("no bundle (null or undefined) gives all null; an UNAVAILABLE block fails closed and each row follows its OWN block", () => {
    const allNull = (rows: ReturnType<typeof technicalsRows>) => rows.every((r) => (r.id === "volume_vs_avg" ? r.latest === null && r.avg === null : r.value === null));
    expect(allNull(technicalsRows(null))).toBe(true);
    expect(allNull(technicalsRows(undefined))).toBe(true);
    const off = technicalsRows(makeBundle({ technicals: { ...makeBundle().technicals, status: "UNAVAILABLE", unavailable_reason: "1-day history unavailable" } }));
    // the indicator rows fail closed with their block's reason, even though last_valid_value still holds numbers
    expect(off.filter((r) => r.id !== "volume_vs_avg").every((r) => r.value === null && r.reason === "1-day history unavailable")).toBe(true);
    expect(off[0].reason).toBe("1-day history unavailable");
    // …while the volume row still reads its own, available block
    const volumeRow = off.find((r) => r.id === "volume_vs_avg")!;
    expect(volumeRow.latest).toBe(120_000);
    expect(volumeRow.avg).toBe(100_000);
    expect(volumeRow.reason).toBeNull();
  });

  it("an UNAVAILABLE volume block fails closed the same way", () => {
    const off = technicalsRows(makeBundle({ volume: { ...makeBundle().volume, status: "UNAVAILABLE", unavailable_reason: "no daily bars" } }));
    const volumeRow = off.find((r) => r.id === "volume_vs_avg")!;
    expect(volumeRow.latest).toBeNull();
    expect(volumeRow.avg).toBeNull();
    expect(volumeRow.ratio).toBeNull();
    expect(volumeRow.reason).toBe("no daily bars");
  });

  it("does not recompute a missing value from the series arrays — a null last value stays null", () => {
    const bundle = makeBundle({ technicals: { ...makeBundle().technicals, sma20: [1, 2, 3, 999], last_valid_value: { ...makeBundle().technicals.last_valid_value!, sma20: null } } });
    expect(technicalsRows(bundle).find((r) => r.id === "sma20")?.value).toBeNull();
  });
});

describe("fillTemplate — the repo's {placeholder} convention", () => {
  it("replaces every placeholder once and leaves unknown ones untouched", () => {
    expect(fillTemplate("Step {n} of {total}", { n: 2, total: 4 })).toBe("Step 2 of 4");
    expect(fillTemplate("{a} and {a}", { a: 1 })).toBe("1 and 1");
    expect(fillTemplate("{missing}", {})).toBe("{missing}");
  });
});

/* ── Falsification notes ────────────────────────────────────────────────── */

describe("falsification notes — rishi_comm_falsify_v1 through the safe storage helpers", () => {
  afterEach(() => clearFalsificationNotes());

  it("uses the blueprint's storage key", () => {
    expect(FALSIFY_STORAGE).toBe("rishi_comm_falsify_v1");
  });

  it("round-trips plain-text notes per instrument_id and keeps instruments apart", () => {
    writeFalsificationNotes("COMEX:GC:FRONT", ["Brent closes above $100", "USD/INR below 80"]);
    writeFalsificationNotes("ICE:BZ:FRONT", ["Gold loses its bid"]);
    expect(readFalsificationNotes()["COMEX:GC:FRONT"]).toEqual(["Brent closes above $100", "USD/INR below 80"]);
    expect(readFalsificationNotes()["ICE:BZ:FRONT"]).toEqual(["Gold loses its bid"]);
    expect(readFalsificationNotes()["MCX:ZS:FRONT"]).toBeUndefined();
  });

  it("appends trimmed text, drops blanks, and never exceeds the caps", () => {
    appendFalsificationNote("COMEX:GC:FRONT", "   real yields break above 2%   ");
    appendFalsificationNote("COMEX:GC:FRONT", "   ");
    // the blank was dropped: the list holds exactly the one real note
    expect(readFalsificationNotes()["COMEX:GC:FRONT"]).toEqual(["real yields break above 2%"]);
    for (let i = 0; i < MAX_NOTES + 5; i++) appendFalsificationNote("ICE:BZ:FRONT", `note ${i}`);
    expect(readFalsificationNotes()["ICE:BZ:FRONT"]).toHaveLength(MAX_NOTES);
    // the newest survive; the oldest fall off
    expect(readFalsificationNotes()["ICE:BZ:FRONT"]![0]).toBe("note 5");
    appendFalsificationNote("NYMEX:CL:FRONT", "x".repeat(MAX_NOTE_LENGTH + 50));
    expect(readFalsificationNotes()["NYMEX:CL:FRONT"]![0]).toHaveLength(MAX_NOTE_LENGTH);
  });

  it("an emptied instrument holds no notes (a removed last note clears it)", () => {
    appendFalsificationNote("COMEX:GC:FRONT", "one");
    writeFalsificationNotes("COMEX:GC:FRONT", []);
    // the instrument is cleared — absent from the store, which reads as an empty list
    expect(readFalsificationNotes()["COMEX:GC:FRONT"] ?? []).toEqual([]);
  });

  it("does not throw when localStorage throws SecurityError — the in-memory fallback holds the notes", () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get() {
        throw new Error("SecurityError: The operation is insecure.");
      },
    });
    try {
      expect(() => appendFalsificationNote("COMEX:GC:FRONT", "stored while blocked")).not.toThrow();
      expect(readFalsificationNotes()["COMEX:GC:FRONT"]).toEqual(["stored while blocked"]);
    } finally {
      if (original) Object.defineProperty(globalThis, "localStorage", original);
      else Reflect.deleteProperty(globalThis, "localStorage");
    }
  });

  it("ignores a malformed stored blob instead of throwing", () => {
    safeStorageSet(FALSIFY_STORAGE, "{not json");
    expect(readFalsificationNotes()).toEqual({});
  });

  it("drops non-string entries from a stored list", () => {
    safeStorageSet(FALSIFY_STORAGE, JSON.stringify({ "COMEX:GC:FRONT": ["keep", 42, null, "also keep"] }));
    expect(readFalsificationNotes()["COMEX:GC:FRONT"]).toEqual(["keep", "also keep"]);
  });
});
