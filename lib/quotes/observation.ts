// lib/quotes/observation.ts — T6 (coder directions, P0): ONE PRICE
// EVERYWHERE. Before this module the homepage movers snapshot (NSE
// movers / yahoo-bulk derivations) and the stock-page quote cache
// (yahoo-bulk slice warmer) were two independent writers, so the
// same symbol showed two different prices on two pages minutes apart
// (Adani Enterprises, Grasim named in the direction).
//
// The contract now:
//   - ONE store: the `quote_cache` table (lib/quoteCache) is the
//     observation store every reader reads.
//   - The movers warmer WRITES THROUGH: every movers row lands in
//     quote_cache verbatim (price, source, observed_at unchanged), so
//     a price the homepage shows is the price the stock page reads.
//   - Readers merge by observed_at: the newest genuine observation
//     wins; a tie keeps the designated primary. Nothing is averaged,
//     nothing is fabricated — a row without a parseable observed_at
//     never beats a dated one.
//   - Outside market hours the one observation is simply the last
//     genuine one (the cache's closed-market serve), still labelled
//     with its date and source by the existing presentation layer.
//
// Pure + server-safe: no I/O here (the store calls live in
// lib/quoteCache and are wired by lib/movers/warm and the stock page).
// Pinned by test/onePriceEverywhere.test.ts.

/** One row of the quote_cache store (the subset the merge reason
 *  about). `source`/`fetched_at` pass through untouched. */
export interface CacheQuoteRow {
  symbol: string;
  price: number;
  prevClose: number | null;
  source: string | null;
  observed_at: string | null;
  fetched_at: string;
}

/** The structural minimum the merge needs — the readers pass wider
 *  row shapes (the store's QuoteCacheRow, the movers snapshot rows)
 *  without copying. */
export interface MergeableObservation {
  price: number;
  source?: string | null;
  observed_at?: string | null;
  observedAt?: string | null;
}

function observedMs(o: { observed_at?: string | null; observedAt?: string | null }): number | null {
  const raw = o.observed_at ?? o.observedAt ?? null;
  if (typeof raw !== "string" || !raw) return null;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * The one-observation merge: newest genuine observation wins; on an
 * exact tie the PRIMARY (first argument) wins — the caller designates
 * the authoritative writer per surface (the quote cache is primary
 * for the stock page; the movers-written row is primary inside the
 * cache itself, which is how write-through keeps them equal).
 * An undated observation never beats a dated one; two undated rows
 * keep the primary. Returns null only when both inputs are null.
 */
export function mergeObservations<T extends MergeableObservation>(
  primary: T | null | undefined,
  other: T | null | undefined,
): T | null {
  if (!primary) return (other ?? null) as T | null;
  if (!other) return primary;
  const pMs = observedMs(primary);
  const oMs = observedMs(other);
  if (oMs !== null && (pMs === null || oMs > pMs)) return other;
  return primary;
}

/**
 * Map movers snapshot rows to quote_cache rows, VERBATIM: the price a
 * homepage row shows is exactly the price stored (no re-derivation),
 * the row's own source and observed_at carry across, and rows
 * without a usable price or observation time are dropped (the store
 * never fabricates an observation). `fetchedAtIso` is the write time
 * (the cache's own fetched_at column), never the observation time.
 */
export function moversRowsToCacheRows(
  rows: readonly {
    symbol: string;
    price: number;
    source: string | null;
    observedAt: string | null;
  }[],
  fetchedAtIso: string,
): CacheQuoteRow[] {
  const out: CacheQuoteRow[] = [];
  for (const r of rows) {
    if (!Number.isFinite(r.price) || r.price <= 0) continue;
    if (typeof r.observedAt !== "string" || !r.observedAt) continue;
    const ms = Date.parse(r.observedAt);
    if (!Number.isFinite(ms)) continue;
    out.push({
      symbol: r.symbol,
      price: r.price,
      prevClose: null,
      source: r.source,
      observed_at: r.observedAt,
      fetched_at: fetchedAtIso,
    });
  }
  return out;
}
