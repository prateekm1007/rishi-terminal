// lib/commodities/falsificationNotes.ts — Commodities unified v8, sprint 3.
// Personal falsification notes: plain-text thesis breakers a user saves per
// `instrument_id`, under the blueprint's storage key `rishi_comm_falsify_v1`.
//
// These are a PERSONAL NOTE LIST. They are saved on this device only, are not
// monitored, and no alert is ever evaluated against them — the constitution
// defines server-evaluated tripwires as a separate system, and nothing here
// may imply it is one. Reads and writes go through the repo's safe storage
// helpers, so a blocked `localStorage` (private browsing, a sandboxed iframe)
// falls back to memory without throwing.

import { safeStorageGet, safeStorageSet } from "@/lib/commodities/universeCore";

export const FALSIFY_STORAGE = "rishi_comm_falsify_v1";

/** Sanity caps so one note or one instrument can never flood the quota. */
export const MAX_NOTES = 50;
export const MAX_NOTE_LENGTH = 500;

export type FalsificationStore = Record<string, string[]>;

function sanitizeList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((x): x is string => typeof x === "string")
    .map((s) => s.trim().slice(0, MAX_NOTE_LENGTH))
    .filter((s) => s.length > 0)
    .slice(-MAX_NOTES);
}

/** The whole store as saved; a missing, malformed or foreign-shaped blob reads as empty. */
export function readFalsificationNotes(): FalsificationStore {
  const raw = safeStorageGet(FALSIFY_STORAGE);
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: FalsificationStore = {};
    for (const [id, list] of Object.entries(parsed as Record<string, unknown>)) {
      const notes = sanitizeList(list);
      if (notes.length > 0) out[id] = notes;
    }
    return out;
  } catch {
    return {};
  }
}

function persist(store: FalsificationStore): void {
  safeStorageSet(FALSIFY_STORAGE, JSON.stringify(store));
}

/** Replaces one instrument's notes (trimmed, blank-free, capped). An empty list clears the instrument. */
export function writeFalsificationNotes(instrumentId: string, notes: readonly string[]): string[] {
  const store = readFalsificationNotes();
  const clean = sanitizeList([...notes]);
  if (clean.length === 0) delete store[instrumentId];
  else store[instrumentId] = clean;
  persist(store);
  return clean;
}

/** Appends one note, reading the store fresh so nothing saved is ever clobbered. */
export function appendFalsificationNote(instrumentId: string, text: string): string[] {
  const current = readFalsificationNotes()[instrumentId] ?? [];
  return writeFalsificationNotes(instrumentId, [...current, text]);
}

/** Empties the store on this device. */
export function clearFalsificationNotes(): void {
  persist({});
}
