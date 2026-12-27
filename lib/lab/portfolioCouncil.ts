/**
 * lib/lab/portfolioCouncil — THE portfolio council reading used by the
 * Portfolio Lab overview (Task 3, coder directions 2026-12-27).
 *
 * THE DEFECT: components/lab/OverviewTab.tsx:196 coalesced an unobserved
 * spread to a number —
 *
 *     tensionSpread: row?.tensionSpread ?? 0
 *
 * — which defeated the guard further down that was meant to suppress the
 * panel when nothing had been observed. After F007/D1 the verdict gate
 * suppresses every derived judgement on seed data, so `tensionSpread` is
 * `null` for every holding; the coalesce turned "not observed" into 0,
 * `spreadObserved` became the holding count, the average spread was 0, and
 * the lab told the user **"Strong Consensus — The Council largely agrees.
 * Your portfolio has coherent philosophy and consistent conviction."**
 * about holdings the council never scored. Rule 16 / C36: a null is not a
 * zero, and an unobserved spread is not unanimity.
 *
 * THE RULE PINNED HERE:
 *   - only OBSERVED spreads (`typeof === "number"`) enter the average;
 *   - no observed spread anywhere → `null` (no council reading at all —
 *     the caller renders the honest no-verdict state, never a verdict);
 *   - a REAL spread of exactly 0 IS observed and counts (a genuinely
 *     unanimous panel scores 0 — that is a measurement, not an absence).
 *
 * Pure and client-safe: the tab passes its enriched rows in, the test
 * drives the same function the UI calls.
 */

/** The per-holding inputs this reading needs (a structural subset). */
export interface CouncilHoldingView {
  /** Top-bull Rishi name; null when the verdict gate suppressed it. */
  topBull: string | null;
  /** Top-bear Rishi name; null when the verdict gate suppressed it. */
  topBear: string | null;
  /** Max − min of the panel; null when no spread was observed. */
  tensionSpread: number | null;
}

export interface CouncilReading {
  portfolioBull: string;
  portfolioBear: string;
  /** The average of the OBSERVED spreads, rounded. */
  avgSpread: number;
  spreadLabel: string;
  verdict: string;
  /** How many holdings contributed an observation (≥ 1). */
  observedHoldings: number;
}

const DASH = '\u2014';

/**
 * The portfolio-level council reading, or `null` when no holding carries an
 * observed spread. `null` means "no council verdict", never "consensus 0".
 */
export function computePortfolioCouncil(
  holdings: readonly CouncilHoldingView[],
): CouncilReading | null {
  if (holdings.length === 0) return null;

  const bullCount: Record<string, number> = {};
  const bearCount: Record<string, number> = {};
  let spreadSum = 0;
  let spreadObserved = 0;

  for (const h of holdings) {
    // `—` is the display placeholder for an absent attribution; it is not a
    // Rishi and must never win the "portfolio bull" vote.
    if (h.topBull && h.topBull !== DASH) bullCount[h.topBull] = (bullCount[h.topBull] ?? 0) + 1;
    if (h.topBear && h.topBear !== DASH) bearCount[h.topBear] = (bearCount[h.topBear] ?? 0) + 1;
    // PR-T + Task 3: a null spread is not 0 agreement.
    if (typeof h.tensionSpread === 'number' && Number.isFinite(h.tensionSpread)) {
      spreadSum += h.tensionSpread;
      spreadObserved += 1;
    }
  }

  // No observation anywhere → no reading. This is the branch the `?? 0`
  // coalesce made unreachable.
  if (spreadObserved === 0) return null;

  const portfolioBull = Object.entries(bullCount).sort((a, b) => b[1] - a[1])[0]?.[0] ?? DASH;
  const portfolioBear = Object.entries(bearCount).sort((a, b) => b[1] - a[1])[0]?.[0] ?? DASH;
  const avgSpread = spreadSum / spreadObserved;

  const spreadLabel = avgSpread < 15 ? 'Strong Consensus'
    : avgSpread < 30 ? 'Moderate Divergence'
    : avgSpread < 50 ? 'Philosophical Tension'
    : 'Deep Conflict';

  const verdict =
    avgSpread < 15
      ? 'The Council largely agrees. Your portfolio has coherent philosophy and consistent conviction.'
      : avgSpread < 30
      ? 'The Council is mildly divided. Conviction exists, but a few holdings spark philosophical disagreement.'
      : avgSpread < 50
      ? 'The Council debates intensely. Expect mixed signals across holdings and higher uncertainty.'
      : 'Deep conflict detected. The Council is split sharply—revisit thesis, sizing, and risk limits.';

  return {
    portfolioBull,
    portfolioBear,
    avgSpread: Math.round(avgSpread),
    spreadLabel,
    verdict,
    observedHoldings: spreadObserved,
  };
}
