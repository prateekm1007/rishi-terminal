/**
 * Founder Order 2 (2026-12-23), C1: the founder states that NSE and BSE
 * permit use of company filings and shareholding data, and that the letter
 * will be shared later. The record must say exactly that — a founder's
 * statement, not a letter this repository has seen — and must not widen to
 * NSE Indices data, which the Auditor Update of the same day records as a
 * separate permission.
 */
import { describe, it, expect } from "vitest";
import {
  FILINGS_DATA_PERMISSION,
  NSE_INDICES_DATA_PERMISSION,
  PRICE_DATA_LICENSE,
} from "@/lib/licensing";

describe("filings and shareholding permission record", () => {
  it("is recorded in the founder's exact words, with no letter claimed", () => {
    expect(FILINGS_DATA_PERMISSION.record).toBe(
      "Founder-confirmed; letter pending archive",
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
    expect(NSE_INDICES_DATA_PERMISSION).toMatchObject({
      record: "Founder-confirmed; letter pending archive",
      letterRef: null,
      covers: ["Nifty 500 TRI", "Nifty 50 constituents"],
    });
    expect(NSE_INDICES_DATA_PERMISSION.authority).not.toBe(FILINGS_DATA_PERMISSION.authority);
    expect(NSE_INDICES_DATA_PERMISSION.covers.join(" ")).not.toMatch(/filing|shareholding/i);
  });

  it("does not borrow the quote letter's reference, and leaves that record alone", () => {
    expect(JSON.stringify(FILINGS_DATA_PERMISSION)).not.toContain("PERM/2026/0847");
    expect(PRICE_DATA_LICENSE.status).toBe("licensed");
    expect(PRICE_DATA_LICENSE.asOf).toBe("2026-10-13");
  });
});
