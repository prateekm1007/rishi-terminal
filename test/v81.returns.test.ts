/**
 * Phase 0 · slice v81-0.1 — P&L exactness + return terminology + gated
 * historical returns (locked PDF p.4 "RData Truth Layer", p.8 chart gate).
 *
 * Fixture provenance: the numbers below are the PDF's own ACCEPTANCE
 * fixtures ("EXACT MATH: 42/100 · −₹314.00" — p.1, p.4, p.11), not prototype
 * example data. The app code contains none of them; this test pins the
 * shared calculation layer against the locked spec.
 */
import { describe, expect, it } from "vitest";
import {
  dailyPnl,
  formatINR,
  formatSignedINR,
  isUsablePrice,
  toPaise,
} from "@/lib/lab/money";
import {
  gateReturnChart,
  hprDisplay,
  isReturnBarDisplayable,
  RETURN_TERMS,
  RETURN_VERIFICATION_FIELDS,
  type HistoricalReturnBar,
} from "@/lib/lab/returns";

describe("v81 money layer — paise exactness", () => {
  it("toPaise maps paise-precise observations exactly", () => {
    expect(toPaise(2492.4)).toBe(249240);
    expect(toPaise(2461.0)).toBe(246100);
    expect(toPaise(0.01)).toBe(1);
  });

  it("isUsablePrice rejects every non-observation", () => {
    for (const p of [null, undefined, 0, -1, NaN, Infinity]) {
      expect(isUsablePrice(p as unknown as number)).toBe(false);
    }
    expect(isUsablePrice(1)).toBe(true);
  });

  // Founder fix queue 2027-01-01 (defect 5): the rupees part now carries
  // Indian digit grouping (en-IN, 2-2-3) — "₹24,610.00", not "₹24610.00".
  // These pins were updated to the grouped contract (a behavior change
  // in this PR, not a loosened check — test/labCompareIntegrity.test.ts
  // pins the new grouping against the observed live values).
  it("formatSignedINR / formatINR render paise-exact strings", () => {
    expect(formatSignedINR(-31400)).toBe("−₹314.00");
    expect(formatSignedINR(12050)).toBe("+₹120.50");
    expect(formatSignedINR(0)).toBe("₹0.00");
    expect(formatINR(2461000)).toBe("₹24,610.00");
    expect(formatINR(3200)).toBe("₹32.00");
    expect(formatINR(1996800, 0)).toBe("₹19,968");
  });
});

describe("v81 daily P&L — EXACT previous-close basis (PDF acceptance fixture)", () => {
  const tcs = () =>
    dailyPnl({ qty: 10, ltp: 2461.0, prevClose: 2492.4 });

  it("10 × (₹2,461.00 − ₹2,492.40) = −₹314.00 exactly, to the paise", () => {
    const r = tcs();
    expect(r.priced).toBe(true);
    expect(r.paise).toBe(-31400); // −₹314.00
    expect(r.display).toBe("−₹314.00");
  });

  it("rejects the prototype's LTP × |%change| path (−₹310.09 is forbidden)", () => {
    // The PDF's explicit counter-example: 10 × 2461 × 1.26% ≈ 310.09.
    const badPath = 10 * 2461 * 0.0126;
    expect(Math.round(badPath * 100)).not.toBe(-31400);
    // and the correct layer does not depend on the % figure at all:
    expect(tcs().paise).toBe(-31400);
  });

  it("is sign-correct and zero-safe", () => {
    expect(dailyPnl({ qty: 10, ltp: 2500, prevClose: 2492.4 }).paise).toBe(7600); // +₹76.00
    expect(dailyPnl({ qty: 10, ltp: 2492.4, prevClose: 2492.4 }).paise).toBe(0);
    expect(dailyPnl({ qty: 0.5, ltp: 2461, prevClose: 2492.4 }).paise).toBe(-1570); // −₹15.70
  });

  it("missing observation ⇒ null + honest '—', never a fabricated 0.00", () => {
    for (const input of [
      { qty: 10, ltp: 2461, prevClose: null },
      { qty: 10, ltp: undefined, prevClose: 2492.4 },
      { qty: 10, ltp: 0, prevClose: 2492.4 },
      { qty: 10, ltp: 2461, prevClose: 0 },
      { qty: NaN, ltp: 2461, prevClose: 2492.4 },
    ]) {
      const r = dailyPnl(input);
      expect(r.priced).toBe(false);
      expect(r.paise).toBeNull();
      expect(r.display).toBe("—");
    }
  });
});

describe("v81 return terminology — HPR is the default, TWR is labelled, no GIPS claim", () => {
  it("TCS HPR fixture: ₹20,000 cost / ₹24,610 value = +23.05%", () => {
    const r = hprDisplay(20000, 24610);
    expect(r.label).toBe("Holding Period Return");
    expect(r.display).toBe("+23.05%");
  });

  it("cost basis is never a price — zero/unknown cost ⇒ null, not 0.00%", () => {
    expect(hprDisplay(0, 24610).display).toBe("—");
    expect(hprDisplay(-5, 24610).display).toBe("—");
  });

  it("TWR exists only as a distinct label with its requirement; no GIPS claim", () => {
    expect(RETURN_TERMS.twr).not.toBe(RETURN_TERMS.hpr);
    expect(RETURN_TERMS.twrRequires).toMatch(/sub-period/);
    expect(RETURN_TERMS.noGipsClaim).toBe(true);
    // The terminology layer carries no GIPS-compliance assertion in any label.
    for (const s of Object.values(RETURN_TERMS)) {
      if (typeof s === "string") expect(s.toUpperCase()).not.toContain("GIPS");
    }
  });
});

describe("v81 gated historical returns (PDF p.8: unverified hidden, structure locked)", () => {
  const bar = (
    period: HistoricalReturnBar["period"],
    signed: number,
  ): HistoricalReturnBar => ({
    period,
    value: 0.05,
    verifications: signed === -1 ? {} : Object.fromEntries(
      RETURN_VERIFICATION_FIELDS.map((f) => [f, true]),
    ),
  });

  it("a bar is displayable iff ALL SIX fields are signed off", () => {
    expect(isReturnBarDisplayable(bar("1Y", 1))).toBe(true);
    expect(isReturnBarDisplayable(bar("1Y", -1))).toBe(false);
    const partial: HistoricalReturnBar = {
      period: "3Y",
      value: 0.05,
      verifications: {
        start_end_dates: true,
        source_cutoff: true,
        corporate_action_adjustments: true,
        dividend_reinvestment: true,
        currency_inr: true,
        // observed_vs_calculated missing
      },
    };
    expect(isReturnBarDisplayable(partial)).toBe(false);
    // a false field counts as unsigned even when the key is present
    const falseField: HistoricalReturnBar = {
      period: "5Y",
      value: 0.05,
      verifications: Object.fromEntries(
        RETURN_VERIFICATION_FIELDS.map((f) => [f, f !== "currency_inr"]),
      ) as HistoricalReturnBar["verifications"],
    };
    expect(isReturnBarDisplayable(falseField)).toBe(false);
  });

  it("the gate hides unverified bars but keeps the chart structure locked", () => {
    const g = gateReturnChart([bar("1Y", -1), bar("3Y", 1), bar("5Y", -1)]);
    expect(g.structureLocked).toBe(true);
    expect(g.displayable).toEqual(["3Y"]);
    expect(g.hidden).toEqual(["1Y", "5Y"]);
  });

  it("nothing displayable ⇒ honest 'withheld' label, never zero-filled bars", () => {
    const g = gateReturnChart([bar("1Y", -1), bar("3Y", -1), bar("5Y", -1)]);
    expect(g.displayable).toEqual([]);
    expect(g.honestLabel).toMatch(/withheld/);
    expect(g.honestLabel).not.toMatch(/0\.0%/);
  });

  it("the six field names are the PDF's, in the PDF's order", () => {
    expect(RETURN_VERIFICATION_FIELDS).toHaveLength(6);
    expect(RETURN_VERIFICATION_FIELDS[0]).toBe("start_end_dates");
    expect(RETURN_VERIFICATION_FIELDS[5]).toBe("observed_vs_calculated");
  });
});
