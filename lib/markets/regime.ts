/**
 * W2.5 (master brief PR-W2) — the ONE world-market regime classifier.
 *
 * Live audit finding (`/pulse?tab=markets`): the GLOBAL REGIME MAP labelled
 * India "Neutral" while the India cards beside it read "Defensive" — the map
 * used a three-bucket rule (>1 Risk-On, <-1 Risk-Off, else Neutral) and the
 * cards used five (>1.5 Risk-On, >0.5 Cautious, <-0.5 Defensive, <-1.5
 * Risk-Off). The same observed move therefore carried two different names on
 * one screen.
 *
 * One band table now decides both surfaces, so a card and its region row
 * cannot disagree. A missing observation is `Unavailable` — the pre-fix map
 * reached "Neutral" for that too, which asserted a flat market nobody
 * observed (Constitution C1/C4).
 */

export type MarketRegime = 'Risk-On' | 'Cautious' | 'Neutral' | 'Defensive' | 'Risk-Off' | 'Unavailable';

export interface RegimeReading {
  regime: MarketRegime;
  /** Flow vocabulary shown beside the regime; null when unobserved. */
  flow: 'Inflow' | 'Moderate In' | 'Sideways' | 'Moderate Out' | 'Outflow' | null;
  color: string;
  /** Absolute observed move, or null when unobserved. */
  magnitude: number | null;
}

/** Bands, highest first — monotone by construction. */
export const REGIME_BANDS: ReadonlyArray<{ atLeast: number; regime: MarketRegime; flow: RegimeReading['flow']; color: string }> = [
  { atLeast: 1.5, regime: 'Risk-On', flow: 'Inflow', color: 'var(--success)' },
  { atLeast: 0.5, regime: 'Cautious', flow: 'Moderate In', color: 'var(--success)' },
  { atLeast: -0.5, regime: 'Neutral', flow: 'Sideways', color: 'var(--text-primary)' },
  { atLeast: -1.5, regime: 'Defensive', flow: 'Moderate Out', color: 'var(--danger)' },
  { atLeast: -Infinity, regime: 'Risk-Off', flow: 'Outflow', color: 'var(--danger)' },
];

export function classifyRegime(changePct: number | null | undefined): RegimeReading {
  if (typeof changePct !== 'number' || !Number.isFinite(changePct)) {
    return { regime: 'Unavailable', flow: null, color: 'var(--text-muted)', magnitude: null };
  }
  for (const band of REGIME_BANDS) {
    if (changePct > band.atLeast) {
      return { regime: band.regime, flow: band.flow, color: band.color, magnitude: Math.abs(changePct) };
    }
  }
  const last = REGIME_BANDS[REGIME_BANDS.length - 1]!;
  return { regime: last.regime, flow: last.flow, color: last.color, magnitude: Math.abs(changePct) };
}

/**
 * A region's status from its members' OBSERVED moves. The average is
 * classified by the same table; with no observed member the region is
 * `Unavailable` and the count of unobserved markets is disclosed, so a
 * region row never silently stands in for markets that did not report.
 */
export function classifyRegion(
  changes: ReadonlyArray<number | null | undefined>,
): { reading: RegimeReading; observed: number; total: number; avgChange: number | null } {
  const observedValues = changes.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const avgChange = observedValues.length > 0
    ? observedValues.reduce((s, v) => s + v, 0) / observedValues.length
    : null;
  return {
    reading: classifyRegime(avgChange),
    observed: observedValues.length,
    total: changes.length,
    avgChange,
  };
}
