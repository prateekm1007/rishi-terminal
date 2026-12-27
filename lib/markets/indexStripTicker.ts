// lib/markets/indexStripTicker.ts — client-safe slice of the index-strip
// snapshot application (T6): the dashboard ticker (a CLIENT component)
// reads the Today panel's snapshot through this pure function. It must
// never import lib/markets/indexStrip.ts at runtime — that module carries
// the server fetchers + zod parsers, and importing it from a client
// component dragged ~31 kB gzip of server code into the homepage bundle
// (bundle-budget ratchet regression, 2026-12-27). Types ride along as
// type-only imports (erased at runtime, no graph edge).
import type { IndexStripSnapshot, TickerIndexEntry } from "./indexStrip";

export function applyIndexSnapshotToTicker<T extends TickerIndexEntry>(
  ticker: Map<string, T>,
  snapshot: IndexStripSnapshot | null | undefined,
): Map<string, T> {
  if (!snapshot) return ticker;
  const nifty = snapshot.rows.find((r) => r.symbol === "NIFTY 50");
  if (nifty && nifty.value !== null && nifty.value > 0) {
    ticker.set("NIFTY50", {
      ...(ticker.get("NIFTY50") as T),
      price: nifty.value,
      changePercent24h: nifty.changePct,
      source: nifty.source,
      lastUpdated: nifty.observedAt,
    });
  }
  const sensex = snapshot.rows.find((r) => r.symbol === "SENSEX");
  if (sensex && sensex.value !== null && sensex.value > 0) {
    ticker.set("SENSEX", {
      ...(ticker.get("SENSEX") as T),
      price: sensex.value,
      changePercent24h: sensex.changePct,
      source: sensex.source,
      lastUpdated: sensex.observedAt,
    });
  }
  return ticker;
}

// Bundle-verified 2026-12-27: homepage first-load back to 155.4 kB after this extraction.
