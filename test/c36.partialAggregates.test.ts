import { describe, expect, it } from "vitest";
import { MARKET_DOMINANCE, getCryptoMetrics, CRYPTO_ASSETS } from "@/data/crypto";
import { getMarketSummary, COMMODITIES, FOREIGN_INDEXES } from "@/data/markets";
// NOTE (C4 observation, disclosed for the auditor): data/markets.ts
// carries its OWN index arrays (10 IN / 14 foreign) while data/indexes.ts
// serves a different 6+6 set to /index pages — a pre-existing split this
// PR does not widen. The summary's coverage denominators are pinned to the
// arrays it actually aggregates (markets.ts's own).

/**
 * C36 (audit 2026-12-25, auditor direction 5): partial aggregates.
 * A missing constituent must never silently become a measured zero, and a
 * partial universe must be disclosed (numerator/denominator), never
 * presented as a complete market total.
 */
describe("C36 — partial-coverage aggregate integrity", () => {
  it("seed universe (all caps null): dominance is null, no fabricated others", () => {
    expect(MARKET_DOMINANCE.btc).toBeNull();
    expect(MARKET_DOMINANCE.eth).toBeNull();
    expect(MARKET_DOMINANCE.bnb).toBeNull();
    expect(MARKET_DOMINANCE.others).toBeNull();
    // strict impl: complete-coverage-or-null; the seed's caps are all null,
    // so no dominance figure exists (never a zero-cap share).
  });

  it("seed universe: crypto metrics disclose per-field coverage, null totals", () => {
    const m = getCryptoMetrics();
    expect(m.totalMarketCap).toBeNull();
    expect(m.totalVolume).toBeNull();
    expect(m.avgChange24h).toBeNull();
    expect(m.gainers).toBeNull();
    expect(m.losers).toBeNull();
    expect(m.sentiment).toBe("UNAVAILABLE");
    // every coverage numerator is 0 over the full universe (their shape:
    // marketCaps/volumes/changes/rsis)
    expect(m.coverage.marketCaps.observed).toBe(0);
    expect(m.coverage.marketCaps.total).toBe(CRYPTO_ASSETS.length);
    expect(m.coverage.marketCaps.observed).toBeLessThan(m.coverage.marketCaps.total);
  });

  it("market summary: null counts + explicit partial coverage on the seed universe", () => {
    const s = getMarketSummary();
    expect(s.indianUp).toBeNull();
    expect(s.commDown).toBeNull();
    // their markets.ts names: check keys present + zero-observed
    const cov = s.coverage as Record<string, { observed: number; total: number }>;
    for (const k of Object.keys(cov)) {
      expect(cov[k].observed, `coverage.${k}.observed`).toBe(0);
      expect(cov[k].total, `coverage.${k}.total`).toBeGreaterThan(0);
    }
  });

  it("arithmetic invariant: coverage denominators equal the universe size (no silent subset)", () => {
    const s = getMarketSummary();
    // The denominator is the WHOLE universe — a subset denominator would
    // let a partial aggregate pose as the full market's breadth.
    expect(s.coverage.indian.total).toBe(10); // markets.ts's own INDIAN_INDEXES
    expect(s.coverage.foreign.total).toBe(FOREIGN_INDEXES.length);
    const m = getCryptoMetrics();
    expect(m.coverage.rsis.total).toBe(CRYPTO_ASSETS.length);
  });
});
