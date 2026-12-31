/**
 * lib/news/sportsScope — the sports-scope predicate, PURE and
 * dependency-free (W4.1.4 contract + founder order, live audit
 * 2027-01-01: Sports off the terminal surfaces).
 *
 * Why a standalone module: /news is client-reachable, and the predicate's
 * first home (lib/intelligence/newsEvidence.ts) chains `server-only` +
 * `data/stocks` — importing it from the page put both in the client tree
 * (the N1 client-boundary and provenance seed-label gates caught exactly
 * that on 2027-01-01). The predicate itself touches none of it, so it
 * lives here where any surface can share the ONE definition (rule 14).
 * newsEvidence re-exports it, so its existing importers are unchanged.
 */

export interface SportsScopeItem {
  region?: string | null;
  category?: string | null;
}

/** True for the sports rows the public surfaces never render: the SPORTS
 *  region aggregate and the Sports/Cricket/IPL categories. The upstream
 *  feed contract (selectRssFeeds) still serves them for the internal
 *  intelligence paths (W4.1.4) — this predicate marks the public scope. */
export function isSportsNewsItem(item: SportsScopeItem): boolean {
  return item.region === "SPORTS" || item.category === "Cricket" || item.category === "IPL";
}
