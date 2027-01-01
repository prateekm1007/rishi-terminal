// lib/today/localStore.ts — today-v7-unified-intelligence.
//
// The page's OWN browser-local state — never shared with another desk:
//   - rishi_follow                  followed story keys (a JSON array)
//   - rishi_today_decision_views    the decision journal (a JSON array of
//                                   records, capped by the caller)
//   - rishi_today_note              the daily note (a RAW string, as the
//                                   prototype stored it)
// Everything here is PURE over the raw string a Storage returns; the
// Storage is touched only in effects and handlers (hydration-safe). The
// UI labels every one of these "Saved in this browser".

import { storyKey } from "./story";

export { storyKey };

export const FOLLOW_STORAGE_NAME = "rishi_follow";
export const VIEWS_STORAGE_NAME = "rishi_today_decision_views";
export const DAILY_NOTE_STORAGE_NAME = "rishi_today_note";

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

/** The daily note is a raw string — no JSON wrapper. */
export function readDailyNote(raw: string | null): string {
  return raw ?? "";
}
