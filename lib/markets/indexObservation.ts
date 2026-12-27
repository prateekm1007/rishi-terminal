// lib/markets/indexObservation.ts — Task 6 (P0, founder order 2026-12-27:
// "feed Nifty 50 ticker and Market Overview from the same index snapshot as
// the Today panel; Nifty 50 shows one value everywhere").
//
// THE PROBLEM this module closes: the dashboard had TWO index sources. The
// Today panel's strip read the index strip snapshot (migration 041 — NIFTY 50
// from NSE, SENSEX from the approved BSE provider), while the ticker and the
// market-stats widget read the shared quote cache, whose NIFTY50/SENSEX rows
// are Yahoo-transported. Two transports, two timestamps, two numbers on one
// screen — the same class of defect as the movers/stock-page disagreement.
//
// THE RULE: the index strip snapshot is the ONE index observation. Every
// surface that shows an index level serves it from here:
//   - the homepage's SSR price snapshot (the ticker + market stats),
//   - `/api/prices` and `/api/prices/batch` (the client revalidation path),
//   - the Today panel's strip (already reading the snapshot directly).
//
// Fail-closed (§Rules 3/16): a symbol the snapshot has no row for is
// REMOVED, never served from the other transport. "No row" means the strip
// leg is dead, and the honest state is the same absence everywhere rather
// than a second number on one surface.
//
// A served row is CACHED, not LIVE: it is a replayed exchange snapshot that
// carries its own upstream observation time. It is never a live tick claim.

import type { IndexStripSnapshot } from "./indexStrip";

/** The quote-cache symbol an index strip row is served under. */
export const INDEX_STRIP_SYMBOL: Readonly<Record<string, string>> = {
  "NIFTY 50": "NIFTY50",
  SENSEX: "SENSEX",
};

/** The symbols whose ONLY serving source is the index strip snapshot. */
export const INDEX_QUOTE_SYMBOLS: readonly string[] = Object.values(INDEX_STRIP_SYMBOL);

/** A served index observation — the shape both price routes emit. */
export interface IndexObservation {
  price: number;
  change: number | null;
  changePercent24h: number | null;
  volume24h: null;
  lastUpdated: string;
  observedAt: string;
  status: "CACHED";
  source: "nse" | "bse";
}

export function isIndexQuoteSymbol(symbol: string): boolean {
  return INDEX_QUOTE_SYMBOLS.includes(symbol);
}

/** PURE: the snapshot's rows, keyed by quote symbol. A row without a
 *  positive level or without an upstream observation time cannot back a
 *  served number (the same fail-closed rule the strip's own face uses) and
 *  is omitted — never stamped with the fetch time. */
export function indexObservationEntries(
  snap: IndexStripSnapshot | null,
): Record<string, IndexObservation> {
  const out: Record<string, IndexObservation> = {};
  if (!snap) return out;
  for (const row of snap.rows) {
    const symbol = INDEX_STRIP_SYMBOL[row.symbol];
    if (!symbol) continue;
    if (typeof row.value !== "number" || !Number.isFinite(row.value) || row.value <= 0) continue;
    if (typeof row.observedAt !== "string" || !row.observedAt) continue;
    if (!Number.isFinite(Date.parse(row.observedAt))) continue;
    const changePct =
      typeof row.changePct === "number" && Number.isFinite(row.changePct) ? row.changePct : null;
    out[symbol] = {
      price: row.value,
      // The strip discloses a PERCENT change only; an absolute move would be
      // a derived figure, so it stays null rather than being computed here.
      change: null,
      changePercent24h: changePct,
      volume24h: null,
      lastUpdated: row.observedAt,
      observedAt: row.observedAt,
      status: "CACHED",
      source: row.source,
    };
  }
  return out;
}

/**
 * PURE: replace every index legend in `served` with the strip snapshot's
 * observation — and remove the ones the snapshot cannot back.
 *
 * Non-index symbols pass through untouched, so this is safe to apply to a
 * whole page's price map (the homepage's SSR snapshot) or a batch payload.
 */
export function applyIndexObservations<T>(
  served: Record<string, T>,
  snap: IndexStripSnapshot | null,
): Record<string, T | IndexObservation> {
  const out: Record<string, T | IndexObservation> = {};
  for (const [symbol, entry] of Object.entries(served)) {
    if (isIndexQuoteSymbol(symbol)) continue; // one source only
    out[symbol] = entry;
  }
  const fromStrip = indexObservationEntries(snap);
  for (const [symbol, entry] of Object.entries(fromStrip)) out[symbol] = entry;
  return out;
}
