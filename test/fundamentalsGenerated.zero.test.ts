// test/fundamentalsGenerated.zero.test.ts
// F001 (audit 2026-12, P0-1): /api/fundamentals must never fabricate
// quarterly or shareholding series when the live upstream (Screener.in)
// has nothing. The old fallbacks invented four FY23–FY24 "quarters" from
// annual seed numbers and a 4-period shareholding history with hard-coded
// FII/DII/public splits (rendering TCS's public holding as -15.3%) — both
// stamped `source: "generated"` and then CACHED, so the fabricated
// observation persisted for the 24h TTL (B-05/B-13 pattern: invented
// numbers presented as data).
//
// The contract after the fix (Rule 4/16 + C1):
//   - no live data → 200 with an explicit UNAVAILABLE status and an
//     empty series (the charts' "No data available" panels read it);
//   - an unavailable response is NEVER cached server-side — the next
//     request re-attempts the live fetch (caching "nothing" would freeze
//     the refusal for the TTL and hide upstream recovery for 24h);
//   - the response is no-store, so no proxy freezes it either.
//
// The live transports are mocked at the module boundary (the same
// vi.mock pattern anonymous.access.test.ts uses against @/lib/livePrice):
// the scraper's HTML parsing is NOT under test here — only whether the
// route fabricates when the transport honestly reports "nothing".
//
// TCS promo = 72.3 in the seed: the old shareholding fallback computed
// public = 100 - 72.3 - 25 - 18 = -15.3 — the exact fabrication the
// founder's audit flagged. The test pins that arithmetic as the repro.

import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";

vi.mock("@/lib/liveFundamentals", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/liveFundamentals")>();
  return {
    ...actual,
    fetchLiveQuarterly: vi.fn(async (): Promise<import("@/lib/liveFundamentals").QuarterlyData | null> => null),
    fetchLiveShareholding: vi.fn(async (): Promise<import("@/lib/liveFundamentals").ShareholdingData | null> => null),
    fetchFullFundamentals: vi.fn(async (): Promise<import("@/lib/liveFundamentals").FullFundamentals | null> => null),
  };
});

import { GET } from "@/app/api/fundamentals/route";
import { fetchLiveQuarterly, fetchLiveShareholding } from "@/lib/liveFundamentals";
import { STOCKS } from "@/data/stocks";

// The route handler reads searchParams off req.nextUrl — the minimal
// stand-in for NextRequest used by the route-test harness family.
function makeReq(url: string): never {
  return { nextUrl: new URL(url) } as never;
}

const mockQ = vi.mocked(fetchLiveQuarterly);
const mockSh = vi.mocked(fetchLiveShareholding);

beforeEach(() => {
  mockQ.mockClear().mockImplementation(async () => null);
  mockSh.mockClear().mockImplementation(async () => null);
});
afterEach(() => {
  vi.clearAllMocks();
});

describe("F001: /api/fundamentals never serves fabricated series", () => {
  it("quarterly with no live data → unavailable + empty, never 'generated', never cached", async () => {
    const res = await GET(makeReq("https://x/api/fundamentals?symbol=TCS&type=quarterly"));
    expect(res.status).toBe(200);
    expect(mockQ).toHaveBeenCalledTimes(1);
    const body = (await res.json()) as {
      quarters: unknown[];
      source?: string;
      status?: string;
    };
    // Empty series, explicit unavailable state — never fabricated rows.
    expect(body.quarters).toEqual([]);
    expect(body.source).not.toBe("generated");
    expect(body.status).toBe("UNAVAILABLE");
    // Not proxy-cacheable — an unavailable state must not be frozen.
    expect(res.headers.get("Cache-Control")).toBe("no-store");

    // NOT cached server-side: the second call must re-attempt the live
    // fetch (pre-fix the synthetic payload was cached and served here).
    const res2 = await GET(makeReq("https://x/api/fundamentals?symbol=TCS&type=quarterly"));
    expect(mockQ).toHaveBeenCalledTimes(2);
    const body2 = (await res2.json()) as { quarters: unknown[]; status?: string };
    expect(body2.quarters).toEqual([]);
    expect(body2.status).toBe("UNAVAILABLE");
  });

  it("shareholding with no live data → unavailable + empty, never the TCS public=-15.3 fabrication", async () => {
    const res = await GET(makeReq("https://x/api/fundamentals?symbol=TCS&type=shareholding"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      history: { promoter: number; fii: number; dii: number; public: number }[];
      source?: string;
      status?: string;
    };
    expect(body.history).toEqual([]);
    expect(body.source).not.toBe("generated");
    expect(body.status).toBe("UNAVAILABLE");
    expect(res.headers.get("Cache-Control")).toBe("no-store");

    // The exact fabrication repro pinned: the old fallback rendered
    // public = 100 - 72.3 - 25 - 18 ≈ -15.3 for TCS (floating-point
    // representation aside — the brief's headline number).
    expect(STOCKS["TCS"].promo).toBe(72.3);
    const syntheticPublic = 100 - (STOCKS["TCS"].promo ?? 0) - 25 - 18;
    expect(syntheticPublic).toBeCloseTo(-15.3, 6);
    // No row in the response carries that fabricated value.
    expect(body.history.some((r) => r.public < 0)).toBe(false);
  });

  it("live screener data still serves and caches (positive control)", async () => {
    const payload: import("@/lib/liveFundamentals").QuarterlyData = {
      symbol: "RELIANCE",
      quarters: [{ period: "Sep 2024", revenue: 10000, netProfit: 2000, opm: 20 }],
      source: "screener",
    };
    mockQ.mockImplementation(async () => payload);
    const res = await GET(makeReq("https://x/api/fundamentals?symbol=RELIANCE&type=quarterly"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      quarters: unknown[];
      source: string;
      status?: string;
      fromCache?: boolean;
    };
    expect(body.quarters.length).toBe(1);
    expect(body.source).toBe("screener");
    expect(body.status).not.toBe("UNAVAILABLE");
    expect(body.fromCache).toBeUndefined(); // fresh fetch, not a cache echo

    // The live payload IS cached: the second call makes no new upstream
    // fetch and discloses fromCache: true (unchanged 24h-TTL behavior).
    const res2 = await GET(makeReq("https://x/api/fundamentals?symbol=RELIANCE&type=quarterly"));
    const body2 = (await res2.json()) as { fromCache?: boolean };
    expect(mockQ).toHaveBeenCalledTimes(1);
    expect(body2.fromCache).toBe(true);
  });
});
