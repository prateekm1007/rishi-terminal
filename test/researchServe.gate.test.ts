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

// Founder decision 2026-12-28 (docs/FOUNDER_DECISIONS.md "Live feed gate
// lift"): all vendor/data licences and permissions granted — the
// fail-closed ALLOW_RESEARCH_ONLY_FEEDS barrier is LIFTED. Feeds serve by
// default; ALLOW_RESEARCH_ONLY_FEEDS=false is the explicit kill switch.
// The publicEligible half is UNCHANGED: research rows never become
// licensed/public surfaces by the lift (register rows still carry
// publicSurface: false — a lift of the serve gate is not a licence record).
describe("research serve gate (default-on since the 2026-12-28 founder lift)", () => {
  it("serves by default — unset env, production mode, typos and prototype mode all serve", () => {
    expect(researchFeedGateEnabled(undefined, undefined)).toBe(true);
    expect(researchFeedGateEnabled("production", undefined)).toBe(true);
    expect(researchFeedGateEnabled(undefined, "yes")).toBe(true);
    expect(researchFeedGateEnabled("prototype", undefined)).toBe(true);
    expect(researchFeedGateEnabled(undefined, "true")).toBe(true);
    const now = new Date("2026-12-28T12:00:00Z");
    const ok = { lastObservedAt: "2026-12-28T11:30:00Z", lastFetchedAt: "2026-12-28T11:30:00Z" };
    for (const id of RESEARCH_IDS) {
      expect(feedResearchServeEligible(id, KEYS, true), id).toBe(true);
      expect(evaluateFreshness(id, ok, now, KEYS, true).verdict, id).toBe("RESEARCH");
      // the lift does NOT make research rows public/licensed (C26)
      expect(feedPublicEligible(id, KEYS), id).toBe(false);
      expect(evaluateFreshness(id, ok, now, KEYS, true).publicEligible, id).toBe(false);
    }
  });

  it("the explicit kill switch ALLOW_RESEARCH_ONLY_FEEDS=false turns feeds off (fail-closed on disablement)", () => {
    expect(researchFeedGateEnabled(undefined, "false")).toBe(false);
    expect(researchFeedGateEnabled(undefined, " FALSE ")).toBe(false);
    expect(researchFeedGateEnabled("prototype", "false")).toBe(false);
    const now = new Date("2026-12-28T12:00:00Z");
    const ok = { lastObservedAt: "2026-12-28T11:30:00Z", lastFetchedAt: "2026-12-28T11:30:00Z" };
    for (const id of RESEARCH_IDS) {
      expect(feedResearchServeEligible(id, KEYS, false), id).toBe(false);
      expect(evaluateFreshness(id, ok, now, KEYS, false).verdict, id).toBe("UNLICENSED");
      expect(feedPublicEligible(id, KEYS), id).toBe(false);
    }
  });
});
