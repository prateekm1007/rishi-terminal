/**
 * lib/forex/cip — covered-interest-parity forward derivation (pure).
 *
 * P1-9 (live audit 2026-12-28): /forex/USDINR tab 2 rendered "Unavailable"
 * for every forward tenor because nothing derived forwards and the
 * policy-rate series were absent from the stored macro surface. With the
 * FRED policy fallback feeding /api/macro/live (FEDFUNDS for USD,
 * INDIRLTLT01STM — India 10Y G-Sec — for INR), the forwards are DERIVED,
 * never presented as market quotes: the UI labels every value
 * "CIP-derived from policy rates — not a market quote".
 *
 * Formula: for a pair quoted in QUOTE currency per 1 BASE currency
 * (USDINR = INR per USD), the no-arbitrage forward is
 *
 *   F(t) = S × (1 + r_quote·t) / (1 + r_base·t),  t in years.
 *
 * Any unobserved or degenerate input yields null — never a fabricated
 * number (rule 16).
 */

export interface PolicyRateObs {
  value: number;
  /** Upstream observation period (FRED series date, e.g. "2026-11-01"). */
  asOf: string;
}

/** The tenors /forex tab 2 renders (months). */
export const CIP_TENOR_MONTHS = [1, 3, 6, 12] as const;

/**
 * The policy-rate observation for one currency of the pair. Only USD
 * (FEDFUNDS — effective fed funds) and INR (INDIRLTLT01STM — 10Y G-Sec,
 * the long-term proxy FRED carries for India) have observations today;
 * every other currency honestly maps to null.
 */
export function policyRateForCurrency(
  currency: string,
  usd: PolicyRateObs | null,
  inr: PolicyRateObs | null,
): PolicyRateObs | null {
  if (currency === 'USD') return usd;
  if (currency === 'INR') return inr;
  return null;
}

/**
 * The pair's currencies that have NO observed policy rate (task
 * forex-base-copy, 2026-12-31). The observed series cover USD and INR
 * only, so on /forex/EURINR this is ["EUR"] — and the page's
 * unavailability copy must NAME that currency rather than imply the
 * base is USD ("FRED FEDFUNDS" on a EUR pair was the live defect).
 */
export function missingPolicyRateCurrencies(
  base: string,
  quote: string,
  usd: PolicyRateObs | null,
  inr: PolicyRateObs | null,
): string[] {
  return [...new Set([base, quote])].filter((c) => policyRateForCurrency(c, usd, inr) === null);
}

/**
 * Pure CIP forward. `baseRatePct`/`quoteRatePct` are annualised percentages
 * (e.g. 3.88 for 3.88%); `tenorMonths` > 0. Null on any null, non-finite or
 * non-positive spot, non-finite rate, or non-positive tenor.
 */
export function cipForward(
  spot: number | null,
  baseRatePct: number | null,
  quoteRatePct: number | null,
  tenorMonths: number,
): number | null {
  if (spot === null || baseRatePct === null || quoteRatePct === null) return null;
  if (!Number.isFinite(spot) || !Number.isFinite(baseRatePct) || !Number.isFinite(quoteRatePct)) return null;
  if (!(spot > 0) || !(tenorMonths > 0) || !Number.isFinite(tenorMonths)) return null;
  const t = tenorMonths / 12;
  const rBase = baseRatePct / 100;
  const rQuote = quoteRatePct / 100;
  const denominator = 1 + rBase * t;
  if (!(denominator > 0)) return null;
  const forward = (spot * (1 + rQuote * t)) / denominator;
  return Number.isFinite(forward) && forward > 0 ? forward : null;
}
