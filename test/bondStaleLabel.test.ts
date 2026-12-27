/**
 * test/bondStaleLabel.test.ts — a FRED daily close is not a live print.
 *
 * Live QA 2026-12-27: `/api/prices?symbols=US10Y` returned
 *   {status: "LIVE", price: 5.02, observedAt: "2026-12-22"}
 * i.e. a five-day-old daily close wearing the LIVE label — the exact
 * "stale data labelled LIVE" failure the product forbids. FRED's DGS*
 * series publishes the previous business day's close, so a row whose DATE is
 * not today is a CACHED replay of that close; only a row dated today is LIVE.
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

vi.mock("@/lib/services/supabaseAdmin", () => ({
  getAdminSupabase: () => noRows,
}));

import { fetchLivePrice, resetBondYieldCacheForTests } from "@/lib/livePrice";
import { resetProviderHealth } from "@/lib/registry/providerHealth";

const REAL_FETCH = globalThis.fetch;

function fredCsv(date: string, value: string): Response {
  return new Response(`DATE,DGS10\n${date},${value}\n`, {
    status: 200,
    headers: { "Content-Type": "text/csv" },
  });
}

beforeEach(() => {
  resetProviderHealth();
  // The 5-minute bond cache and the snapshot-reuse store both survive between
  // cases; clear the bond cache so each case exercises the FRED path.
  resetBondYieldCacheForTests();
});
afterEach(() => {
  (globalThis as { fetch: unknown }).fetch = REAL_FETCH;
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("US Treasury yields — LIVE means observed today", () => {
  it("a row dated before today is CACHED, keeping its own observation date", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-27T10:50:00Z"));
    (globalThis as { fetch: unknown }).fetch = vi.fn(async () =>
      fredCsv("2026-12-22", "5.02"),
    ) as unknown as typeof fetch;

    const r = await fetchLivePrice("US10Y");
    expect(r).not.toBeNull();
    expect(r!.price).toBe(5.02);
    expect(r!.status).toBe("CACHED");
    expect(r!.observedAt).toBe("2026-12-22");
  });

  it("a row dated today is LIVE", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-27T10:50:00Z"));
    (globalThis as { fetch: unknown }).fetch = vi.fn(async () =>
      fredCsv("2026-12-27", "5.04"),
    ) as unknown as typeof fetch;

    const r = await fetchLivePrice("US10Y");
    expect(r!.status).toBe("LIVE");
    expect(r!.observedAt).toBe("2026-12-27");
  });
});
