/**
 * PULSE V7 DESK CHROME — the signal index behind the slide-over inspector
 * (token: pulse-v7-desk-chrome).
 *
 * One lookup by display key over the SAME snapshots the tabs render (the
 * pulse quote snapshot, the NSE sector-index payload, the block-deal
 * payload). The contract: unknown keys open nothing (fail closed), a
 * missing observation renders "—" and propagates (never 0), the
 * close-in-range read withholds on a degenerate or missing range, and the
 * compare spread is Δ = a − b, null when either change is null.
 */
import { describe, expect, it } from "vitest";
import {
  buildSignalIndex,
  closeInRangePos,
  compareOptionsOf,
  formatPp,
  relativeSpreadPp,
  signalCompare,
} from "@/lib/pulse/desk/signalIndex";
import { FRESHNESS_STATES } from "@/lib/pulse/evidenceStates";
import {
  EMPTY_SNAPSHOT,
  FIXTURE_BREADTH,
  FIXTURE_BLOCKS,
  FIXTURE_PRICES,
} from "./pulseV7DeskChrome.fixture";

const index = buildSignalIndex({
  prices: FIXTURE_PRICES,
  breadth: FIXTURE_BREADTH,
  breadthStatus: "CACHED",
  blocks: FIXTURE_BLOCKS,
});

describe("v7 desk chrome — the signal index resolves the tabs' display keys", () => {
  it("resolves the display symbols the tabs already use (case-insensitive, trimmed)", () => {
    expect(index.byKey("NIFTY 50")?.id).toBe("NIFTY 50");
    expect(index.byKey("S&P 500")?.title).toBe("S&P 500");
    expect(index.byKey("USD/INR")?.title).toBe("USD/INR");
    expect(index.byKey("BTC")?.title).toBe("BTC · Bitcoin");
    expect(index.byKey("Metal")?.title).toBe("Metal");
    expect(index.byKey("ACME")?.title).toBe("ACME");
    expect(index.byKey("  metal ")?.id).toBe("Metal");
    expect(index.byKey("Hang Seng")?.id).toBe("Hang Seng");
  });

  it("wire symbols and roster labels alias onto ONE signal per instrument", () => {
    expect(index.byKey("NIFTY50")).toBe(index.byKey("NIFTY 50"));
    expect(index.byKey("Nifty 50")).toBe(index.byKey("NIFTY 50"));
    expect(index.byKey("SPX")).toBe(index.byKey("S&P 500"));
    expect(index.byKey("spx")).toBe(index.byKey("S&P 500"));
    expect(index.byKey("BANK_NIFTY")).toBe(index.byKey("BANK NIFTY"));
    expect(index.byKey("WTI crude")).toBe(index.byKey("WTI"));
    expect(index.byKey("Bitcoin")).toBe(index.byKey("BTC"));
    expect(index.byKey("Sensex")).toBe(index.byKey("SENSEX"));
  });

  it("an unknown key opens nothing (fail closed)", () => {
    expect(index.byKey("DIVISLABX")).toBeNull();
    expect(index.byKey("")).toBeNull();
    expect(index.byKey("   ")).toBeNull();
    expect(index.byKey(null)).toBeNull();
    expect(index.byKey(undefined)).toBeNull();
  });

  it("each signal names its owning desk and Global sub-view", () => {
    expect(index.byKey("S&P 500")).toMatchObject({ tab: "global", subTab: "world" });
    expect(index.byKey("BTC")).toMatchObject({ tab: "global", subTab: "crypto" });
    expect(index.byKey("USD/INR")).toMatchObject({ tab: "global", subTab: "forex" });
    expect(index.byKey("EUR/USD")).toMatchObject({ sub: "Forex · G10 Major" });
    expect(index.byKey("USD/INR")?.sub).toBe("Forex · INR Cross");
    expect(index.byKey("Metal")).toMatchObject({ tab: "sectors", subTab: null, sub: "NSE Sector Index" });
    expect(index.byKey("ACME")).toMatchObject({ tab: "deals", sub: "NSE Block Deal · Series BL" });
    expect(index.byKey("NIFTY 50")).toMatchObject({ tab: "sectors" });
    expect(index.byKey("GOLD")?.sub).toBe("Commodity");
  });
});

describe("v7 desk chrome — prints, changes and states come from the snapshot", () => {
  it("each desk keeps its own number face (parity with the tab that owns the row)", () => {
    expect(index.byKey("NIFTY 50")).toMatchObject({ price: 24100.55, changePct: 1.1, priceText: "24,100.55" });
    expect(index.byKey("S&P 500")?.priceText).toBe("6,100.25");
    expect(index.byKey("USD/INR")?.priceText).toBe("88.12");
    expect(index.byKey("EUR/USD")?.priceText).toBe("1.046");
    expect(index.byKey("BTC")?.priceText).toBe("$62,000.5");
    expect(index.byKey("GOLD")?.priceText).toBe("$2,900.50");
    expect(index.byKey("Metal")?.priceText).toBe("9,800.40");
    expect(index.byKey("ACME")?.priceText).toBe("₹1,500.25");
  });

  it("a missing change stays null — never a zero", () => {
    expect(index.byKey("Hang Seng")).toMatchObject({ price: 21000.3, changePct: null });
    expect(index.byKey("USD/JPY")?.changePct).toBeNull();
    expect(index.byKey("ACME")?.changePct).toBe(-1.2);
  });

  it("the state tag is the wire's own claim; a deal carries no state and withholds", () => {
    expect(index.byKey("EUR/USD")).toMatchObject({ stateLabel: "LIVE", stateCls: "pb-tag-live" });
    expect(index.byKey("SPX")).toMatchObject({ stateLabel: "CACHED", stateCls: "pb-tag-cached" });
    expect(index.byKey("Metal")).toMatchObject({ stateLabel: "CACHED", stateCls: "pb-tag-cached" });
    expect(index.byKey("ACME")).toMatchObject({ stateLabel: null, stateCls: null });
    // the sector rows read the breadth payload's own freshness — no payload, no claim
    const noStatus = buildSignalIndex({
      prices: FIXTURE_PRICES,
      breadth: FIXTURE_BREADTH,
      breadthStatus: null,
      blocks: FIXTURE_BLOCKS,
    });
    expect(noStatus.byKey("Metal")).toMatchObject({ stateLabel: null, stateCls: null });
  });

  it("Observed is the upstream's own stamp — a deal's provider disclosure verbatim", () => {
    expect(index.byKey("NIFTY 50")?.observedAt).toBe("2026-12-30T10:11:12Z");
    expect(index.byKey("NIFTY 50")?.observedText).toBe("30 Dec · 15:41 IST");
    expect(index.byKey("ACME")).toMatchObject({ observedAt: null, observedText: "30 Dec 2026 · 14:05 IST" });
    // a sector row has no upstream stamp on the wire — withheld, never the serve time
    expect(index.byKey("Metal")).toMatchObject({ observedAt: null, observedText: null });
  });

  it("an all-null provider row renders em dashes and stays unobservable-by-figure", () => {
    expect(index.byKey("BETA")).toMatchObject({
      price: null,
      priceText: "—",
      changePct: null,
      ohlc: null,
    });
  });
});

describe("v7 desk chrome — the Close in Range block", () => {
  it("rangePos = (last − low) ÷ (high − low), clamped, null-safe", () => {
    expect(closeInRangePos({ last: 9800.4, low: 9650.3, high: 9820.6 })).toBeCloseTo(88.14, 1);
    expect(closeInRangePos({ last: 35000.2, low: 34800, high: 35000.2 })).toBeCloseTo(100, 5);
    expect(closeInRangePos({ last: 100, low: 100, high: 100 })).toBeNull();
    expect(closeInRangePos({ last: 200, low: 150, high: null })).toBeNull();
    expect(closeInRangePos({ last: null, low: 150, high: 250 })).toBeNull();
    // outside the band clamps to the ends, never beyond
    expect(closeInRangePos({ last: 300, low: 150, high: 250 })).toBe(100);
    expect(closeInRangePos({ last: 100, low: 150, high: 250 })).toBe(0);
  });

  it("sector and index rows carry OHLC from the sector-index payload; quote-only rows do not", () => {
    const nifty = index.byKey("NIFTY 50");
    expect(nifty?.ohlc).not.toBeNull();
    expect(nifty?.ohlc?.rangePos).toBeCloseTo(83.2, 1);
    expect(nifty?.ohlc).toMatchObject({ open: 23900.1, high: 24150.9, low: 23850.75, last: 24100.55 });
    expect(index.byKey("Metal")?.ohlc?.rangePos).toBeCloseTo(88.1, 1);
    expect(index.byKey("Flat")?.ohlc?.rangePos).toBeNull();
    // a row with a missing leg has no OHLC block at all — not a partial one
    expect(index.byKey("NoRange")?.ohlc).toBeNull();
    expect(index.byKey("S&P 500")?.ohlc).toBeNull();
    expect(index.byKey("ACME")?.ohlc).toBeNull();
  });

  it("the Snapshot Context sentence is templated from the observed values", () => {
    expect(index.byKey("IT")?.context).toContain("100.0% of its day range");
    expect(index.byKey("Metal")?.context).toContain("88.1% of its Low–High range (9,650.30 – 9,820.60)");
    expect(index.byKey("Pharma")?.context).toContain("(−0.70%)");
    expect(index.byKey("Flat")?.context).toContain("withheld");
    expect(index.byKey("USD/JPY")?.context).toContain("withheld");
    expect(index.byKey("ACME")?.context).toContain("12,000 shares");
    expect(index.byKey("ACME")?.context).toContain("₹18.00 Cr");
    expect(index.byKey("BETA")?.context).toContain("—");
  });
});

describe("v7 desk chrome — the compare dock", () => {
  it("Δ Relative Spread = a − b in pp; null when either change is null", () => {
    expect(relativeSpreadPp(3.3, -0.4)).toBeCloseTo(3.7, 10);
    expect(relativeSpreadPp(-0.4, -0.4)).toBe(0);
    expect(relativeSpreadPp(-0.2, 1.1)).toBeCloseTo(-1.3, 10);
    expect(relativeSpreadPp(null, 1.1)).toBeNull();
    expect(relativeSpreadPp(1.1, null)).toBeNull();
    expect(relativeSpreadPp(null, null)).toBeNull();
    expect(formatPp(3.7)).toBe("+3.70 pp");
    expect(formatPp(-1.3)).toBe("−1.30 pp");
    expect(formatPp(0)).toBe("0.00 pp");
    expect(formatPp(null)).toBe("—");
  });

  it("the optgroups cover benchmarks, sectors, crypto, forex and deals — never the signal itself", () => {
    const groups = compareOptionsOf(index, "WTI");
    expect(groups.map((g) => g.label)).toEqual([
      "Core Benchmarks & Macro",
      "NSE Sectors",
      "Crypto",
      "Forex",
      "Block Deals",
    ]);
    for (const g of groups) {
      expect(g.options.some((o) => o.id === "WTI")).toBe(false);
    }
    expect(groups[0].options.map((o) => o.id)).toEqual(
      expect.arrayContaining(["NIFTY 50", "SENSEX", "BANK NIFTY", "S&P 500", "Dow Jones", "GOLD", "SILVER"]),
    );
    expect(groups[1].options.map((o) => o.id)).toEqual(expect.arrayContaining(["Metal", "IT", "Pharma"]));
    expect(groups[2].options.map((o) => o.id)).toEqual(expect.arrayContaining(["BTC", "ETH"]));
    expect(groups[3].options.map((o) => o.id)).toEqual(expect.arrayContaining(["USD/INR", "EUR/USD"]));
    expect(groups[4].options.map((o) => o.id)).toEqual(["ACME", "BETA"]);
    // an unknown self id excludes nothing
    expect(compareOptionsOf(index, "NOPE")[4].options).toHaveLength(2);
  });

  it("signalCompare shows both prints and the spread, with the non-simultaneous note", () => {
    const cmp = signalCompare(index, "WTI", "S&P 500");
    expect(cmp).not.toBeNull();
    expect(cmp?.a.id).toBe("WTI");
    expect(cmp?.b.id).toBe("S&P 500");
    expect(cmp?.spreadPp).toBeCloseTo(3.7, 10);
    expect(cmp?.spreadText).toBe("+3.70 pp");
    // either side unknown or the same signal → no comparison
    expect(signalCompare(index, "WTI", "NOPE")).toBeNull();
    expect(signalCompare(index, "NOPE", "WTI")).toBeNull();
    expect(signalCompare(index, "WTI", "WTI")).toBeNull();
    // a null change on either side withholds the spread
    expect(signalCompare(index, "WTI", "Hang Seng")?.spreadPp).toBeNull();
    expect(signalCompare(index, "WTI", "Hang Seng")?.spreadText).toBe("—");
  });
});

describe("v7 desk chrome — an unobserved snapshot withholds everything", () => {
  const empty = buildSignalIndex(EMPTY_SNAPSHOT);

  it("roster instruments still resolve (so a click never dead-ends) but carry no figure", () => {
    const spx = empty.byKey("S&P 500");
    expect(spx).toMatchObject({ price: null, priceText: "—", changePct: null, stateLabel: null, observedText: null, observable: false });
    expect(empty.byKey("NOPE")).toBeNull();
  });

  it("no signal is observable, so nothing enters the palette", () => {
    expect(empty.signals.filter((s) => s.observable)).toHaveLength(0);
    expect(index.signals.filter((s) => s.observable).length).toBeGreaterThan(0);
  });

  it("the six evidence states are the Evidence tab's own vocabulary", () => {
    expect(FRESHNESS_STATES.map((s) => s.state)).toEqual([
      "LIVE", "CACHED", "ANNUAL OK", "STALE", "SIMULATED", "UNAVAILABLE",
    ]);
  });
});
