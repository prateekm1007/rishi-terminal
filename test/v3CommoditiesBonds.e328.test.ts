/**
 * v3-commodities-bonds — cold-load /commodities cache race and /bonds
 * AVG DURATION pill containment. Fail-first pins for the live AWS defects
 * observed at 491a88cd.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  cachedSlice,
  rememberQuotes,
  resetSharedQuoteCacheForTests,
  subscribeSharedQuoteCache,
  type PriceData,
} from "@/hooks/useLivePrices";

const read = (rel: string) => readFileSync(rel, "utf8");

const gold: PriceData = {
  price: 3644.1,
  change: -0.07,
  changePercent24h: -0.07,
  volume24h: null,
  lastUpdated: "2026-12-28T01:16:53.000Z",
  status: "CACHED",
  source: "yahoo",
};

describe("shared quote cache — ticker writes notify other useLivePrices consumers", () => {
  it("rememberQuotes stores the row and notifies subscribers", () => {
    resetSharedQuoteCacheForTests();
    let ticks = 0;
    const stop = subscribeSharedQuoteCache(() => {
      ticks += 1;
    });
    rememberQuotes({ GOLD: gold });
    expect(cachedSlice(["GOLD", "BRENT"]).GOLD?.price).toBe(3644.1);
    expect(cachedSlice(["GOLD", "BRENT"]).BRENT).toBeUndefined();
    expect(ticks).toBe(1);
    stop();
    rememberQuotes({ GOLD: { ...gold, price: 3645.2 } });
    expect(ticks).toBe(1);
    resetSharedQuoteCacheForTests();
  });
});

describe("/commodities — SSR snapshot + client cache subscription", () => {
  it("layout peeks the shared quote cache and the page hydrates from it", () => {
    const layout = read("app/commodities/layout.tsx");
    const page = read("app/commodities/page.tsx");
    expect(layout).toContain("initialPriceSnapshot");
    expect(layout).toContain("CommoditiesInitialPricesProvider");
    expect(page).toContain("useLivePrices");
    expect(page).toContain("useCommoditiesInitialPrices");
    expect(page).toContain("observedPrice");
    expect(page).toContain("'GOLD'");
    expect(page).toContain("'BRENT'");
    expect(page).toContain("{ ...allPrices, ...keyPrices }");
  });

  it("useLivePrices merges shared-cache writes after mount instead of reading once", () => {
    const hook = read("hooks/useLivePrices.ts");
    expect(hook).toContain("subscribeSharedQuoteCache");
    expect(hook).toContain("rememberQuotes");
  });
});

describe("/bonds — AVG DURATION pill stays inside the KPI card", () => {
  it("KPI label row wraps, card clips overflow, AVG DURATION stays nowrap", () => {
    const src = read("app/bonds/page.tsx");
    const kpi = src.slice(src.indexOf("{stats.map"), src.indexOf("{/* Error Banner */}"));
    expect(kpi.length).toBeGreaterThan(80);
    expect(kpi).toContain("overflow: 'hidden'");
    expect(kpi).toContain("flexWrap: 'wrap'");
    expect(kpi).toContain("whiteSpace: 'nowrap'");
    expect(kpi).toContain("minWidth: 0");
    expect(src).toContain("minmax(148px, 1fr)");
  });
});
