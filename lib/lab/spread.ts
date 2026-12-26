/**
 * W3.4 (master brief PR-W3) — the ONE reading of the council's tension
 * spread.
 *
 * Live audit finding: `/lab` Overview and Intelligence both reported
 * "Spread: 0" beside "0/100 Low Conviction" and the headline "Strong
 * Consensus" for a portfolio whose every holding is seed data. Nothing
 * was observed, so nothing agreed: the tabs were averaging `null` in as
 * 0 (`row?.tensionSpread ?? 0`) and then labelling the fabricated zero.
 *
 * The two tabs also carried DIFFERENT band tables (Overview: 15/30/50;
 * Intelligence: 20/40/60/80), so the same portfolio could read "Mild
 * Divergence" on one tab and "Strong Consensus" on the other. Constitution
 * C4 (one source of truth per concept) and C1 (missing is `—`, never 0):
 * one monotone band table, and a null spread is a MISSING reading with no
 * label and no verdict sentence.
 */

export interface SpreadReading {
  /** false when no row carried a finite spread — nothing was observed. */
  available: boolean;
  /** Null when unavailable; otherwise the rounded mean spread. */
  value: number | null;
  label: string;
  color: string;
  /** The one-sentence verdict; null when unavailable. */
  verdict: string | null;
}

export const SPREAD_UNAVAILABLE_LABEL = 'No observed spread';
export const SPREAD_UNAVAILABLE_VERDICT =
  'No holding carries a scored verdict yet, so the Council has not spoken on this book. No agreement is claimed.';

/** Bands, lowest first — monotone by construction (auditable thresholds). */
export const SPREAD_BANDS: ReadonlyArray<{
  below: number;
  label: string;
  color: string;
  verdict: string;
}> = [
  {
    below: 15,
    label: 'Strong Consensus',
    color: '#22C55E',
    verdict:
      'The Council largely agrees. Your portfolio has coherent philosophy and consistent conviction.',
  },
  {
    below: 30,
    label: 'Mild Disagreement',
    color: '#A3E635',
    verdict:
      'The Council is mildly divided. Conviction exists, but a few holdings spark philosophical disagreement.',
  },
  {
    below: 50,
    label: 'Moderate Disagreement',
    color: '#F59E0B',
    verdict:
      'The Council debates intensely. Expect mixed signals across holdings and higher uncertainty.',
  },
  {
    below: 70,
    label: 'Significant Disagreement',
    color: '#F97316',
    verdict:
      'The Council is split. The same holdings look cheap to some philosophies and expensive to others.',
  },
];

const SHARP_DIVISION = {
  label: 'Sharp Division',
  color: '#EF4444',
  verdict:
    'Deep conflict detected. The Council is split sharply — revisit thesis, sizing, and risk limits.',
};

/** Turn a mean spread (or its absence) into the named reading. */
export function readSpread(avg: number | null | undefined): SpreadReading {
  if (typeof avg !== 'number' || !Number.isFinite(avg)) {
    return {
      available: false,
      value: null,
      label: SPREAD_UNAVAILABLE_LABEL,
      color: 'var(--text-muted)',
      verdict: null,
    };
  }
  const value = Math.round(avg);
  for (const band of SPREAD_BANDS) {
    if (value < band.below) {
      return { available: true, value, label: band.label, color: band.color, verdict: band.verdict };
    }
  }
  return { available: true, value, label: SHARP_DIVISION.label, color: SHARP_DIVISION.color, verdict: SHARP_DIVISION.verdict };
}
