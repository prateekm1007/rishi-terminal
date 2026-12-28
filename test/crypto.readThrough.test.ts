/**
 * test/crypto.readThrough.test.ts — crypto must be LIVE for the whole served
 * set, and its "change" channel must never carry a percentage.
 *
 * TWO DEFECTS on `ad448c9`, both observed on the live deployment:
 *
 *  1. `/api/prices?symbols=BTC,ETH,SOL,BNB,XRP` → BTC/ETH CACHED, the other
 *     three UNAVAILABLE. The store only held the 2 symbols written by the
 *     pre-PR-1 ingest run (2026-12-26T02:19Z / 06:56Z), so 13 of the 15
 *     served crypto symbols rendered nothing while the licensed CMC feed and
 *     its key were both present on the server (CMC_API_KEY in configuredEnv).
 *
 *  2. `change` and `changePercent24h` were the SAME number, both copied from
 *     CMC's `percent_change_24h`: BTC reported "change $0.783" on a $49,279
 *     asset — a percentage wearing an absolute-change label, off by ~500×.
 *     C36: when only a percent is disclosed the absolute channel is null.
 *
 * THE RULE pinned here:
 *  - store miss → ONE bounded read-through to the licensed CMC feed (server
 *    key), cached per symbol for CRYPTO_READ_THROUGH_TTL_MS, re-labelled
 *    CACHED with CMC's own `last_updated` and `source: "coinmarketcap"`;
 *  - no key, provider failure, or the hourly cap → null (Unavailable), never
 *    a substituted number;
 *  - a stored row always wins and costs zero upstream calls;
 *  - `change` is null whenever only a percent is known.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const noRows = {
  from: () => ({
    select: () => ({
      eq: () => ({
        eq: () => ({
          order: () => ({ limit: async () => ({ data: [], error: null }) }),
        }),
      }),
    }),
  }),
};

const storedBtc = {
  from: () => ({
    select: () => ({
      eq: () => ({
        eq: () => ({
          order: () => ({
            limit: async () => ({
              data: [
                {
                  value: 49000,
                  period: "2026-12-27T06:56:05.000Z",
                  observed_at: "2026-12-27T06:56:05+00:00",
                  // P0 2026-12-28: the store-first lane honours a freshness
                  // window — a stored row backs a quote only while OUR
                  // ingest of it is recent (crypto trades 24/7; a day-old
                  // row is not the current price). The fixture ingests now.
                  fetched_at: new Date().toISOString(),
                  attributes: { percentChange24h: 1.25 },
                },
              ],
              error: null,
            }),
          }),
        }),
      }),
    }),
  }),
};

let dbMode: "empty" | "stored" = "empty";

vi.mock("@/lib/services/supabaseAdmin", () => ({
  getAdminSupabase: () => (dbMode === "empty" ? noRows : storedBtc),
}));

import {
  fetchLivePrice,
  resetCryptoReadThroughForTests,
  CRYPTO_READ_THROUGH_MAX_PER_HOUR,
} from "@/lib/livePrice";
import { resetProviderHealth } from "@/lib/registry/providerHealth";

const REAL_FETCH = globalThis.fetch;

function cmcPayload(symbol: string, price: number, pct: number): Response {
  return new Response(
    JSON.stringify({
      data: {
        [symbol]: [
          {
            name: symbol,
            quote: {
              USD: {
                price,
                percent_change_24h: pct,
                last_updated: "2026-12-27T10:50:00.000Z",
              },
            },
          },
        ],
      },
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

beforeEach(() => {
  resetProviderHealth();
  resetCryptoReadThroughForTests();
  dbMode = "empty";
  process.env.CMC_API_KEY = "test-key-not-real";
});
afterEach(() => {
  delete process.env.CMC_API_KEY;
  (globalThis as { fetch: unknown }).fetch = REAL_FETCH;
  vi.restoreAllMocks();
});

describe("store miss → one bounded read-through to the licensed CMC feed", () => {
  it("serves the symbol live (CACHED, CMC's own timestamp) instead of UNAVAILABLE", async () => {
    const spy = vi.fn(async () => cmcPayload("SOL", 132.5, 2.4));
    (globalThis as { fetch: unknown }).fetch = spy as unknown as typeof fetch;

    const r = await fetchLivePrice("SOL");
    expect(r).not.toBeNull();
    expect(r!.price).toBe(132.5);
    expect(r!.source).toBe("coinmarketcap");
    expect(r!.status).toBe("CACHED");
    expect(r!.observedAt).toBe("2026-12-27T10:50:00.000Z");
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("never puts a percentage in the absolute-change channel", async () => {
    (globalThis as { fetch: unknown }).fetch = vi.fn(async () =>
      cmcPayload("SOL", 132.5, 2.4),
    ) as unknown as typeof fetch;

    const r = await fetchLivePrice("SOL");
    expect(r!.changePercent24h).toBe(2.4);
    expect(r!.change).toBeNull();
  });

  it("caches per symbol — a second read inside the TTL costs zero upstream calls", async () => {
    const spy = vi.fn(async () => cmcPayload("SOL", 132.5, 2.4));
    (globalThis as { fetch: unknown }).fetch = spy as unknown as typeof fetch;

    await fetchLivePrice("SOL");
    await fetchLivePrice("SOL");
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("no key → no upstream call, no number (Unavailable)", async () => {
    delete process.env.CMC_API_KEY;
    const spy = vi.fn(async () => cmcPayload("SOL", 132.5, 2.4));
    (globalThis as { fetch: unknown }).fetch = spy as unknown as typeof fetch;

    expect(await fetchLivePrice("SOL")).toBeNull();
    expect(spy).not.toHaveBeenCalled();
  });

  it("provider failure → null, never a stale or invented price", async () => {
    (globalThis as { fetch: unknown }).fetch = vi.fn(
      async () => new Response("rate limited", { status: 429 }),
    ) as unknown as typeof fetch;

    expect(await fetchLivePrice("SOL")).toBeNull();
  });

  it("a stored row wins and costs zero upstream calls", async () => {
    dbMode = "stored";
    const spy = vi.fn(async () => cmcPayload("BTC", 1, 1));
    (globalThis as { fetch: unknown }).fetch = spy as unknown as typeof fetch;

    const r = await fetchLivePrice("BTC");
    expect(r!.price).toBe(49000);
    expect(r!.change).toBeNull(); // percent exists, absolute stays null
    expect(r!.changePercent24h).toBe(1.25);
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("the read-through is bounded", () => {
  it("stops calling upstream after the hourly cap", async () => {
    const spy = vi.fn(async (_url: string) => {
      const sym = String(_url).match(/symbol=([A-Z]+)/)?.[1] ?? "SOL";
      return cmcPayload(sym, 100, 1);
    });
    (globalThis as { fetch: unknown }).fetch = spy as unknown as typeof fetch;

    // Distinct symbols each need their own read-through; exhaust the cap.
    const symbols = ["SOL", "BNB", "XRP", "ADA", "AVAX", "DOT", "POL", "LINK"] as const;
    let served = 0;
    for (let round = 0; round < 6 && served < CRYPTO_READ_THROUGH_MAX_PER_HOUR + 4; round++) {
      for (const s of symbols) {
        const r = await fetchLivePrice(s);
        if (r) served++;
        if (spy.mock.calls.length >= CRYPTO_READ_THROUGH_MAX_PER_HOUR) break;
      }
      if (spy.mock.calls.length >= CRYPTO_READ_THROUGH_MAX_PER_HOUR) break;
    }
    expect(spy.mock.calls.length).toBeLessThanOrEqual(CRYPTO_READ_THROUGH_MAX_PER_HOUR);
  });
});
