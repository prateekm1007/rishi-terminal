/**
 * lib/lab/returns — v8.1 return-terminology contract (locked PDF p.4
 * "RETURN TERMINOLOGY TIGHTENED (NO GIPS CLAIM)" + p.8 "1Y/3Y/5Y RETURNS —
 * Gated · Unverified Hidden").
 *
 * 1. The only default period-return label is HOLDING PERIOD RETURN. It is a
 *    plain (value − cost) / cost — NOT a Time-Weighted Return. TWR may be
 *    shown ONLY with a documented sub-period valuation chain, geometrically
 *    linked, and it always carries its own distinct label. No GIPS
 *    compliance claim, ever.
 * 2. Historical (1Y/3Y/5Y) measured returns are gated: six verification
 *    fields must all be signed off before a single bar may render. Until
 *    then the chart STRUCTURE stays locked and the numbers are withheld —
 *    "honest unavailable state, do not display unverified figures" (PDF p.8).
 */

import { formatPct } from "./money";

/** Cost-basis ratio. null when cost is not usable — never 0% by stand-in. */
export function holdingPeriodRatio(costBasis: number, marketValue: number): number | null {
  if (!Number.isFinite(costBasis) || !Number.isFinite(marketValue) || costBasis <= 0) {
    return null;
  }
  return (marketValue - costBasis) / costBasis;
}

export const RETURN_TERMS = {
  hpr: "Holding Period Return",
  twr: "Time-Weighted Return",
  /** TWR is only legitimate with a documented, geometrically-linked chain. */
  twrRequires: "documented sub-period valuations, geometrically linked",
  noGipsClaim: true,
} as const;

export function hprDisplay(costBasis: number, marketValue: number): {
  ratio: number | null;
  display: string;
  label: string;
} {
  const ratio = holdingPeriodRatio(costBasis, marketValue);
  return {
    ratio,
    display: ratio === null ? "—" : formatPct(ratio),
    label: RETURN_TERMS.hpr,
  };
}

/**
 * The six verification fields that must ALL be signed off before measured
 * historical return bars may render (PDF p.8, verbatim order):
 *   1. start/end dates
 *   2. source & cutoff
 *   3. corporate-action adjustments
 *   4. dividend reinvestment
 *   5. currency (INR)
 *   6. observed vs calculated
 */
export const RETURN_VERIFICATION_FIELDS = [
  "start_end_dates",
  "source_cutoff",
  "corporate_action_adjustments",
  "dividend_reinvestment",
  "currency_inr",
  "observed_vs_calculated",
] as const;

export type ReturnVerificationField = (typeof RETURN_VERIFICATION_FIELDS)[number];

export interface HistoricalReturnBar {
  period: "1Y" | "3Y" | "5Y";
  value: number; // the measured ratio, only meaningful when displayable
  verifications: Partial<Record<ReturnVerificationField, boolean>>;
}

export function isReturnBarDisplayable(bar: HistoricalReturnBar): boolean {
  return RETURN_VERIFICATION_FIELDS.every(
    (f) => bar.verifications[f] === true,
  );
}

export interface GatedReturnChart {
  /** The chart slot is always locked — never a blank collapse (PDF p.8). */
  structureLocked: true;
  /** Which periods may show numbers; the rest render the honest state. */
  displayable: Array<HistoricalReturnBar["period"]>;
  hidden: Array<HistoricalReturnBar["period"]>;
  /** The user-facing state when nothing is displayable. */
  honestLabel: string;
}

/**
 * The gate decision for a 1Y/3Y/5Y chart. Unverified bars are HIDDEN, not
 * zero-filled and not shown with estimated numbers.
 */
export function gateReturnChart(bars: HistoricalReturnBar[]): GatedReturnChart {
  const displayable = bars.filter(isReturnBarDisplayable).map((b) => b.period);
  const hidden = bars
    .filter((b) => !isReturnBarDisplayable(b))
    .map((b) => b.period);
  return {
    structureLocked: true,
    displayable,
    hidden,
    honestLabel:
      displayable.length === 0
        ? "Measured returns withheld — verification incomplete."
        : "Unverified periods withheld — see verification fields.",
  };
}
