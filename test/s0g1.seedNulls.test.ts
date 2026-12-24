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

  it("data/markets index rows carry null price-like fields (COMMODITIES stays typed: FD-23)", () => {
    for (const idx of [...INDIAN_INDEXES, ...FOREIGN_INDEXES]) {
      expect(idx.value).toBeNull();
      expect(idx.changePct).toBeNull();
    }
    // COMMODITIES metrics stay typed: FD-23 (B-28) serves heuristic-
    // reference scores on reference data, labelled as such.
    expect(COMMODITIES.length).toBeGreaterThan(0);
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
    // COMMODITIES stay typed (FD-23 heuristic-reference inputs), so
    // their counts still reflect the reference rows.
    expect(summary.commUp).toBe(COMMODITIES.filter((c) => c.changePct > 0).length);
  });

  it("commodity and forex scorers score on reference data (FD-23 heuristic path)", () => {
    const gold = COMMODITIES.find((c) => c.symbol === "GOLD")!;
    expect(scoreGoldRishi(gold).score).not.toBeNull();
    expect(scoreCrudeRishi(gold).score).not.toBeNull();
    expect(scoreRayDalio(gold).score).not.toBeNull();
  });
});

describe("S0G-2 — no positive investment-advice claims in UI copy", () => {
  it("ChatClient no longer promises investment advice (factual wording)", () => {
    const src = readFileSync("components/chat/ChatClient.tsx", "utf8");
    expect(src).not.toMatch(/Get investment advice/i);
    expect(src).toMatch(/Factual market data and analysis/);
  });
});
