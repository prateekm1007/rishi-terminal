// lib/stockDetail/client/timeframe.ts — v88 Stock Detail workspace (PURE, client-safe).
//
// The client mirror of the bundle contract's request vocabulary. The server
// contract (lib/stockDetail/bundle.ts, indicatorSeries.ts) imports
// "server-only" data and can never be reached from a client component, so the
// two lists are duplicated HERE and pinned equal by test
// (test/v88StockDetail_workspaceClient.test.ts) — one source of truth,
// enforced mechanically (C4). The API re-validates every request; this module
// only decides what the page ASKS for.

/** The nine chart timeframes in display order — equal to indicatorSeries.TIMEFRAMES (pinned); spec §06. */
export const CLIENT_TIMEFRAMES = ["1D", "1W", "1M", "3M", "6M", "1Y", "3Y", "5Y", "MAX"] as const;
export type ClientTimeframe = (typeof CLIENT_TIMEFRAMES)[number];

/** Equal to bundle.DEFAULT_TIMEFRAME (pinned). */
export const DEFAULT_CLIENT_TIMEFRAME: ClientTimeframe = "1Y";

/** Mirror of the route's path-segment rule (bundle.SYMBOL_SYNTAX, not exported). The
 *  page's symbol arrives validated from the server; this is the client's own
 *  refusal to forward anything malformed (parity pinned against parseStockDetailRequest). */
export const SYMBOL_SYNTAX = /^[A-Za-z0-9&_^=-]{1,20}$/;

export function isWellFormedSymbol(symbol: unknown): symbol is string {
  return typeof symbol === "string" && SYMBOL_SYNTAX.test(symbol);
}

/** A raw `?tf=` value → a valid timeframe, else null (the page then keeps its default). */
export function parseTimeframeParam(raw: unknown): ClientTimeframe | null {
  if (typeof raw !== "string") return null;
  const tf = raw.trim().toUpperCase();
  return (CLIENT_TIMEFRAMES as readonly string[]).includes(tf) ? (tf as ClientTimeframe) : null;
}

/** `GET /api/stock-detail/<SYMBOL>?tf=<TIMEFRAME>` — the one live data contract. */
export function stockDetailApiHref(symbol: string, tf: ClientTimeframe): string {
  return `/api/stock-detail/${encodeURIComponent(symbol)}?tf=${tf}`;
}

/** The workspace's isolation key: symbol AND timeframe — a snapshot belongs to exactly one. */
export function keyFor(symbol: string, tf: ClientTimeframe): string {
  return `${symbol}:${tf}`;
}
