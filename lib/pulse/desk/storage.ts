/**
 * lib/pulse/desk/storage.ts — the v7 desk's persisted-state vocabulary and
 * the parsers that read it back (token: pulse-v7-desk-chrome).
 *
 * The desk persists three things in the browser (the mockup's keys,
 * mirrored verbatim): the My Brief pins, the reading depth and the desk
 * note. Storage is untrusted input (rule 9): every read goes through a
 * parser here that fails CLOSED on corrupt or oversized data — a corrupt
 * pin list is an empty list, never a thrown error in render.
 *
 * Pure: the parsers take the raw string; the browser read/write lives in
 * components/pulse/desk/deskStore.ts and only runs in effects, handlers
 * and store snapshots (never during SSR).
 */

import { canonicalDepth, type Depth } from "./depth";

/** The persistence keys (mirrored from the v7 mockup). */
export const DESK_KEYS = {
  pins: "rishi_pulse_pins_v3",
  depth: "rishi_pulse_depth_v3",
  note: "rishi_pulse_note_v3",
} as const;

/** A pin list longer than this is truncated (a pasted blob is not a brief). */
export const MAX_PINS = 50;
/** The desk note's length cap — persisted and rendered, never unbounded. */
export const MAX_NOTE_LENGTH = 4000;

/** JSON.parse that answers undefined for anything it cannot read. */
function parseJson(raw: string | null | undefined): unknown {
  if (typeof raw !== "string" || raw === "") return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

/**
 * The pinned signal keys: a JSON array of non-empty strings, trimmed,
 * de-duplicated (first occurrence wins), capped at MAX_PINS. Anything
 * else — corrupt JSON, a non-array, a non-string item — is dropped.
 */
export function parsePins(raw: string | null | undefined): string[] {
  const parsed = parseJson(raw);
  if (!Array.isArray(parsed)) return [];
  const out: string[] = [];
  for (const item of parsed) {
    if (typeof item !== "string") continue;
    const key = item.trim();
    if (key === "" || out.includes(key)) continue;
    out.push(key);
    if (out.length >= MAX_PINS) break;
  }
  return out;
}

/**
 * The depth: stored as a JSON string ("skim"), but a bare word is
 * accepted too (an older or hand-edited entry). Anything but the two
 * vocabulary values answers the default.
 */
export function parseDepth(raw: string | null | undefined): Depth {
  const parsed = parseJson(raw);
  if (typeof parsed === "string") return canonicalDepth(parsed);
  if (typeof raw === "string") return canonicalDepth(raw.trim());
  return canonicalDepth(undefined);
}

/**
 * The desk note: a JSON string (or a bare string), bounded to
 * MAX_NOTE_LENGTH characters. Unreadable input is an empty note.
 */
export function parseNote(raw: string | null | undefined): string {
  const parsed = parseJson(raw);
  const text = typeof parsed === "string" ? parsed : typeof raw === "string" ? raw : "";
  return text.slice(0, MAX_NOTE_LENGTH);
}
