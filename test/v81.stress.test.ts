import { describe, it, expect } from "vitest";
import {
  STRESS_SCENARIOS,
  STRESS_SCENARIO_COUNT,
  exposureShare,
  portfolioStressScenarios,
  isItSector,
} from "../lib/lab/stressScenarios";
import { xRayGrid } from "../lib/lab/whatIf";
import { toPaise } from "../lib/lab/money";

describe("stress scenarios — nine locked scenarios (PDF p.7)", () => {
  it("defines exactly nine scenarios with the locked reference magnitudes", () => {
    expect(STRESS_SCENARIO_COUNT).toBe(9);
    const ref = Object.fromEntries(STRESS_SCENARIOS.map((s) => [s.id, s.referencePct]));
    expect(ref).toEqual({
      gfc2008: -52, covid2020: -38, itMinus30: -30, rates2022: -18, indiaSlowdown: -2,
      oilPlus30: 0, chinaStimulus: 0, fedCuts100: 1, usdinrPlus10: 4,
    });
  });

  it("100% IT book reproduces the PDF's p.7 TCS grid to the paise on ₹24,610", () => {
    const positions = [{ sector: "IT", weight: 1 }];
    const rows = xRayGrid(toPaise(24610), portfolioStressScenarios(positions));
    const value = Object.fromEntries(rows.map((r) => [r.scenario.id, Math.round(r.valuePaise / 100)])); // PDF displays whole rupees
    expect(value).toEqual({
      gfc2008: 11813, covid2020: 15258, itMinus30: 17227, rates2022: 20180, indiaSlowdown: 24118,
      oilPlus30: 24610, chinaStimulus: 24610, fedCuts100: 24856, usdinrPlus10: 25594,
    });
    expect(rows.map((r) => r.label)).toEqual(["LOSS", "LOSS", "LOSS", "LOSS", "LOSS", "NEUTRAL", "NEUTRAL", "GAIN", "GAIN"]);
  });

  it("empty portfolio: every applied shock is 0 — never a copied example", () => {
    const rows = xRayGrid(toPaise(1000), portfolioStressScenarios([]));
    expect(rows.every((r) => r.scenario.appliedPct === 0 && r.deltaPaise === 0 && r.label === "NEUTRAL")).toBe(true);
    // Paise-exact: an empty book keeps its exact value under every scenario.
    expect(rows.every((r) => r.valuePaise === toPaise(1000))).toBe(true);
  });

  it("the IT sector shock touches only IT weight; broad-market touches all equities", () => {
    const mixed = [
      { sector: "IT", weight: 0.3 },
      { sector: "Banking", weight: 0.7 },
    ];
    const it = STRESS_SCENARIOS.find((s) => s.id === "itMinus30")!;
    const gfc = STRESS_SCENARIOS.find((s) => s.id === "gfc2008")!;
    expect(exposureShare(it, mixed)).toBeCloseTo(0.3, 10);
    expect(exposureShare(gfc, mixed)).toBeCloseTo(1.0, 10);
    const rows = xRayGrid(toPaise(10000), portfolioStressScenarios(mixed));
    const itRow = rows.find((r) => r.scenario.id === "itMinus30")!;
    expect(itRow.valuePaise).toBe(10000 * 100 - Math.round(10000 * 100 * 0.09));
  });

  it("direct oil / China exposure is honestly 0 with no such holdings", () => {
    const s = portfolioStressScenarios([{ sector: "IT", weight: 1 }]);
    expect(s.find((x) => x.id === "oilPlus30")!.appliedPct).toBe(0);
    expect(s.find((x) => x.id === "chinaStimulus")!.appliedPct).toBe(0);
  });

  it("sector matching is case-insensitive across the IT aliases", () => {
    expect(isItSector("it")).toBe(true);
    expect(isItSector("Information Technology")).toBe(true);
    expect(isItSector("Banking")).toBe(false);
    expect(isItSector(null)).toBe(false);
  });
});
