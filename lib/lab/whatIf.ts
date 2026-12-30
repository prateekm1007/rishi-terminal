/**
 * lib/lab/whatIf — v8.1 What-If Shield & 3×3 X-Ray shared calculation layer
 * (locked PDF p.7 "What-If Shield (Current vs Hypothetical vs Persisted) &
 * 3×3 X-Ray", p.2 defect #2, p.11 gate "What-If price lookup" + "Whole units
 * + cash remainder").
 *
 * Pure, no provider data. The p.7 worked example (TCS-only ₹24,610 current,
 * "Add ₹20,000 of India 10Y G-Sec ETF" @ ₹104) is pinned in
 * test/v81.whatif.test.ts — fixtures, never shipped data.
 *
 * Contract (PDF p.7 + defect #2 fix "Resolve price + provenance first; show
 * whole vs fractional units & cash remainder"):
 *
 *   1. PRICE FIRST. A unit estimate exists only when the observed unit price
 *      is resolved WITH its provenance state (slice 0.3). Unresolved price ⇒
 *      the estimate is null with reason PRICE_UNRESOLVED — the surface shows
 *      "—", never the defect's "0.00 shares @ ₹0".
 *   2. WHOLE UNITS + CASH REMAINDER. wholeUnits = floor(cash/price);
 *      remainder = cash − wholeUnits×price (paise-exact). The fractional
 *      value (cash/price, 2 dp) is published beside it ("192.31 math").
 *   3. NEW VALUE (HYP.) = current value + FULL cash added (invested units
 *      + remainder). The p.7 example: 24,610 + 20,000 = ₹44,610.
 *   4. PURE PREVIEW. `simulateWhatIf` never mutates its inputs; the
 *      Current/Persisted states are only reachable through the explicit
 *      `persistHypothetical` save act ("users must explicitly click Save
 *      Hypothetical Scenario").
 *   5. YIELD HONESTY. A bond YTM line carries "Not risk-free (duration
 *      risk)" whenever duration risk applies — never a bare rate.
 *   6. DIVERSIFICATION comes from the locked p.5 formula
 *      (clamp((1 − HHI)/0.9 × 100)) via lib/lab/resilience.ts. The p.7
 *      example prints 58/100, which is NOT reachable for a 2-asset portfolio
 *      under that formula (max = (1 − 0.5)/0.9 × 100 = 55.56 at 50/50;
 *      55/45 ⇒ HHI 0.505 ⇒ 55.0). Formula wins; the 58 is logged in
 *      docs/evidence/phase-zero as a spec conflict for the founder's ruling.
 *   7. X-RAY. 9 documented stress rows; color is never the sole indicator —
 *      each row carries an explicit LOSS / NEUTRAL / GAIN text label.
 */

import { isUsablePrice, toPaise } from "@/lib/lab/money";
import { hhiFromWeights, normDiversification } from "@/lib/lab/resilience";
import type { ProvenanceState } from "@/lib/lab/metricRegistry";

/* ------------------------------------------------------------------ */
/* Price + provenance (defect #2: resolve FIRST)                       */
/* ------------------------------------------------------------------ */

/** An observed unit price that is only usable together with its badge. */
export interface PricedUnitPrice {
  rupees: number;
  /** The resolved 7-state badge (slice 0.3) — e.g. CACHED, DELAYED. */
  provenanceState: ProvenanceState;
  /** ISO-8601 UTC observation timestamp. */
  asOf: string;
  /** Provider / attribution identifier. */
  source: string;
}

/**
 * Whole-unit allocation of a cash amount at an observed price. Paise-exact.
 * An unpriced (null) or non-usable price yields a null estimate with
 * PRICE_UNRESOLVED — the surface renders "—", never "0.00 shares @ ₹0".
 */
export interface UnitAllocation {
  priced: boolean;
  reason: "OK" | "PRICE_UNRESOLVED";
  /** floor(cash/price) — integer whole units; null when unpriced. */
  wholeUnits: number | null;
  /** cash − wholeUnits×price, paise; 0–price; null when unpriced. */
  cashRemainderPaise: number | null;
  /** cash/price to 2 dp — the "192.31 math" line; null when unpriced. */
  fractionalUnits: number | null;
  /** wholeUnits × price, paise; null when unpriced. */
  investedPaise: number | null;
}

export function allocateWholeUnits(
  cashPaise: number,
  price: PricedUnitPrice | null,
): UnitAllocation {
  if (price === null || !isUsablePrice(price.rupees)) {
    return {
      priced: false,
      reason: "PRICE_UNRESOLVED",
      wholeUnits: null,
      cashRemainderPaise: null,
      fractionalUnits: null,
      investedPaise: null,
    };
  }
  const p = toPaise(price.rupees);
  const wholeUnits = Math.floor(cashPaise / p);
  const investedPaise = wholeUnits * p;
  const cashRemainderPaise = cashPaise - investedPaise;
  const fractionalUnits = Math.round((cashPaise / p) * 100) / 100;
  return {
    priced: true,
    reason: "OK",
    wholeUnits,
    cashRemainderPaise,
    fractionalUnits,
    investedPaise,
  };
}

/* ------------------------------------------------------------------ */
/* What-If scenario + simulation (pure)                                */
/* ------------------------------------------------------------------ */

export interface WhatIfPosition {
  ticker: string;
  units: number;
  /** Market value, paise (integer). */
  valuePaise: number;
}

export interface WhatIfCurrent {
  /** Total current portfolio value, paise. */
  valuePaise: number;
  positions: WhatIfPosition[];
}

export interface WhatIfScenario {
  id: string;
  /** "Add ₹20,000 of India 10Y G-Sec ETF" */
  label: string;
  /** Ticker of the asset being added (not yet a held position). */
  ticker: string;
  cashToAddPaise: number;
  /** Resolved observed price + provenance — null when unresolved. */
  unitPrice: PricedUnitPrice | null;
  /** Bond yield-basis honesty (p.7 "YIELD BASIS"). */
  yieldBasis?: { ytmPct: number | null; notRiskFree: boolean };
}

export type WhatIfState = "CURRENT" | "HYPOTHETICAL" | "PERSISTED";

export interface WhatIfWeightLine {
  ticker: string;
  /** Full-precision fraction of the hypothetical value (0–1). */
  fraction: number;
  /** Integer display percent — the PDF's "55% TCS · 45% G-Sec". */
  displayPct: number;
}

export interface WhatIfResult {
  state: "HYPOTHETICAL";
  /** Input echo — the current (unchanged) state. */
  currentValuePaise: number;
  /** current + FULL cash added (invested + remainder), paise. */
  hypotheticalValuePaise: number;
  allocation: UnitAllocation;
  weights: WhatIfWeightLine[];
  /** HHI over the hypothetical holdings (cash remainder sits with the new position). */
  hhiHypothetical: number;
  /** Locked p.5 formula, full precision. */
  diversificationHypothetical: number;
  /** Same formula over the CURRENT holdings. */
  diversificationCurrent: number;
  /** Hypothetical − current, full precision (the PDF's "pts vs Current"). */
  diversificationDelta: number;
}

const r1 = (x: number): number => Math.round(x * 10) / 10;

/** Diversification display value at the PDF's 0.1 unit. */
export function diversificationDisplay(full: number): number {
  return r1(full);
}

function hhiOf(current: WhatIfCurrent): number {
  const values = current.positions.map((p) => p.valuePaise);
  return hhiFromWeights(values);
}

/**
 * Preview a hypothetical add-on scenario. PURE: no input is mutated and the
 * saved (Current / Persisted) holdings are never touched — the guardrail
 * "Previewing scenarios never mutates saved holdings".
 */
export function simulateWhatIf(
  current: WhatIfCurrent,
  scenario: WhatIfScenario,
): WhatIfResult {
  const allocation = allocateWholeUnits(
    scenario.cashToAddPaise,
    scenario.unitPrice,
  );

  // NEW VALUE (HYP.) = current + the FULL cash added (units + remainder).
  const hypotheticalValuePaise = current.valuePaise + scenario.cashToAddPaise;

  // Weights: existing positions at market value; the added ticker carries the
  // full cash added (invested units + cash remainder — the p.7 example's
  // 45% G-Sec is 20,000 / 44,610, not 19,968 / 44,610).
  const lines: WhatIfWeightLine[] = current.positions.map((p) => ({
    ticker: p.ticker,
    fraction: p.valuePaise / hypotheticalValuePaise,
    displayPct: Math.round((p.valuePaise / hypotheticalValuePaise) * 100),
  }));
  lines.push({
    ticker: scenario.ticker,
    fraction: scenario.cashToAddPaise / hypotheticalValuePaise,
    displayPct: Math.round((scenario.cashToAddPaise / hypotheticalValuePaise) * 100),
  });

  const hhiHypothetical = hhiFromWeights([
    ...current.positions.map((p) => p.valuePaise),
    scenario.cashToAddPaise,
  ]);
  const diversificationCurrent = normDiversification(hhiOf(current));
  const diversificationHypothetical = normDiversification(hhiHypothetical);

  return {
    state: "HYPOTHETICAL",
    currentValuePaise: current.valuePaise,
    hypotheticalValuePaise,
    allocation,
    weights: lines,
    hhiHypothetical,
    diversificationHypothetical,
    diversificationCurrent,
    diversificationDelta: diversificationHypothetical - diversificationCurrent,
  };
}

/**
 * An unpriced scenario cannot be persisted: price + provenance are the
 * precondition (p.2 defect #2 "Resolve price + provenance first"). Saving
 * "0.00 shares @ ₹0" is exactly the defect — the save act is refused.
 */
export class WhatIfNotPriced extends Error {
  constructor(scenarioId: string) {
    super(
      `What-If scenario '${scenarioId}' cannot be persisted: the unit price was never resolved with provenance.`,
    );
    this.name = "WhatIfNotPriced";
  }
}

/**
 * The explicit save act: only this promotes a hypothetical to Persisted.
 * "users must explicitly click Save Hypothetical Scenario." Existing
 * positions keep their real whole-unit quantities; the added position
 * carries its whole units + cash remainder, and its value includes the
 * remainder (the p.7 NEW VALUE counts the full cash added). Refused when
 * the price was never resolved ({@link WhatIfNotPriced}).
 */
export function persistHypothetical(
  current: WhatIfCurrent,
  result: WhatIfResult,
  scenario: WhatIfScenario,
): WhatIfPersisted {
  if (!result.allocation.priced) {
    throw new WhatIfNotPriced(scenario.id);
  }
  return {
    state: "PERSISTED",
    valuePaise: result.hypotheticalValuePaise,
    positions: [
      ...current.positions.map((p) => ({
        ticker: p.ticker,
        wholeUnits: p.units,
        cashRemainderPaise: 0,
        valuePaise: p.valuePaise,
      })),
      {
        ticker: scenario.ticker,
        wholeUnits: result.allocation.wholeUnits ?? 0,
        cashRemainderPaise: result.allocation.cashRemainderPaise ?? 0,
        valuePaise: scenario.cashToAddPaise,
      },
    ],
  };
}

export interface WhatIfPersisted {
  state: "PERSISTED";
  valuePaise: number;
  positions: Array<{
    ticker: string;
    wholeUnits: number;
    cashRemainderPaise: number;
    valuePaise: number;
  }>;
}

/* ------------------------------------------------------------------ */
/* Yield-basis honesty (p.7 "6.84% YTM · Not risk-free (duration risk)") */
/* ------------------------------------------------------------------ */

/**
 * A bond YTM line is never a bare rate: when the instrument carries
 * duration risk the label says so. ytmPct null ⇒ "—" (no fabricated rate).
 */
export function yieldBasisLabel(y: {
  ytmPct: number | null;
  notRiskFree: boolean;
}): string {
  if (y.ytmPct === null) return "—";
  const base = `${y.ytmPct.toFixed(2)}% YTM`;
  return y.notRiskFree ? `${base} · Not risk-free (duration risk)` : base;
}

/* ------------------------------------------------------------------ */
/* Guardrails (verbatim PDF p.7)                                       */
/* ------------------------------------------------------------------ */

export const WHATIF_GUARDRAILS = {
  previewNeverMutates: "Previewing scenarios never mutates saved holdings.",
  explicitSaveRequired:
    "Users must explicitly click Save Hypothetical Scenario.",
  durationRisk:
    "Government securities carry interest-rate/duration price risk.",
} as const;

/* ------------------------------------------------------------------ */
/* X-Ray — 9 documented stress rows (p.7 3×3 grid)                    */
/* ------------------------------------------------------------------ */

export interface XRayScenario {
  id: string;
  /** "2008 Global Crisis" */
  name: string;
  /**
   * Net documented effect on the portfolio value as a fraction (−0.52 …
   * +0.04, 0). The exposure mapping (which shock touches which assets and
   * by how much) is documented DATA; this is its pre-baked consequence.
   */
  appliedPct: number;
  /** "Broad-market shock" / "Direct IT exp: 0" — the explicit text note. */
  note: string;
}

export type XRayLabel = "LOSS" | "NEUTRAL" | "GAIN";

export interface XRayRow {
  scenario: XRayScenario;
  /** Post-shock value, paise. */
  valuePaise: number;
  /** Post − current, paise (signed). */
  deltaPaise: number;
  /**
   * Explicit text label — color is never the sole indicator (a11y).
   * NEUTRAL is exactly zero delta (the p.7 "Neutral 0.0%" rows).
   */
  label: XRayLabel;
}

/** Apply one documented shock to a portfolio value (paise-exact). */
export function applyXRay(valuePaise: number, s: XRayScenario): XRayRow {
  const post = Math.round(valuePaise * (1 + s.appliedPct));
  const delta = post - valuePaise;
  const label: XRayLabel =
    delta < 0 ? "LOSS" : delta > 0 ? "GAIN" : "NEUTRAL";
  return { scenario: s, valuePaise: post, deltaPaise: delta, label };
}

/** The full 3×3 grid over one portfolio value, in the PDF's row order. */
export function xRayGrid(
  valuePaise: number,
  scenarios: XRayScenario[],
): XRayRow[] {
  return scenarios.map((s) => applyXRay(valuePaise, s));
}
