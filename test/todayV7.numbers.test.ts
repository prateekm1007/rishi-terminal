/**
 * today-v7-unified-intelligence — the numbers rail's pure builders.
 *
 * Every derived figure on the rail is arithmetic over OBSERVED inputs and
 * propagates a missing input as null (C36). Derived ratios are labelled
 * DERIVED and exist only when both inputs are observed. The stake column
 * and the oil scenario are labelled arithmetic, never forecasts.
 *
 * Fail-first at origin/main 4fa4bc54: lib/today/numbers.ts does not exist.
 */
import { describe, expect, it } from "vitest";
import {
  derivedRatios,
  moverMapRows,
  pageTriggers,
  scenarioPrice,
  selectedSpread,
  stakeImpact,
  unknownRows,
  type Priced,
} from "@/lib/today/numbers";

const priced = (price: number | null, at: string | null = "Tue 13 Oct, 09:29 IST"): Priced => ({ price, at });

describe("selectedSpread — the selected-stock spread in pp", () => {
  it("leader minus laggard, both observed", () => {
    expect(selectedSpread({ pct: 3.25, at: null }, { pct: -1.1, at: null })).toBe(4.35);
    expect(selectedSpread({ pct: 1.2, at: null }, { pct: 0.4, at: null })).toBeCloseTo(0.8, 10);
  });
  it("either extreme missing → null (never half a spread)", () => {
    expect(selectedSpread(null, { pct: -1.1, at: null })).toBeNull();
    expect(selectedSpread({ pct: 3.25, at: null }, { pct: null, at: null })).toBeNull();
    expect(selectedSpread({ pct: Number.NaN, at: null }, { pct: 1, at: null })).toBeNull();
  });
});

describe("moverMapRows — diverging bars, zero at centre", () => {
  it("width is proportional to the widest selected move, direction decides the side", () => {
    const rows = moverMapRows([
      { symbol: "A", pct: 4 },
      { symbol: "B", pct: 2 },
      { symbol: "C", pct: -1 },
    ]);
    expect(rows.map((r) => r.symbol)).toEqual(["A", "B", "C"]);
    expect(rows[0]!.widthPct).toBe(50);
    expect(rows[1]!.widthPct).toBe(25);
    expect(rows[2]!.widthPct).toBe(12.5);
    expect(rows[2]!.side).toBe("neg");
    expect(rows[0]!.side).toBe("pos");
  });
  it("a row with no disclosed change is dropped — never drawn as a zero-width bar", () => {
    const rows = moverMapRows([{ symbol: "A", pct: null }, { symbol: "B", pct: 3 }]);
    expect(rows.map((r) => r.symbol)).toEqual(["B"]);
  });
  it("all-zero moves give a zero width, not a division by zero", () => {
    const rows = moverMapRows([{ symbol: "A", pct: 0 }]);
    expect(rows[0]!.widthPct).toBe(0);
  });
});

describe("derivedRatios — labelled DERIVED, only when both inputs are observed", () => {
  it("gold/silver and ETH/BTC from two observed prices", () => {
    const r = derivedRatios({ gold: priced(3500), silver: priced(50), btc: priced(50000), eth: priced(1600) });
    expect(r.map((x) => x.label)).toEqual(["Gold / silver", "ETH / BTC"]);
    expect(r[0]!.value).toBe("70.0");
    expect(r[0]!.derived).toBe(true);
    expect(r[1]!.value).toBe("0.0320");
  });
  it("a missing or non-positive input withholds its ratio", () => {
    const r = derivedRatios({ gold: priced(3500), silver: priced(null), btc: priced(0), eth: priced(1600) });
    expect(r).toEqual([]);
  });
  it("no inputs → no ratios, never 0", () => {
    expect(derivedRatios({})).toEqual([]);
  });
});

describe("stakeImpact — en-IN grouping, −₹ / +₹", () => {
  it("rounds the move on the stake to whole rupees", () => {
    expect(stakeImpact(100000, 3.25)).toBe("+₹3,250");
    expect(stakeImpact(100000, -2.61)).toBe("−₹2,610");
    expect(stakeImpact(150000, 12.72)).toBe("+₹19,080");
  });
  it("null when the move is not disclosed or the stake is not positive", () => {
    expect(stakeImpact(100000, null)).toBeNull();
    expect(stakeImpact(0, 3.25)).toBeNull();
    expect(stakeImpact(-5, 3.25)).toBeNull();
    expect(stakeImpact(Number.NaN, 3.25)).toBeNull();
  });
  it("a zero move is +₹0 — an observed zero, not a missing one", () => {
    expect(stakeImpact(100000, 0)).toBe("+₹0");
  });
});

describe("scenarioPrice — arithmetic, not a forecast", () => {
  it("base × (1 + shock)", () => {
    expect(scenarioPrice(70, 5)).toBeCloseTo(73.5, 10);
    expect(scenarioPrice(70, -10)).toBeCloseTo(63, 10);
    expect(scenarioPrice(70, 15)).toBeCloseTo(80.5, 10);
  });
  it("no base print → null (the lab is withheld)", () => {
    expect(scenarioPrice(null, 5)).toBeNull();
    expect(scenarioPrice(0, 5)).toBeNull();
    expect(scenarioPrice(Number.NaN, 5)).toBeNull();
  });
  it("a shock outside the slider's range is refused", () => {
    expect(scenarioPrice(70, 16)).toBeNull();
    expect(scenarioPrice(70, -11)).toBeNull();
  });
});

describe("unknownRows — missing input → so we will not say", () => {
  it("every missing input names what the page will not claim", () => {
    const rows = unknownRows({ breadth: false, usdInr: null, yields: false, lens: false });
    expect(rows.length).toBe(4);
    for (const r of rows) {
      expect(r.missing.length).toBeGreaterThan(0);
      expect(r.wontSay.length).toBeGreaterThan(0);
    }
    expect(rows.find((r) => /rupee|USD\/INR/i.test(r.missing))!.wontSay).toMatch(/rupee/i);
  });
  it("an observed input removes its row", () => {
    const rows = unknownRows({ breadth: true, usdInr: { pct: -0.09, at: null }, yields: true, lens: true });
    expect(rows).toEqual([]);
  });
});

describe("pageTriggers — 'what would change this page', derived from the snapshot's own levels", () => {
  it("each observed input yields one observable trigger quoting its own level", () => {
    const t = pageTriggers({
      benchmark: { pct: -0.42, at: null },
      benchmarkLabel: "NIFTY 50",
      spread: 4.35,
      cross: { label: "WTI Crude", pct: 4.02 },
      ratio: { label: "Gold / silver", value: "70.0" },
    });
    expect(t.length).toBe(4);
    expect(t[0]).toContain("NIFTY 50");
    expect(t[0]).toMatch(/0\.5/);
    expect(t[1]).toContain("4.35 pp");
    expect(t[2]).toContain("WTI Crude");
    expect(t[3]).toContain("Gold / silver");
    expect(t[3]).toContain("70.0");
  });
  it("nothing observed → no triggers (never an invented level)", () => {
    expect(pageTriggers({ benchmark: null, spread: null, cross: null, ratio: null })).toEqual([]);
  });
});
