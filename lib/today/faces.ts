// lib/today/faces.ts — today-v7-unified-intelligence.
//
// PURE adapters from the page's existing row builders to the shapes the v7
// builders consume. The sourced-rows contract (lib/markets/sourcedRow — the
// FD-15 "no source → no number" gate) stays the ONE owner of a quote's
// wording; nothing here re-derives a value.

import { tickerRowFace, type TickerRowEntry } from "@/lib/markets/sourcedRow";
import { moverRowFace } from "@/lib/movers/presentation";
import type { MoverRow } from "@/lib/movers/types";
import { moveOf, stampOf, stockMoveOf, type ObservedMove, type SelectedStock } from "./edition";
import type { TapeQuote } from "./story";

export type QuoteEntry = TickerRowEntry;

/** A quote as the tape check prints it — null when no sourced observation exists. */
export function tapeQuote(entry: QuoteEntry | null | undefined, usd: boolean): TapeQuote | null {
  const face = tickerRowFace(entry, { usd });
  if (face.value === "—") return null;
  return { value: face.value, changeText: face.change === "—" ? null : face.change, at: stampOf(entry?.lastUpdated) };
}

/** A movers-snapshot row as a "selected stock" figure, with its own price
 *  text and clock. The move is null when the row discloses no source. */
export function selectedStockOf(row: MoverRow | null | undefined): SelectedStock | null {
  if (!row) return null;
  return { symbol: row.symbol, move: stockMoveOf(row), priceText: moverRowFace(row).priceText };
}

/** Every world / commodity / crypto quote the page holds, as cross prints —
 *  each keeping its own source gate and its own clock. */
export interface CrossPrintRow {
  label: string;
  sym: string;
  move: ObservedMove;
}

export function crossPrints(rows: ReadonlyArray<{ label: string; sym: string }>, prices: Record<string, QuoteEntry> | null | undefined): CrossPrintRow[] {
  return rows.map((r) => ({ label: r.label, sym: r.sym, move: moveOf(prices?.[r.sym] ?? null) }));
}

/** The print with the largest absolute observed move, or null. The
 *  result's move is narrowed to an OBSERVED one (pct is a number). */
export function largestPrint(prints: ReadonlyArray<{ label: string; move: ObservedMove }>): { label: string; move: ObservedMove & { pct: number } } | null {
  const observed = prints.filter((p): p is { label: string; move: ObservedMove & { pct: number } } => p.move.pct !== null);
  if (observed.length === 0) return null;
  return observed.reduce((a, c) => (Math.abs(c.move.pct) > Math.abs(a.move.pct) ? c : a));
}
