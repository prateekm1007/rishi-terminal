// lib/movers/snapshotFace.ts — C5 (auditor 2026-12-25): one price per
// symbol per page. CLIENT-SAFE by construction (types-only imports):
// this module is imported by components/dashboard/DashboardTail.tsx
// ('use client' graph), so it must never runtime-import the server-only
// seed dataset — the N1 client-boundary gate (test/clientBoundary)
// walks exactly that graph. (The helper first landed in
// lib/movers/presentation.ts, whose runtime import of @/data/stocks
// dragged the whole universe into the dashboard chunk; it lives here
// for the same reason lib/markets/sourcedRow.ts exists separately from
// lib/pricePresentation's heavier graph.)

import type { MoversSnapshot } from "./types";

/** The numeric face of ONE symbol inside a movers snapshot. */
export interface SnapshotPriceFace {
  price: number;
  changePct: number | null;
}

/**
 * Resolve a symbol's price/pct face from the SAME snapshot the Today
 * panels render. The Stock-of-the-Day card previously read the client
 * poll map (a separate request-time cache read), so the same symbol
 * showed two prices on one homepage (HDFCBANK ₹815.7 on the card vs
 * ₹816.6 in Losers). The pick wins (it is the panel's headline face for
 * its symbol), then gainers/losers/movers rows in that order. Price and
 * pct travel TOGETHER from the one row — an undisclosed pct stays null
 * (Rule 16), never borrowed from a different read (C36). Null when the
 * snapshot is absent or does not carry the symbol: the caller's cue to
 * fall back to its own source.
 */
export function snapshotPriceFace(
  snapshot: MoversSnapshot | null | undefined,
  symbol: string,
): SnapshotPriceFace | null {
  if (!snapshot) return null;
  const sym = symbol.toUpperCase();
  if (snapshot.pick && snapshot.pick.symbol === sym) {
    return { price: snapshot.pick.price, changePct: snapshot.pick.changePct };
  }
  for (const row of [...snapshot.gainers, ...snapshot.losers, ...snapshot.movers]) {
    if (row.symbol === sym) {
      return { price: row.price, changePct: row.changePct };
    }
  }
  return null;
}
