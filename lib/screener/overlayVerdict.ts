import 'server-only';

/**
 * lib/screener/overlayVerdict — the ONE overlay-aware verdict resolver.
 *
 * P0-1 (live audit 2026-12-28): verdict pipeline parity. /stocks scores every
 * symbol through the live-fundamentals overlay
 * (slimIndexWithFundamentals → resolveStockMetrics → getStockScore), while
 * /stock/[symbol] and /api/rishis/[symbol] scored the raw SEED record — the
 * same symbol showed a live consensus on the table and "No Verdict — Seed
 * Data" on its own page. Both detail surfaces now resolve through THIS
 * module, and slimIndexWithFundamentals consumes the same pure function, so
 * the table, the pills, the detail page, the metadata gate and the API
 * cannot disagree (one source of truth per concept — rule 14).
 *
 * Fail-closed both ways: an empty overlay keeps the honest seed report
 * (verdicts suppressed by the data-quality gate); a failed resolution falls
 * back to the seed report the same way. Nothing is invented here.
 */

import { getStockScore, resolveStockMetrics, type ConsensusResult, type ResolvedStockMetrics } from '@/lib/scoring';
import type { Stock } from '@/lib/types';
import type { FullFundamentals } from '@/lib/liveFundamentals';
import type { FullFundamentals as WireFundamentals } from '@/hooks/useFundamentals';
import { getFundamentalsOverlay } from '@/lib/screener/liveOverlay';

export interface OverlayVerdict {
  /** The consensus report each verdict surface must render. */
  report: ConsensusResult;
  /** The resolution the report was computed from (live fundamentals merged
   *  over the seed row), or null when the overlay holds no entry and the
   *  report is the seed-row score. */
  resolved: ResolvedStockMetrics | null;
  /** The overlay entry in the resolver's wire type (isLive = source !==
   *  'static'), for surfaces that ALSO resolve display metrics with a quote
   *  operand (the detail page's P/B price basis). Null when no entry. */
  live: WireFundamentals | null;
}

/** The overlay entry mapped to the resolver's wire type — the SAME mapping
 *  slimIndexWithFundamentals performs (hooks/useFundamentals line 109). */
function toWire(entry: FullFundamentals): WireFundamentals {
  return { ...entry, isLive: entry.source !== 'static' };
}

/**
 * Pure: the overlay-aware verdict for one known symbol over one overlay
 * snapshot. Deterministic per snapshot — the same snapshot always yields the
 * same report on every surface.
 */
export function overlayVerdict(stock: Stock, overlay: Map<string, FullFundamentals>): OverlayVerdict {
  const entry = overlay.get(stock.symbol);
  if (!entry) {
    return { report: getStockScore(stock), resolved: null, live: null };
  }
  const live = toWire(entry);
  const resolved = resolveStockMetrics(stock.symbol, live);
  if (!resolved) {
    // A failed resolution is a miss, not a seed downgrade — the seed report
    // stays the honest output (the overlay module's own failure policy).
    return { report: getStockScore(stock), resolved: null, live: null };
  }
  return { report: getStockScore(resolved), resolved, live };
}

/** Page-path getter: the verdict over the CURRENT overlay snapshot. */
export async function getOverlayVerdict(stock: Stock): Promise<OverlayVerdict> {
  return overlayVerdict(stock, await getFundamentalsOverlay());
}
