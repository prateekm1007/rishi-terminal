// lib/commodities/transmissionLab.ts — Commodities unified v8, sprint 3.
// The India Transmission Lab: four pure calculators, one per asset group,
// each a disclosed derivation (the formula with its inputs substituted is
// returned alongside every result). Client-safe — no React, no I/O.
//
// Reference-constants rule (founder brief 2027-01-02): every brief-sourced
// figure lives in the ONE exported INDIA_REFERENCE constant below, with its
// `source` and `asOf`, and is rendered with that attribution — never as live
// data and never as a literal inside a component. Only the unit definitions
// (the troy ounce in grams, the ton and the pound) and the arithmetic live
// outside it; they are definitions, not figures from the brief.
//
// The crude-shock → current-account coefficient is ILLUSTRATIVE and is typed
// as such: a result carries `coefficientKind: "illustrative"` so no caller
// can present it as an observed elasticity.

export const OUNCE_GRAMS = 31.1034768;

/** Exact unit definitions for the base-metal import parity (USD/ton, USD/lb → INR/kg). */
export const UNIT_FACTORS = { tonToKg: 0.001, lbPerKg: 2.2046226218 } as const;

export type LabUnit = "g" | "10g" | "kg";
const UNIT_GRAMS: Record<LabUnit, number> = { g: 1, "10g": 10, kg: 1000 };

export type QuoteUnit = "ton" | "lb";

export interface IndiaReference {
  /** Where the figures come from — rendered beside every one of them. */
  source: string;
  asOf: string;
  precious: { dutyBcdPct: number; dutyAidcPct: number; dutyTotalPct: number };
  energy: {
    sprMmt: number;
    sprCommercialDays: number;
    sprTotalDays: number;
    ieaBenchmarkDays: number;
    /** Share of India's crude imports that transits the Strait of Hormuz, in percent (a range). */
    hormuzSharePct: { low: number; high: number };
    crudeShockUsdPerBbl: number;
    /** Current-account-deficit impact, in percent of GDP, per `crudeShockUsdPerBbl`. */
    cadPctOfGdp: { low: number; high: number };
    cadCoefficientKind: "illustrative";
  };
}

export const INDIA_REFERENCE: IndiaReference = {
  source: "Founder brief 2027-01-02 (commodities unified v8)",
  asOf: "2027-01-02",
  precious: { dutyBcdPct: 10, dutyAidcPct: 5, dutyTotalPct: 15 },
  energy: {
    sprMmt: 5.33,
    sprCommercialDays: 64.5,
    sprTotalDays: 74,
    ieaBenchmarkDays: 90,
    hormuzSharePct: { low: 45, high: 50 },
    crudeShockUsdPerBbl: 10,
    cadPctOfGdp: { low: 0.4, high: 0.5 },
    cadCoefficientKind: "illustrative",
  },
};

/** A finite number — the only inputs a lab will arithmetic on. */
const fin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Compact, locale-free rendering for the formula line (never a formatted price). */
const n = (v: number): string => String(v);
const pct2 = (v: number): string => (v / 100).toFixed(2);

/** The unit the landed-parity lab opens with, read off the row's quoting unit. */
export function defaultLabUnit(rowUnit: string): LabUnit {
  if (rowUnit.includes("kg")) return "kg";
  return "10g";
}

/** The base-metal quote unit behind a row: its own USD unit, else the parity's disclosed conversion. */
export function quoteUnitForRow(rowUnit: string, parityConversion: string | null): QuoteUnit | null {
  // Registry units are spaced ("USD / ton"); the parity's conversion is not ("USD/ton × 0.001").
  const unit = rowUnit.replace(/\s+/g, "");
  if (unit.includes("/ton")) return "ton";
  if (unit.includes("/lb")) return "lb";
  if (parityConversion?.includes("0.001")) return "ton";
  if (parityConversion?.includes(String(UNIT_FACTORS.lbPerKg))) return "lb";
  return null;
}

// ── Precious: landed INR parity ───────────────────────────────────────────

export interface LandedParityInput {
  /** The international benchmark in USD per troy ounce. */
  usdPerOunce: number;
  usdInr: number;
  /** Total customs duty in percent (the lab's default is INDIA_REFERENCE's 10% BCD + 5% AIDC). */
  dutyPct: number;
  unit: LabUnit;
}

export interface LandedParityResult {
  /** USD/oz ÷ 31.1034768 g × grams × USD/INR × (1 + duty) — null on any unusable input. */
  landedInr: number | null;
  exDutyInr: number | null;
  dutyInr: number | null;
  formula: string;
  inputs: { usdPerOunce: number; usdInr: number; dutyPct: number; grams: number };
}

export function landedParityInr(input: LandedParityInput): LandedParityResult {
  const { usdPerOunce, usdInr, dutyPct, unit } = input;
  const grams = UNIT_GRAMS[unit];
  const usable = fin(usdPerOunce) && usdPerOunce > 0 && fin(usdInr) && usdInr > 0 && fin(dutyPct) && dutyPct >= 0;
  const formula = `${n(usdPerOunce)} × ${n(grams)} ÷ ${OUNCE_GRAMS} × ${n(usdInr)} × ${n(1 + dutyPct / 100)}`;
  const inputs = { usdPerOunce, usdInr, dutyPct, grams };
  if (!usable) return { landedInr: null, exDutyInr: null, dutyInr: null, formula, inputs };
  const exDutyInr = (usdPerOunce / OUNCE_GRAMS) * grams * usdInr;
  const landedInr = exDutyInr * (1 + dutyPct / 100);
  return { landedInr, exDutyInr, dutyInr: landedInr - exDutyInr, formula, inputs };
}

// ── Energy: crude shock → current-account deficit (illustrative) ──────────

export interface CrudeShockInput {
  /** Change in the seaborne crude benchmark, USD per barrel (negative = a price fall). */
  shockUsdPerBbl: number;
  /** The row's implied USD/INR, when it has one — expresses the shock in INR per barrel. */
  usdInr?: number | null;
}

export interface CrudeShockResult {
  cadLowPct: number | null;
  cadHighPct: number | null;
  shockInrPerBbl: number | null;
  coefficientKind: "illustrative";
  source: string;
  asOf: string;
  formula: string;
}

export function crudeShockCad(input: CrudeShockInput): CrudeShockResult {
  const ref = INDIA_REFERENCE.energy;
  const { shockUsdPerBbl, usdInr } = input;
  const usable = fin(shockUsdPerBbl);
  const scale = usable ? shockUsdPerBbl / ref.crudeShockUsdPerBbl : 0;
  const formula = usable
    ? `${n(shockUsdPerBbl)} ÷ ${n(ref.crudeShockUsdPerBbl)} × ${n(ref.cadPctOfGdp.low)} … ${n(shockUsdPerBbl)} ÷ ${n(ref.crudeShockUsdPerBbl)} × ${n(ref.cadPctOfGdp.high)}`
    : "—";
  return {
    cadLowPct: usable ? scale * ref.cadPctOfGdp.low : null,
    cadHighPct: usable ? scale * ref.cadPctOfGdp.high : null,
    shockInrPerBbl: usable && fin(usdInr) && usdInr > 0 ? shockUsdPerBbl * usdInr : null,
    coefficientKind: ref.cadCoefficientKind,
    source: INDIA_REFERENCE.source,
    asOf: INDIA_REFERENCE.asOf,
    formula,
  };
}

// ── Base metals: import parity with a power-cost sensitivity ──────────────

export interface ImportParityInput {
  /** The LME / COMEX benchmark in USD per the quote unit. */
  usdPrice: number;
  usdInr: number;
  quoteUnit: QuoteUnit;
  /** USER-ENTERED: electricity's share of the conversion cost, in percent (no stored coefficient). */
  powerSharePct: number;
  /** USER-ENTERED: change in the power price, in percent. */
  powerChangePct: number;
}

export interface ImportParityResult {
  baseInrPerKg: number | null;
  /** The power-cost adjustment in percent of the base parity (0 when either power input is 0). */
  powerAdjustmentPct: number;
  adjustedInrPerKg: number | null;
  formula: string;
  inputs: { usdPrice: number; usdInr: number; unitFactor: number; powerSharePct: number; powerChangePct: number };
}

export function importParityInr(input: ImportParityInput): ImportParityResult {
  const { usdPrice, usdInr, quoteUnit, powerSharePct, powerChangePct } = input;
  const unitFactor = quoteUnit === "ton" ? UNIT_FACTORS.tonToKg : UNIT_FACTORS.lbPerKg;
  const share = fin(powerSharePct) ? powerSharePct : 0;
  const change = fin(powerChangePct) ? powerChangePct : 0;
  const powerAdjustmentPct = (share * change) / 100;
  const formula = `${n(usdPrice)} × ${unitFactor} × ${n(usdInr)} × (1 + ${pct2(share)} × ${pct2(change)})`;
  const inputs = { usdPrice, usdInr, unitFactor, powerSharePct, powerChangePct };
  if (!(fin(usdPrice) && usdPrice > 0 && fin(usdInr) && usdInr > 0)) {
    return { baseInrPerKg: null, powerAdjustmentPct, adjustedInrPerKg: null, formula, inputs };
  }
  const baseInrPerKg = usdPrice * unitFactor * usdInr;
  return { baseInrPerKg, powerAdjustmentPct, adjustedInrPerKg: baseInrPerKg * (1 + powerAdjustmentPct / 100), formula, inputs };
}

// ── Agriculture: MSP / mandi / export duty (all inputs user-entered) ──────

export interface AgriRealisationInput {
  mspInrPerQuintal: number;
  mandiInrPerQuintal: number;
  exportDutyPct: number;
}

export interface AgriRealisationResult {
  /** (mandi − MSP) ÷ MSP × 100 — null without a positive MSP (never a division by zero). */
  mandiVsMspPct: number | null;
  /** mandi × (1 − duty) — null for a duty outside 0–100%. */
  exportRealisedInrPerQuintal: number | null;
  formula: string;
  inputs: { mspInrPerQuintal: number; mandiInrPerQuintal: number; exportDutyPct: number };
}

export function agriRealisation(input: AgriRealisationInput): AgriRealisationResult {
  const { mspInrPerQuintal, mandiInrPerQuintal, exportDutyPct } = input;
  const usable = fin(mspInrPerQuintal) && fin(mandiInrPerQuintal) && fin(exportDutyPct);
  const gapPart = usable && mspInrPerQuintal > 0
    ? `(${n(mandiInrPerQuintal)} − ${n(mspInrPerQuintal)}) ÷ ${n(mspInrPerQuintal)} × 100`
    : "MSP 0 — no gap";
  const dutyPart = usable ? `${n(mandiInrPerQuintal)} × (1 − ${n(exportDutyPct)} ÷ 100)` : "—";
  const formula = `${gapPart} · ${dutyPart}`;
  const inputs = { mspInrPerQuintal, mandiInrPerQuintal, exportDutyPct };
  if (!usable) return { mandiVsMspPct: null, exportRealisedInrPerQuintal: null, formula, inputs };
  const mandiVsMspPct = mspInrPerQuintal > 0 ? ((mandiInrPerQuintal - mspInrPerQuintal) / mspInrPerQuintal) * 100 : null;
  const dutyOk = exportDutyPct >= 0 && exportDutyPct <= 100;
  return { mandiVsMspPct, exportRealisedInrPerQuintal: dutyOk ? mandiInrPerQuintal * (1 - exportDutyPct / 100) : null, formula, inputs };
}
