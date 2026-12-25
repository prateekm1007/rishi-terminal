/**
 * Audit C2 (2026-12-25) — ONE FX source per symbol across pulse/forex/API.
 *
 * Pre-fix: /pulse read /api/pulse/currency (a private Yahoo-chart fetcher
 * computing its % from chartPreviousClose) while /forex read the canonical
 * /api/prices/batch → lib/livePrice.fetchLivePrice (Yahoo quote meta /
 * regularMarketChangePercent, er-api fallback). Same pair, two previous-
 * close bases → USD/INR +0.09% on /pulse vs +0.11% on /forex (EUR/INR and
 * GBP/INR likewise disagreed, even in sign).
 *
 * The contract now: /api/pulse/currency rides the SAME fetchLivePrice the
 * batch route serves /forex from — row rate/changePct/status/source/
 * observedAt are that observation's own fields; the absolute `change` is
 * the sanctioned absChangeFromPercent derivation (never an alias of the
 * percent, never a second previous-close computation).
 */
import { describe, expect, it, beforeEach, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const mocks = vi.hoisted(() => ({ fetchLivePrice: vi.fn() }));

vi.mock("@/lib/livePrice", () => ({
  fetchLivePrice: mocks.fetchLivePrice,
}));

import { GET } from "@/app/api/pulse/currency/route";
import { absChangeFromPercent } from "@/lib/pricePresentation";

const OBSERVED_AT = "2026-12-25T10:00:00.000Z";

beforeEach(() => {
  mocks.fetchLivePrice.mockReset();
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
        // Canonical price-only observation (er-api fallback): a genuine
        // rate with NO disclosed 24h move — exactly what /forex shows.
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
        return null; // no observation anywhere upstream
      case "JPY/INR":
        throw new Error("upstream refused");
      default:
        return null;
    }
  });
});

describe("C2 — /api/pulse/currency is fed by the canonical fetchLivePrice", () => {
  it("rows carry the canonical observation verbatim (rate/percent/status/source/time)", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    // GBP (null) and JPY (rejected) are omitted — never zero-filled.
    expect(body.currencies.map((c: { pair: string }) => c.pair)).toEqual([
      "USD/INR",
      "EUR/INR",
    ]);

    const usd = body.currencies[0];
    expect(usd.rate).toBe(83.52);
    expect(usd.changePct).toBe(0.174);
    // Absolute move via the sanctioned derivation from the observation's
    // own (price, pct) pair — NOT the percent aliased into `change`.
    const expectedAbs = absChangeFromPercent(83.52, 0.1736)!;
    expect(usd.change).toBeCloseTo(Number(expectedAbs.toFixed(4)), 6);
    expect(usd.change).not.toBe(usd.changePct);
    expect(usd.status).toBe("LIVE");
    expect(usd.source).toBe("yahoo");
    expect(usd.observedAt).toBe(OBSERVED_AT);
    // Classification rails read the same percent /forex displays.
    expect(usd.trend).toBe("weakening"); // 0.174 > 0.15
    expect(usd.volatility).toBe("low");

    const eur = body.currencies[1];
    expect(eur.rate).toBe(90.31);
    expect(eur.changePct).toBeNull();
    expect(eur.change).toBeNull();
    expect(eur.trend).toBeNull();
    expect(eur.volatility).toBeNull();
    expect(eur.signal).toBeNull();
    expect(eur.source).toBe("exchangerate-api");
  });

  it("the route no longer runs a private Yahoo-chart fetcher", () => {
    const src = readFileSync(
      path.join(process.cwd(), "app/api/pulse/currency/route.ts"),
      "utf8",
    );
    expect(src).toContain("@/lib/livePrice");
    expect(src).toContain("fetchLivePrice");
    expect(src).not.toContain("query1.finance.yahoo.com");
    expect(src).not.toContain("chartPreviousClose");
  });
});
