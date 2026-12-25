import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GLOBAL_INDEXES, INDIAN_INDEXES, formatIndexValue } from "@/data/indexes";
import { COMMODITIES, FOREIGN_INDEXES, getMarketSummary } from "@/data/markets";
import { CRYPTO_ASSETS, CRYPTO_ONCHAIN, getCryptoMetrics } from "@/data/crypto";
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
    // S0G-2: commodity seed rows carry null numerics; no invented
    // prices. (FD-23 remains in effect — see FOUNDER DECISION NEEDED
    // in docs/FOUNDER_DECISIONS.md; no auditor supersession.)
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

  it("getMarketSummary reports UNAVAILABLE (null) up/down counts on null data — never a measured zero", () => {
    const summary = getMarketSummary();
    // S0G audit (C1): with no observations the counts are null
    // (unavailable) — 0 would be a fabricated "everything fell".
    expect(summary.indianUp).toBeNull();
    expect(summary.indianDown).toBeNull();
    expect(summary.foreignUp).toBeNull();
    expect(summary.foreignDown).toBeNull();
    // S0G-2: COMMODITIES are null too — unavailable, not zero.
    expect(summary.commUp).toBeNull();
    expect(summary.commDown).toBeNull();
  });

  it("CRYPTO_ONCHAIN carries no ungrounded numeric metrics (all null until a sourced feed lands)", () => {
    expect(Object.keys(CRYPTO_ONCHAIN).sort()).toEqual(CRYPTO_ASSETS.map((c) => c.symbol).sort());
    for (const [symbol, row] of Object.entries(CRYPTO_ONCHAIN)) {
      // Dominance derives from caps; with every cap unobserved it is
      // null too — never a fabricated 0.0%.
      expect(row.dominance, `${symbol} dominance`).toBeNull();
      for (const field of ["fundingRate", "openInterest", "exchangeNetflow", "mvrv", "tvl", "activeAddresses"] as const) {
        expect(row[field] ?? null, `${symbol}.${field}`).toBeNull();
      }
    }
  });

  it("getCryptoMetrics reports a fully unavailable whole response on unobserved data — never measured zeros", () => {
    const m = getCryptoMetrics();
    expect(m.totalMarketCap).toBeNull();
    expect(m.totalVolume).toBeNull();
    expect(m.avgChange24h).toBeNull();
    expect(m.avgRSI).toBeNull();
    expect(m.gainers).toBeNull();
    expect(m.losers).toBeNull();
    expect(m.sentiment).toBe("UNAVAILABLE");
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
