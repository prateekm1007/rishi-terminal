import { describe, expect, it } from "vitest";
import { evaluateFreshness } from "@/lib/ingest/freshness";
import {
  feedPublicEligible,
  feedResearchServeEligible,
  researchFeedGateEnabled,
} from "@/lib/licensing";

const KEYS = new Set([
  "FMP_API_KEY",
  "FINNHUB_API_KEY",
  "ALPHA_VANTAGE_API_KEY",
  "TWELVE_DATA_API_KEY",
  "COINGECKO_DEMO_API_KEY",
  "CMC_API_KEY",
]);

const RESEARCH_IDS = [
  "fmp-quotes",
  "finnhub-quotes",
  "finnhub-news",
  "alphavantage-quotes",
  "alphavantage-fx",
  "twelvedata-quotes",
  "coingecko-demo-crypto",
] as const;

describe("research serve gate", () => {
  it("stays UNLICENSED when ALLOW_RESEARCH_ONLY_FEEDS is not true", () => {
    expect(researchFeedGateEnabled(undefined, undefined)).toBe(false);
    const now = new Date("2026-12-27T12:00:00Z");
    const ok = { lastObservedAt: "2026-12-27T11:00:00Z", lastFetchedAt: "2026-12-27T11:00:00Z" };
    for (const id of RESEARCH_IDS) {
      expect(feedPublicEligible(id, KEYS), id).toBe(false);
      expect(feedResearchServeEligible(id, KEYS, false), id).toBe(false);
      expect(evaluateFreshness(id, ok, now, KEYS, false).verdict, id).toBe("UNLICENSED");
    }
  });

  it("serves RESEARCH (never licensed) when the gate is on and keys are present", () => {
    expect(researchFeedGateEnabled(undefined, "true")).toBe(true);
    const now = new Date("2026-12-27T12:00:00Z");
    const ok = { lastObservedAt: "2026-12-27T11:30:00Z", lastFetchedAt: "2026-12-27T11:30:00Z" };
    for (const id of RESEARCH_IDS) {
      expect(feedPublicEligible(id, KEYS), id).toBe(false);
      expect(feedResearchServeEligible(id, KEYS, true), id).toBe(true);
      expect(evaluateFreshness(id, ok, now, KEYS, true).verdict, id).toBe("RESEARCH");
      expect(evaluateFreshness(id, ok, now, KEYS, true).publicEligible, id).toBe(false);
    }
  });
});
