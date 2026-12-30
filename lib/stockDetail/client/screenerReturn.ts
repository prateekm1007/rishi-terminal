// lib/stockDetail/client/screenerReturn.ts — v88 Stock Detail workspace (PURE, client-safe).
//
// "Back to Screener" state (spec §05: "Restore screener search, filters, sort,
// pagination and prior scroll position"). LOADED AT CLICK TIME — never part of
// the stock page's first load (the route's bundle is ratcheted,
// scripts/bundleBudget.ts). The page's first byte only needs the canonicaliser
// (screenerHref.ts, no imports).
//
//   - The QUERY rides the URL: the screener row link carries the current query
//     (components/screener/StockTable.tsx builds the href through
//     lib/screener/query.ts stocksHref — the ONE producer of /stocks hrefs); the
//     stock page's "Back to Screener" link returns that href unchanged. Nothing
//     here rebuilds or re-validates the query (see screenerHref.ts).
//   - The page number and the prior scroll position are navigation state, not
//     query: they are remembered per tab in sessionStorage at the moment the
//     row is clicked, and validated here before use (a foreign path, a negative
//     scroll, garbage JSON → null, never a guessed destination).

import { canonicalScreenerHref } from "./screenerHref";

export { canonicalScreenerHref } from "./screenerHref";

export const SCREENER_RETURN_KEY = "rishi_screener_return_v1";

export interface ScreenerReturn {
  /** A canonical /stocks href (query + page). */
  href: string;
  /** The screener's scroll position when the row was clicked. */
  scrollY: number;
}

/** The storage surface used (sessionStorage in the browser, a Map in tests). */
export type ReturnStorage = Pick<Storage, "setItem" | "getItem">;

/** Remember where the user came from. A non-/stocks href is refused (never stored). */
export function rememberScreener(storage: ReturnStorage, href: string, scrollY: number): void {
  const canonical = canonicalScreenerHref(href);
  if (canonical === null) return;
  const y = Number.isFinite(scrollY) && scrollY >= 0 ? Math.round(scrollY) : 0;
  storage.setItem(SCREENER_RETURN_KEY, JSON.stringify({ href: canonical, scrollY: y } satisfies ScreenerReturn));
}

/** Read the remembered state; null when absent, malformed or foreign. */
export function readScreenerReturn(storage: ReturnStorage): ScreenerReturn | null {
  let raw: string | null;
  try {
    raw = storage.getItem(SCREENER_RETURN_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const { href, scrollY } = parsed as { href?: unknown; scrollY?: unknown };
  const canonical = canonicalScreenerHref(typeof href === "string" ? href : null);
  if (canonical === null) return null;
  if (typeof scrollY !== "number" || !Number.isFinite(scrollY) || scrollY < 0) return null;
  return { href: canonical, scrollY: Math.round(scrollY) };
}

/** Forget the remembered state once it has been consumed. */
export function clearScreenerReturn(storage: Pick<Storage, "removeItem">): void {
  try {
    storage.removeItem(SCREENER_RETURN_KEY);
  } catch {
    /* storage unavailable — nothing to forget */
  }
}

/** The window surface the restorer needs (the browser's, or a fake in tests). */
export interface ScrollWindow {
  location: { pathname: string };
  scrollTo(x: number, y: number): void;
  requestAnimationFrame(callback: () => void): number;
  cancelAnimationFrame(id: number): void;
  /** The document's full scrollable height at the moment of the call. */
  scrollHeight(): number;
  innerHeight(): number;
  now(): number;
}

/**
 * Restore the screener's prior scroll position after a client navigation.
 *
 * The navigation is issued with Next's `scroll: false` (the router does not
 * jump to the top), then this waits frame by frame until the destination has
 * rendered enough room to hold the remembered offset and scrolls there. It is
 * bounded (default 2.5 s) so a page that never grows tall enough still ends at
 * its true maximum, and it is cancellable (an unmount cancels). Returns the cancel.
 */
export function restoreScroll(win: ScrollWindow, targetPath: string, y: number, maxMs = 2_500): () => void {
  const start = win.now();
  let raf = 0;
  let settled = 0;
  let done = false;
  const finish = (target: number) => {
    done = true;
    win.scrollTo(0, Math.max(0, target));
  };
  const tick = () => {
    if (done) return;
    const elapsed = win.now() - start;
    const max = Math.max(0, win.scrollHeight() - win.innerHeight());
    if (win.location.pathname === targetPath) {
      if (max >= y) {
        // two matching frames: the layout has settled (streamed sections done)
        settled += 1;
        if (settled >= 2) return finish(y);
      } else if (elapsed >= maxMs) {
        return finish(max); // never tall enough — end at the real maximum
      }
    } else if (elapsed >= maxMs) {
      done = true; // wrong page — nothing to restore
      return;
    }
    raf = win.requestAnimationFrame(tick);
  };
  raf = win.requestAnimationFrame(tick);
  return () => {
    done = true;
    win.cancelAnimationFrame(raf);
  };
}

/** The browser's window as the restorer's surface (client only — call inside effects/handlers). */
export function browserScrollWindow(): ScrollWindow {
  return {
    location: window.location,
    scrollTo: (x, y) => window.scrollTo(x, y),
    requestAnimationFrame: (cb) => window.requestAnimationFrame(cb),
    cancelAnimationFrame: (id) => window.cancelAnimationFrame(id),
    scrollHeight: () => document.documentElement.scrollHeight,
    innerHeight: () => window.innerHeight,
    now: () => Date.now(),
  };
}
