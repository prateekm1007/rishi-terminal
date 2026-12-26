/**
 * PR-O residual (#535, after #534): Portfolio X-Ray must not value a
 * holding at its cost basis. The component routes every price through
 * the canonical #534 helper (`summarizePositions`/`valuePosition`):
 * with no usable quote the position is unpriced, portfolio value is
 * null (Unavailable), and cost basis stays factual.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { summarizePositions, valuePosition } from "@/lib/portfolio/valuation";

const XRAY_SRC = readFileSync(
  path.resolve(__dirname, "../components/portfolio/PortfolioXRay.tsx"),
  "utf8",
);

describe("PR-O residual — X-Ray prices through the canonical helper", () => {
  it("component source carries no buy-price fallback", () => {
    expect(XRAY_SRC).not.toContain("?? h.avgPrice");
    expect(XRAY_SRC).toContain("summarizePositions");
    expect(XRAY_SRC).toContain("valuePosition");
  });

  it("10 TCS @ 2000 with no quote: unpriced, no invented value", () => {
    const v = valuePosition({ shares: 10, avgPrice: 2000, quotePrice: null });
    expect(v.currentPrice).toBeNull();
    expect(v.marketValue).toBeNull();
    expect(v.priced).toBe(false);
    expect(v.costBasis).toBe(20000);
  });

  it("mixed portfolio: total market value null, unpriced symbols named", () => {
    const t = summarizePositions([
      { symbol: "TCS", shares: 10, avgPrice: 2000, quotePrice: undefined },
      { symbol: "INFY", shares: 5, avgPrice: 1000, quotePrice: 1200 },
    ]);
    expect(t.totalMarketValue).toBeNull();
    expect(t.partial).toBe(true);
    expect(t.unpricedSymbols).toEqual(["TCS"]);
    expect(t.totalCost).toBe(25000);
  });

  it("fully priced portfolio: complete value present", () => {
    const t = summarizePositions([
      { symbol: "TCS", shares: 10, avgPrice: 2000, quotePrice: 2500 },
      { symbol: "INFY", shares: 5, avgPrice: 1000, quotePrice: 1200 },
    ]);
    expect(t.totalMarketValue).toBe(31000);
    expect(t.partial).toBe(false);
  });
});
