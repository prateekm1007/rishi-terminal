/**
 * Phase 0 · slice v81-0.5 — What-If Shield (Current/Hypothetical/Persisted,
 * whole units + cash remainder, price-first provenance) & 3×3 X-Ray
 * (locked PDF p.7, p.2 defect #2, p.11 gates "What-If price lookup" and
 * "Whole units + cash remainder").
 *
 * The p.7 worked example (TCS-only ₹24,610; "Add ₹20,000 of India 10Y
 * G-Sec ETF" @ ₹104; NEW VALUE ₹44,610; 55%/45%; 9 X-Ray rows) is the PDF's
 * own acceptance fixture — pinned here, never shipped as app data.
 *
 * SPEC CONFLICT (logged, formula wins): the p.7 "DIVERSIFICATION 58/100"
 * is NOT reproducible under the locked p.5 formula
 * clamp((1 − HHI)/0.9 × 100): a 2-asset portfolio tops out at 55.56
 * (50/50) and the 55/45 example computes 55.0. Ruling requested from the
 * founder — see docs/evidence/phase-zero/phase0-slice-evidence… .md.
 */
import { describe, expect, it } from "vitest";
import { formatINR, toPaise } from "@/lib/lab/money";
import {
  allocateWholeUnits,
  applyXRay,
  diversificationDisplay,
  persistHypothetical,
  simulateWhatIf,
  WHATIF_GUARDRAILS,
  WhatIfNotPriced,
  xRayGrid,
  yieldBasisLabel,
  type PricedUnitPrice,
  type WhatIfCurrent,
  type WhatIfScenario,
  type XRayScenario,
} from "@/lib/lab/whatIf";

const TCS_VALUE_PAISE = toPaise(24_610); // 2,461,000

const current: WhatIfCurrent = {
  valuePaise: TCS_VALUE_PAISE,
  positions: [{ ticker: "TCS", units: 10, valuePaise: TCS_VALUE_PAISE }],
};

const gsecPrice: PricedUnitPrice = {
  rupees: 104,
  provenanceState: "CACHED",
  asOf: "2026-12-29T10:00:00Z",
  source: "nse-quote-cache",
};

const scenario: WhatIfScenario = {
  id: "add-gsec-20k",
  label: "Add ₹20,000 of India 10Y G-Sec ETF",
  ticker: "GS10ETF",
  cashToAddPaise: toPaise(20_000), // 2,000,000
  unitPrice: gsecPrice,
  yieldBasis: { ytmPct: 6.84, notRiskFree: true },
};

function deepFreeze<T>(o: T): T {
  Object.freeze(o);
  for (const v of Object.values(o as Record<string, unknown>)) {
    if (v && typeof v === "object") deepFreeze(v as Record<string, unknown>);
  }
  return o;
}

describe("price-first provenance (defect #2: never '0.00 shares @ ₹0')", () => {
  it("an unresolved price yields a null estimate, never fabricated units", () => {
    const a = allocateWholeUnits(toPaise(20_000), null);
    expect(a).toEqual({
      priced: false,
      reason: "PRICE_UNRESOLVED",
      wholeUnits: null,
      cashRemainderPaise: null,
      fractionalUnits: null,
      investedPaise: null,
    });
  });

  it.each([[0], [NaN], [-5]])(
    "a non-usable price value %i is PRICE_UNRESOLVED",
    (rupees) => {
      const a = allocateWholeUnits(toPaise(20_000), {
        ...gsecPrice,
        rupees,
      });
      expect(a.reason).toBe("PRICE_UNRESOLVED");
      expect(a.wholeUnits).toBeNull();
    },
  );
});

describe("whole units + cash remainder (p.7 example: ₹20,000 @ ₹104)", () => {
  it("192 whole units, ₹32 remainder, 192.31 fractional math, ₹19,968 invested", () => {
    const a = allocateWholeUnits(toPaise(20_000), gsecPrice);
    expect(a.priced).toBe(true);
    expect(a.wholeUnits).toBe(192);
    expect(a.cashRemainderPaise).toBe(3_200); // ₹32.00 — exact to the paise
    expect(a.fractionalUnits).toBe(192.31); // 20,000/104 = 192.3077 → 192.31
    expect(a.investedPaise).toBe(1_996_800); // ₹19,968
  });

  it("the remainder is always in [0, price) and zero when cash divides", () => {
    const exact = allocateWholeUnits(toPaise(208), gsecPrice); // 208 = 2×104
    expect(exact.wholeUnits).toBe(2);
    expect(exact.cashRemainderPaise).toBe(0);
    const odd = allocateWholeUnits(toPaise(1_000), gsecPrice); // 9×104 + 64
    expect(odd.wholeUnits).toBe(9);
    expect(odd.cashRemainderPaise).toBe(6_400);
    expect(odd.cashRemainderPaise).toBeLessThan(toPaise(104));
  });
});

describe("the p.7 NEW VALUE (HYP.) + 55/45 weights", () => {
  const result = simulateWhatIf(current, scenario);

  // Founder fix queue 2027-01-01 (defect 5): the rupees part now carries
  // Indian digit grouping (en-IN, 2-2-3) — the PDF's own p.9 fixture text
  // already writes grouped rupees ("−₹12,797 · …"), so the pins below were
  // updated to the grouped contract (a behavior change in this PR, not a
  // loosened check — test/labCompareIntegrity.test.ts pins the grouping).
  it("hypothetical value = current + FULL cash added (₹44,610)", () => {
    expect(result.hypotheticalValuePaise).toBe(toPaise(44_610));
    expect(result.currentValuePaise).toBe(TCS_VALUE_PAISE);
    expect(formatINR(result.hypotheticalValuePaise, 0)).toBe("₹44,610");
  });

  it("weights display as 55% TCS · 45% G-Sec (fractions stay full precision)", () => {
    const tcs = result.weights.find((w) => w.ticker === "TCS")!;
    const gs = result.weights.find((w) => w.ticker === "GS10ETF")!;
    expect(tcs.displayPct).toBe(55);
    expect(gs.displayPct).toBe(45);
    expect(result.weights.reduce((s, w) => s + w.fraction, 0)).toBeCloseTo(1, 10);
  });
});

describe("diversification — locked formula wins over the p.7 '58' example", () => {
  const result = simulateWhatIf(current, scenario);

  it("current single-asset portfolio diversifies to 0 (HHI = 1)", () => {
    expect(result.diversificationCurrent).toBe(0);
  });

  it("the 55/45 hypothetical computes 55.0 at the 0.1 display unit", () => {
    expect(result.hhiHypothetical).toBeCloseTo(0.5053, 3);
    // (1 − 0.50534)/0.9 × 100 = 54.962…
    expect(result.diversificationHypothetical).toBeGreaterThanOrEqual(54.9);
    expect(result.diversificationHypothetical).toBeLessThanOrEqual(55.1);
    expect(diversificationDisplay(result.diversificationHypothetical)).toBe(55.0);
    expect(result.diversificationDelta).toBe(
      result.diversificationHypothetical, // vs Current = 0
    );
  });

  it("SPEC CONFLICT pinned: 58/100 is unreachable for 2 assets under the locked formula", () => {
    // 2-asset max: 50/50 → HHI 0.5 → (1−0.5)/0.9×100 = 55.5556…
    expect(result.diversificationHypothetical).toBeLessThanOrEqual(
      55.56 + 1e-9,
    );
    expect(result.diversificationHypothetical).not.toBeCloseTo(58, 0);
    // Ruling tracked in docs/evidence/phase-zero (formula wins over example).
  });
});

describe("purity guardrail — previews never mutate saved holdings", () => {
  it("simulateWhatIf on deep-frozen inputs completes and leaves them untouched", () => {
    const frozenCurrent = deepFreeze({
      ...current,
      positions: [{ ...current.positions[0] }],
    });
    const frozenScenario = deepFreeze({
      ...scenario,
      unitPrice: scenario.unitPrice === null ? null : { ...scenario.unitPrice },
      yieldBasis: { ...scenario.yieldBasis! },
    });
    const result = simulateWhatIf(frozenCurrent, frozenScenario); // no throw
    expect(frozenCurrent.valuePaise).toBe(TCS_VALUE_PAISE);
    expect(frozenCurrent.positions[0].units).toBe(10);
    expect(frozenScenario.cashToAddPaise).toBe(toPaise(20_000));
    expect(result).not.toBe(frozenCurrent);
  });

  it("persistHypothetical is the ONLY path to PERSISTED, and it is explicit + pure", () => {
    const result = simulateWhatIf(current, scenario);
    expect(result.state).toBe("HYPOTHETICAL");
    const persisted = persistHypothetical(current, result, scenario);
    expect(persisted.state).toBe("PERSISTED");
    expect(persisted.valuePaise).toBe(toPaise(44_610));
    const tcs = persisted.positions.find((p) => p.ticker === "TCS")!;
    const gs = persisted.positions.find((p) => p.ticker === "GS10ETF")!;
    // Existing position keeps its REAL whole units; the new one carries
    // 192 whole + ₹32 remainder (its value includes the remainder).
    expect(tcs.wholeUnits).toBe(10);
    expect(tcs.valuePaise).toBe(TCS_VALUE_PAISE);
    expect(gs.wholeUnits).toBe(192);
    expect(gs.cashRemainderPaise).toBe(3_200);
    expect(gs.valuePaise).toBe(toPaise(20_000));
    // Saved total = Σ positions.
    expect(persisted.positions.reduce((s, p) => s + p.valuePaise, 0)).toBe(
      persisted.valuePaise,
    );
  });

  it("an unpriced scenario CANNOT be persisted — the save act is refused", () => {
    const s2: WhatIfScenario = { ...scenario, unitPrice: null };
    const r2 = simulateWhatIf(current, s2);
    expect(r2.allocation.reason).toBe("PRICE_UNRESOLVED");
    // "0.00 shares @ ₹0" persisted is the forbidden defect-#2 state.
    expect(() => persistHypothetical(current, r2, s2)).toThrow(WhatIfNotPriced);
  });
});

describe("yield-basis honesty (p.7 '6.84% YTM · Not risk-free (duration risk)')", () => {
  it("a bond rate is never printed bare when duration risk applies", () => {
    expect(yieldBasisLabel({ ytmPct: 6.84, notRiskFree: true })).toBe(
      "6.84% YTM · Not risk-free (duration risk)",
    );
    expect(yieldBasisLabel({ ytmPct: 6.84, notRiskFree: false })).toBe(
      "6.84% YTM",
    );
    expect(yieldBasisLabel({ ytmPct: null, notRiskFree: true })).toBe("—");
  });

  it("the guardrail strings are the PDF's, verbatim", () => {
    expect(WHATIF_GUARDRAILS.previewNeverMutates).toBe(
      "Previewing scenarios never mutates saved holdings.",
    );
    expect(WHATIF_GUARDRAILS.explicitSaveRequired).toBe(
      "Users must explicitly click Save Hypothetical Scenario.",
    );
    expect(WHATIF_GUARDRAILS.durationRisk).toBe(
      "Government securities carry interest-rate/duration price risk.",
    );
  });
});

describe("X-Ray — the p.7 3×3 grid (₹24,610 current, explicit text labels)", () => {
  const X: XRayScenario[] = [
    { id: "dd2008", name: "2008 Global Crisis", appliedPct: -0.52, note: "Broad-market shock" },
    { id: "covid2020", name: "2020 COVID Crash", appliedPct: -0.38, note: "Broad-market shock" },
    { id: "it-30", name: "IT Sector −30%", appliedPct: -0.3, note: "Sector-specific (IT)" },
    { id: "rates2022", name: "2022 Rate Hike", appliedPct: -0.18, note: "Macro / rate shock" },
    { id: "india-slow", name: "India Slowdown", appliedPct: -0.02, note: "Macro sensitivity" },
    { id: "oil30", name: "Oil +30%", appliedPct: 0, note: "Direct IT exp: 0 · No change" },
    { id: "china", name: "China Stimulus", appliedPct: 0, note: "Direct IT exp: 0 · No change" },
    { id: "fed100", name: "Fed Cuts 100bps", appliedPct: 0.01, note: "Macro valuation lift" },
    { id: "usd10", name: "USD/INR +10%", appliedPct: 0.04, note: "FX export tailwind" },
  ];

  it("reproduces all 9 PDF rows to the paise, with the PDF's rupee displays", () => {
    const rows = xRayGrid(TCS_VALUE_PAISE, X);
    expect(rows).toHaveLength(9);
    const [r2008, rcovid, rit, rrate, rslow, roil, rchina, rfed, rfx] = rows;

    // Post-shock values (PDF: ₹11,813 · ₹15,258 · ₹17,227 · ₹20,180 ·
    // ₹24,118 · ₹24,610 · ₹24,610 · ₹24,856 · ₹25,594)
    expect(r2008.valuePaise).toBe(1_181_280);
    expect(rcovid.valuePaise).toBe(1_525_820);
    expect(rit.valuePaise).toBe(1_722_700);
    expect(rrate.valuePaise).toBe(2_018_020);
    expect(rslow.valuePaise).toBe(2_411_780);
    expect(roil.valuePaise).toBe(TCS_VALUE_PAISE);
    expect(rchina.valuePaise).toBe(TCS_VALUE_PAISE);
    expect(rfed.valuePaise).toBe(2_485_610);
    expect(rfx.valuePaise).toBe(2_559_440);
    expect(formatINR(r2008.valuePaise, 0)).toBe("₹11,813");
    expect(formatINR(rcovid.valuePaise, 0)).toBe("₹15,258");

    // Deltas (PDF: −₹12,797 · −₹9,352 · −₹7,383 · −₹4,430 · −₹492 · 0 · 0 ·
    // +₹246 · +₹984)
    expect(r2008.deltaPaise).toBe(-1_279_720);
    expect(rcovid.deltaPaise).toBe(-935_180);
    expect(rit.deltaPaise).toBe(-738_300);
    expect(rrate.deltaPaise).toBe(-442_980);
    expect(rslow.deltaPaise).toBe(-49_220);
    expect(roil.deltaPaise).toBe(0);
    expect(rfx.deltaPaise).toBe(98_440);
    expect(formatINR(Math.abs(r2008.deltaPaise), 0)).toBe("₹12,797");
    expect(formatINR(rfx.deltaPaise, 0)).toBe("₹984");
  });

  it("labels are explicit text, never color-only (LOSS / NEUTRAL / GAIN)", () => {
    const rows = xRayGrid(TCS_VALUE_PAISE, X);
    expect(rows.map((r) => r.label)).toEqual([
      "LOSS", "LOSS", "LOSS", "LOSS", "LOSS",
      "NEUTRAL", "NEUTRAL", "GAIN", "GAIN",
    ]);
    // The NEUTRAL rows are EXACTLY zero delta — the p.7 "Neutral 0.0%" rows.
    for (const r of rows.filter((x) => x.label === "NEUTRAL")) {
      expect(r.deltaPaise).toBe(0);
      expect(r.valuePaise).toBe(TCS_VALUE_PAISE);
    }
  });

  it("applyXRay on a zero-value portfolio stays zero, never NaN", () => {
    expect(applyXRay(0, X[0])).toEqual({
      scenario: X[0],
      valuePaise: 0,
      deltaPaise: 0,
      label: "NEUTRAL",
    });
  });
});
