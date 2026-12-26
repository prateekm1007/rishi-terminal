/**
 * lib/pulse/regimeGate — the ONE gate for the /pulse evidence tab's
 * "current regime match" badge and the page's shared number formatting
 * (PR-W blind-spot residuals).
 *
 * The badge used to render wherever the static locale data said
 * `regimeMatch: true` — including the "CPI > 5%" card while the page's
 * own CPI indicator read 4.85%. A badge is a claim about the CURRENT
 * regime, so it is now derived from the displayed macro indicators:
 * a card badges only when an indicator value actually establishes its
 * condition. Conditions no displayed indicator can establish (capex
 * streaks, deceleration narratives) never badge — absence of evidence
 * is not a match (C1).
 */

export interface RegimeIndicator {
  label: string;
  value: string;
  unit?: string;
  trend?: string;
}

function indicatorValue(indicators: readonly RegimeIndicator[], label: string): number | null {
  const found = indicators.find((i) => i.label === label);
  if (!found) return null;
  const n = Number.parseFloat(found.value);
  return Number.isFinite(n) ? n : null;
}

/**
 * Whether the evidence card `cardId`'s stated condition is established
 * by the CURRENT displayed indicators. Evaluable conditions only:
 *  - cpi-pharma: CPI Inflation strictly above 5 (%).
 * Every other card's condition (multi-meeting pauses, multi-year capex
 * streaks, qualitative deceleration) is not measurable from the
 * displayed indicator set, so it never badges.
 */
export function evidenceRegimeMatches(
  cardId: string,
  indicators: readonly RegimeIndicator[],
): boolean {
  switch (cardId) {
    case "cpi-pharma": {
      const cpi = indicatorValue(indicators, "CPI Inflation");
      return cpi !== null && cpi > 5;
    }
    default:
      return false;
  }
}

/**
 * Signed percent with a rounded-zero rendered as +0.00%, never -0.00%
 * (a -0.001 observation rounds to 0.00 and must not carry a minus sign).
 * Null/non-finite renders the honest em dash.
 */
export function fmtSignedPct(p: number | null | undefined): string {
  if (p === null || p === undefined || !Number.isFinite(p)) return "—";
  const rounded = Math.round(p * 100) / 100;
  if (rounded === 0) return "+0.00%";
  return (rounded > 0 ? "+" : "") + rounded.toFixed(2) + "%";
}

/**
 * Macro value+unit label: alphabetic units carry their separating space
 * ("658 USD Bn"); symbol units stay attached ("4.85%").
 */
export function valueUnitLabel(value: string, unit: string): string {
  if (!unit) return value;
  return /^\s*[%‰]/.test(unit) ? `${value}${unit}` : `${value} ${unit}`;
}
