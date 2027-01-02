// lib/commodities/commandPalette.ts — Commodities unified v8 (sprint 1): the
// command palette's filtering and ranking, PURE and DOM-free so the keyboard
// contract can be unit-tested without rendering.
//
// What the palette lists (blueprint §2E, narrowed to what exists today):
//   - the three views — Overview, Screener, Full Dossier — first;
//   - the 23 canonical instruments, matched on name, symbol, instrument_id
//     and group.
// Prices are never looked up here: an instrument result IS the canonical
// universe row the screener reads, so the palette can never print a second
// price for one instrument.
//
// Matching is case-insensitive; every whitespace token of the query must be
// a substring of some field (an AND over tokens), so "silver mcx" narrows to
// the MCX leg alone. Ranking is deterministic — no randomness anywhere.

import type { CommodityUniverseRow } from "./universeCore";

export type PaletteViewId = "overview" | "screener" | "dossier";

/** A view the palette can open. Labels and hrefs are supplied by the caller
 *  (translated strings, the resolved dossier target) — nothing is hardcoded. */
export interface PaletteViewDef {
  id: PaletteViewId;
  label: string;
  href: string;
}

export type PaletteItem =
  | { kind: "view"; id: PaletteViewId; label: string; href: string }
  | { kind: "instrument"; id: string; row: CommodityUniverseRow };

/** True when every whitespace token of `query` is a case-insensitive
 *  substring of `haystack`. An empty query matches everything. */
export function matchesTokens(haystack: string, query: string): boolean {
  const hay = haystack.toLowerCase();
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
  return tokens.every((token) => hay.includes(token));
}

/** The identity fields a palette query may match — name (long and short
 *  form), registry symbol, canonical instrument_id and asset group. A row
 *  from a pre-v8 payload has no short_name; the long name stands in. */
export function instrumentHaystack(row: Pick<CommodityUniverseRow, "name" | "short_name" | "id" | "instrument_id" | "group">): string {
  return `${row.name} ${row.short_name ?? row.name} ${row.id} ${row.instrument_id} ${row.group}`;
}

/** 0 = exact symbol, 1 = symbol prefix, 2 = name prefix, 3 = any other match. */
function matchTier(row: CommodityUniverseRow, needle: string): number {
  const id = row.id.toLowerCase();
  if (id === needle) return 0;
  if (needle.length > 0 && id.startsWith(needle)) return 1;
  if (needle.length > 0 && `${row.name} ${row.short_name}`.toLowerCase().split(/\s+/).some((w) => w.startsWith(needle))) return 2;
  return 3;
}

/** The instruments matching `query`, best first; ties keep universe order.
 *  A multi-token query is ranked by its first token. */
export function rankInstruments(rows: readonly CommodityUniverseRow[], query: string): CommodityUniverseRow[] {
  const matches = rows
    .map((row, index) => ({ row, index }))
    .filter(({ row }) => matchesTokens(instrumentHaystack(row), query));
  const needle = query.trim().toLowerCase().split(/\s+/)[0] ?? "";
  matches.sort((a, b) => {
    const byTier = matchTier(a.row, needle) - matchTier(b.row, needle);
    return byTier !== 0 ? byTier : a.index - b.index;
  });
  return matches.map((m) => m.row);
}

/** The full result list for a query: matching views first, then the ranked
 *  instruments. Empty when nothing matches — the caller shows "No matches". */
export function buildPaletteResults(rows: readonly CommodityUniverseRow[], query: string, views: readonly PaletteViewDef[]): PaletteItem[] {
  const matchedViews: PaletteItem[] = views
    .filter((v) => matchesTokens(`${v.label} ${v.id}`, query))
    .map((v) => ({ kind: "view", id: v.id, label: v.label, href: v.href }));
  const matchedInstruments: PaletteItem[] = rankInstruments(rows, query).map((row) => ({ kind: "instrument", id: row.id, row }));
  return [...matchedViews, ...matchedInstruments];
}

/** The active index after ↑ (−1) / ↓ (+1) with wrap-around; -1 for an empty list. */
export function stepActive(current: number, delta: 1 | -1, count: number): number {
  if (count <= 0) return -1;
  const start = current < 0 || current >= count ? (delta > 0 ? -1 : 0) : current;
  return (((start + delta) % count) + count) % count;
}
