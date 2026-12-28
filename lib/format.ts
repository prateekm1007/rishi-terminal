/**
 * Shared number formatters (P0-06).
 *
 * Centralised so that components/app render through <DataValue> instead of
 * sprinkling toFixed over market numbers; the remaining per-format rules
 * live here where they can be tested once.
 */

export function formatMetric(value: number | null, digits = 1): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return value.toFixed(digits);
}

/** Crore-scale market cap, e.g. 1234567 → "₹12.3L Cr" style shorthand. */
export function formatCr(value: number | null, digits = 0): string {
  return formatMetric(value, digits);
}

export function formatPct(value: number | null, digits = 1): string {
  return formatMetric(value, digits);
}

/**
 * USD compact scale with thousands separators (round-5 audit, finding 15):
 * "$1950.0B" for a $1.95T asset both hides the magnitude tier and renders
 * without separators. ≥ $1T shows the T tier, ≥ $1B the B tier, and
 * sub-billion values use M/K tiers (a $940M volume is "$940.0M", never a
 * rounded-down "$0B" — P1 fix, live audit 2026-12-28), with Indian
 * grouping so a $195,050,000,000 cap reads $1,95,050.0B rather than
 * $195050000000B-style mush. Returns "—" for non-finite input.
 */
export function formatUsdCompact(value: number | null): string {
  if (value === null || !Number.isFinite(value) || value < 0) return "—";
  if (value >= 1e12) {
    return `$${(value / 1e12).toLocaleString("en-IN", { maximumFractionDigits: 2 })}T`;
  }
  // P1 (live audit 2026-12-28): DOT/POL/SKY volumes under $1B rendered
  // "$0B" — a real $940M volume is not zero. Sub-billion values carry
  // their own tiers (M/K) instead of collapsing to a rounded-down $0B.
  if (value >= 1e9) {
    return `$${(value / 1e9).toLocaleString("en-IN", { maximumFractionDigits: 1 })}B`;
  }
  if (value >= 1e6) {
    return `$${(value / 1e6).toLocaleString("en-IN", { maximumFractionDigits: 1 })}M`;
  }
  if (value >= 1e3) {
    return `$${(value / 1e3).toLocaleString("en-IN", { maximumFractionDigits: 1 })}K`;
  }
  return `$${value.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}
