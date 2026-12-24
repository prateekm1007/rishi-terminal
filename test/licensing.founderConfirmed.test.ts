/**
 * D2B licensing records (Auditor Update, 2026-12-23; C1).
 *
 * Two SEPARATE founder confirmations, recorded exactly as stated:
 *   1. NSE/BSE filings & shareholding — founder-confirmed; letter pending archive.
 *   2. NSE Indices (Nifty 50 constituents, as in #443, + Nifty 500 TRI) —
 *      founder-confirmed; letter pending archive.
 *
 * Neither letter file has been inspected or archived in this repo, so both
 * records carry `letterRef: null` and neither borrows the inspected NSE
 * quote-API letter (NSE/MD/DATA/PERM/2026/0847, 13 Oct 2026). The two
 * permissions are distinct letters and must not be conflated.
 *
 * The Nifty 500 TRI benchmark slot is defined but NOT WIRED (C21): no
 * source feed is connected on main, so it must stay `unavailable` and
 * return null — never a fabricated or price-only series.
 */
import { describe, it, expect } from "vitest";
import {
  FILINGS_DATA_PERMISSION,
  NSE_INDICES_PERMISSION,
  NIFTY_500_TRI_BENCHMARK,
  PRICE_DATA_LICENSE,
  nifty500TriSeries,
} from "@/lib/licensing";

const RECORD = "founder-confirmed; letter pending archive";
const QUOTE_LETTER_REF = "NSE/MD/DATA/PERM/2026/0847";

describe("D2B — filings & shareholding permission (founder-confirmed)", () => {
  it("records the founder confirmation exactly, with no letter claimed", () => {
    expect(FILINGS_DATA_PERMISSION.record).toBe(RECORD);
    expect(FILINGS_DATA_PERMISSION.letterRef).toBeNull();
    expect(FILINGS_DATA_PERMISSION.asOf).toBe("2026-12-23");
    expect(FILINGS_DATA_PERMISSION.authority).toMatch(/founder/i);
  });

  it("covers NSE and BSE filings and shareholding only", () => {
    expect(FILINGS_DATA_PERMISSION.exchanges).toEqual(["NSE", "BSE"]);
    expect(FILINGS_DATA_PERMISSION.covers).toEqual([
      "company filings",
      "shareholding data",
    ]);
    // Scope boundary only: this letter does not cover NSE Indices data.
    // (It does not say NSE Indices is unpermitted — that is a separate
    // record below.)
    expect(FILINGS_DATA_PERMISSION.covers.join(" ")).not.toMatch(/Nifty|TRI/);
  });

  it("does not borrow the quote letter's reference", () => {
    expect(JSON.stringify(FILINGS_DATA_PERMISSION)).not.toContain(
      QUOTE_LETTER_REF,
    );
  });
});

describe("D2B — NSE Indices permission (founder-confirmed, distinct letter)", () => {
  it("records the founder confirmation exactly, with no letter claimed", () => {
    expect(NSE_INDICES_PERMISSION.record).toBe(RECORD);
    expect(NSE_INDICES_PERMISSION.letterRef).toBeNull();
    expect(NSE_INDICES_PERMISSION.asOf).toBe("2026-12-23");
    expect(NSE_INDICES_PERMISSION.authority).toMatch(/NSE Indices/);
  });

  it("is a distinct record from the filings permission", () => {
    expect(NSE_INDICES_PERMISSION).not.toBe(FILINGS_DATA_PERMISSION);
    expect(NSE_INDICES_PERMISSION.authority).not.toBe(
      FILINGS_DATA_PERMISSION.authority,
    );
    expect(NSE_INDICES_PERMISSION.covers).not.toEqual(
      FILINGS_DATA_PERMISSION.covers,
    );
  });

  it("covers Nifty 50 constituents and Nifty 500 TRI, and nothing else", () => {
    expect(NSE_INDICES_PERMISSION.covers).toEqual([
      "Nifty 50 constituents",
      "Nifty 500 TRI",
    ]);
    expect(NSE_INDICES_PERMISSION.covers.join(" ")).not.toMatch(
      /filing|shareholding|quote/i,
    );
  });

  it("does not borrow the quote letter's reference", () => {
    expect(JSON.stringify(NSE_INDICES_PERMISSION)).not.toContain(
      QUOTE_LETTER_REF,
    );
  });
});

describe("D2B — the inspected price-data letter is untouched", () => {
  it("PRICE_DATA_LICENSE still rests on the 13 Oct 2026 letter", () => {
    expect(PRICE_DATA_LICENSE.status).toBe("licensed");
    expect(PRICE_DATA_LICENSE.asOf).toBe("2026-10-13");
    expect(PRICE_DATA_LICENSE.authority).toContain(QUOTE_LETTER_REF);
  });
});

describe("D2B — Nifty 500 TRI benchmark slot (not wired: no feed connected)", () => {
  it("declares a total-return index, unavailable, with no source", () => {
    expect(NIFTY_500_TRI_BENCHMARK.id).toBe("NIFTY_500_TRI");
    expect(NIFTY_500_TRI_BENCHMARK.label).toBe("Nifty 500 TRI");
    expect(NIFTY_500_TRI_BENCHMARK.kind).toBe("total-return-index");
    expect(NIFTY_500_TRI_BENCHMARK.status).toBe("unavailable");
    expect(NIFTY_500_TRI_BENCHMARK.source).toBeNull();
  });

  it("requires like-for-like total return on both sides (C22)", () => {
    expect(NIFTY_500_TRI_BENCHMARK.totalReturn).toBe(true);
    expect(NIFTY_500_TRI_BENCHMARK.dividendAdjustedStockReturns).toBe(true);
    expect(NIFTY_500_TRI_BENCHMARK.comparison).toBe(
      "total-return-vs-dividend-adjusted-stock-returns",
    );
  });

  it("returns null until a source feed is wired — never a fabricated series", () => {
    expect(nifty500TriSeries()).toBeNull();
  });
});
