// lib/today/localStore.ts — today-v8-integrated-today storage contract.
//
// The page's OWN browser-local state — never shared with another desk:
//   - rishi_follow                     followed story keys (a JSON array)
//   - rishi_today_v6_decision_views    the decision journal (the prototype's
//                                      v6 key; an entry under the interim
//                                      rishi_today_decision_views key is
//                                      adopted once — directive §5)
//   - rishi_today_note                 the retired freeform note — read once
//                                      to migrate into the shared desk note,
//                                      never written again
// Everything here is PURE over the raw string a Storage returns; the
// Storage is touched only in effects and handlers (hydration-safe). The
// UI labels every one of these "Saved in this browser".

import { storyKey } from "./story";

export { storyKey };

export const FOLLOW_STORAGE_NAME = "rishi_follow";
// today-v8-integrated-today (directive §5): the journal's canonical key is
// the prototype's v6 key; an entry under the interim key is adopted once.
export const VIEWS_STORAGE_NAME = "rishi_today_v6_decision_views";
export const LEGACY_VIEWS_STORAGE_NAME = "rishi_today_decision_views";
/** The retired Today-only freeform note — read once to migrate into the
 *  shared desk note (rishi_pulse_note_v3), never written again. */
export const LEGACY_NOTE_STORAGE_NAME = "rishi_today_note";

/** The journal keeps at most this many views (the prototype's cap). */
export const MAX_VIEWS = 12;

export interface DecisionView {
  thesis: string;
  falsifier: string;
  probability: number;
  review: string;
  /** When the reader saved it (locale string, written in the handler). */
  saved: string;
}

function parseArray(raw: string | null): unknown[] {
  if (raw === null) return [];
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export function readFollows(raw: string | null): string[] {
  return parseArray(raw).filter((x): x is string => typeof x === "string" && /^s-[0-9a-z]{1,8}$/.test(x));
}

export function writeFollows(keys: readonly string[]): string {
  return JSON.stringify([...new Set(keys)]);
}

export function toggleFollow(keys: readonly string[], key: string): string[] {
  return keys.includes(key) ? keys.filter((x) => x !== key) : [...keys, key];
}

export function readViews(raw: string | null): DecisionView[] {
  return parseArray(raw).filter((x): x is DecisionView => {
    if (!x || typeof x !== "object") return false;
    const r = x as Record<string, unknown>;
    return typeof r.thesis === "string" && typeof r.probability === "number" && Number.isFinite(r.probability);
  }).map((r) => ({ thesis: r.thesis, falsifier: typeof r.falsifier === "string" ? r.falsifier : "", probability: r.probability, review: typeof r.review === "string" ? r.review : "", saved: typeof r.saved === "string" ? r.saved : "" }));
}

/** Appends one view and keeps the newest MAX_VIEWS. */
export function appendView(views: readonly DecisionView[], view: DecisionView): DecisionView[] {
  return [...views, view].slice(-MAX_VIEWS);
}

export function writeViews(views: readonly DecisionView[]): string {
  return JSON.stringify(views);
}

