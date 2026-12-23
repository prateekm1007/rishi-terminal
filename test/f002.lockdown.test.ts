/**
 * F002 (consultant audit P0-2, 2026-12-22) — lock down POST/GET
 * /api/fundamentals. Rule 21: RED before the fix; raw output in the PR.
 *
 * The consultant's findings at afa40d9:
 *   - POST has no rate limit, batch cap or symbol validation: 300 fake
 *     symbols were all accepted and ran for 12 seconds; {"symbols":[1]}
 *     returned a 500; oversized batches got no 400.
 *   - GET has no rate limit either.
 *
 * The contract this file pins (C2/rules 9+12):
 *   1. POST accepts ONLY a validated body: array of strings, each
 *      resolving through the ticker registry, batch ≤ 50 → otherwise 400
 *      (never a 500 for malformed JSON shapes).
 *   2. POST/GET are rate-limited per IP (429 over the limit) via the
 *      persistent limiter (lib/rateLimit.ts).
 *   3. POST's upstream fetches are concurrency-capped (bounded pool).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { GET as getFundamentals, POST as postFundamentals } from "@/app/api/fundamentals/route";
import { fetchFullFundamentals } from "@/lib/liveFundamentals";

vi.mock("@/lib/liveFundamentals", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/liveFundamentals")>();
  return { ...real,
    fetchFullFundamentals: vi.fn(real.fetchFullFundamentals),
    fetchLiveQuarterly: vi.fn(real.fetchLiveQuarterly),
    fetchLiveShareholding: vi.fn(real.fetchLiveShareholding),
  };
});
vi.mock("@/lib/rateLimit", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/rateLimit")>();
  return { ...real, checkRateLimit: vi.fn(real.checkRateLimit) };
});

import { checkRateLimit } from "@/lib/rateLimit";
import type { RateLimitResult } from "@/lib/rateLimit";

afterEach(() => vi.restoreAllMocks());

function req(path: string, init?: RequestInit): NextRequest {
  const url = new URL(`https://x${path}`);
  return {
    nextUrl: url,
    headers: new Headers(init?.headers),
    json: () => Promise.resolve(init?.body ? JSON.parse(String(init.body)) : undefined),
    method: init?.method ?? "GET",
  } as unknown as NextRequest;
}

function allow(n = 0): RateLimitResult { return { allowed: true, count: n }; }

describe("F002: POST/GET /api/fundamentals input + rate limits", () => {
  it("POST {symbols:[1]} → 400, never a 500", async () => {
    vi.mocked(checkRateLimit).mockResolvedValue(allow());
    const res = await postFundamentals(req("/api/fundamentals", {
      method: "POST",
      body: JSON.stringify({ symbols: [1] }),
      headers: { "content-type": "application/json" },
    }));
    expect(res.status).toBe(400);
  });

  it("POST unknown/fake symbols → 400 (registry-gated)", async () => {
    vi.mocked(checkRateLimit).mockResolvedValue(allow());
    const res = await postFundamentals(req("/api/fundamentals", {
      method: "POST",
      body: JSON.stringify({ symbols: ["FAKE", "ALSOFAKE"] }),
      headers: { "content-type": "application/json" },
    }));
    expect(res.status).toBe(400);
  });

  it("POST oversized batch → 400 (cap enforced)", async () => {
    vi.mocked(checkRateLimit).mockResolvedValue(allow());
    const res = await postFundamentals(req("/api/fundamentals", {
      method: "POST",
      body: JSON.stringify({ symbols: Array.from({ length: 300 }, (_, i) => `SYM${i}`) }),
      headers: { "content-type": "application/json" },
    }));
    expect(res.status).toBe(400);
    // RED pre-fix detail: the cap must be a real 400 naming the batch limit.
    const body = (await res.json()) as { error?: string };
    expect(body.error).toMatch(/max|Too many|batch/i);
  });

  it("POST non-array symbols / malformed JSON shape → 400", async () => {
    vi.mocked(checkRateLimit).mockResolvedValue(allow());
    for (const bad of [{ symbols: "TCS" }, { }, { symbols: [] }]) {
      const res = await postFundamentals(req("/api/fundamentals", {
        method: "POST",
        body: JSON.stringify(bad),
        headers: { "content-type": "application/json" },
      }));
      expect(res.status).toBe(400);
    }
  });

  it("GET and POST over the rate limit → 429", async () => {
    vi.mocked(checkRateLimit).mockResolvedValue({ allowed: false, count: 61 });
    const g = await getFundamentals(req("/api/fundamentals?symbol=TCS"));
    expect(g.status).toBe(429);
    const p = await postFundamentals(req("/api/fundamentals", {
      method: "POST",
      body: JSON.stringify({ symbols: ["TCS"] }),
      headers: { "content-type": "application/json" },
    }));
    expect(p.status).toBe(429);
  });

  it("POST upstream fetches are concurrency-capped (pool ≤ 8 in flight)", async () => {
    vi.mocked(checkRateLimit).mockResolvedValue(allow());
    let inFlight = 0;
    let peak = 0;
    vi.mocked(fetchFullFundamentals).mockImplementation(async () => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, 30));
      inFlight -= 1;
      return null;
    });
    // 20 registry-valid symbols; without a cap all 20 run at once (peak 20).
    const symbols = ["TCS", "RELIANCE", "INFY", "WIPRO", "HDFCBANK",
      "ICICIBANK", "SBIN", "ITC", "LT", "BHARTIARTL",
      "ADANIENT", "ADANIPORTS", "TATAMOTORS", "TATASTEEL", "MARUTI",
      "BAJFINANCE", "KOTAKBANK", "AXISBANK", "SUNPHARMA", "ONGC"];
    const res = await postFundamentals(req("/api/fundamentals", {
      method: "POST",
      body: JSON.stringify({ symbols }),
      headers: { "content-type": "application/json" },
    }));
    expect(res.status).toBe(200);
    expect(peak).toBeLessThanOrEqual(8);
    expect(peak).toBeGreaterThan(0);
  });

  it("valid POST still works end to end (positive control)", async () => {
    vi.mocked(checkRateLimit).mockResolvedValue(allow());
    vi.mocked(fetchFullFundamentals).mockResolvedValue(null);
    const res = await postFundamentals(req("/api/fundamentals", {
      method: "POST",
      body: JSON.stringify({ symbols: ["TCS"] }),
      headers: { "content-type": "application/json" },
    }));
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body["TCS"]).toBeTruthy();
  });
});
