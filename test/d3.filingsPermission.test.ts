/**
 * Founder Order 2 (2026-12-23), C1: the founder states that NSE and BSE
 * permit use of company filings and shareholding data, and that the letter
 * will be shared later. The record must say exactly that — a founder's
 * statement, not a letter this repository has seen — and must not widen to
 * NSE Indices data (the canonical record in lib/licensing.ts, da09dc2,
 * covers indices under its own separate permission with letterRef null).
 */
import { describe, it, expect } from "vitest";
import {
  FILINGS_DATA_PERMISSION,
  PRICE_DATA_LICENSE,
} from "@/lib/licensing";

describe("filings and shareholding permission record", () => {
  it("is recorded in the founder's exact words, with no letter claimed", () => {
    expect(FILINGS_DATA_PERMISSION.record).toBe(
      "founder-confirmed; letter pending archive",
    );
    expect(FILINGS_DATA_PERMISSION.letterRef).toBeNull();
    expect(FILINGS_DATA_PERMISSION.asOf).toBe("2026-12-23");
  });

  it("covers NSE and BSE filings and shareholding data only", () => {
    expect(FILINGS_DATA_PERMISSION.exchanges).toEqual(["NSE", "BSE"]);
    expect(FILINGS_DATA_PERMISSION.covers).toEqual([
      "company filings",
      "shareholding data",
    ]);
  });

  it("names the Nifty 500 TRI as NOT covered", () => {
    expect(FILINGS_DATA_PERMISSION.notCovered.join(" ")).toMatch(
      /NSE Indices.*Nifty 500 TRI/,
    );
  });

  it("does not borrow the quote letter's reference, and leaves that record alone", () => {
    expect(JSON.stringify(FILINGS_DATA_PERMISSION)).not.toContain("PERM/2026/0847");
    expect(PRICE_DATA_LICENSE.status).toBe("licensed");
    expect(PRICE_DATA_LICENSE.asOf).toBe("2026-10-13");
  });
});
