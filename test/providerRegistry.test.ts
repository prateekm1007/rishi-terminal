import { describe, expect, it } from "vitest";
import {
  PROVIDER_REGISTRY,
  PROVIDER_IDS,
  getProviderDefinition,
  isProviderApproved,
  approvedProviders,
} from "@/lib/registry/providerRegistry";

// T43: the registry is the single source of truth. Everything observed at
// runtime must be registered; only APPROVED providers may serve production.
describe("providerRegistry", () => {
  it("has unique ids with required terms/docs URLs", () => {
    const entries = Object.values(PROVIDER_REGISTRY);
    const ids = entries.map(p => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of entries) {
      expect(p.termsUrl).toMatch(/^https:\/\//);
      expect(p.docsUrl).toMatch(/^https:\/\//);
      expect(["none", "api-key", "oauth"]).toContain(p.auth);
    }
  });

  it("marks the production keyless stack APPROVED", () => {
    for (const id of [
      PROVIDER_IDS.NSE,
      PROVIDER_IDS.BSE,
      PROVIDER_IDS.YAHOO,
      PROVIDER_IDS.COINGECKO,
      PROVIDER_IDS.EXCHANGERATE_API,
      PROVIDER_IDS.FRED_CSV,
      PROVIDER_IDS.ECB_FX,
      PROVIDER_IDS.RSS_NEWS,
      PROVIDER_IDS.CHAT_API,
      PROVIDER_IDS.GEMINI,
    ]) {
      expect(isProviderApproved(id), id).toBe(true);
    }
  });

  it("keeps T36-gated sources out of production routing", () => {
    // Screener scrape + FMP: free access ≠ display rights (T36).
    expect(isProviderApproved(PROVIDER_IDS.SCREENER)).toBe(false);
    expect(isProviderApproved(PROVIDER_IDS.FMP)).toBe(false);
    expect(getProviderDefinition(PROVIDER_IDS.SCREENER)?.status).toBe("RESEARCH_ONLY");
    // Finnhub: removed with its dead client.
    expect(getProviderDefinition(PROVIDER_IDS.FINNHUB)?.status).toBe("REJECTED");
    expect(isProviderApproved(PROVIDER_IDS.FRED_API)).toBe(false);
    expect(isProviderApproved(PROVIDER_IDS.HUGGINGFACE)).toBe(false);
  });

  it("serves founder-authorized keyed lanes (audit 2026-12-27)", () => {
    // The T36 gate above stayed closed "until founder verifies terms".
    // The founder issued the keys and authorized the transports on
    // 2026-12-27 (audit loop): AlphaVantage GLOBAL_QUOTE for India equity
    // quotes (BSE symbols, 25 req/day budget enforced in lib/livePrice)
    // and TwelveData /quote for FX redundancy (keyedFeeds). The approval
    // is dataset-scoped in the registry; this test pins that scope so a
    // future dataset expansion needs a conscious registry edit.
    const av = getProviderDefinition(PROVIDER_IDS.ALPHAVANTAGE);
    expect(av?.status).toBe("APPROVED");
    expect(av?.assetClasses).toContain("equity-in");
    expect(av?.datasets).toContain("equity-quotes-in");
    expect(av?.maxRequestsPerDay).toBe(25);
    const td = getProviderDefinition(PROVIDER_IDS.TWELVEDATA);
    expect(td?.status).toBe("APPROVED");
    expect(td?.datasets).toContain("fx-quotes-in");
    expect(isProviderApproved(PROVIDER_IDS.ALPHAVANTAGE)).toBe(true);
    expect(isProviderApproved(PROVIDER_IDS.TWELVEDATA)).toBe(true);
  });

  it("approvedProviders returns only APPROVED entries", () => {
    expect(approvedProviders().every(p => p.status === "APPROVED")).toBe(true);
    expect(approvedProviders().length).toBeGreaterThanOrEqual(10);
  });
});
