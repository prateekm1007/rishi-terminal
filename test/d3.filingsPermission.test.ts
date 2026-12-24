/**
 * Founder Order 2 (2026-12-23), C1: the founder states that NSE and BSE
 * permit use of company filings and shareholding data, and that the letter
 * will be shared later. The record must say exactly that — a founder's
 * statement, not a letter this repository has seen — and must not widen to
 * NSE Indices data, which the Auditor Update of the same day records as a
 * separate permission.
 *
 * D4B reconciliation (2026-12-24, LANE-0): lib/licensing.ts is reconciled
 * to the canonical da09dc2 shape — `NSE_INDICES_PERMISSION` (was
 * NSE_INDICES_DATA_PERMISSION) and the lowercase record string
 * "founder-confirmed; letter pending archive". The canonical contract is
 * pinned by test/licensing.founderConfirmed.test.ts; this file keeps
 * asserting D3's own guarantees against the canonical names.
 */
import { describe, it, expect } from "vitest";
import {
  FILINGS_DATA_PERMISSION,
  NSE_INDICES_PERMISSION,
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

  it("keeps the NSE Indices permission as its own record, also with no letter claimed", () => {
    expect(NSE_INDICES_PERMISSION).toMatchObject({
      record: "founder-confirmed; letter pending archive",
      letterRef: null,
      covers: ["Nifty 50 constituents", "Nifty 500 TRI"],
    });
    expect(NSE_INDICES_PERMISSION.authority).not.toBe(FILINGS_DATA_PERMISSION.authority);
    expect(NSE_INDICES_PERMISSION.covers.join(" ")).not.toMatch(/filing|shareholding/i);
  });

  it("does not borrow the quote letter's reference, and leaves that record alone", () => {
    expect(JSON.stringify(FILINGS_DATA_PERMISSION)).not.toContain("PERM/2026/0847");
    expect(PRICE_DATA_LICENSE.status).toBe("licensed");
    expect(PRICE_DATA_LICENSE.asOf).toBe("2026-10-13");
  });
});
