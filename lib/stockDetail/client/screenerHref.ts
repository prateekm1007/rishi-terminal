// lib/stockDetail/client/screenerHref.ts — v88 Stock Detail workspace
// (PURE, client-safe, NO imports).
//
// The ONE thing the stock page's first byte needs to render "Back to Screener":
// a raw `?from=` value → a same-origin /stocks href, or null. It is its own tiny
// module on purpose: the page's first-load bundle is ratcheted
// (scripts/bundleBudget.ts), so the storage and scroll-restore half of the
// return state (screenerReturn.ts) is loaded at click time, never shipped with
// the page.
//
// The QUERY is the producer's (components/screener/StockTable.tsx through
// lib/screener/query.ts stocksHref) and is returned exactly as built — nothing
// here rebuilds or re-validates it (the screener re-validates its own query on
// arrival), and lib/screener/query is deliberately NOT imported: it would ship
// the screener's preset catalogue with every stock page.

export const SCREENER_PATH = "/stocks";

/**
 * A same-origin /stocks href (with or without a search / hash) — the only
 * destination the return flow will remember or restore. The path must be
 * exactly `/stocks`: no other host, no protocol-relative `//host/stocks`, no
 * descent into another path, no control characters.
 */
function isScreenerHref(href: unknown): href is string {
  return typeof href === "string" && /^\/stocks(?:[?#]|$)/.test(href) && !/[\u0000-\u001F\u007F]/.test(href);
}

/** `/stocks` plus the producer's own search string, if any (never rebuilt here). */
function screenerHref(search: string): string {
  const q = search.replace(/^\?/, "");
  return q === "" ? SCREENER_PATH : `${SCREENER_PATH}?${q}`;
}

/** The raw search of a raw href ("" when it has none). */
function searchOf(href: string): string {
  const q = href.indexOf("?");
  return q === -1 ? "" : href.slice(q + 1).split("#")[0] ?? "";
}

/** The stored / restored form: the producer's search exactly as built, the hash dropped. */
function screenerHrefFrom(href: string): string {
  return screenerHref(searchOf(href));
}

/** A raw `?from=` value → a /stocks href (search preserved), or null when it is not one. */
export function canonicalScreenerHref(raw: string | null | undefined): string | null {
  return isScreenerHref(raw) ? screenerHrefFrom(raw) : null;
}
