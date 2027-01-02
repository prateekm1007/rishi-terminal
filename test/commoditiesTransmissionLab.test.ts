/**
 * Commodities unified v8 — sprint 3 India Transmission Lab (token:
 * commodities-unified-v8-dossier).
 *
 * Every lab is a PURE function in lib/commodities/transmissionLab.ts. The
 * expected values below were hand-computed from the disclosed formula BEFORE
 * the implementation existed (C19 — an independent reference), so a wrong
 * formula cannot pass by agreeing with itself. The fixture numbers are test
 * inputs, never market values.
 *
 * Reference-constants rule (founder brief 2027-01-02): every brief-sourced
 * figure (15% duty = 10% BCD + 5% AIDC; 5.33 MMT SPR; 64.5 commercial days
 * ≈ 74 total vs the 90-day IEA benchmark; 45–50% of crude via Hormuz; +$10/bbl
 * ≈ 0.4–0.5% of GDP as CAD) lives in ONE exported INDIA_REFERENCE constant
 * with `source` and `asOf`, and every result that leans on it says so.
 */
import { describe, expect, it } from "vitest";
import {
  INDIA_REFERENCE,
  OUNCE_GRAMS,
  UNIT_FACTORS,
  landedParityInr,
  crudeShockCad,
  importParityInr,
  agriRealisation,
  defaultLabUnit,
  quoteUnitForRow,
} from "@/lib/commodities/transmissionLab";

describe("INDIA_REFERENCE — the one home of the brief-sourced figures", () => {
  it("carries the brief's figures with a source and an as-of date", () => {
    expect(INDIA_REFERENCE.asOf).toBe("2027-01-02");
    expect(INDIA_REFERENCE.source).toMatch(/founder brief/i);
    // 15% = 10% BCD + 5% AIDC — the split must add up to the total
    expect(INDIA_REFERENCE.precious.dutyBcdPct).toBe(10);
    expect(INDIA_REFERENCE.precious.dutyAidcPct).toBe(5);
    expect(INDIA_REFERENCE.precious.dutyBcdPct + INDIA_REFERENCE.precious.dutyAidcPct).toBe(INDIA_REFERENCE.precious.dutyTotalPct);
    expect(INDIA_REFERENCE.precious.dutyTotalPct).toBe(15);
    expect(INDIA_REFERENCE.energy.sprMmt).toBe(5.33);
    expect(INDIA_REFERENCE.energy.sprCommercialDays).toBe(64.5);
    expect(INDIA_REFERENCE.energy.sprTotalDays).toBe(74);
    expect(INDIA_REFERENCE.energy.ieaBenchmarkDays).toBe(90);
    expect(INDIA_REFERENCE.energy.hormuzSharePct).toEqual({ low: 45, high: 50 });
    expect(INDIA_REFERENCE.energy.crudeShockUsdPerBbl).toBe(10);
    expect(INDIA_REFERENCE.energy.cadPctOfGdp).toEqual({ low: 0.4, high: 0.5 });
  });

  it("declares the CAD coefficient as illustrative", () => {
    expect(INDIA_REFERENCE.energy.cadCoefficientKind).toBe("illustrative");
  });

  it("uses the exact troy-ounce definition and exact unit factors", () => {
    expect(OUNCE_GRAMS).toBe(31.1034768);
    expect(UNIT_FACTORS.tonToKg).toBe(0.001);
    expect(UNIT_FACTORS.lbPerKg).toBe(2.2046226218);
  });
});

describe("precious — landed INR parity (USD/oz ÷ 31.1034768 g × grams × USD/INR × (1 + duty))", () => {
  it("2000 USD/oz, 80 USD/INR, 15% duty → 59,157.37 INR per 10 g", () => {
    // 2000 × 10 × 80 × 1.15 = 1,840,000; ÷ 31.1034768 = 59,157.37 (hand-computed)
    const r = landedParityInr({ usdPerOunce: 2000, usdInr: 80, dutyPct: 15, unit: "10g" });
    expect(r.landedInr).toBeCloseTo(59_157.37, 2);
    expect(r.exDutyInr).toBeCloseTo(51_441.19, 2);
    expect(r.dutyInr).toBeCloseTo(59_157.37 - 51_441.19, 2);
    expect(r.inputs).toEqual({ usdPerOunce: 2000, usdInr: 80, dutyPct: 15, grams: 10 });
    expect(r.formula).toBe("2000 × 10 ÷ 31.1034768 × 80 × 1.15");
  });

  it("ex-duty (0%): 1,600,000 ÷ 31.1034768 = 51,441.19 INR per 10 g, duty portion 0", () => {
    const r = landedParityInr({ usdPerOunce: 2000, usdInr: 80, dutyPct: 0, unit: "10g" });
    expect(r.landedInr).toBeCloseTo(51_441.19, 2);
    expect(r.dutyInr).toBe(0);
  });

  it("scales with the unit: 1 g = a tenth of 10 g; 1 kg = a hundred times 10 g", () => {
    const g = landedParityInr({ usdPerOunce: 2000, usdInr: 80, dutyPct: 15, unit: "g" });
    const kg = landedParityInr({ usdPerOunce: 2000, usdInr: 80, dutyPct: 15, unit: "kg" });
    expect(g.landedInr).toBeCloseTo(5_915.74, 2);
    expect(kg.landedInr).toBeCloseTo(5_915_737, 0);
  });

  it("falls back to no number (null) on a non-positive price, rate or duty", () => {
    expect(landedParityInr({ usdPerOunce: 0, usdInr: 80, dutyPct: 15, unit: "10g" }).landedInr).toBeNull();
    expect(landedParityInr({ usdPerOunce: 2000, usdInr: -1, dutyPct: 15, unit: "10g" }).landedInr).toBeNull();
    expect(landedParityInr({ usdPerOunce: 2000, usdInr: 80, dutyPct: Number.NaN, unit: "10g" }).landedInr).toBeNull();
    expect(landedParityInr({ usdPerOunce: Number.POSITIVE_INFINITY, usdInr: 80, dutyPct: 15, unit: "10g" }).landedInr).toBeNull();
  });

  it("defaults the unit from the row: INR / 10g → 10g, INR / kg → kg, a USD ounce → 10g", () => {
    expect(defaultLabUnit("INR / 10g")).toBe("10g");
    expect(defaultLabUnit("INR / kg")).toBe("kg");
    expect(defaultLabUnit("USD / troy oz")).toBe("10g");
  });
});

describe("energy — crude shock → current-account deficit (illustrative)", () => {
  it("+$10/bbl → 0.4–0.5% of GDP", () => {
    const r = crudeShockCad({ shockUsdPerBbl: 10 });
    expect(r.cadLowPct).toBeCloseTo(0.4, 10);
    expect(r.cadHighPct).toBeCloseTo(0.5, 10);
    expect(r.shockInrPerBbl).toBeNull();
  });

  it("scales linearly with the shock: +5 → 0.2–0.25; +20 → 0.8–1.0; 0 → 0", () => {
    expect(crudeShockCad({ shockUsdPerBbl: 5 }).cadLowPct).toBeCloseTo(0.2, 10);
    expect(crudeShockCad({ shockUsdPerBbl: 5 }).cadHighPct).toBeCloseTo(0.25, 10);
    expect(crudeShockCad({ shockUsdPerBbl: 20 }).cadLowPct).toBeCloseTo(0.8, 10);
    expect(crudeShockCad({ shockUsdPerBbl: 20 }).cadHighPct).toBeCloseTo(1.0, 10);
    expect(crudeShockCad({ shockUsdPerBbl: 0 }).cadLowPct).toBe(0);
    expect(crudeShockCad({ shockUsdPerBbl: 0 }).cadHighPct).toBe(0);
  });

  it("a price fall is symmetric: −$10/bbl → −0.4 to −0.5% of GDP", () => {
    const r = crudeShockCad({ shockUsdPerBbl: -10 });
    expect(r.cadLowPct).toBeCloseTo(-0.4, 10);
    expect(r.cadHighPct).toBeCloseTo(-0.5, 10);
  });

  it("expresses the shock in INR/bbl through the row's implied USD/INR (10 × 83.5 = 835)", () => {
    const r = crudeShockCad({ shockUsdPerBbl: 10, usdInr: 83.5 });
    expect(r.shockInrPerBbl).toBeCloseTo(835, 8);
    expect(crudeShockCad({ shockUsdPerBbl: -10, usdInr: 83.5 }).shockInrPerBbl).toBeCloseTo(-835, 8);
    // a non-positive rate yields no INR line rather than a synthetic one
    expect(crudeShockCad({ shockUsdPerBbl: 10, usdInr: 0 }).shockInrPerBbl).toBeNull();
  });

  it("labels its coefficient illustrative and cites the reference source", () => {
    const r = crudeShockCad({ shockUsdPerBbl: 10 });
    expect(r.coefficientKind).toBe("illustrative");
    expect(r.source).toBe(INDIA_REFERENCE.source);
    expect(r.asOf).toBe(INDIA_REFERENCE.asOf);
    expect(r.formula).toBe("10 ÷ 10 × 0.4 … 10 ÷ 10 × 0.5");
  });

  it("refuses a non-finite shock", () => {
    expect(crudeShockCad({ shockUsdPerBbl: Number.NaN }).cadLowPct).toBeNull();
  });
});

describe("base metals — import parity (USD price × unit factor × USD/INR) with a user power sensitivity", () => {
  it("9000 USD/ton × 0.001 × 80 = 720 INR/kg; power 30% share × +20% → 720 × 1.06 = 763.2", () => {
    const r = importParityInr({ usdPrice: 9000, usdInr: 80, quoteUnit: "ton", powerSharePct: 30, powerChangePct: 20 });
    expect(r.baseInrPerKg).toBeCloseTo(720, 8);
    expect(r.powerAdjustmentPct).toBeCloseTo(6, 10);
    expect(r.adjustedInrPerKg).toBeCloseTo(763.2, 8);
    expect(r.inputs).toEqual({ usdPrice: 9000, usdInr: 80, unitFactor: 0.001, powerSharePct: 30, powerChangePct: 20 });
    expect(r.formula).toBe("9000 × 0.001 × 80 × (1 + 0.30 × 0.20)");
  });

  it("4.5 USD/lb × 2.2046226218 × 80 = 793.66 INR/kg; no power inputs → adjusted equals base", () => {
    const r = importParityInr({ usdPrice: 4.5, usdInr: 80, quoteUnit: "lb", powerSharePct: 0, powerChangePct: 0 });
    expect(r.baseInrPerKg).toBeCloseTo(793.664, 3);
    expect(r.adjustedInrPerKg).toBeCloseTo(793.664, 3);
    expect(r.powerAdjustmentPct).toBe(0);
  });

  it("a power price fall with the same share: 720 × (1 − 0.30 × 0.10) = 698.4", () => {
    const r = importParityInr({ usdPrice: 9000, usdInr: 80, quoteUnit: "ton", powerSharePct: 30, powerChangePct: -10 });
    expect(r.adjustedInrPerKg).toBeCloseTo(698.4, 8);
  });

  it("falls back to no number on a non-positive price or rate", () => {
    expect(importParityInr({ usdPrice: 0, usdInr: 80, quoteUnit: "ton", powerSharePct: 0, powerChangePct: 0 }).baseInrPerKg).toBeNull();
    expect(importParityInr({ usdPrice: 9000, usdInr: 0, quoteUnit: "ton", powerSharePct: 0, powerChangePct: 0 }).baseInrPerKg).toBeNull();
  });

  it("reads the quote unit off the row's unit or parity conversion", () => {
    expect(quoteUnitForRow("USD / ton", null)).toBe("ton");
    expect(quoteUnitForRow("USD / lb", null)).toBe("lb");
    expect(quoteUnitForRow("INR / kg", "USD/ton × 0.001")).toBe("ton");
    expect(quoteUnitForRow("INR / kg", "USD/lb × 2.2046226218 kg⁻¹·lb")).toBe("lb");
    expect(quoteUnitForRow("INR / kg", null)).toBeNull();
  });
});

describe("agriculture — MSP / mandi / export-duty (user-entered; no stored numbers)", () => {
  it("mandi 1800 vs MSP 2000 → −10%; duty 0 → realised 1800", () => {
    const r = agriRealisation({ mspInrPerQuintal: 2000, mandiInrPerQuintal: 1800, exportDutyPct: 0 });
    expect(r.mandiVsMspPct).toBeCloseTo(-10, 10);
    expect(r.exportRealisedInrPerQuintal).toBeCloseTo(1800, 10);
    expect(r.formula).toBe("(1800 − 2000) ÷ 2000 × 100 · 1800 × (1 − 0 ÷ 100)");
  });

  it("mandi 2200 vs MSP 2000 → +10%; duty 40% → realised 2200 × 0.6 = 1320", () => {
    const r = agriRealisation({ mspInrPerQuintal: 2000, mandiInrPerQuintal: 2200, exportDutyPct: 40 });
    expect(r.mandiVsMspPct).toBeCloseTo(10, 10);
    expect(r.exportRealisedInrPerQuintal).toBeCloseTo(1320, 10);
  });

  it("a missing MSP yields no gap (never a division by zero) but still a realised price", () => {
    const r = agriRealisation({ mspInrPerQuintal: 0, mandiInrPerQuintal: 1800, exportDutyPct: 0 });
    expect(r.mandiVsMspPct).toBeNull();
    expect(r.exportRealisedInrPerQuintal).toBeCloseTo(1800, 10);
  });

  it("zero inputs give zero / null — nothing is prefilled from a stored figure", () => {
    const r = agriRealisation({ mspInrPerQuintal: 0, mandiInrPerQuintal: 0, exportDutyPct: 0 });
    expect(r.mandiVsMspPct).toBeNull();
    expect(r.exportRealisedInrPerQuintal).toBe(0);
    expect(r.inputs).toEqual({ mspInrPerQuintal: 0, mandiInrPerQuintal: 0, exportDutyPct: 0 });
  });
});
