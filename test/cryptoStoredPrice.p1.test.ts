/**
 * PR-1 — /api/prices crypto reads stored CoinMarketCap observations,
 * never unlicensed CoinGecko.
 *
 * The licence-safe cmc-crypto lane (key-gated, attributed
 * "CoinMarketCap") persists observations to licence_safe_observations;
 * fetchLivePrice's crypto branch now replays the latest stored row
 * (CACHED, original observedAt) or fails closed to null. Rule-16
 * contract preserved on the new path: missing pct/volume → null,
 * a genuine observed 0% stays 0, garbage values are no observation.
 * Supersedes test/coingecko-null.test.ts (parser deleted with the
 * CoinGecko transport).
 */
import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { resetProviderHealth } from "@/lib/registry/providerHealth";
import { CRYPTO_SYMBOLS } from "@/lib/registry/cryptoSymbols";
import { fetchCmcCryptoQuotes } from "@/lib/ingest/licenceSafeSources";

interface StoredRow {
  feed_id: string;
  symbol: string;
  period: string;
  value: number | string | null;
  unit: string;
  currency: string | null;
  observed_at: string | null;
  fetched_at: string;
  attributes: Record<string, unknown>;
}

let rowsBySymbol: Record<string, StoredRow[]> = {};

function storedRow(symbol: string, partial: Partial<StoredRow>): StoredRow {
  return {
    feed_id: "cmc-crypto",
    symbol,
    period: "2026-12-25T10:00:00.000Z",
    value: 98500,
    unit: "USD",
    currency: "USD",
    observed_at: "2026-12-25T10:00:00.000Z",
    // P0 2026-12-28: the store-first lane honours a freshness window —
    // the fixture ingests now (observed_at stays the historical stamp).
    fetched_at: new Date().toISOString(),
    attributes: {},
    ...partial,
  };
}

/** Chainable fake for the two tables livePrice may touch in these tests. */
function fakeDb() {
  return {
    from: (table: string) => {
      let symbolSeen = "";
      const chain: Record<string, unknown> = {
        select: () => chain,
        eq: (_col: string, val: string) => {
          symbolSeen = val;
          return chain;
        },
        order: () => chain,
        limit: async () => {
          if (table !== "licence_safe_observations") return { data: null, error: { message: "inert" } };
          return { data: rowsBySymbol[symbolSeen] ?? [], error: null };
        },
      };
      return chain;
    },
  };
}

vi.mock("@/lib/services/supabaseAdmin", () => ({
  getAdminSupabase: () => fakeDb(),
}));

import { fetchLivePrice } from "@/lib/livePrice";

const REAL_FETCH = globalThis.fetch;
let fetchUrls: string[] = [];

beforeEach(() => {
  resetProviderHealth();
  rowsBySymbol = {};
  fetchUrls = [];
  (globalThis as { fetch: unknown }).fetch = vi.fn(async (url: unknown) => {
    fetchUrls.push(String(url));
    throw new TypeError("network disabled in test");
  }) as unknown as typeof fetch;
});
afterEach(() => {
  (globalThis as { fetch: unknown }).fetch = REAL_FETCH;
  vi.restoreAllMocks();
});

describe("PR-1: stored CMC crypto read (no CoinGecko anywhere)", () => {
  it("serves the latest stored observation as CACHED with attribution + provenance", async () => {
    rowsBySymbol = {
      BTC: [storedRow("BTC", { value: 98500, attributes: { percentChange24h: 2.45, volume24h: 45_000_000_000 } })],
    };
    const r = await fetchLivePrice("BTC");
    expect(r).not.toBeNull();
    expect(r!.price).toBe(98500);
    expect(r!.source).toBe("coinmarketcap");
    expect(r!.status).toBe("CACHED");
    expect(r!.changePercent24h).toBe(2.45);
    expect(r!.volume24h).toBe(45_000_000_000);
    expect(r!.observedAt).toBe("2026-12-25T10:00:00.000Z");
    expect(fetchUrls.some((u) => u.includes("coingecko"))).toBe(false);
  });

  it("absent volume attribute → volume24h null, never 0", async () => {
    rowsBySymbol = { ETH: [storedRow("ETH", { value: 3850, attributes: { percentChange24h: 3.1 } })] };
    const r = await fetchLivePrice("ETH");
    expect(r).not.toBeNull();
    expect(r!.volume24h ?? null).toBeNull();
  });

  it("a genuine observed 0% change stays 0 on the PERCENT channel (flat day is real data)", async () => {
    rowsBySymbol = { BTC: [storedRow("BTC", { attributes: { percentChange24h: 0 } })] };
    const r = await fetchLivePrice("BTC");
    expect(r!.changePercent24h).toBe(0);
    // C36 / live QA 2026-12-27: CMC discloses a percent only. The absolute
    // channel is null — copying the percent into it printed "BTC +$0.78" on a
    // $49,279 asset. A flat day is real data on the percent channel, not on
    // the absolute one.
    expect(r!.change).toBeNull();
  });

  it("no stored row → no number without a usable licensed read-through", async () => {
    // No CMC_API_KEY in this suite's env and no upstream mock: the bounded
    // read-through cannot answer, so the result stays null (Unavailable),
    // never a fabricated price.
    delete process.env.CMC_API_KEY;
    const r = await fetchLivePrice("BTC");
    expect(r).toBeNull();
  });

  it("garbage stored values are no observation (null), not coerced zeros", async () => {
    rowsBySymbol = { BTC: [storedRow("BTC", { value: "abc" as never })] };
    expect(await fetchLivePrice("BTC")).toBeNull();
    rowsBySymbol = { BTC: [storedRow("BTC", { value: -5 })] };
    expect(await fetchLivePrice("BTC")).toBeNull();
    rowsBySymbol = { BTC: [storedRow("BTC", { value: null })] };
    expect(await fetchLivePrice("BTC")).toBeNull();
  });
});

describe("PR-1: cmc-crypto ingest covers the full served set within Basic credits", () => {
  it("default symbols = every served crypto symbol (15 × weekday runs ≪ 10k/mo)", async () => {
    let seenUrl = "";
    const f = (async (url: string) => {
      seenUrl = String(url);
      return {
        ok: true,
        status: 200,
        json: async () => ({ data: {} }),
        text: async () => "{}",
      } as unknown as Response;
    }) as unknown as typeof fetch;
    await fetchCmcCryptoQuotes(f, { apiKey: "test-key" });
    for (const sym of CRYPTO_SYMBOLS) {
      expect(seenUrl).toContain(sym);
    }
    expect(CRYPTO_SYMBOLS.length).toBe(15);
  });
});
