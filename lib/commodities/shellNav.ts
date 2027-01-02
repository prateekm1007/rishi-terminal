// lib/commodities/shellNav.ts — Commodities unified v8 (sprint 1): the
// shared shell's pure route helpers. The top bar, the view switcher and the
// command palette all resolve "which route am I on" and "where does the Full
// Dossier link go" through these functions, so the three never disagree.
//
// PURE and client-safe (no I/O, no clock, no server-only imports): it only
// reads the canonical universe rows it is handed.

import type { CommodityUniverseRow } from "./universeCore";

export type CommoditiesView = "overview" | "screener" | "dossier";

export interface CommoditiesRoute {
  /** `other` for any path that is not one of the three Commodities views. */
  view: CommoditiesView | "other";
  /** The registry id (upper-cased) on a dossier route, else null. */
  symbol: string | null;
}

export const OVERVIEW_PATH = "/commodities";
export const SCREENER_PATH = "/commodities/screener";
/** Query parameter the command palette uses to deep-link a screener row's
 *  snippet drawer: /commodities/screener?item=<id>. */
export const SCREENER_ITEM_PARAM = "item";

function safeDecode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/** Classify a pathname (no query string — `usePathname()` output). */
export function parseCommoditiesRoute(pathname: string): CommoditiesRoute {
  const [root, second, third] = pathname.split("/").filter(Boolean).map(safeDecode);
  if (root !== "commodities") return { view: "other", symbol: null };
  if (second === undefined) return { view: "overview", symbol: null };
  if (third !== undefined) return { view: "other", symbol: null };
  if (second.toLowerCase() === "screener") return { view: "screener", symbol: null };
  return { view: "dossier", symbol: second.toUpperCase() };
}

/** The row the "Full Dossier" link targets: the current instrument on a
 *  dossier route; elsewhere the first GLOBAL instrument that has a price
 *  (never an MCX derivation, never an unpriced row). When no global row is
 *  priced at this snapshot the first global row by display order is used, so
 *  the link still names a real destination. Unknown symbols fall through the
 *  same way. */
export function dossierSwitchRow(route: CommoditiesRoute, rows: readonly CommodityUniverseRow[]): CommodityUniverseRow | null {
  if (route.view === "dossier" && route.symbol !== null) {
    const current = rows.find((r) => r.id === route.symbol);
    if (current) return current;
  }
  const priced = rows.find((r) => r.scope === "global" && r.price !== null);
  if (priced) return priced;
  return rows.find((r) => r.scope === "global") ?? null;
}

export function dossierSwitchId(route: CommoditiesRoute, rows: readonly CommodityUniverseRow[]): string | null {
  return dossierSwitchRow(route, rows)?.id ?? null;
}

export function dossierHref(id: string): string {
  return `${OVERVIEW_PATH}/${id}`;
}

export function screenerItemHref(id: string): string {
  return `${SCREENER_PATH}?${SCREENER_ITEM_PARAM}=${encodeURIComponent(id)}`;
}

/** The id a `?item=` deep link asks for (upper-cased), or null when the
 *  parameter is absent or blank. Whether the universe serves that id is the
 *  caller's check — this only reads the string. */
export function requestedDrawerId(search: string): string | null {
  const raw = new URLSearchParams(search).get(SCREENER_ITEM_PARAM);
  const id = raw?.trim().toUpperCase() ?? "";
  return id.length > 0 ? id : null;
}
