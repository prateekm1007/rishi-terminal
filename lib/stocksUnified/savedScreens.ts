// lib/stocksUnified/savedScreens.ts — the viewer's saved screens for the
// /stocks screener (stocks-unified-v9 §3.3), stored under the spec's key
// `rishi_saved_screens_v1` on THIS browser. Pure: parsing and serialising only
// — the caller owns the sandbox-safe storage wrapper (spec §1.2). No imports,
// so the lazily loaded screener island can carry it.
export const SAVED_SCREENS_KEY = "rishi_saved_screens_v1";
export const SAVED_SCREENS_MAX = 20;
const SAVED_SCREEN_NAME_MAX = 40;

export interface SavedScreen {
  name: string;
  sector: string;
  search: string;
  maxPe: number | null;
  minRoe: number | null;
  /** Kept in the stored shape the spec names; /stocks has no observed 52-week position to filter on yet. */
  max52: number | null;
  sortCol: string;
  sortDir: "asc" | "desc";
}

const bound = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);

/** Read whatever storage held. Malformed entries are dropped, never thrown on (storage is untrusted — rule 9). */
export function parseSavedScreens(raw: unknown): SavedScreen[] {
  if (!Array.isArray(raw)) return [];
  const out: SavedScreen[] = [];
  for (const item of raw) {
    if (typeof item !== "object" || item === null) continue;
    const it = item as Record<string, unknown>;
    const dir = it.sortDir === "desc" ? "desc" : "asc";
    if (typeof it.name !== "string" || typeof it.sector !== "string" || it.sortDir !== "asc" && it.sortDir !== "desc") continue;
    out.push({
      name: it.name.trim().slice(0, SAVED_SCREEN_NAME_MAX),
      sector: it.sector,
      search: typeof it.search === "string" ? it.search.slice(0, 80) : "",
      maxPe: bound(it.maxPe),
      minRoe: bound(it.minRoe),
      max52: bound(it.max52),
      sortCol: typeof it.sortCol === "string" ? it.sortCol.slice(0, 20) : "symbol",
      sortDir: dir,
    });
    if (out.length === SAVED_SCREENS_MAX) break;
  }
  return out;
}

export function serializeSavedScreens(list: readonly SavedScreen[]): string {
  return JSON.stringify(list.slice(0, SAVED_SCREENS_MAX));
}

