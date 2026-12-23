/**
 * F001 (consultant audit P0-1, 2026-12-22) — kill the fabricated
 * quarterly/shareholding fallbacks. Rule 21: written and run BEFORE the
 * fix; the raw RED output rides in the PR description.
 *
 * The defect, verified by the consultant at afa40d9 and in-repo:
 *   - With Screener.in unreachable, GET /api/fundamentals?type=quarterly
 *     INVENTS four quarters labelled Q3 FY24…Q4 FY23 from the seed's
 *     annual rev/np/opm by *0.25/*0.92 arithmetic, and type=shareholding
 *     invents FII/DII figures and a promoter "trend" — for TCS the
 *     synthetic public slice computed to −15.3%.
 *   - The responses carry source:"generated" and are CACHED, so the
 *     fabrication replays for 24h.
 *   - ShareholdingChart/QuarterlyChart badge "LIVE" for any 200,
 *     regardless of source, and print the invented numbers.
 *
 * The contract this file pins (C1/C4, rules 3/4/16):
 *   1. API — when live fetch fails, quarterly/shareholding return 503
 *      { available: false, reason } with EMPTY arrays — no synthetic
 *      numbers, no source:"generated", never cached (Cache-Control
 *      no-store, and a second call refetches).
 *   2. TYPES — QuarterlyData/ShareholdingData can no longer even type
 *      "generated" (the lie has no vocabulary left).
 *   3. FIELDS — a successful live fetch keeps full data + source
 *      "screener" and the response is served as before (positive
 *      control: the fix must not break the live path).
 *
 * Test seam: the module under test's DEPENDENCY (liveFundamentals) is
 * vi.mock'ed — the route's own behavior (503 + no-store + no-cache) is
 * what's under test; the upstream transports are not.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { GET as getFundamentals } from "@/app/api/fundamentals/route";
import {
  fetchLiveQuarterly,
  fetchLiveShareholding,
} from "@/lib/liveFundamentals";

vi.mock("@/lib/liveFundamentals", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/liveFundamentals")>();
  return { ...real,
    fetchLiveQuarterly: vi.fn(real.fetchLiveQuarterly),
    fetchLiveShareholding: vi.fn(real.fetchLiveShareholding),
    fetchFullFundamentals: vi.fn(real.fetchFullFundamentals),
  };
});
vi.mock("@/lib/rateLimit", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/rateLimit")>();
  return { ...real, checkRateLimit: vi.fn(real.checkRateLimit) };
});
import { checkRateLimit } from "@/lib/rateLimit";
beforeEach(() => {
  // F002 (rebase): GET is now rate-limited; these tests target the
  // fallback semantics, not the limiter — no-op it.
  vi.mocked(checkRateLimit).mockResolvedValue({ allowed: true, count: 0 });
});

const REAL_FETCH = globalThis.fetch;
afterEach(() => {
  vi.restoreAllMocks();
  (globalThis as { fetch: unknown }).fetch = REAL_FETCH;
});

function req(path: string): NextRequest {
  // F002 (rebase): the route's rate limiter now reads req.headers via
  // clientIp(); the tests no-op the limiter, but the stub must still be
  // shaped like a NextRequest (nextUrl + headers).
  return {
    nextUrl: new URL(`https://x${path}`),
    headers: new Headers(),
  } as unknown as NextRequest;
}

describe("F001: no fabricated quarterly/shareholding fallbacks", () => {
  it("quarterly unavailable → 503, empty quarters, no source:generated, no-store", async () => {
    vi.mocked(fetchLiveQuarterly).mockResolvedValue(null);
    const res = await getFundamentals(
      req("/api/fundamentals?symbol=TCS&type=quarterly")
    );
    // RED pre-fix: 200 + invented quarters + source:"generated" + cached.
    expect(res.status).toBe(503);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.quarters).toEqual([]);
    expect(body.source).not.toBe("generated");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("shareholding unavailable → 503, empty history, no invented FII/DII/public", async () => {
    vi.mocked(fetchLiveShareholding).mockResolvedValue(null);
    const res = await getFundamentals(
      req("/api/fundamentals?symbol=TCS&type=shareholding")
    );
    expect(res.status).toBe(503);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.history).toEqual([]);
    expect(body.source).not.toBe("generated");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("unavailable responses are NOT cached — recovery on a later call is served", async () => {
    // Unique symbol: the route's module cache persists across tests in this
    // file; a fresh key guarantees this test observes ITS OWN two calls.
    // (The pre-fix RED here exposed the real defect: the fabricated first
    // response was cached and replayed on the second call.)
    vi.mocked(fetchLiveQuarterly).mockResolvedValue(null);
    const first = await getFundamentals(
      req("/api/fundamentals?symbol=INFY&type=quarterly")
    );
    expect(first.status).toBe(503);
    vi.mocked(fetchLiveQuarterly).mockResolvedValue({
      symbol: "INFY",
      quarters: [{ period: "Dec 2026", revenue: 40000, netProfit: 8000, opm: 21.0 }],
      source: "screener",
    });
    const second = await getFundamentals(
      req("/api/fundamentals?symbol=INFY&type=quarterly")
    );
    expect(second.status).toBe(200);
    // The served data must be the RECOVERED live data, not a replayed
    // cached fabrication.
    const body = (await second.json()) as { quarters: unknown[]; source: string };
    expect(body.quarters.length).toBeGreaterThan(0);
    expect(body.source).toBe("screener");
  });

  it("live path still serves real data with source:screener (positive control)", async () => {
    vi.mocked(fetchLiveQuarterly).mockResolvedValue({
      symbol: "WIPRO",
      quarters: [
        { period: "Dec 2026", revenue: 60000, netProfit: 11000, opm: 24.5 },
        { period: "Sep 2026", revenue: 58000, netProfit: 10500, opm: 24.0 },
      ],
      source: "screener",
    });
    vi.mocked(fetchLiveShareholding).mockResolvedValue({
      symbol: "WIPRO",
      history: [
        { period: "Dec 2026", promoter: 71.8, fii: 12.1, dii: 10.4, public: 5.7 },
      ],
      source: "screener",
    });
    const q = await getFundamentals(req("/api/fundamentals?symbol=WIPRO&type=quarterly"));
    expect(q.status).toBe(200);
    const qBody = (await q.json()) as { quarters: unknown[]; source: string };
    expect(qBody.quarters.length).toBeGreaterThan(0);
    expect(qBody.source).toBe("screener");
    const s = await getFundamentals(req("/api/fundamentals?symbol=WIPRO&type=shareholding"));
    expect(s.status).toBe(200);
    const sBody = (await s.json()) as { history: unknown[]; source: string };
    expect(sBody.history.length).toBeGreaterThan(0);
    expect(sBody.source).toBe("screener");
  });
});
