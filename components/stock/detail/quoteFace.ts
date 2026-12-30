import type { ServedQuote } from "@/lib/quotePath";
import type { InitialPriceEntry } from "@/lib/dashboardSnapshot";

/**
 * v8.8 §07 / C36 — ONE quote face per symbol. The header widget's inputs, the
 * chart workspace and the evidence index all read the price from the same two
 * props (the peer-table cache peek for this symbol, else the SSR quote peek);
 * nothing else derives a price on the client. Dependency-free on purpose: the
 * server page and the client component both import it.
 */
export interface WorkspaceQuote {
  price: number | null;
  changeAbs: number | null;
  changePct: number | null;
  source: string | null;
  status: string | null;
  observedAt: string | null;
}

export function stockQuoteFace(symbol: string, initialPeerPrices: Record<string, InitialPriceEntry>, initialQuote: ServedQuote | null | undefined): WorkspaceQuote {
  const r = initialPeerPrices[symbol];
  if (r && typeof r.price === "number" && r.price > 0) {
    return { price: r.price, changeAbs: r.changeAbs ?? null, changePct: r.changePercent24h ?? r.change ?? null, source: r.source ?? null, status: r.status ?? null, observedAt: r.lastUpdated ?? null };
  }
  return initialQuote
    ? { price: initialQuote.price, changeAbs: initialQuote.changeAbs ?? null, changePct: initialQuote.change ?? null, source: initialQuote.source, status: initialQuote.status, observedAt: initialQuote.observedAt }
    : { price: null, changeAbs: null, changePct: null, source: null, status: null, observedAt: null };
}
