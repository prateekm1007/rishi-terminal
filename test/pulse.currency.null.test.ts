import { describe, expect, it, beforeEach, vi } from "vitest";

/**
 * Coder Directions §9 (2026-10-02) — /api/pulse/currency Rule-16 contract,
 * re-pointed at the canonical source (audit C2, 2026-12-25).
 *
 * Pre-fix defects (both fabricated market observations):
 *   1. `prev = chartPreviousClose ?? previousClose ?? price` — the banned
 *      "previousClose → price" fallback: a missing previous close computed
 *      change = price − price = 0 (a fabricated flat day).
 *   2. rejected/missing pairs became `{ rate: 0, change: 0, changePct: 0 }`
 *      rows (a fake ₹0 rate).
 * Also Rule 10: the 500 body leaked `String(err)` upstream text.
 *
 * Supersession (C2): the route no longer runs a private Yahoo-chart
 * fetcher with its own previous-close base (the source of the pulse-vs-
 * forex % disagreements). It rides lib/livePrice.fetchLivePrice — the
 * SAME fetcher /api/prices/batch serves /forex from. The §9 intent is
 * unchanged and re-pinned here against that source:
 *   - only pairs with a REAL price observation are served; null/rejected
 *     pairs are OMITTED (the page renders its explicit unavailable state);
 *   - a price-only canonical observation (percent undisclosed) serves its
 *     rate with change/changePct null — never a fabricated flat 0%;
 *   - no upstream exception text ever rides outward (Rule 10).
 */

const mocks = vi.hoisted(() => ({ fetchLivePrice: vi.fn() }));

vi.mock("@/lib/livePrice", () => ({
  fetchLivePrice: mocks.fetchLivePrice,
}));

import { GET } from "@/app/api/pulse/currency/route";

const OBSERVED_AT = "2026-12-25T10:00:00.000Z";

beforeEach(() => {
  mocks.fetchLivePrice.mockReset();
});

describe("/api/pulse/currency — null semantics (§9, canonical source)", () => {
  it("serves real observations only: full, price-only (null %), omitted null/rejected — never zero-filled", async () => {
    mocks.fetchLivePrice.mockImplementation(async (symbol: string) => {
      switch (symbol) {
        case "USD/INR":
          return {
            price: 83.52,
            change: 0.1736,
            changePercent24h: 0.1736,
            source: "yahoo",
            status: "LIVE",
            observedAt: OBSERVED_AT,
            volume24h: null,
            lastUpdated: OBSERVED_AT,
          };
        case "EUR/INR":
          // Price present, NO percent disclosed anywhere → rate served,
          // percent null. (Pre-C2 this row was omitted by the private
          // fetcher while /forex showed the rate — the divergence C2 kills.)
          return {
            price: 90.31,
            change: null,
            changePercent24h: null,
            source: "exchangerate-api",
            status: "LIVE",
            observedAt: OBSERVED_AT,
            volume24h: null,
            lastUpdated: OBSERVED_AT,
          };
        case "GBP/INR":
          return null; // no observation
        case "JPY/INR":
          throw new TypeError("fetch failed"); // upstream outage
        default:
          return null;
      }
    });

    const res = await GET();
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.currencies.map((c: { pair: string }) => c.pair)).toEqual([
      "USD/INR",
      "EUR/INR",
    ]);
    const usd = body.currencies[0];
    expect(usd.rate).toBe(83.52);
    expect(usd.changePct).toBe(0.174);
    expect(usd.change).not.toBe(0);
    const eur = body.currencies[1];
    expect(eur.rate).toBe(90.31);
    expect(eur.changePct).toBeNull();
    expect(eur.change).toBeNull();
    for (const row of body.currencies) {
      expect(row.rate).toBeGreaterThan(0);
    }
  });

  it("an upstream outage on every pair → 200 with an empty list (honest absence), never error rows or upstream detail", async () => {
    mocks.fetchLivePrice.mockImplementation(async () => {
      throw new Error("secret upstream host api.internal.example refused connection");
    });
    const res = await GET();
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.currencies).toEqual([]);
    // Rule 10: no upstream exception text ever rides outward.
    expect(JSON.stringify(body)).not.toContain("api.internal.example");
    expect(body.detail).toBeUndefined();
  });
});
