/**
 * lib/lab/stressScenarios — the nine X-Ray stress scenarios (locked PDF p.7)
 * and their DOCUMENTED exposure mapping onto a real portfolio.
 *
 * The PDF's p.7 grid is the TCS acceptance example (a 100 % IT book). The
 * scenario MAGNITUDES below are the locked spec's illustrative stress-map
 * values — historical reference shocks, not forecasts — and every surface
 * that renders them must carry the "Illustrative stress map" disclosure.
 * What is computed HERE, per portfolio, is how each shock is applied: a
 * sector shock touches only that sector's weight, a broad-market shock
 * touches the whole equity book, an FX-export shock touches export-oriented
 * sectors, and so on. Nothing is copied from the TCS example.
 */
import type { XRayScenario } from "./whatIf";

export type StressMapping =
  | "BROAD_MARKET"
  | "SECTOR_IT"
  | "MACRO_RATE"
  | "MACRO_GROWTH"
  | "DIRECT_EXPOSURE_OIL"
  | "DIRECT_EXPOSURE_CHINA"
  | "MACRO_VALUATION_LIFT"
  | "FX_EXPORT_TAILWIND";

export interface StressScenarioDef {
  id: string;
  name: string;
  /** Illustrative magnitude from the locked stress map, in percent (−52 = −52 %). */
  referencePct: number;
  mapping: StressMapping;
  /** Plain-language exposure note shown on the card. */
  note: string;
}

/** Sectors treated as IT services / export-oriented for the sector and FX mappings. */
export const IT_SECTORS: readonly string[] = ["IT", "Information Technology", "Technology", "Software", "TECH"];

export const STRESS_SCENARIOS: readonly StressScenarioDef[] = [
  { id: "gfc2008", name: "2008 Global Crisis", referencePct: -52, mapping: "BROAD_MARKET", note: "Broad-market shock" },
  { id: "covid2020", name: "2020 COVID Crash", referencePct: -38, mapping: "BROAD_MARKET", note: "Broad-market shock" },
  { id: "itMinus30", name: "IT Sector −30%", referencePct: -30, mapping: "SECTOR_IT", note: "Sector-specific (IT)" },
  { id: "rates2022", name: "2022 Rate Hike", referencePct: -18, mapping: "MACRO_RATE", note: "Macro / rate shock" },
  { id: "indiaSlowdown", name: "India Slowdown", referencePct: -2, mapping: "MACRO_GROWTH", note: "Macro sensitivity" },
  { id: "oilPlus30", name: "Oil +30%", referencePct: 0, mapping: "DIRECT_EXPOSURE_OIL", note: "Direct oil exposure" },
  { id: "chinaStimulus", name: "China Stimulus", referencePct: 0, mapping: "DIRECT_EXPOSURE_CHINA", note: "Direct China exposure" },
  { id: "fedCuts100", name: "Fed Cuts 100bps", referencePct: 1, mapping: "MACRO_VALUATION_LIFT", note: "Macro valuation lift" },
  { id: "usdinrPlus10", name: "USD/INR +10%", referencePct: 4, mapping: "FX_EXPORT_TAILWIND", note: "FX export tailwind" },
] as const;

export const STRESS_SCENARIO_COUNT = STRESS_SCENARIOS.length;

export interface ExposurePosition {
  sector: string | null;
  /** Weight as a fraction of the portfolio (0–1). Weights should sum to ≈1 over equities. */
  weight: number;
}

export function isItSector(sector: string | null): boolean {
  if (!sector) return false;
  return IT_SECTORS.some((s) => sector.toLowerCase() === s.toLowerCase());
}

/**
 * The share of the portfolio a scenario's shock applies to (0–1). This is the
 * documented exposure mapping; it depends only on sector weights, so it is
 * inspectable and testable, and an unmapped exposure reads as 0.
 */
export function exposureShare(scenario: StressScenarioDef, positions: readonly ExposurePosition[]): number {
  const w = (p: ExposurePosition) => (Number.isFinite(p.weight) && p.weight > 0 ? p.weight : 0);
  switch (scenario.mapping) {
    case "BROAD_MARKET":
    case "MACRO_RATE":
    case "MACRO_GROWTH":
    case "MACRO_VALUATION_LIFT":
      return positions.reduce((s, p) => s + w(p), 0);
    case "SECTOR_IT":
    case "FX_EXPORT_TAILWIND":
      return positions.filter((p) => isItSector(p.sector)).reduce((s, p) => s + w(p), 0);
    case "DIRECT_EXPOSURE_OIL":
    case "DIRECT_EXPOSURE_CHINA":
      // No holdings carry a direct oil / China revenue exposure in the data we
      // hold; the honest applied share is 0 (the PDF's own "Direct IT exp: 0").
      return 0;
    default:
      return 0;
  }
}

/**
 * Build the nine X-Ray scenarios for THIS portfolio: appliedPct is the
 * reference magnitude scaled by the portfolio's exposure share. With no
 * positions every applied shock is 0 — never a copied example value.
 */
export function portfolioStressScenarios(positions: readonly ExposurePosition[]): XRayScenario[] {
  return STRESS_SCENARIOS.map((s) => {
    const share = exposureShare(s, positions);
    const appliedPct = (s.referencePct * Math.min(1, Math.max(0, share))) / 100;
    return { id: s.id, name: s.name, appliedPct, note: `${s.note} · exposure ${(share * 100).toFixed(0)}%` };
  });
}
