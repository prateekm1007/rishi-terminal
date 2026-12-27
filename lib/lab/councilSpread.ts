// lib/lab/councilSpread.ts — T3 (coder directions): the Lab council
// reading over OBSERVED tension spreads only.
//
// A null spread means "the council never scored this holding" (F007:
// derived judgements die with the suppressed consensus). Coercing it
// to 0 (the old `row?.tensionSpread ?? 0`) manufactured agreement:
// every unscored holding counted as a perfect 0 spread and the
// portfolio read "Strong Consensus" over holdings nobody scored.
// The rule here is mechanical: null/undefined/non-finite spreads are
// SKIPPED; a real observed 0 is a genuine observation and counts;
// no observed spread at all means NO council reading (null), never
// a default label.

export interface CouncilReading {
  avgSpread: number;
  spreadLabel: string;
  verdict: string;
}

/** Average of the observed spreads, or null when none was observed. */
export function observedSpreadAverage(
  spreads: readonly (number | null | undefined)[],
): number | null {
  let sum = 0;
  let observed = 0;
  for (const s of spreads) {
    if (typeof s === "number" && Number.isFinite(s)) {
      sum += s;
      observed += 1;
    }
  }
  return observed === 0 ? null : sum / observed;
}

/** The council reading, or null when no spread was observed. */
export function councilReadingForSpreads(
  spreads: readonly (number | null | undefined)[],
): CouncilReading | null {
  const avg = observedSpreadAverage(spreads);
  if (avg === null) return null;
  const avgSpread = Math.round(avg);
  const spreadLabel =
    avg < 15 ? "Strong Consensus"
    : avg < 30 ? "Moderate Divergence"
    : avg < 50 ? "Philosophical Tension"
    : "Deep Conflict";
  const verdict =
    avg < 15
      ? "The Council largely agrees. Your portfolio has coherent philosophy and consistent conviction."
      : avg < 30
      ? "The Council is mildly divided. Conviction exists, but a few holdings spark philosophical disagreement."
      : avg < 50
      ? "The Council debates intensely. Expect mixed signals across holdings and higher uncertainty."
      : "Deep conflict detected. The Council is split sharply—revisit thesis, sizing, and risk limits.";
  return { avgSpread, spreadLabel, verdict };
}
