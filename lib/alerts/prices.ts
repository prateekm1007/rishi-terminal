// lib/alerts/prices.ts (D3): the prices an alert is allowed to fire on.
//
// An alert states a fact about today's market, so it may only use a price
// the upstream itself dated today. Yesterday's close, an undated quote or a
// morning print read after the close all resolve to "no observation", and
// the evaluator then records no event (C18: age comes from the data, never
// from a successful fetch).

import 'server-only';
import { istParts, marketState, NSE_CLOSE_MIN } from '@/lib/marketHours';
import { peekCachedQuotes, type CachedQuote } from '@/lib/quoteCache';
import { bulkRefreshQuotes } from '@/lib/quotePath';
import type { AlertObservation } from './evaluate';

/** Oldest quote an alert may use while the market is open. */
export const MAX_OPEN_AGE_MS = 30 * 60_000;
/** Tolerated upstream clock lead. */
const MAX_LEAD_MS = 2 * 60_000;
const CHUNK = 60;

/** True when the upstream dated this price in today's IST session and, while
 *  the market is open, within the last 30 minutes. */
export function isTodaysObservation(observedAt: string | null, nowMs: number): boolean {
  if (!observedAt) return false;
  const at = Date.parse(observedAt);
  if (!Number.isFinite(at) || at - nowMs > MAX_LEAD_MS) return false;
  if (istParts(at).isoDate !== istParts(nowMs).isoDate) return false;
  return !marketState(nowMs).open || nowMs - at <= MAX_OPEN_AGE_MS;
}

/** A cached row can stand in for a fresh read only if it is today's, and
 *  after the close only if it was taken at the close. */
function cacheIsEnough(observedAt: string | null, nowMs: number): boolean {
  if (!isTodaysObservation(observedAt, nowMs)) return false;
  if (marketState(nowMs).open) return true;
  return istParts(Date.parse(observedAt as string)).minutesFromMidnight >= NSE_CLOSE_MIN - 1;
}

export interface AlertPriceDeps {
  peek: (symbols: string[], nowMs: () => number) => Promise<Record<string, { quote: CachedQuote }>>;
  fetchUpstream: (symbols: string[]) => Promise<Record<string, CachedQuote | null>>;
}

const productionDeps: AlertPriceDeps = { peek: peekCachedQuotes, fetchUpstream: bulkRefreshQuotes };

/** Today's price per symbol. A symbol without one is absent from the map. */
export async function loadAlertPrices(
  symbols: string[],
  nowMs: number,
  deps: AlertPriceDeps = productionDeps,
): Promise<Map<string, AlertObservation>> {
  const prices = new Map<string, AlertObservation>();
  const keep = (symbol: string, q: CachedQuote) =>
    prices.set(symbol, { value: q.price, observedAt: q.observedAt as string, source: q.source });
  for (let i = 0; i < symbols.length; i += CHUNK) {
    const chunk = symbols.slice(i, i + CHUNK);
    const cached = await deps.peek(chunk, () => nowMs);
    const missing: string[] = [];
    for (const symbol of chunk) {
      const quote = cached[symbol]?.quote;
      if (quote && cacheIsEnough(quote.observedAt, nowMs)) keep(symbol, quote);
      else missing.push(symbol);
    }
    if (missing.length === 0) continue;
    let fetched: Record<string, CachedQuote | null> = {};
    try {
      fetched = await deps.fetchUpstream(missing);
    } catch (err) {
      console.error('[alerts:prices] upstream failed:', err instanceof Error ? err.message : err);
    }
    for (const symbol of missing) {
      const quote = fetched[symbol];
      if (quote && Number.isFinite(quote.price) && quote.price > 0 && isTodaysObservation(quote.observedAt, nowMs)) {
        keep(symbol, quote);
      }
    }
  }
  return prices;
}
