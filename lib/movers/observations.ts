// lib/movers/observations.ts — Task 6 (P0, founder order 2026-12-27: "one
// price everywhere").
//
// THE DEFECT: the homepage's movers panel printed a price for Adani
// Enterprises / Grasim while their stock pages printed "price unavailable",
// because the panel's snapshot copied a number that had never entered the
// shared quote cache. Two stores, two answers for one instrument.
//
// THE RULE: the shared quote cache (migration 016/017) is the ONE equity
// observation source. This module is the seam that enforces it, in two
// directions:
//
//   1. WRITE-THROUGH (the warmer): every priceable movers row is written into
//      the quote cache as the observation it already is — its own price,
//      transport and upstream time. So a symbol the panel can price is a
//      symbol `/stock/<symbol>` can price. A strictly-newer guard keeps the
//      write from ever replacing a fresher observation with an older one.
//
//   2. READ OVERLAY (the homepage's ISR regeneration): the panel's rows take
//      their price, source and timestamp from the SAME quote-cache read the
//      stock page peeks, so the two surfaces print one observation instead of
//      two histories. A row the cache cannot back keeps its own stored
//      observation (it carries its own source and stamp — never invented).
//
// PURE module: no server-only imports, so the overlay is testable and the
// client graph rules stay untouched.

import type { MoverRow, MoversSnapshot } from "./types";

/** The minimal served-observation shape the overlay reads. */
export interface ServedObservation {
  price?: number | null;
  lastUpdated?: string | null;
  source?: string | null;
}

/** One observation to write through into the shared quote cache. */
export interface MoverObservation {
  symbol: string;
  price: number;
  source: string;
  observedAt: string;
  volume24h: number | null;
}

function usableTime(iso: unknown): string | null {
  if (typeof iso !== "string" || !iso) return null;
  return Number.isFinite(Date.parse(iso)) ? iso : null;
}

/**
 * PURE: the observations a snapshot's rows carry, deduped by symbol (a symbol
 * may appear in two lists). A row with no price, no transport or no upstream
 * time is NOT an observation — it is omitted rather than written as one.
 */
export function moverObservationEntries(rows: MoverRow[]): MoverObservation[] {
  const bySymbol = new Map<string, MoverObservation>();
  for (const row of rows) {
    if (!row || typeof row.symbol !== "string" || !row.symbol) continue;
    if (typeof row.price !== "number" || !Number.isFinite(row.price) || row.price <= 0) continue;
    if (typeof row.source !== "string" || !row.source) continue;
    const observedAt = usableTime(row.observedAt);
    if (!observedAt) continue;
    const entry: MoverObservation = {
      symbol: row.symbol,
      price: row.price,
      source: row.source,
      observedAt,
      volume24h:
        typeof row.volume === "number" && Number.isFinite(row.volume) ? row.volume : null,
    };
    const existing = bySymbol.get(row.symbol);
    if (!existing || Date.parse(entry.observedAt) > Date.parse(existing.observedAt)) {
      bySymbol.set(row.symbol, entry);
    }
  }
  return [...bySymbol.values()];
}

/**
 * PURE: keep only the observations strictly NEWER than the cache's current
 * row for that symbol. An equal timestamp is not written again (idempotent
 * ticks write nothing), and an older one never regresses a fresher row.
 */
export function strictlyNewerObservations(
  entries: MoverObservation[],
  existingObservedAt: Record<string, string | null | undefined>,
): MoverObservation[] {
  return entries.filter((entry) => {
    const current = usableTime(existingObservedAt[entry.symbol]);
    if (!current) return true;
    return Date.parse(entry.observedAt) > Date.parse(current);
  });
}

function overlayRow(row: MoverRow, served: ServedObservation | undefined): MoverRow {
  if (!served) return row;
  const price = served.price;
  if (typeof price !== "number" || !Number.isFinite(price) || price <= 0) return row;
  const source = served.source;
  if (typeof source !== "string" || !source) return row;
  const observedAt = usableTime(served.lastUpdated);
  if (!observedAt) return row; // no upstream time → no overlaying claim
  return { ...row, price, source, observedAt };
}

/**
 * PURE: the snapshot's rows re-priced from the shared quote cache.
 *
 * The RANK stays the producer's (the warmer's scan); only the VALUE is the
 * current shared observation. The panel discloses exactly that (see
 * moversDerivationLine), so a rank from the scan beside a fresher price is
 * stated, never implied. The Stock-of-the-Day pick is left whole: its
 * turnover and change pair are one derivation and must not be split across
 * two observations.
 */
export function overlayMoverObservations(
  snap: MoversSnapshot | null,
  served: Record<string, ServedObservation>,
): MoversSnapshot | null {
  if (!snap) return null;
  const apply = (rows: MoverRow[]): MoverRow[] => rows.map((r) => overlayRow(r, served[r.symbol]));
  return {
    ...snap,
    gainers: apply(snap.gainers),
    losers: apply(snap.losers),
    movers: apply(snap.movers),
  };
}

/** Every row of a snapshot, in list order — the symbol set the page prices. */
export function snapshotSymbols(snap: MoversSnapshot | null): string[] {
  if (!snap) return [];
  const symbols = [...snap.gainers, ...snap.losers, ...snap.movers].map((r) => r.symbol);
  return [...new Set(symbols)];
}
