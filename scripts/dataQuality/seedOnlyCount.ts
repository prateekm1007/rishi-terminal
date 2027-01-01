/**
 * SEED-ONLY COUNT — reproducible fundamentals-overlay coverage measurement
 * (issue #688).
 *
 * WHAT THIS MEASURES
 * ------------------
 * For every symbol in the committed STOCKS universe, score the row through
 * the ONE overlay-aware verdict resolver (`overlayVerdict`) over the current
 * fundamentals overlay snapshot, then tally the verdict dataQuality values
 * and the number of rows still on the honest `"seed"` gate.
 *
 * STATIC BASELINE vs WARMED RUNTIME (do not conflate)
 * ---------------------------------------------------
 * The overlay (lib/screener/liveOverlay) is a NON-PERSISTENT globalThis
 * store populated by the fundamentals ingest route / warmer inside the
 * long-running ECS server. A fresh one-shot process — including this script
 * and `tsx` — starts with an EMPTY overlay, so the committed static baseline
 * is, verbatim:
 *
 *   SEED_COUNT_TOTAL 898
 *   OVERLAY_KEYS 0
 *   DQ_TALLY {"seed":898}
 *   SEED_ONLY_COUNT 898
 *
 * That 898/898 seed result is the STATIC BASELINE, NOT the warmed ECS
 * runtime count. To read the live runtime gauge, hit
 * GET /api/ingest/licence-safe/status and read `fundamentalsOverlay`
 * (the route feeds the same pure summarizer the live overlay snapshot).
 * The counting itself is pure (lib/screener/overlayCoverage) and unit-tested
 * with both a fake warmed overlay and the real registry + real classifier.
 *
 * Usage (the exact reproducer from issue #688):
 *   node node_modules/tsx/dist/cli.mjs --conditions react-server \
 *     scripts/dataQuality/seedOnlyCount.ts
 *
 * The `react-server` condition resolves the `server-only` package to its
 * empty RSC shim (overlayVerdict/liveOverlay carry the server-only guard).
 */
import { STOCKS } from '../../data/stocks';
import { getFundamentalsOverlay } from '../../lib/screener/liveOverlay';
import { overlayVerdict } from '../../lib/screener/overlayVerdict';
import {
  summarizeOverlayCoverage,
  type OverlayCoverageSummary,
} from '../../lib/screener/overlayCoverage';
import type { FullFundamentals } from '../../lib/liveFundamentals';

/** The report shape this script prints (the pure summarizer's summary). */
export type SeedOnlyCountReport = OverlayCoverageSummary;

/**
 * Build the report for an explicit overlay snapshot. Exported so tests (and
 * a future warmed-snapshot reproducer) can inject a Map without touching
 * globalThis or the network; `main` supplies the live process snapshot.
 */
export function buildSeedOnlyCountReport(
  overlay: Map<string, FullFundamentals>,
): SeedOnlyCountReport {
  return summarizeOverlayCoverage(STOCKS, overlay, overlayVerdict);
}

/** The stable, greppable four-line output (labels are part of the contract). */
export function formatSeedOnlyCount(report: SeedOnlyCountReport): string {
  return [
    `SEED_COUNT_TOTAL ${report.total}`,
    `OVERLAY_KEYS ${report.overlayKeys}`,
    `DQ_TALLY ${JSON.stringify(report.byDataQuality)}`,
    `SEED_ONLY_COUNT ${report.seedOnly}`,
  ].join('\n');
}

async function main(): Promise<void> {
  // In a one-shot process this is the empty snapshot; the call also starts
  // the module's unref'd refresh timer at most once, which never blocks exit.
  const overlay = await getFundamentalsOverlay();
  const report = buildSeedOnlyCountReport(overlay);
  process.stdout.write(`${formatSeedOnlyCount(report)}\n`);
}

if (process.argv[1] && process.argv[1].endsWith('seedOnlyCount.ts')) {
  void main().catch((err: unknown) => {
    console.error('seedOnlyCount failed:', err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  });
}
