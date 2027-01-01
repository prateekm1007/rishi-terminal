// lib/today/briefStore.ts — today-v7-unified-intelligence.
//
// My Brief's browser storage — SHARED with Market Pulse by key and by JSON
// shape (the Pulse v7 mockup's script): a pin made on Today is waiting on
// the Pulse desk, and the Skim / Deep preference is one preference across
// both pages. The functions are PURE over the raw string a Storage returns;
// the read/write calls themselves happen in effects and handlers only
// (hydration-safe — never during render).
//
// localStorage is origin-scoped: the two pages share state only when they
// are served from the same origin.
//
// TODO(today-v7): ONE owner for these parsers. The Pulse desk store has
// landed (lib/pulse/desk/storage.ts, PR #767) and was checked against this
// module where this branch merged main: the same three storage names, the
// same JSON shapes, and every id in TodayShell's PINNABLE list byte-identical
// to a Pulse canonical signal id (lib/pulse/desk/signalIndex.ts) — a pin or
// a note made on either page is read by the other. What remains is to import
// Pulse's parsers here instead of keeping a second copy. Deliberately not
// done in this PR: storage.ts pulls in depth.ts, which carries the Pulse tab
// vocabulary, and coupling the home route's client island to that is a
// decision for both page owners.

export const PINS_STORAGE_NAME = "rishi_pulse_pins_v3";
export const NOTE_STORAGE_NAME = "rishi_pulse_note_v3";
export const DEPTH_STORAGE_NAME = "rishi_pulse_depth_v3";

export type Depth = "skim" | "deep";

/** Pins: a JSON array of stable instrument ids. Anything else reads as empty. */
export function readPins(raw: string | null): string[] {
  if (raw === null) return [];
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.length > 0) : [];
  } catch {
    return [];
  }
}

export function writePins(pins: readonly string[]): string {
  return JSON.stringify([...new Set(pins)]);
}

export function togglePin(pins: readonly string[], id: string): string[] {
  return pins.includes(id) ? pins.filter((x) => x !== id) : [...pins, id];
}

export function clearPins(): string[] {
  return [];
}

/** The desk note: a JSON-encoded string. */
export function readNote(raw: string | null): string {
  if (raw === null) return "";
  try {
    const v: unknown = JSON.parse(raw);
    return typeof v === "string" ? v : "";
  } catch {
    return "";
  }
}

export function writeNote(note: string): string {
  return JSON.stringify(note);
}

/** The reading depth: "skim" | "deep". Anything else falls back. */
export function readDepth(raw: string | null, fallback: Depth = "deep"): Depth {
  if (raw === null) return fallback;
  try {
    const v: unknown = JSON.parse(raw);
    return v === "skim" || v === "deep" ? v : fallback;
  } catch {
    return fallback;
  }
}

export function writeDepth(depth: Depth): string {
  return JSON.stringify(depth);
}

/** Where a pinned instrument opens on Market Pulse. An unknown id lands on
 *  the Overview desk rather than a dead link. */
const PIN_DESK: Record<string, string> = {
  "NIFTY 50": "/pulse?tab=overview",
  SENSEX: "/pulse?tab=overview",
  "BANK NIFTY": "/pulse?tab=sectors",
  "S&P 500": "/pulse?tab=global",
  GOLD: "/pulse?tab=global",
  SILVER: "/pulse?tab=global",
  WTI: "/pulse?tab=global",
  BTC: "/pulse?tab=global&sub=crypto",
  "USD/INR": "/pulse?tab=global&sub=forex",
};

export function pinDeskHref(id: string): string {
  return PIN_DESK[id] ?? "/pulse?tab=overview";
}

/** The text "Copy note" puts on the clipboard. */
export function deskNoteClipboard(pins: readonly string[], note: string): string {
  return ["Rishi Today — Desk Note", "", "Pinned signals:", ...(pins.length ? pins.map((x) => `• ${x}`) : ["• None"]), "", "Desk note:", note || "(none)"].join("\n");
}

/**
 * today-v8-integrated-today (directive §5): consolidate the desk note on
 * rishi_pulse_note_v3. A legacy Today-only note (rishi_today_note, a raw
 * string) is adopted ONCE, and only when the shared note is empty — a
 * newer shared note is never overwritten. Returns the raw value to store
 * under the shared key, or null when nothing should be written.
 */
export function mergedNoteRaw(sharedRaw: string | null, legacyRaw: string | null): string | null {
  if (readNote(sharedRaw).trim() !== "") return null;
  if (legacyRaw === null || legacyRaw.trim() === "") return null;
  return writeNote(legacyRaw);
}
