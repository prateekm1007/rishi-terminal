/**
 * Average observed yield per CURRENCY for the bonds screener (task
 * bond-avg-ytm-currency, 2026-12-31).
 *
 * The defect this pins (live audit at `5794bfb2`): `/bonds` headlined
 * `AVG YTM 5.42%` — the arithmetic mean of one India 10Y G-Sec yield (6.84,
 * INR) and four US Treasury yields (USD). Yields are quoted in their own
 * currency's interest-rate regime; an average across currencies has no
 * measurement definition (C34 dimensional integrity, C36 compatible
 * constituents). The average is now taken within one currency at a time and
 * each figure discloses its numerator and denominator.
 *
 * Only OBSERVED yields enter (live or cached replay — the page's existing
 * pool); a bond with no observed yield is excluded from the numerator and
 * counted in the denominator. A bond whose currency is unknown is excluded
 * from every group (fail closed) and reported in `unclassified`.
 */
export interface YieldObservedBond {
  country?: string | null;
  ytm: number | null;
  ytmIsLive: boolean;
  ytmIsCached: boolean;
  /** IN10YS (2027-01-01): a cached replay past the one-week cache window —
   *  the row renders STALE and drags the currency average's weakest state
   *  down with it (no same-metric badge mix on one tile). */
  ytmIsStale?: boolean;
}

export type YieldFreshness = 'live' | 'cached' | 'stale' | null;

export interface YieldAverage {
  currency: string;
  /** Mean of the observed yields, or null when none is observed. */
  average: number | null;
  observed: number;
  live: number;
  cached: number;
  /** Bonds of this currency on the page — the denominator. */
  total: number;
  /** The weakest state in the pool: any stale replay downgrades below any
   *  cached one; any cached below live. */
  weakest: YieldFreshness;
}

/** Display order: the India-first terminal lists INR before USD. */
const CURRENCY_ORDER = ['INR', 'USD'];

export function bondCurrency(country: string | null | undefined): string | null {
  if (country === 'India') return 'INR';
  if (country === 'USA') return 'USD';
  return null;
}

export function averageObservedYieldsByCurrency(bonds: readonly YieldObservedBond[]): {
  groups: YieldAverage[];
  unclassified: number;
} {
  const buckets = new Map<string, { observed: number[]; live: number; cached: number; stale: number; total: number }>();
  let unclassified = 0;
  for (const b of bonds) {
    const currency = bondCurrency(b.country);
    if (!currency) {
      unclassified += 1;
      continue;
    }
    const bucket = buckets.get(currency) ?? { observed: [], live: 0, cached: 0, stale: 0, total: 0 };
    bucket.total += 1;
    if (b.ytmIsLive) bucket.live += 1;
    if (b.ytmIsCached) bucket.cached += 1;
    if (b.ytmIsStale) bucket.stale += 1;
    if (typeof b.ytm === 'number' && Number.isFinite(b.ytm) && (b.ytmIsLive || b.ytmIsCached)) {
      bucket.observed.push(b.ytm);
    }
    buckets.set(currency, bucket);
  }
  const groups: YieldAverage[] = [];
  for (const currency of [...CURRENCY_ORDER, ...[...buckets.keys()].filter((c) => !CURRENCY_ORDER.includes(c)).sort()]) {
    const bucket = buckets.get(currency);
    if (!bucket) continue;
    const observed = bucket.observed.length;
    groups.push({
      currency,
      average: observed > 0 ? bucket.observed.reduce((s, y) => s + y, 0) / observed : null,
      observed,
      live: bucket.live,
      cached: bucket.cached,
      total: bucket.total,
      // weakest: stale < cached < live — the tile names the worst member.
      weakest: observed === 0 ? null : bucket.stale > 0 ? 'stale' : bucket.cached > 0 ? 'cached' : 'live',
    });
  }
  return { groups, unclassified };
}

/** Chip text and tooltip for one group — names the numerator and denominator. */
export function describeYieldAverage(group: YieldAverage, liveLabel = 'LIVE', cachedLabel = 'CACHED', staleLabel = 'STALE'): {
  chip: string;
  tooltip: string;
} {
  if (group.average === null || group.weakest === null) {
    return { chip: 'UNAVAILABLE', tooltip: `No observed ${group.currency} yield — no average is shown` };
  }
  const state = group.weakest === 'live' ? liveLabel : group.weakest === 'stale' ? staleLabel : cachedLabel;
  return {
    chip: `${state} ${group.observed}/${group.total}`,
    tooltip:
      `Average over observed ${group.currency} yields only (${group.live} live, ${group.cached} cached) ` +
      `out of ${group.total} ${group.currency} bonds; yields in other currencies are averaged separately` +
      (group.weakest === 'stale' ? ' — at least one observation is past the one-week cache window (STALE)' : ''),
  };
}
