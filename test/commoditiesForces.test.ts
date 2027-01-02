/**
 * Commodities unified v4 — the Evidence-Grounded Balance-of-Forces map.
 *
 * The live defect this pins: the Knowledge Graph tab rendered an empty
 * canvas; the prototype's replacement drew static 68% bars and Gold-only
 * prose. The map must derive EVERY line from a verified field of the
 * canonical row and cite it, render an honest empty column when no field
 * supports a line, and never mention a commodity the row is not.
 */
import { describe, expect, it } from "vitest";
import { deriveForces, forceShares } from "@/lib/commodities/forces";
import { buildUniverseRows, emptyDepth, type CommodityUniverseRow } from "@/lib/commodities/universeCore";
import { COMMODITIES } from "@/data/markets";

const registry = Object.fromEntries(COMMODITIES.map((c) => [c.symbol, { name: c.name, emoji: c.emoji, category: c.category }]));
const NOW = Date.parse("2027-01-02T07:52:00Z");

function row(id: string, over: Partial<CommodityUniverseRow> = {}): CommodityUniverseRow {
  const rows = buildUniverseRows({
    registry,
    quotes: Object.fromEntries(
      ["GOLD", "SILVER", "BRENT", "WTI", "COPPER", "GOLDMCX"].map((s) => [
        s,
        { price: 100, changePercent24h: 1, lastUpdated: "2026-12-31T21:59:55.000Z", status: s === "GOLDMCX" ? "DERIVED" : "LIVE", source: s === "GOLDMCX" ? "mcx-derived" : "yahoo" },
      ]),
    ),
    depth: {
      [id]: {
        ...emptyDepth(),
        range_52w_low: 90,
        range_52w_high: 200,
        returns: { "1W": null, "1M": null, "3M": null, "6M": null, "1Y": -20.09, "2Y": 32.48, "5Y": 89.23, MAX: 1214.58 },
        technicals: { sma20: 110, rsi14: 42.05, macd_hist: -3.19, volume: 105471, avg_vol_20d: 121730 },
      },
    },
    nowMs: NOW,
  });
  const base = rows.find((r) => r.id === id)!;
  return { ...base, ...over };
}

describe("commodities unified v4 — balance of forces is evidence-grounded", () => {
  it("each line cites the verified field it derives from; signs route to the right column", () => {
    const gold = row("GOLD");
    const map = deriveForces(gold, new Map([["GOLD", gold]]));
    const fields = (xs: { field: string }[]) => xs.map((x) => x.field);
    expect(fields(map.bullish)).toEqual(expect.arrayContaining(["change_pct_1d", "returns.2Y", "returns.5Y", "returns.MAX"]));
    // RSI 42.05 sits below the midline → the bearish column (a verified read, not a judgement call)
    expect(fields(map.bearish)).toEqual(expect.arrayContaining(["technicals.sma20", "technicals.rsi14", "technicals.macd_hist", "returns.1Y", "range_position_pct"]));
    // price 100 above SMA 110 → below → bearish (the fixture's depth is bearish on SMA)
    expect(map.bearish.some((f) => f.field === "technicals.sma20" && f.text.includes("below"))).toBe(true);
    expect(map.bearish.find((f) => f.field === "range_position_pct")!.text).toContain("9.1%");
    for (const item of [...map.bullish, ...map.bearish, ...map.india]) expect(item.text.length).toBeGreaterThan(8);
  });

  it("the Macro-India column is populated only for instruments with an India module", () => {
    const gold = row("GOLD");
    const goldMcx = row("GOLDMCX");
    const brent = row("BRENT");
    const copper = row("COPPER");
    const byId = new Map([["GOLD", gold], ["GOLDMCX", goldMcx], ["BRENT", brent], ["COPPER", copper]]);
    expect(deriveForces(gold, byId).india.some((f) => f.text.includes("15%"))).toBe(true);
    expect(deriveForces(goldMcx, byId).india.some((f) => f.field === "parity (landed)")).toBe(true);
    expect(deriveForces(brent, byId).india.some((f) => f.text.includes("import bill"))).toBe(true);
    expect(deriveForces(copper, byId).india.some((f) => f.field === "spread_anchor (MCX twin)")).toBe(true);
    const wheat = row("WHEAT");
    expect(deriveForces(wheat, new Map([["WHEAT", wheat]])).india).toHaveLength(1);
  });

  it("an unavailable row yields no priced line in any column — nothing is inferred from a missing field", () => {
    const rows = buildUniverseRows({ registry, quotes: { ZINC: { price: null, status: "UNAVAILABLE" } }, nowMs: NOW });
    const zinc = rows.find((r) => r.id === "ZINC")!;
    const map = deriveForces(zinc, new Map([["ZINC", zinc]]));
    expect(map.bullish).toHaveLength(0);
    expect(map.bearish).toHaveLength(0);
  });

  it("bar shares are proportional to verified counts, never a fixed width; an empty map has no bars", () => {
    const gold = row("GOLD");
    const map = deriveForces(gold, new Map([["GOLD", gold]]));
    const shares = forceShares(map);
    expect(shares.bullish + shares.bearish).toBe(100);
    expect(forceShares({ bullish: [], bearish: [], india: [] })).toEqual({ bullish: 0, bearish: 0, india: 0 });
  });
});
