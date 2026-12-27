// Portfolio-level disagreement reading for the Lab Intelligence tab.
//
// Audit 2026-12-27 (Task 2): an unobserved spread was coerced to 0
// (`row?.tensionSpread ?? 0`) and an empty portfolio averaged to 0, so the
// Disagreement Index rendered "Strong Consensus" over holdings the council
// never scored. Rule (C1 / rule 16): an unobserved value is `null` and is
// NEVER averaged in as zero. Only observed spreads contribute; with none,
// the reading is explicitly "unavailable" with no consensus label.

export type PortfolioSpreadReading = {
  /** Mean of OBSERVED spreads, rounded; null when nothing was observed. */
  avg: number | null;
  /** How many holdings actually contributed an observed spread. */
  observed: number;
  /** Human label for `avg`; null when `avg` is null (never a consensus claim). */
  label: string | null;
};

export function spreadLabelFor(spread: number): string {
  return spread < 20 ? 'Strong Consensus'
    : spread < 40 ? 'Mild Disagreement'
    : spread < 60 ? 'Moderate Disagreement'
    : spread < 80 ? 'Significant Disagreement'
    : 'Sharp Division';
}

export function portfolioSpreadReading(
  spreads: ReadonlyArray<number | null | undefined>,
): PortfolioSpreadReading {
  const observed = spreads.filter(
    (s): s is number => typeof s === 'number' && Number.isFinite(s),
  );
  if (observed.length === 0) return { avg: null, observed: 0, label: null };
  const avg = Math.round(observed.reduce((a, b) => a + b, 0) / observed.length);
  return { avg, observed: observed.length, label: spreadLabelFor(avg) };
}
