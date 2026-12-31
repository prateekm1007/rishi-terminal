/**
 * KEY METRICS chip state for the crypto detail page (task crypto-metrics-chip,
 * 2026-12-31).
 *
 * The defect this pins (live audit at `5794bfb2`): `/crypto/BTC` showed the
 * hero price as `CACHED` and, directly below it, `KEY METRICS  LIVE` — the
 * chip was `coinAnalytics ? 'live' : 'unavailable'`, so the mere presence of
 * an analytics payload claimed a live observation (C18: badges come from the
 * data's source and age, never from success). The payload carries its own
 * observation time (`quoteAsOf`, from the provider's `last_updated`), and the
 * analytics module keeps its caches for a known time (15 min for quotes and
 * the markets snapshot, 6 h for per-coin history). The chip is derived from
 * those two facts and nothing else.
 *
 *   - no payload                                   → unavailable
 *   - payload without a parsable observation time  → reference (no honest
 *     freshness claim is possible; never LIVE, never CACHED)
 *   - observed within the quote cache window       → live
 *   - observed within the history cache window     → cached
 *   - older                                        → reference
 */
import type { ProvenanceState } from '../../components/shared/ProvenanceChip';

/** Mirrors CMC_QUOTES_TTL_MS / MARKETS_TTL_MS in lib/ingest/cryptoAnalytics.ts. */
export const ANALYTICS_QUOTE_WINDOW_MS = 15 * 60 * 1000;
/** Mirrors COIN_TTL_MS in lib/ingest/cryptoAnalytics.ts. */
export const ANALYTICS_HISTORY_WINDOW_MS = 6 * 60 * 60 * 1000;

export interface AnalyticsObservation {
  quoteAsOf?: string | null;
}

export function analyticsChipState(
  analytics: AnalyticsObservation | null | undefined,
  now: number,
): ProvenanceState {
  if (!analytics) return 'unavailable';
  const observedAt = typeof analytics.quoteAsOf === 'string' ? Date.parse(analytics.quoteAsOf) : Number.NaN;
  if (!Number.isFinite(observedAt)) return 'reference';
  const age = now - observedAt;
  if (age < 0) return 'reference'; // a future stamp is not a usable observation
  if (age <= ANALYTICS_QUOTE_WINDOW_MS) return 'live';
  if (age <= ANALYTICS_HISTORY_WINDOW_MS) return 'cached';
  return 'reference';
}
