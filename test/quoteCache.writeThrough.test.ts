// test/quoteCache.writeThrough.test.ts — the shared-cache write-through
// (founder order 2026-12-29, extracted from the arena lane's #637 into its
// own PR: one lane, one concern).
//
// THE DEFECT: /api/prices serves non-equity classes (crypto, indices,
// commodities) through fetchLivePrice WITHOUT the cache write that
// serveQuote performs — the SSR snapshot peeked an older cached row while
// the client's fresh read-through never landed, so the same symbol rendered
// two prices on one page (live audit 2026-12-29: BTC $48,546 SSR vs
// $48,641 client).
//
// THE CONTRACT (writeObservationQuote, fail-closed):
//   - ONLY genuine observations write — status LIVE or CACHED with a
//     positive finite price AND a disclosed observation time;
//   - STATIC/DERIVED/UNAVAILABLE/missing-observedAt/no-price NEVER enter
//     the cache (they would masquerade as market observations for a TTL
//     window);
//   - a cache-write failure NEVER throws (the route's answer is unaffected).
//
// This is the MEANINGFUL test the extraction lane adds: a real in-memory
// supabase double with `upsert` capturing the payload — the arena's
// original version logged ".upsert is not a function" and swallowed it
// (the incomplete-double root cause is fixed in its own suite).
import { describe, expect, it, vi } from "vitest";

const upserted: Array<{ table: string; rows: unknown[] }> = [];
const resetWriteThrough = vi.fn();

vi.mock("@/lib/services/supabaseAdmin", () => ({
  getAdminSupabase: () => ({
    from: (table: string) => ({
      upsert: async (rows: unknown) => {
        upserted.push({
          table,
          rows: Array.isArray(rows) ? rows : [rows],
        });
        return { error: null };
      },
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
        in: () => ({ data: [], error: null }),
      }),
      rpc: async () => ({ data: true, error: null }),
    }),
    functions: { invoke: async () => ({ data: null, error: null }) },
  }),
}));

import { writeObservationQuote } from "@/lib/quoteCache";

const LIVE_POINT = {
  price: 48641.5,
  change: 1.4,
  changePercent24h: 1.4,
  changeAbs: 674.5,
  source: "coinmarketcap",
  status: "LIVE",
  observedAt: "2026-12-29T10:15:00Z",
};

describe("writeObservationQuote — the non-equity write-through", () => {
  it("writes a genuine LIVE observation with the disclosed currency and timestamps", async () => {
    upserted.length = 0;
    await writeObservationQuote("BTC", LIVE_POINT, { currency: "USD" });
    expect(upserted.length).toBe(1);
    const row = upserted[0].rows[0] as Record<string, unknown>;
    expect(row.symbol).toBe("BTC");
    expect(row.price).toBe(48641.5);
    expect(row.currency).toBe("USD");
    expect(row.source).toBe("coinmarketcap");
    // the OBSERVATION time is carried verbatim; only refreshed_at is the write time
    expect(row.observed_at).toBe("2026-12-29T10:15:00Z");
    expect(typeof row.refreshed_at).toBe("string");
    expect(row.change_abs).toBe(674.5);
  });

  it("writes a CACHED replay the same way (a genuine observation)", async () => {
    upserted.length = 0;
    await writeObservationQuote("ETH", { ...LIVE_POINT, status: "CACHED", price: 3010.2 }, { currency: "USD" });
    expect(upserted.length).toBe(1);
  });

  it("NEVER writes a non-observation (STATIC, DERIVED, UNAVAILABLE)", async () => {
    upserted.length = 0;
    for (const status of ["STATIC", "DERIVED", "UNAVAILABLE", "DELAYED", "RESEARCH"]) {
      await writeObservationQuote("GOLDMCX", { ...LIVE_POINT, status }, { currency: "INR" });
    }
    expect(upserted.length).toBe(0);
  });

  it("NEVER writes without a disclosed observation time (C35 — never manufactured)", async () => {
    upserted.length = 0;
    await writeObservationQuote("WTI", { ...LIVE_POINT, observedAt: null });
    expect(upserted.length).toBe(0);
  });

  it("NEVER writes a non-positive or non-finite price", async () => {
    upserted.length = 0;
    await writeObservationQuote("WTI", { ...LIVE_POINT, price: 0 });
    await writeObservationQuote("WTI", { ...LIVE_POINT, price: Number.NaN });
    await writeObservationQuote("WTI", { ...LIVE_POINT, price: -5 });
    expect(upserted.length).toBe(0);
  });

  it("null point and missing status write nothing", async () => {
    upserted.length = 0;
    await writeObservationQuote("BTC", null);
    await writeObservationQuote("BTC", { ...LIVE_POINT, status: undefined });
    expect(upserted.length).toBe(0);
  });

  it("a cache-write failure NEVER throws (the route's answer survives)", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    upserted.length = 0;
    // Corrupt the double for one call: upsert throws a TypeError (the
    // original ".upsert is not a function" class of failure).
    const admin = await import("@/lib/services/supabaseAdmin");
    const original = admin.getAdminSupabase;
    (admin as unknown as { getAdminSupabase: () => unknown }).getAdminSupabase = () => ({
      from: () => { throw new TypeError("(...).from(...).upsert is not a function"); },
    });
    await expect(
      writeObservationQuote("BTC", LIVE_POINT, { currency: "USD" }),
    ).resolves.toBeUndefined();
    (admin as unknown as { getAdminSupabase: unknown }).getAdminSupabase = original;
    expect(upserted.length).toBe(0);
    expect(resetWriteThrough).toBeDefined();
    consoleError.mockRestore();
  });
});
