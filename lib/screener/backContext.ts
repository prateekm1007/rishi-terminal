/**
 * lib/screener/backContext — the Screener ⇄ detail-page back contract
 * (founder fix queue, v8.8.4 live audit 2026-01-01, P0-4: "preserve ?q=
 * filters and scroll position on ← Back to Screener").
 *
 * The screener page saves its LAST view (URL search + scroll position) to
 * sessionStorage when it unmounts (i.e. when the user opens a detail page);
 * the detail page's "← Back to Screener" reads it on click and returns the
 * user to the SAME filtered view. Scroll is restored best-effort by the
 * screener on mount (the rows render from server props on first paint).
 *
 * Fail-closed everywhere: a missing/corrupt/out-of-shape entry restores
 * NOTHING — the back link falls back to the plain /stocks href, and a
 * non-'?' search string can never be spliced into the href.
 */

export const SCREENER_BACK_KEY = "rishi:screener:back";

export interface ScreenerBackContext {
  /** The screener's URL search at unmount, e.g. "?q=TCS" ("" allowed). */
  search: string;
  /** The screener's window.scrollY at unmount, >= 0. */
  scrollY: number;
}

/** The href the back link pushes: "/stocks" + the saved search, or plain. */
export function buildScreenerHref(search: unknown): string {
  if (typeof search !== "string" || search.trim() === "") return "/stocks";
  if (!search.startsWith("?")) return "/stocks"; // never splice a non-query
  return `/stocks${search}`;
}

/** Parse a stored entry; anything not the exact shape restores nothing. */
export function parseScreenerBack(raw: string | null | undefined): ScreenerBackContext | null {
  if (typeof raw !== "string" || raw.trim() === "") return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (parsed === null || typeof parsed !== "object") return null;
  const { search, scrollY } = parsed as Record<string, unknown>;
  if (typeof search !== "string") return null;
  if (typeof scrollY !== "number" || !Number.isFinite(scrollY) || scrollY < 0) return null;
  return { search, scrollY };
}

/** Save the screener's last view. Storage failures are silently ignored —
 *  losing the back context degrades to the plain back link, never errors. */
export function saveScreenerBack(search: string, scrollY: number): void {
  try {
    const store = (globalThis as { sessionStorage?: Storage }).sessionStorage;
    store?.setItem(SCREENER_BACK_KEY, JSON.stringify({ search, scrollY }));
  } catch {
    /* unavailable (SSR, blocked storage) — no context, no restore */
  }
}

/** Read the screener's last view, or null when none/resticted/corrupt. */
export function readScreenerBack(): ScreenerBackContext | null {
  try {
    const store = (globalThis as { sessionStorage?: Storage }).sessionStorage;
    return parseScreenerBack(store?.getItem(SCREENER_BACK_KEY) ?? null);
  } catch {
    return null;
  }
}
