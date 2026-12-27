/**
 * Audit 2026-12-27, item 3 — TWO keyed gap-fill legs, in order, on /api/prices.
 *
 * Why this file exists: the founder issued provider keys and, before this
 * change, `lib/ingest/researchFeeds.ts` had no production caller at all — a
 * configured FMP_API_KEY served nothing while the status surface still listed
 * the key as present. The wiring is now real, so its boundaries need pinning:
 *
 * 1. A leg is only called when a key exists (no key → zero extra calls). The
 *    route promises "redundancy, never authority", so an absent key must cost
 *    nothing and change nothing.
 * 2. Leg two (FMP) is offered the symbols still missing AFTER leg one, not the
 *    original list. Sending the whole list would ask a provider for symbols it
 *    cannot improve and would make leg two's failure mask leg one's success.
 * 3. Neither leg may overwrite a price that already exists.
 * 4. A leg that throws leaves the row honestly unavailable — no invented
 *    number, no invented timestamp.
 */
import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";

const fetchLivePriceMock = vi.fn();
const cachedQuoteBatchForEquitiesMock = vi.fn();
const serveQuoteMock = vi.fn();
const fetchTwelveDataQuotesMock = vi.fn();
const fetchFmpQuotesMock = vi.fn();

vi.mock("@/lib/livePrice", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/livePrice")>();
  return { ...actual, fetchLivePrice: (symbol: string) => fetchLivePriceMock(symbol) };
});

vi.mock("@/lib/quotePath", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/quotePath")>();
  return {
    ...actual,
    serveQuote: (symbol: string) => serveQuoteMock(symbol),
    cachedQuoteBatchForEquities: (symbols: string[]) => cachedQuoteBatchForEquitiesMock(symbols),
  };
});

// Keep the REAL applyKeyedGapFills / keyedQuoteFills: their refusal to
// overwrite is the property under test, not something to stub away.
vi.mock("@/lib/ingest/keyedFeeds", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ingest/keyedFeeds")>();
  return {
    ...actual,
    fetchTwelveDataQuotes: (...args: unknown[]) => fetchTwelveDataQuotesMock(...args),
    fetchFmpQuotes: (...args: unknown[]) => fetchFmpQuotesMock(...args),
  };
});

vi.mock("@/lib/rateLimit", () => ({
  checkRateLimit: vi.fn(async () => ({ allowed: true })),
}));

import { POST as batchPOST } from "@/app/api/prices/batch/route";

function batchReq(symbols: string[]): never {
  return { headers: { get: () => null }, json: async () => ({ symbols }) } as never;
}

function cacheHit(symbol: string, price = 3123.45) {
  const market = { open: true, ttlSeconds: 60, freshness: "live-delayed", sessionDate: "2026-10-02" };
  return {
    quotes: {
      [symbol]: {
        state: "fresh",
        market,
        quote: {
          symbol, price, change: 1.2, currency: "INR", source: "yahoo-bulk",
          observedAt: "2026-10-02T04:29:00.000Z", refreshedAt: "2026-10-02T04:30:00.000Z",
          volume24h: 1_000,
        },
      },
    },
    market,
  };
}

const cacheMiss = () => ({ quotes: {}, market: { open: true, ttlSeconds: 60, freshness: "live-delayed", sessionDate: "2026-10-02" } });

function row(feedId: string, symbol: string, value: number, source: string) {
  return {
    feedId, symbol, period: "2026-12-26", value, unit: "INR", currency: "INR",
    observedAt: "2026-12-26T09:15:00.000Z", source,
    attribution: feedId === "fmp-quotes" ? "Financial Modeling Prep (research-only)" : "Twelve Data (research-only)",
  };
}

const live = (feedId: string, rows: ReturnType<typeof row>[]) => ({
  status: "LIVE" as const, feedId, fetchedAt: "2026-12-27T00:00:00.000Z", rows,
});

const savedEnv: Record<string, string | undefined> = {};
const KEYS = ["TWELVE_DATA_API_KEY", "FMP_API_KEY"];

beforeEach(() => {
  for (const k of KEYS) {
    savedEnv[k] = process.env[k];
    delete process.env[k];
  }
  fetchLivePriceMock.mockReset().mockResolvedValue({ status: "UNAVAILABLE" });
  cachedQuoteBatchForEquitiesMock.mockReset().mockResolvedValue(cacheMiss());
  serveQuoteMock.mockReset().mockResolvedValue({ status: "UNAVAILABLE" });
  fetchTwelveDataQuotesMock.mockReset();
  fetchFmpQuotesMock.mockReset();
});

afterEach(() => {
  for (const k of KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
});

describe("/api/prices — keyed gap-fill legs", () => {
  it("no key configured → neither provider is called", async () => {
    const res = await batchPOST(batchReq(["TCS"]));
    const prices = (await res.json()).prices as Record<string, Record<string, unknown>>;
    expect(fetchTwelveDataQuotesMock).not.toHaveBeenCalled();
    expect(fetchFmpQuotesMock).not.toHaveBeenCalled();
    expect(prices.TCS.status).toBe("UNAVAILABLE");
  });

  it("Twelve Data fills the hole and FMP is then NOT asked for it", async () => {
    process.env.TWELVE_DATA_API_KEY = "td-key";
    process.env.FMP_API_KEY = "fmp-key";
    fetchTwelveDataQuotesMock.mockResolvedValue(
      live("twelvedata-quotes", [row("twelvedata-quotes", "TCS", 3401.5, "twelvedata")]),
    );
    fetchFmpQuotesMock.mockResolvedValue(live("fmp-quotes", []));

    const res = await batchPOST(batchReq(["TCS"]));
    const prices = (await res.json()).prices as Record<string, Record<string, unknown>>;

    expect(prices.TCS.price).toBe(3401.5);
    expect(prices.TCS.source).toBe("twelvedata");
    // A real observation must not keep the UNAVAILABLE status it briefly had —
    // the presentation layer reads status, and "unavailable" + a price is a
    // contradiction in the other direction.
    expect(prices.TCS.status).toBe("LIVE");
    expect(prices.TCS.lastUpdated).toBe("2026-12-26T09:15:00.000Z");
    // Leg two receives only the still-missing set — here, nothing.
    const fmpSymbols = (fetchFmpQuotesMock.mock.calls[0]?.[1] as { symbols?: string[] })?.symbols ?? [];
    expect(fmpSymbols).toEqual([]);
  });

  it("FMP takes only what Twelve Data left behind, and stamps its own source", async () => {
    process.env.TWELVE_DATA_API_KEY = "td-key";
    process.env.FMP_API_KEY = "fmp-key";
    fetchTwelveDataQuotesMock.mockResolvedValue(
      live("twelvedata-quotes", [row("twelvedata-quotes", "TCS", 3401.5, "twelvedata")]),
    );
    fetchFmpQuotesMock.mockResolvedValue(
      live("fmp-quotes", [row("fmp-quotes", "INFY.NS", 1502.25, "fmp")]),
    );

    const res = await batchPOST(batchReq(["TCS", "INFY"]));
    const prices = (await res.json()).prices as Record<string, Record<string, unknown>>;

    const fmpSymbols = (fetchFmpQuotesMock.mock.calls[0]?.[1] as { symbols?: string[] })?.symbols ?? [];
    expect(fmpSymbols).toEqual(["INFY.NS"]); // never TCS — that hole is already filled
    expect(prices.INFY.price).toBe(1502.25);
    expect(prices.INFY.source).toBe("fmp");
    expect(prices.INFY.observedAt).toBe("2026-12-26T09:15:00.000Z");
    expect(prices.TCS.source).toBe("twelvedata"); // untouched by leg two
  });

  it("a symbol that already has a price is never asked about or overwritten", async () => {
    process.env.TWELVE_DATA_API_KEY = "td-key";
    process.env.FMP_API_KEY = "fmp-key";
    cachedQuoteBatchForEquitiesMock.mockResolvedValue(cacheHit("TCS", 3123.45));

    const res = await batchPOST(batchReq(["TCS"]));
    const prices = (await res.json()).prices as Record<string, Record<string, unknown>>;

    expect(fetchTwelveDataQuotesMock).not.toHaveBeenCalled();
    expect(fetchFmpQuotesMock).not.toHaveBeenCalled();
    expect(prices.TCS.price).toBe(3123.45);
    expect(prices.TCS.source).toBe("yahoo-bulk");
  });

  it("a failing leg never removes a row or invents a number", async () => {
    process.env.TWELVE_DATA_API_KEY = "td-key";
    process.env.FMP_API_KEY = "fmp-key";
    fetchTwelveDataQuotesMock.mockRejectedValue(new Error("socket hang up"));
    fetchFmpQuotesMock.mockRejectedValue(new Error("timeout"));

    const res = await batchPOST(batchReq(["TCS"]));
    const prices = (await res.json()).prices as Record<string, Record<string, unknown>>;
    expect(prices.TCS.status).toBe("UNAVAILABLE");
    expect(prices.TCS).not.toHaveProperty("price");
    expect(prices.TCS.lastUpdated).toBeNull();
  });

  it("a keyed provider answering UNAVAILABLE leaves the row UNAVAILABLE", async () => {
    process.env.FMP_API_KEY = "fmp-key";
    fetchFmpQuotesMock.mockResolvedValue({ status: "UNAVAILABLE", feedId: "fmp-quotes", fetchedAt: "2026-12-27T00:00:00.000Z", reason: "provider HTTP 402", rows: [] });
    const res = await batchPOST(batchReq(["TCS"]));
    const prices = (await res.json()).prices as Record<string, Record<string, unknown>>;
    expect(prices.TCS.status).toBe("UNAVAILABLE");
    expect(prices.TCS).not.toHaveProperty("price");
  });
});
