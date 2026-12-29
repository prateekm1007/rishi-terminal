/**
 * Licensing reconciliation 2026-12-29 — the CoinGecko Demo history lane
 * stays out of PUBLIC analytics until commercial rights are documented.
 *
 * The register row (lib/licensing.ts coingecko-crypto-public) says the lane
 * "never persists or newly serves CoinGecko data" on a public surface, but
 * lib/ingest/cryptoAnalytics served Demo-history indicators (RSI/MACD/
 * SMA/Bollinger, markets fallback, ATH) on the public /crypto page with
 * only the demo key present. A key proves ACCESS, not display rights
 * (founder directive); the paid-plan decision (FOUNDER_DECISIONS OA-3) is
 * still open.
 *
 * Contract pinned: without COINGECKO_COMMERCIAL_LICENSE_CONFIRMED="true"
 * the CoinGecko lanes return nothing (CMC quote-level and global fields
 * are untouched — their commercial-use rights are documented in-register);
 * with the confirmation set, the lanes behave exactly as before.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

const fetchMock = vi.fn();
vi.mock("server-only", () => ({}));
vi.stubGlobal("fetch", fetchMock);

async function loadAnalytics() {
  vi.resetModules();
  return await import("@/lib/ingest/cryptoAnalytics");
}

afterEach(() => {
  delete process.env.COINGECKO_DEMO_API_KEY;
  delete process.env.COINGECKO_COMMERCIAL_LICENSE_CONFIRMED;
  delete process.env.CMC_API_KEY;
  fetchMock.mockReset();
});

describe("CoinGecko rights gate — public crypto analytics (2026-12-29)", () => {
  it("coingeckoCommercialRightsConfirmed is false by default and true only on the exact string", async () => {
    const m = await loadAnalytics();
    expect(m.coingeckoCommercialRightsConfirmed()).toBe(false);
    process.env.COINGECKO_COMMERCIAL_LICENSE_CONFIRMED = "True";
    expect(m.coingeckoCommercialRightsConfirmed()).toBe(false); // exact match only
    process.env.COINGECKO_COMMERCIAL_LICENSE_CONFIRMED = "true";
    expect(m.coingeckoCommercialRightsConfirmed()).toBe(true);
  });

  it("with ONLY the demo key present, no CoinGecko endpoint is called for public analytics", async () => {
    process.env.COINGECKO_DEMO_API_KEY = "demo-key";
    fetchMock.mockResolvedValue({ ok: false, status: 500, json: async () => null, text: async () => "" });
    const m = await loadAnalytics();
    await m.fetchCryptoCoinAnalytics(["BTC"]);
    const cgCalls = fetchMock.mock.calls.filter((c) => String(c[0]).includes("api.coingecko.com"));
    expect(cgCalls).toHaveLength(0);
  });

  it("with documented rights confirmed, the CoinGecko history endpoint IS called (the lane still works)", async () => {
    process.env.COINGECKO_DEMO_API_KEY = "demo-key";
    process.env.COINGECKO_COMMERCIAL_LICENSE_CONFIRMED = "true";
    fetchMock.mockImplementation(async (url: string) => {
      if (String(url).includes("api.coingecko.com")) {
        return { ok: true, status: 200, json: async () => ({ prices: [[Date.now() - 86400000, 100]], total_volumes: [] }), text: async () => "" };
      }
      return { ok: false, status: 500, json: async () => null, text: async () => "" };
    });
    const m = await loadAnalytics();
    await m.fetchCryptoCoinAnalytics(["BTC"]);
    const cgCalls = fetchMock.mock.calls.filter((c) => String(c[0]).includes("api.coingecko.com"));
    expect(cgCalls.length).toBeGreaterThan(0);
  });
});
