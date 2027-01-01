/**
 * Quote labels for the bond detail page (task bond-yield-label, 2026-12-31).
 *
 * The defect this pins (live audit at `5794bfb2`): `/bonds/IN10YS` showed
 * `6.84` under `LAST OBSERVED PRICE` while the YTM block beside it read
 * `YTM · UNAVAILABLE —`. For every bond this page serves, the live observation
 * IS a yield in percent — `lib/livePrice.ts` stores the FRED / provider yield
 * in the quote's `price` field — so the page was labelling a yield as a price
 * and, at the same time, withholding the very number it had just observed
 * (C34: a yield must not be represented as a bond price).
 *
 * This module is the ONE place that turns the presentation state into the
 * words the page uses, so the label and the value cannot drift apart again.
 */
import type { PresentationState } from '../pricePresentation';

export interface BondQuotePresentation {
  /** The headline label above the observed number. */
  headline: string;
  /** Chip tooltip. */
  chipTitle: string;
  /** The observed yield formatted with its unit, or an em dash. */
  yieldText: string;
  /** The state word printed next to `YTM`. */
  ytmState: 'LIVE' | 'CACHED' | 'STALE' | 'UNAVAILABLE';
  /** Unit suffix for the day's change: yields move in percentage points. */
  changeUnit: 'pp';
}

const DASH = '—';

export function formatYieldPercent(value: number | null | undefined, digits = 2): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DASH;
  return `${value.toFixed(digits)}%`;
}

export function bondQuotePresentation(
  state: PresentationState,
  observedYield: number | null | undefined,
): BondQuotePresentation {
  const hasYield = typeof observedYield === 'number' && Number.isFinite(observedYield) && (state === 'live' || state === 'cached' || state === 'stale' || state === 'delayed');
  switch (state) {
    case 'live':
      return {
        headline: 'LIVE YIELD',
        chipTitle: 'Live yield observation (percent per annum)',
        yieldText: hasYield ? formatYieldPercent(observedYield) : DASH,
        ytmState: hasYield ? 'LIVE' : 'UNAVAILABLE',
        changeUnit: 'pp',
      };
    case 'stale':
      // IN10YS (2027-01-01): a real observation past the one-week cache
      // window — the value renders, every word discloses the age. NEVER the
      // default branch: "YIELD UNAVAILABLE" over an observed 6.84% was the
      // other half of the badge lie.
      return {
        headline: 'STALE OBSERVED YIELD',
        chipTitle: 'Observation past the one-week cache window — old data, age disclosed, never badged CACHED',
        yieldText: hasYield ? formatYieldPercent(observedYield) : DASH,
        ytmState: hasYield ? 'STALE' : 'UNAVAILABLE',
        changeUnit: 'pp',
      };
    case 'cached':
    case 'delayed':
      return {
        headline: 'LAST OBSERVED YIELD',
        chipTitle: 'Cached replay of an earlier yield observation — not a fresh quote',
        yieldText: hasYield ? formatYieldPercent(observedYield) : DASH,
        ytmState: hasYield ? 'CACHED' : 'UNAVAILABLE',
        changeUnit: 'pp',
      };
    default:
      return {
        headline: 'YIELD UNAVAILABLE',
        chipTitle: 'No observed yield — the static registry yield is withheld (AUDIT P0)',
        yieldText: DASH,
        ytmState: 'UNAVAILABLE',
        changeUnit: 'pp',
      };
  }
}
