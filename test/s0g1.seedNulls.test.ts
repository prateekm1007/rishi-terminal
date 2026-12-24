import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GLOBAL_INDEXES, INDIAN_INDEXES, formatIndexValue } from "@/data/indexes";
import { COMMODITIES, FOREIGN_INDEXES, getMarketSummary } from "@/data/markets";
import { scoreGoldRishi } from "@/lib/scoring/scorers/commodity/gold";
import { scoreCrudeRishi } from "@/lib/scoring/scorers/commodity/crude";
import { scoreRayDalio } from "@/lib/scoring/scorers/forex/dalio";

describe("S0G-1 — seed price fields are null (unavailable), never invented levels", () => {
  it("data/indexes rows carry null price-like fields", () => {
    for (const idx of [...INDIAN_INDEXES, ...GLOBAL_INDEXES]) {
      expect(idx.value).toBeNull();
      expect(idx.change).toBeNull();
      expect(idx.changePct).toBeNull();
      expect(idx.high52w).toBeNull();
      expect(idx.low52w).toBeNull();
    }
  });

  it("data/markets index rows carry null price-like fields (COMMODITIES nulled too: S0G-2)", () => {
    for (const idx of [...INDIAN_INDEXES, ...FOREIGN_INDEXES]) {
      expect(idx.value).toBeNull();
      expect(idx.changePct).toBeNull();
    }
    // S0G-2 (Stage 0.1, 2026-12-24 supersedes FD-23/B-28): commodity
    // seed rows carry null numerics; no invented prices.
    for (const c of COMMODITIES) {
      expect(c.price).toBeNull();
      expect(c.changePct).toBeNull();
      expect(c.high52w).toBeNull();
      expect(c.low52w).toBeNull();
    }
  });

  it("formatIndexValue renders Unavailable for null", () => {
    expect(formatIndexValue(null)).toBe("Unavailable");
    expect(formatIndexValue(24850)).toBe("24,850");
  });

  it("getMarketSummary counts no up/down moves on null index data", () => {
    const summary = getMarketSummary();
    expect(summary.indianUp).toBe(0);
    expect(summary.indianDown).toBe(0);
    expect(summary.foreignUp).toBe(0);
    expect(summary.foreignDown).toBe(0);
    // S0G-2: COMMODITIES are null too — no up/down counts on unobserved data.
    expect(summary.commUp).toBe(0);
    expect(summary.commDown).toBe(0);
  });

  it("S0G-2: commodity and forex scorers return score null on unobserved seed rows", () => {
    const gold = COMMODITIES.find((c) => c.symbol === "GOLD")!;
    expect(scoreGoldRishi(gold).score).toBeNull();
    expect(scoreCrudeRishi(gold).score).toBeNull();
    expect(scoreRayDalio(gold).score).toBeNull();
  });
});

describe("S0G-2 — no positive investment-advice claims in UI copy", () => {
  it("ChatClient no longer promises investment advice (factual wording)", () => {
    const src = readFileSync("components/chat/ChatClient.tsx", "utf8");
    expect(src).not.toMatch(/Get investment advice/i);
    expect(src).toMatch(/Factual market data and analysis/);
  });
});
