/**
 * PR-W2 (2026-12-26) — one shared regime vocabulary + threshold bands for
 * the /pulse Markets tab.
 *
 * The live audit caught the Global Regime Map (per-region averages judged
 * at ±1%) contradicting the market cards (per-market closes judged at
 * ±0.5%/±1.5%): "India: Neutral" on the map while the same region's cards
 * read "Cautious"/"Defensive". Both surfaces now derive from this module —
 * same bands, same words — so the summary can never disagree with the
 * cards it summarizes.
 *
 * Descriptive only: a close-move tally is not a regime verdict and none of
 * these words is a positioning claim.
 */

export type WorldRegime =
  | 'Risk-On'
  | 'Cautious'
  | 'Neutral'
  | 'Defensive'
  | 'Risk-Off'
  | 'Unavailable';

export interface MarketRegime {
  regime: WorldRegime;
  flow: string;
}

/**
 * Per-market regime from one observed close move (%).
 * Bands (identical to regionRegime): >1.5 Risk-On, >0.5 Cautious,
 * >= -0.5 Neutral, > -1.5 Defensive, else Risk-Off; missing → Unavailable.
 */
export function marketRegime(change: number | null | undefined): MarketRegime {
  if (typeof change !== 'number' || !Number.isFinite(change)) {
    return { regime: 'Unavailable', flow: '—' };
  }
  if (change > 1.5) return { regime: 'Risk-On', flow: 'Inflow' };
  if (change < -1.5) return { regime: 'Risk-Off', flow: 'Outflow' };
  if (change > 0.5) return { regime: 'Cautious', flow: 'Moderate In' };
  if (change < -0.5) return { regime: 'Defensive', flow: 'Moderate Out' };
  return { regime: 'Neutral', flow: 'Sideways' };
}

/** Region-average status: the SAME bands and vocabulary as marketRegime. */
export function regionRegime(avgChange: number | null | undefined): WorldRegime {
  return marketRegime(avgChange).regime;
}
