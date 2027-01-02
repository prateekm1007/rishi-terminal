// lib/stocksUnified/suPrefs.ts — the viewer-side persistence helpers for the
// stocks-unified-v2 surfaces (spec §1.4: the four client keys), sandbox-safe:
// strict privacy modes and embedded webviews throw on localStorage, so every
// read/write goes through an in-memory fallback. Pure parsers live here;
// browser access is wrapped by useStorageValue. Not part of any first-load
// bundle except /stocks' small gate.
export const CLICK_PREF_STORAGE_NAME = "rishi_click_pref_v2";
export type ClickPref = "snippet" | "detail";

const memStore: Record<string, string> = Object.create(null);

export function safeGet(key: string): string | null {
  try {
    const v = window.localStorage.getItem(key);
    if (v !== null) return v;
  } catch { /* storage blocked — fall through to memory */ }
  return key in memStore ? memStore[key] : null;
}

export function safeSet(key: string, value: string): void {
  memStore[key] = value;
  try {
    window.localStorage.setItem(key, value);
  } catch { /* memory copy above is the fallback */ }
}

export function parseClickPref(raw: string | null): ClickPref {
  return raw === "detail" ? "detail" : "snippet";
}

export const JOURNAL_KEY_PREFIX = "rishi_j_";

/** Journal storage is isolated strictly by canonical instrument_id — never by bare symbol. */
export function journalKey(instrumentId: string): string {
  return `${JOURNAL_KEY_PREFIX}${instrumentId}`;
}

export interface JournalRecord {
  hyp: string;
  /** ISO date of the last save. */
  savedAt: string;
}

export function parseJournal(raw: string | null): JournalRecord | null {
  if (!raw) return null;
  try {
    const v: unknown = JSON.parse(raw);
    if (typeof v !== "object" || v === null) return null;
    const r = v as Record<string, unknown>;
    if (typeof r.hyp !== "string" || typeof r.savedAt !== "string") return null;
    return { hyp: r.hyp.slice(0, 4000), savedAt: r.savedAt };
  } catch {
    return null;
  }
}

/** `?preview=SYMBOL` on /stocks — set with replaceState so mobile Back closes the drawer (§4). */
export function previewSymbolFromSearch(search: string): string | null {
  const v = new URLSearchParams(search).get("preview");
  return v && /^[A-Za-z0-9&_^=-]{1,20}$/.test(v) ? v.toUpperCase() : null;
}
