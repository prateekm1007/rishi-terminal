import { describe, expect, it } from "vitest";
import { nseChangeFromPriceInfo } from "@/lib/livePrice";
import { displayedAbsChange } from "@/lib/pricePresentation";
import {
  classifyNewsCategory,
  isSeoSpamHeadline,
  minutesAgoFromPubDate,
  normalizeHeadlineKey,
} from "@/lib/news/classify";
import { generateStockDetail } from "@/data/stockDetails";
import { STOCKS } from "@/data/stocks";
import { calcTWRRTotal, formatCurrency } from "@/components/lab/helpers";
import { readFileSync } from "node:fs";
import path from "node:path";

describe("NSE native rupee change", () => {
  it("keeps NSE's native change instead of back-calculating from pChange", () => {
    const parsed = nseChangeFromPriceInfo({ lastPrice: 2480, pChange: 1.09, change: 26.8 });
    expect(parsed.changeAbs).toBe(26.8);
    expect(parsed.changePercent24h).toBe(1.09);
    expect(displayedAbsChange(2480, 1.09, parsed.changeAbs)).toBe(26.8);
  });

  it("uses price minus previous close when Yahoo omits regularMarketChange", async () => {
    const { yahooChangeFromMeta } = await import("@/lib/livePrice");
    const r = yahooChangeFromMeta({
      regularMarketPrice: 3123.4,
      regularMarketChangePercent: 0.657,
      previousClose: 3103.0,
    });
    expect(r?.changeAbs).toBeCloseTo(20.4, 5);
  });

  it("never reconstructs the absolute move from the rounded percent (C36, P0-5)", () => {
    const parsed = nseChangeFromPriceInfo({ lastPrice: 2480, pChange: 1.09 });
    expect(parsed.changeAbs).toBeNull();
    // ltp − ltp/(1+pct/100) fabricates a previous close from a rounded
    // percent (live audit 2026-12-28: 10/10 NSE movers back-calculated).
    // The display preference returns null — the percent renders, the
    // absolute stays "—" — and passes a disclosed native move through.
    expect(displayedAbsChange(100, 10, null)).toBeNull();
    expect(displayedAbsChange(100, 10, 9.09)).toBe(9.09);
  });
});

describe("compare / lab display contracts", () => {
  it("never formats a missing market cap as 0 Cr", () => {
    const src = readFileSync(path.join(process.cwd(), "components/lab/CompareTab.tsx"), "utf8");
    expect(src).not.toMatch(/\/\s*10000000/);
    expect(src).toContain("already ₹ Cr");
  });

  it("prefixes lab currency with ₹", () => {
    expect(formatCurrency(1234)).toBe("₹1,234");
    expect(formatCurrency(null)).toBe("—");
  });

  it("marks TWRR from the same marked quotes as TOTAL P&L", () => {
    const holdings = [{ symbol: "ADANIENT", shares: 10, addedDate: "2026-12-01" }];
    const history = {
      ADANIENT: [
        { date: "2026-12-01", close: 1800 },
        { date: "2026-12-24", close: 1575 },
      ],
    };
    const twrr = calcTWRRTotal(holdings, new Date("2026-12-28T00:00:00.000Z"), history, {
      ADANIENT: 2286.8,
    });
    expect(twrr).toBeCloseTo(((2286.8 - 1800) / 1800) * 100, 5);
  });

  it("shows the marked valuation return as TWRR TOTAL for a single purchase date", () => {
    const src = readFileSync(path.join(process.cwd(), "components/lab/OverviewTab.tsx"), "utf8");
    expect(src).toContain("flowDates.size <= 1");
    expect(src).toContain("totals.totalPLPct");
  });
});

describe("TECHM peers", () => {
  it("uses the IT Services peer group", () => {
    const detail = generateStockDetail(STOCKS.TECHM);
    expect(detail.peers.map((p) => p.symbol).sort()).toEqual(["HCLTECH", "INFY", "LTIM", "TCS", "WIPRO"]);
  });
});

describe("news classification and publication time", () => {
  it("computes relative age from publishedAt, not ingest time", () => {
    const published = new Date(Date.now() - 5.5 * 3600_000).toISOString();
    expect(minutesAgoFromPubDate(published)).toBeGreaterThanOrEqual(329);
    expect(minutesAgoFromPubDate(published)).toBeLessThanOrEqual(331);
  });

  it("filters Share Price Today spam and dedupes Reuters suffixes", () => {
    expect(isSeoSpamHeadline("Reliance Share Price Today Live")).toBe(true);
    expect(normalizeHeadlineKey("Nifty ends higher - Reuters")).toBe(
      normalizeHeadlineKey("Nifty ends higher"),
    );
  });

  it("categorizes uncategorized Finnhub rows", () => {
    expect(classifyNewsCategory("RBI holds repo rate", "", "general", "GLOBAL")).toBe("Economy");
    // P1-6 (live audit 2026-12-28): a bitcoin headline in a GLOBAL feed
    // must NOT land in the Crypto category — the Crypto pill counts the
    // CRYPTO region set exactly (no keyword branch; crypto feeds own it).
    expect(classifyNewsCategory("Bitcoin ETF inflows jump", "", null, "GLOBAL")).toBe("Markets");
    expect(classifyNewsCategory("Bitcoin ETF inflows jump", "", null, "CRYPTO")).toBe("Crypto");
  });
});

describe("forex detail tabs", () => {
  it("wires useSearchParams so tab 2 can switch main content", () => {
    const src = readFileSync(path.join(process.cwd(), "components/forex/ForexDetailClient.tsx"), "utf8");
    expect(src).toContain("useSearchParams");
    expect(src).toContain("activeTab === 'fundamentals'");
    expect(src).toContain("FORWARD RATES");
  });

  it("labels a stale forex observation CACHED on the shared live-price path", async () => {
    const { fetchLivePrice } = await import("@/lib/livePrice");
    const { resetProviderHealth } = await import("@/lib/registry/providerHealth");
    resetProviderHealth();
    const staleUnix = Math.floor((Date.now() - 3 * 3600_000) / 1000);
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          chart: {
            result: [{
              meta: {
                regularMarketPrice: 92.93,
                regularMarketChangePercent: 0,
                chartPreviousClose: 92.93,
                regularMarketTime: staleUnix,
              },
            }],
          },
        }),
        { status: 200 },
      )) as typeof fetch;
    try {
      const first = await fetchLivePrice("USD/INR");
      const second = await fetchLivePrice("USD/INR");
      expect(first?.status).toBe("CACHED");
      expect(second?.status).toBe("CACHED");
      expect(first?.observedAt).toBe(second?.observedAt);
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

describe("commodities header settle", () => {
  it("withholds the coverage chip until both price hooks settle", () => {
    const src = readFileSync(path.join(process.cwd(), "app/commodities/page.tsx"), "utf8");
    expect(src).toContain("{headerSettled && (");
    expect(src).toContain("allSettled && keySettled");
    expect(src).not.toContain("headerSettled || observedCount > 0");
  });
});
