/**
 * Round 9 (Coder Directions 2026-10-02, directive 20) — the single-price
 * provenance wire gap, carried to PR-1's stored transport.
 *
 * Production evidence (probe on dbc4c7b): /api/prices?symbol=BTC returned
 * `observedAt: null` while /api/prices/batch transports it. The single
 * and batch APIs must expose the SAME observation/provenance contract;
 * the client must never reconstruct the timestamp.
 *
 * PR-1: crypto's transport is the licence-safe stored CoinMarketCap
 * observation — the row's ORIGINAL observed_at rides both routes
 * verbatim (status CACHED, source coinmarketcap), never the serve time
 * and never null-when-disclosed. The CoinGecko parser cases this file
 * used to pin were deleted with the CoinGecko transport; the Rule-16
 * classification contract lives in test/cryptoStoredPrice.p1.test.ts.
 */
import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { fetchLivePrice } from "@/lib/livePrice";
import { resetProviderHealth } from "@/lib/registry/providerHealth";
import { GET as singleGET } from "@/app/api/prices/route";
import { POST as batchPOST } from "@/app/api/prices/batch/route";

vi.mock("@/lib/rateLimit", () => ({ checkRateLimit: vi.fn(async () => ({ allowed: true })) }));

const CG_TIME = 1759310400;
const CG_TIME_ISO = new Date(CG_TIME * 1000).toISOString();

const ROWS: Record<string, unknown[]> = {
  BTC: [{
    feed_id: "cmc-crypto", symbol: "BTC", period: CG_TIME_ISO,
    value: 85272, unit: "USD", currency: "USD",
    observed_at: CG_TIME_ISO, fetched_at: new Date().toISOString(), // P0 2026-12-28: fresh ingest window; observed_at stays the CMC stamp
    attributes: { percentChange24h: 1.4015, volume24h: 42_468_332_261 },
  }],
  ETH: [{
    feed_id: "cmc-crypto", symbol: "ETH", period: CG_TIME_ISO,
    value: 2100.5, unit: "USD", currency: "USD",
    observed_at: CG_TIME_ISO, fetched_at: new Date().toISOString(), // P0 2026-12-28: fresh ingest window; observed_at stays the CMC stamp
    attributes: { percentChange24h: -0.32, volume24h: 12_000_000_000 },
  }],
};

vi.mock("@/lib/services/supabaseAdmin", () => ({
  getAdminSupabase: () => ({
    from: (table: string) => {
      let sym = "";
      const chain: Record<string, unknown> = {
        select: () => chain,
        eq: (_c: string, v: string) => { sym = v; return chain; },
        order: () => chain,
        limit: async () =>
          table === "licence_safe_observations"
            ? { data: ROWS[sym] ?? [], error: null }
            : { data: null, error: { message: "inert" } },
        // The 2026-12-29 write-through lane: /api/prices writes genuine
        // non-equity observations into the shared quote cache. This suite
        // routes real fetches through the route, so the double used to
        // lack `upsert` and the write-through logged (and swallowed)
        // ".upsert is not a function" on every run — the root cause was
        // the INCOMPLETE double, not the production path. The double now
        // accepts and records the write (never an error).
        upsert: async () => ({ error: null }),
      };
      return chain;
    },
  }),
}));

const REAL_FETCH = globalThis.fetch;

beforeEach(() => {
  resetProviderHealth();
});
afterEach(() => {
  (globalThis as { fetch: unknown }).fetch = REAL_FETCH;
  vi.restoreAllMocks();
});

describe("PR-1 — single and batch prices expose the SAME provenance contract", () => {
  it("fetchLivePrice(BTC) transports the stored observation time", async () => {
    const r = await fetchLivePrice("BTC");
    expect(r).not.toBeNull();
    expect(r?.source).toBe("coinmarketcap");
    expect(r?.status).toBe("CACHED");
    expect(r?.observedAt).toBe(CG_TIME_ISO);
    expect(r?.lastUpdated).toBe(CG_TIME_ISO);
  });

  it("the SINGLE route serves the observation time (was: observedAt null in production)", async () => {
    const req = {
      url: "https://terminal.test/api/prices?symbol=BTC",
      headers: { get: () => null },
    } as never;
    const res = await singleGET(req);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.source).toBe("coinmarketcap");
    expect(body.status).toBe("CACHED");
    expect(body.observedAt).toBe(CG_TIME_ISO);
    expect(body.lastUpdated).toBe(CG_TIME_ISO);
  });

  it("the BATCH route serves the same observation time — one contract, both APIs", async () => {
    const req = {
      headers: { get: () => null },
      json: async () => ({ symbols: ["ETH"] }),
    } as never;
    const res = await batchPOST(req);
    const body = await res.json();
    expect(res.status).toBe(200);
    const entry = body.prices.ETH;
    expect(entry.source).toBe("coinmarketcap");
    expect(entry.observedAt).toBe(CG_TIME_ISO);
    expect(entry.lastUpdated).toBe(CG_TIME_ISO);
  });
});
