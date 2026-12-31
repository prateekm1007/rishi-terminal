/**
 * Quote labels for the bond detail page (task bond-yield-label, 2026-12-31;
 * staleness + fields task bond-in10ys-stale-and-fields, 2027-01-01).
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
 *
 * bond-in10ys-stale-and-fields (C35): a replayed yield observation older than
 * its release cycle is STALE, never CACHED — the audit page served the
 * 2026-08-01 FRED monthly row (five months old) under a CACHED badge. The
 * tolerance is NOT invented here: it reuses the macro surface's own monthly
 * series cycle (lib/macro/freshness RELEASE_CYCLES.monthlySeries — the same
 * budget the Economy Plus 10Y G-Sec card is judged by; C37).
 */
import type { PresentationState } from '../pricePresentation';
import { RELEASE_CYCLES } from '../macro/freshness';

export interface BondQuotePresentation {
  /** The headline label above the observed number. */
  headline: string;
  /** Chip tooltip. */
  chipTitle: string;
  /** Chip word override — 'STALE' when the replay aged out of its cycle. */
  chipLabel?: string;
  /** The observed yield formatted with its unit, or an em dash. */
  yieldText: string;
  /** The state word printed next to `YTM`. */
  ytmState: 'LIVE' | 'CACHED' | 'STALE' | 'UNAVAILABLE';
  /** Unit suffix for the day's change: yields move in percentage points. */
  changeUnit: 'pp';
}

const DASH = '—';

/** C35: older than this, a replayed bond-yield observation is STALE. */
const STALE_AFTER_DAYS = RELEASE_CYCLES.monthlySeries;

/**
 * Age of the observation in days at the display clock, or null when either
 * the observation time or the clock is missing/unparsable (a missing time is
 * not evidence of anything — fail closed to "no judgement", never to stale
 * and never to fresh).
 */
function observationAgeDays(
  observedAt: string | null | undefined,
  nowMs: number | null | undefined,
): number | null {
  if (typeof observedAt !== 'string' || !observedAt) return null;
  if (typeof nowMs !== 'number' || !Number.isFinite(nowMs)) return null;
  const ms = Date.parse(observedAt);
  if (!Number.isFinite(ms)) return null;
  return (nowMs - ms) / 86_400_000;
}

export function formatYieldPercent(value: number | null | undefined, digits = 2): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DASH;
  return `${value.toFixed(digits)}%`;
}

export function bondQuotePresentation(
  state: PresentationState,
  observedYield: number | null | undefined,
  /** The observation's OWN disclosed time (the wire's `lastUpdated` carries
   *  the FRED series period for cached replays — corrective gate 3). */
  observedAt?: string | null,
  /** Display-time clock (ms). The page passes its regeneration clock on
   *  first paint and the viewer's clock after hydration. */
  nowMs?: number | null,
): BondQuotePresentation {
  const hasYield = typeof observedYield === 'number' && Number.isFinite(observedYield) && (state === 'live' || state === 'cached' || state === 'delayed');
  switch (state) {
    case 'live':
      return {
        headline: 'LIVE YIELD',
        chipTitle: 'Live yield observation (percent per annum)',
        yieldText: hasYield ? formatYieldPercent(observedYield) : DASH,
        ytmState: hasYield ? 'LIVE' : 'UNAVAILABLE',
        changeUnit: 'pp',
      };
    case 'cached':
    case 'delayed': {
      const ageDays = observationAgeDays(observedAt, nowMs);
      if (ageDays !== null && ageDays > STALE_AFTER_DAYS) {
        // C35: the number still renders — it is the last stored print — but
        // it is labelled STALE, never badged as an ordinary cached replay.
        return {
          headline: 'STALE YIELD',
          chipTitle: 'Stale observation — older than its release cycle; this is the last stored print, not a current quote',
          chipLabel: 'STALE',
          yieldText: hasYield ? formatYieldPercent(observedYield) : DASH,
          ytmState: hasYield ? 'STALE' : 'UNAVAILABLE',
          changeUnit: 'pp',
        };
      }
      return {
        headline: 'LAST OBSERVED YIELD',
        chipTitle: 'Cached replay of an earlier yield observation — not a fresh quote',
        yieldText: hasYield ? formatYieldPercent(observedYield) : DASH,
        ytmState: hasYield ? 'CACHED' : 'UNAVAILABLE',
        changeUnit: 'pp',
      };
    }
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
