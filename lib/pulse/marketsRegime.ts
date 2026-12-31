// PR-W2 (49e8b5ff): ONE regime classifier for the Markets tab.
// WorldMarketsGrid previously classified each card with ±0.5/±1.5
// thresholds but the GLOBAL REGIME MAP with ±1 thresholds, so the same
// move read "Neutral" on the map and "Cautious"/"Defensive" on the card.
// Both surfaces now call classifyMarketRegime. Flow counts likewise cover
// OBSERVED markets only — a missing reading is `missing`, never silently
// folded into "neutral" by a `?? 0` coercion.

export type MarketRegimeLabel =
  | 'Risk-On'
  | 'Cautious'
  | 'Neutral'
  | 'Defensive'
  | 'Risk-Off'
  | 'Unavailable';

function observed(change: number | null | undefined): number | null {
  return typeof change === 'number' && Number.isFinite(change) ? change : null;
}

export function classifyMarketRegime(
  change: number | null | undefined,
): MarketRegimeLabel {
  const v = observed(change);
  if (v === null) return 'Unavailable';
  if (v > 1.5) return 'Risk-On';
  if (v > 0.5) return 'Cautious';
  if (v < -1.5) return 'Risk-Off';
  if (v < -0.5) return 'Defensive';
  return 'Neutral';
}

const FLOW_BY_REGIME: Record<MarketRegimeLabel, string> = {
  'Risk-On': 'Inflow',
  Cautious: 'Moderate In',
  Neutral: 'Sideways',
  Defensive: 'Moderate Out',
  'Risk-Off': 'Outflow',
  Unavailable: '—',
};

export function flowForRegime(regime: MarketRegimeLabel): string {
  return FLOW_BY_REGIME[regime];
}

export interface FlowSummary {
  observed: number;
  missing: number;
  inflows: number;
  outflows: number;
  neutral: number;
}

/** Inflow = observed change > +0.5%, outflow = < −0.5% (the same bands as
 *  classifyMarketRegime's Cautious/Defensive edges). Missing readings are
 *  counted separately and never enter any of the three buckets. */
export function summarizeFlows(
  changes: ReadonlyArray<number | null | undefined>,
): FlowSummary {
  const summary: FlowSummary = {
    observed: 0,
    missing: 0,
    inflows: 0,
    outflows: 0,
    neutral: 0,
  };
  for (const c of changes) {
    const v = observed(c);
    if (v === null) {
      summary.missing += 1;
    } else {
      summary.observed += 1;
      if (v > 0.5) summary.inflows += 1;
      else if (v < -0.5) summary.outflows += 1;
      else summary.neutral += 1;
    }
  }
  return summary;
}

export function netFlowLabel(
  s: FlowSummary,
): 'Net Global Inflow' | 'Net Global Outflow' | 'Balanced Flow' | 'Unavailable' {
  if (s.observed === 0) return 'Unavailable';
  if (s.inflows > s.outflows) return 'Net Global Inflow';
  if (s.outflows > s.inflows) return 'Net Global Outflow';
  return 'Balanced Flow';
}

export interface CrossMarketCorrelation {
  /** The qualitative read of the observed US vs India day moves. */
  correlation: 'High' | 'Moderate' | 'Low' | 'Unavailable';
  usTrend: 'Positive' | 'Negative' | 'Unavailable';
  indiaTrend: 'Positive' | 'Negative' | 'Unavailable';
}

/**
 * The Cross-Market Correlation panel (token: pulse-global-sectors). Same
 * arithmetic the /pulse/markets grid computes inline (US avg vs India avg
 * sign and gap), extracted to the ONE regime module so the Global tab's
 * copy cannot drift from it: same-side averages within 1 point read High,
 * same-side beyond that Moderate, opposite sides Low. A side with no
 * observed change answers Unavailable — never a trend from no data.
 */
export function crossMarketCorrelation(
  usChanges: ReadonlyArray<number | null | undefined>,
  indiaChanges: ReadonlyArray<number | null | undefined>,
): CrossMarketCorrelation {
  const us = usChanges.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const india = indiaChanges.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  if (us.length === 0 || india.length === 0) {
    return { correlation: 'Unavailable', usTrend: 'Unavailable', indiaTrend: 'Unavailable' };
  }
  const usAvg = us.reduce((a, b) => a + b, 0) / us.length;
  const indiaAvg = india.reduce((a, b) => a + b, 0) / india.length;
  const correlation = usAvg * indiaAvg > 0 ? (Math.abs(usAvg - indiaAvg) < 1 ? 'High' : 'Moderate') : 'Low';
  return {
    correlation,
    usTrend: usAvg > 0 ? 'Positive' : 'Negative',
    indiaTrend: indiaAvg > 0 ? 'Positive' : 'Negative',
  };
}

/** The IST calendar date of a provider observation timestamp ("23 Dec
 *  2026"), or null when the transport disclosed none / an unparseable
 *  value. The component renders "vs prev close · as of <date>" from this
 *  instead of a bare "24h" that implies a freshness the close may not
 *  have (a Wednesday DAX close read on Saturday is still Wednesday's). */
export function formatAsOfIST(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}
