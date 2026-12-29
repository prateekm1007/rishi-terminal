// test/licensingRegisterReconciliation.test.ts — the register/agreement
// reconciliation (owner order 2026-12-29): the research-tier register rows
// and the founder's recorded general permission must AGREE, while nothing
// is silently promoted to LICENSED.
import { describe, expect, it } from "vitest";
import { FEED_LICENCE_REGISTER, feedPublicEligible } from "@/lib/licensing";

const RESEARCH_QUOTE_ROWS = [
  "fmp-quotes",
  "finnhub-quotes",
  "alphavantage-quotes",
  "twelvedata-quotes",
  "coingecko-demo-crypto",
] as const;

describe("licensing register reconciliation (2026-12-29)", () => {
  it("the research-tier quote rows carry the founder-confirmed status, not 'unlicensed'", () => {
    for (const id of RESEARCH_QUOTE_ROWS) {
      const row = FEED_LICENCE_REGISTER.find(r => r.id === id);
      expect(row, id).toBeTruthy();
      expect(row!.display, `${id} display`).toBe("founder-confirmed; letter pending archive");
    }
  });

  it("NOTHING is promoted: publicSurface false, derived unlicensed, storage false", () => {
    for (const id of RESEARCH_QUOTE_ROWS) {
      const row = FEED_LICENCE_REGISTER.find(r => r.id === id)!;
      expect(row.publicSurface, `${id} publicSurface`).toBe(false);
      expect(row.derived, `${id} derived`).toBe("unlicensed");
      expect(row.storage, `${id} storage`).toBe(false);
    }
  });

  it("the licensed-only surface gate still EXCLUDES every research row (no silent promotion)", () => {
    for (const id of RESEARCH_QUOTE_ROWS) {
      // the gate requires display === "licensed" — the founder-confirmed
      // status must not open it
      expect(feedPublicEligible(id, new Set(["FMP_API_KEY", "FINNHUB_API_KEY", "ALPHA_VANTAGE_API_KEY", "TWELVE_DATA_API_KEY", "COINGECKO_DEMO_API_KEY", "CMC_API_KEY"])), `${id} must not serve publicly`).toBe(false);
    }
  });

  it("the truly-licensed row still passes the same gate (the check still bites)", () => {
    expect(feedPublicEligible("cmc-crypto", new Set(["CMC_API_KEY"]))).toBe(true);
  });

  it("the un-keyed public rows keep their honest statuses (not part of the founder-keyed six)", () => {
    for (const id of ["coingecko-crypto-public", "rbi-dbie-macro"]) {
      const row = FEED_LICENCE_REGISTER.find(r => r.id === id);
      expect(row, id).toBeTruthy();
      expect(row!.display, id).toBe("unlicensed");
    }
  });
});
