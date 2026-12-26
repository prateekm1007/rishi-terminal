/**
 * PR-O — a cost basis is not a price, and a missing change is not zero.
 *
 * Consultant finding, verbatim: adding `10 TCS` at `₹2,000` with no live quote
 * displayed `₹2,000` current price, `₹20,000` market value and **`0.00%`
 * return**. Three tabs each had their own fallback to `avgPrice`, which makes
 * the return exactly zero by construction.
 *
 * Fail-first note, stated rather than hidden: `lib/portfolio/valuation` is a new
 * module, so at the base commit every case fails at import. The base expressions
 * are reproduced verbatim in the first two tests, so the contrast is pinned
 * rather than assumed — the old rule returns a 0.00% return for a position with
 * no quote, and the shipped rule returns null.
 */
import { describe, expect, it } from "vitest";
import {
  formatChangePct,
  isUsableQuote,
  summarizePositions,
  valuePosition,
} from "@/lib/portfolio/valuation";

/** The base rule from HoldingsTab: `quote > 0 ? quote : avgPrice`. */
const baseCurrentPrice = (quote: number | null | undefined, avg: number) =>
  typeof quote === "number" && quote > 0 ? quote : avg;

describe("valuePosition — no quote means no value", () => {
  it("10 TCS @ ₹2,000 with no quote: base rule invents ₹2,000 and 0.00%, the shipped rule refuses", () => {
    const basePrice = baseCurrentPrice(null, 2000);
    const baseReturn = ((10 * basePrice - 10 * 2000) / (10 * 2000)) * 100;
    expect(basePrice).toBe(2000); // the defect
    expect(baseReturn).toBe(0); // the "0.00%" the user saw

    const v = valuePosition({ shares: 10, avgPrice: 2000, quotePrice: null });
    expect(v.currentPrice).not.toBe(2000);
    expect(v.currentPrice).toBeNull();
    expect(v.marketValue).not.toBe(20000);
    expect(v.marketValue).toBeNull();
    expect(v.unrealizedPnL).toBeNull();
    expect(v.returnPct).not.toBe(0);
    expect(v.returnPct).toBeNull();
    // the cost basis stays visible: it is known, it is just not a price
    expect(v.costBasis).toBe(20000);
    expect(v.priced).toBe(false);
  });

  it("every flavour of absent/absurd quote is rejected, not coerced", () => {
    for (const q of [null, undefined, 0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(isUsableQuote(q as number | null | undefined), `${String(q)} must not be usable`).toBe(false);
      const v = valuePosition({ shares: 10, avgPrice: 2000, quotePrice: q as number | null });
      expect(v.currentPrice).toBeNull();
      expect(v.marketValue).toBeNull();
      expect(v.returnPct).toBeNull();
    }
  });

  it("positive control: a real quote produces real values", () => {
    const v = valuePosition({ shares: 10, avgPrice: 2000, quotePrice: 2500 });
    expect(v.currentPrice).toBe(2500);
    expect(v.marketValue).toBe(25000);
    expect(v.unrealizedPnL).toBe(5000);
    expect(v.returnPct).toBe(25);
    expect(v.priced).toBe(true);
  });

  it("a genuine zero return is still zero — the fix removes the default, not the number", () => {
    const v = valuePosition({ shares: 10, avgPrice: 2000, quotePrice: 2000 });
    expect(v.returnPct).toBe(0);
    expect(v.priced).toBe(true);
  });

  it("zero cost basis cannot divide: returnPct is null, not Infinity", () => {
    const v = valuePosition({ shares: 0, avgPrice: 0, quotePrice: 100 });
    expect(v.returnPct).toBeNull();
    expect(v.marketValue).toBe(0);
  });
});

describe("summarizePositions — a partial total is not a total", () => {
  it("no prices at all: market value is Unavailable, not the cost basis", () => {
    const t = summarizePositions([
      { symbol: "TCS", shares: 10, avgPrice: 2000, quotePrice: null },
      { symbol: "INFY", shares: 5, avgPrice: 1500, quotePrice: null },
    ]);
    expect(t.totalCost).toBe(27500);
    expect(t.totalMarketValue).not.toBe(27500);
    expect(t.totalMarketValue).toBeNull();
    expect(t.totalUnrealizedPnL).toBeNull();
    expect(t.totalReturnPct).toBeNull();
    expect(t.partial).toBe(false);
    expect(t.unpricedSymbols).toEqual(["TCS", "INFY"]);
  });

  it("mixed: the priced subset is reported as partial, never as the portfolio", () => {
    const t = summarizePositions([
      { symbol: "TCS", shares: 10, avgPrice: 2000, quotePrice: 2500 },
      { symbol: "INFY", shares: 5, avgPrice: 1500, quotePrice: null },
    ]);
    expect(t.totalMarketValue).toBeNull(); // not 25000
    expect(t.partial).toBe(true);
    expect(t.pricedCount).toBe(1);
    expect(t.unpricedCount).toBe(1);
    expect(t.unpricedSymbols).toEqual(["INFY"]);
  });

  it("positive control: all priced gives a real total", () => {
    const t = summarizePositions([
      { symbol: "TCS", shares: 10, avgPrice: 2000, quotePrice: 2500 },
      { symbol: "INFY", shares: 5, avgPrice: 1500, quotePrice: 1600 },
    ]);
    expect(t.totalMarketValue).toBe(33000);
    expect(t.totalUnrealizedPnL).toBe(5500);
    expect(t.totalReturnPct).toBeCloseTo(20, 5);
    expect(t.partial).toBe(false);
  });
});

describe("formatChangePct — a missing change renders as —", () => {
  it("null/undefined/NaN render an em dash, never 0.00%", () => {
    expect(formatChangePct(null)).toBe("—");
    expect(formatChangePct(undefined)).toBe("—");
    expect(formatChangePct(Number.NaN)).toBe("—");
  });

  it("the base expression `(x ?? 0).toFixed(2)` is what produced a confident +0.00%", () => {
    const base = (v: number | null | undefined) => (v ?? 0).toFixed(2) + "%";
    expect(base(null)).toBe("0.00%"); // the defect
    expect(formatChangePct(null)).not.toBe("0.00%");
  });

  it("real changes keep their sign and precision", () => {
    expect(formatChangePct(1.234)).toBe("+1.23%");
    expect(formatChangePct(-3.5)).toBe("-3.50%");
    expect(formatChangePct(0)).toBe("0.00%"); // a measured zero is not a missing value
  });
});
