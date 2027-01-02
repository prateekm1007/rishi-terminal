// stocks-unified-v2 — pure contract pins for lib/stocksUnified/contract.ts.
// Founder spec: "Scaling Stocks Unified v2 to All ~900 Equities" (§2, §3, §6).
// These helpers decide what the 900-stock surfaces may show; each test names
// the degradation archetype (§6) or prototype shortcut (§2) it guards.
import { describe, it, expect } from "vitest";
import {
  parseInstrumentId,
  isBareSymbol,
  clampScore1dp,
  isScatterOutlier,
  distinctPeerCount,
  peersComparable,
  syncSelfPrice,
  validateQuarterlyProfit,
  validateShareholding,
  chatGate,
  buildReplayRows,
  formatInr,
  impliedValuation,
  SU_TIMEFRAMES,
  SU_CHAT_MESSAGE,
} from "@/lib/stocksUnified/contract";
import type { QuarterlyProfitRow, SuPeer } from "@/lib/stocksUnified/contract";

describe("instrument_id gate (§3: keyed by canonical instrument_id, never ticker alone)", () => {
  it("parses the canonical EXCHANGE:SYMBOL:ISIN form", () => {
    expect(parseInstrumentId("NSE:LUPIN:INE326A01037")).toEqual({
      exchange: "NSE",
      symbol: "LUPIN",
      isin: "INE326A01037",
    });
  });

  it("parses the ISIN-less canonical form (unresolved identity rows)", () => {
    expect(parseInstrumentId("NSE:SBLCAP")).toEqual({ exchange: "NSE", symbol: "SBLCAP", isin: null });
  });

  it("refuses malformed ids (fail closed)", () => {
    for (const bad of ["", "LUPIN", "NSE:LUPIN:", "NSE::INE326A01037", "nse:lupin:ine326a01037", "NSE:LUPIN:INE326A01037:X", "NSE:LU PIN:INE326A01037", null, 42, "A:LUPIN:INE326A01037", "NSE:" + "L".repeat(21) + ":INE326A01037"]) {
      expect(parseInstrumentId(bad), String(bad)).toBeNull();
    }
  });

  it("tells a bare ticker apart from a malformed id so the API can answer 400 vs 404", () => {
    expect(isBareSymbol("LUPIN")).toBe(true);
    expect(isBareSymbol("M&M")).toBe(true);
    expect(isBareSymbol("NSE:LUPIN:INE326A01037")).toBe(false);
    expect(isBareSymbol("")).toBe(false);
  });
});

describe("rishi wisdom scores (§2: rounded to 1dp server-side, clamped to [0, 100])", () => {
  it("rounds 39.26666666666667 to 39.3", () => {
    expect(clampScore1dp(39.26666666666667)).toBe(39.3);
  });
  it("clamps above and below the closed range", () => {
    expect(clampScore1dp(118.4)).toBe(100);
    expect(clampScore1dp(-3)).toBe(0);
  });
  it("null is a real value — never coerced to 0 (rule 16)", () => {
    expect(clampScore1dp(null)).toBeNull();
    expect(clampScore1dp(Number.NaN)).toBeNull();
    expect(clampScore1dp(Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe("scatter points (§3A: one extreme stock must not flatten the plot)", () => {
  it("flags non-positive and >150x P/E as outliers", () => {
    expect(isScatterOutlier(-4)).toBe(true);
    expect(isScatterOutlier(0)).toBe(true);
    expect(isScatterOutlier(1020)).toBe(true);
    expect(isScatterOutlier(149.9)).toBe(false);
    expect(isScatterOutlier(null)).toBe(true);
  });
});

describe("peer singleton rule (§6 archetype 4: fewer than 2 peers → comparison suppressed)", () => {
  const peer = (id: string, price: number | null): SuPeer => ({ id, symbol: id.split(":")[1], name: id, price, pe: null, roe: null });
  it("counts DISTINCT canonical ids, not rows", () => {
    expect(distinctPeerCount([peer("NSE:RELIANCE:INE002A01018", 1), peer("NSE:RELIANCE:INE002A01018", 1)])).toBe(1);
    expect(peersComparable([peer("NSE:RELIANCE:INE002A01018", 1), peer("NSE:RELIANCE:INE002A01018", 1)])).toBe(false);
  });
  it("two distinct securities compare", () => {
    expect(peersComparable([peer("NSE:RELIANCE:INE002A01018", 1), peer("NSE:BPCL:INE029A01011", 2)])).toBe(true);
    expect(peersComparable([])).toBe(false);
  });
  it("binds the highlighted self row to the ONE canonical quote (§2 dual-price fix)", () => {
    const peers = [peer("NSE:LUPIN:INE326A01037", 2120.7), peer("NSE:SUNPHARMA:INE044A01036", 2130.8)];
    const out = syncSelfPrice(peers, "NSE:LUPIN:INE326A01037", 2111.2);
    expect(out[0].price).toBe(2111.2);
    expect(out[1].price).toBe(2130.8);
  });
  it("never writes a non-finite price into the self row", () => {
    const peers = [peer("NSE:LUPIN:INE326A01037", 2120.7)];
    expect(syncSelfPrice(peers, "NSE:LUPIN:INE326A01037", Number.NaN)[0].price).toBe(2120.7);
    expect(syncSelfPrice(peers, "NSE:LUPIN:INE326A01037", null)[0].price).toBe(2120.7);
  });
});

describe("quarterly profit unit safety (§2: a series that fails sanity is withheld with a note)", () => {
  const ok: QuarterlyProfitRow[] = [["Dec '24", 859], ["Mar '25", 782], ["Jun '25", 1221], ["Sep '25", 1485]];
  it("accepts four finite ₹ Cr values on the company's own scale", () => {
    expect(validateQuarterlyProfit(ok, 3200)).toEqual({ ok: true, rows: ok });
  });
  it("accepts a legitimately small company — the check is against ITS scale, not a fixed floor", () => {
    const small: QuarterlyProfitRow[] = [["Dec '24", 10], ["Mar '25", 12], ["Jun '25", 11], ["Sep '25", 13]];
    expect(validateQuarterlyProfit(small, 48).ok).toBe(true);
  });
  it("rejects a series too short to read", () => {
    expect(validateQuarterlyProfit([["Dec '24", 1]], 3200).ok).toBe(false);
  });
  it("rejects the known broken scale (11–32 against a ₹3,200 Cr annual profit) with a unit reason", () => {
    const broken: QuarterlyProfitRow[] = [["Dec '24", 11], ["Mar '25", 14], ["Jun '25", 32], ["Sep '25", 12]];
    const r = validateQuarterlyProfit(broken, 3200);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/unit/i);
  });
  it("makes NO unit verdict without a reference (cannot judge → only finiteness applies)", () => {
    const tiny: QuarterlyProfitRow[] = [["Dec '24", 11], ["Mar '25", 14], ["Jun '25", 32], ["Sep '25", 12]];
    expect(validateQuarterlyProfit(tiny, null).ok).toBe(true);
    expect(validateQuarterlyProfit(tiny, 0).ok).toBe(true);
  });
  it("rejects non-finite and absurd magnitudes rather than plotting them", () => {
    for (const v of [Number.NaN, Number.POSITIVE_INFINITY, 1e9, -1e9]) {
      const rows: QuarterlyProfitRow[] = [["Dec '24", 859], ["Mar '25", 782], ["Jun '25", 1221], ["Sep '25", v]];
      expect(validateQuarterlyProfit(rows, 3200).ok, String(v)).toBe(false);
    }
  });
});

describe("shareholding row integrity (C36: a coerced 0 is not an observation)", () => {
  const row = (p: number, fii: number, dii: number, pub: number) => ({ period: "Sep 2026", promoter: p, fii, dii, public: pub });
  it("accepts a row that sums to 100", () => {
    expect(validateShareholding([row(46.8, 23.3, 23.8, 6.1)]).ok).toBe(true);
  });
  it("keeps MEASURED zeros — promoter 0 (professionally managed) and ~0 FII are real observations", () => {
    expect(validateShareholding([row(0, 20, 25, 55)]).ok).toBe(true);
    expect(validateShareholding([row(46.8, 0, 47.1, 6.1)]).ok).toBe(true);
  });
  it("rejects a row whose parts do not sum to ~100", () => {
    expect(validateShareholding([row(46.8, 23.3, 20.0, 6.1)]).ok).toBe(false);
  });
  it("rejects a zero PUBLIC slice — the scraper's missing-cell coercion signature", () => {
    const r = validateShareholding([row(46.8, 23.3, 30.0, 0)]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/zero/i);
  });
  it("rejects empty history", () => {
    expect(validateShareholding([]).ok).toBe(false);
  });
});

describe("research chat history gate (§3F: server-side, mandatory)", () => {
  it("blocks when no timeframe has verified history", () => {
    expect(chatGate([])).toEqual({ allowed: false, status: 422, body: { error: "INSUFFICIENT_HISTORY", message: SU_CHAT_MESSAGE } });
  });
  it("allows when at least one timeframe carries bars", () => {
    expect(chatGate(["1Y"]).allowed).toBe(true);
  });
});

describe("intraday replay rows (§2: dynamic scale, zero division guarded)", () => {
  const bars = [
    { ts: 1, label: "14:45", o: 100, h: 101, l: 99, c: 100, v: 100 },
    { ts: 2, label: "14:55", o: 100, h: 103, l: 99, c: 102, v: 300 },
    { ts: 3, label: "15:05", o: 102, h: 102.5, l: 101, c: 101.5, v: 150 },
  ];
  it("derives one row per step with prev → time, vol ratio, vwap gap and window S/R", () => {
    const rows = buildReplayRows(bars);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ time: "14:55", prev: "14:45", close: 102, dPrice: 2, dPct: 2, volX: 3, sup: 99, res: 103 });
    // vwap = Σ(c·v)/Σv over bars up to and including this one = (100·100 + 102·300)/400 = 101.5
    expect(rows[0].vwapGap).toBeCloseTo(102 / 101.5 - 1, 6);
  });
  it("returns [] for fewer than two bars (no flat-series division)", () => {
    expect(buildReplayRows(bars.slice(0, 1))).toEqual([]);
    expect(buildReplayRows([])).toEqual([]);
  });
  it("never divides by a zero previous close", () => {
    const r = buildReplayRows([{ ts: 1, label: "a", o: 0, h: 0, l: 0, c: 0, v: 1 }, { ts: 2, label: "b", o: 1, h: 1, l: 1, c: 1, v: 1 }]);
    expect(r[0].dPct).toBeNull();
  });
});

describe("presentation", () => {
  it("formats INR with Indian grouping at two decimals, and null as Unavailable", () => {
    expect(formatInr(135025)).toBe("₹1,35,025.00");
    expect(formatInr(63.28)).toBe("₹63.28");
    expect(formatInr(null)).toBe("Unavailable");
  });
  it("declares the four dossier timeframes in display order", () => {
    expect(SU_TIMEFRAMES).toEqual(["1M", "3M", "1Y", "5Y"]);
  });

});

describe("explorable valuation arithmetic (§8: finite inputs or an explicit absence)", () => {
  it("compounds earnings for five years and re-rates the multiple", () => {
    const r = impliedValuation({ price: 2111.2, pe: 17.1, growthPct: 12, exitPe: 22, years: 5 });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.impliedPrice).toBeCloseTo(2111.2 * Math.pow(1.12, 5) * (22 / 17.1), 6);
      expect(r.annualizedPct).toBeCloseTo((Math.pow(Math.pow(1.12, 5) * (22 / 17.1), 1 / 5) - 1) * 100, 6);
    }
  });
  it("shows a disabled notice — never 0 or NaN — when price or P/E is unobserved", () => {
    for (const bad of [{ price: null, pe: 17.1 }, { price: 2111.2, pe: null }, { price: 0, pe: 17.1 }, { price: 2111.2, pe: Number.NaN }]) {
      const r = impliedValuation({ growthPct: 12, exitPe: 22, years: 5, ...bad });
      expect(r.ok, JSON.stringify(bad)).toBe(false);
      if (!r.ok) expect(r.reason).toMatch(/unavailable/i);
    }
  });
  it("refuses assumptions outside the computable range", () => {
    expect(impliedValuation({ price: 100, pe: 10, growthPct: -100, exitPe: 10, years: 5 }).ok).toBe(false);
    expect(impliedValuation({ price: 100, pe: 10, growthPct: 10, exitPe: 0, years: 5 }).ok).toBe(false);
    expect(impliedValuation({ price: 100, pe: 10, growthPct: 10, exitPe: 10, years: 0 }).ok).toBe(false);
  });
});
