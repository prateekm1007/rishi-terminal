/**
 * lib/screener/overlayCoverage — PURE fundamentals-overlay coverage
 * measurement (issue #688).
 *
 * WHY THIS EXISTS
 * ---------------
 * The live fundamentals overlay (lib/screener/liveOverlay) is a
 * NON-PERSISTENT globalThis store, filled by the ingest route / warmer in
 * the long-running ECS server. A fresh `tsx`/test process therefore sees an
 * EMPTY overlay: running the real `overlayVerdict` over all 898 STOCKS keys
 * yields 898/898 `seed` reports. That number is the reproducible STATIC
 * BASELINE, NOT the warmed ECS runtime coverage. This module is the small
 * pure core both measurements share:
 *
 *   - scripts/dataQuality/seedOnlyCount.ts reproduces the static baseline
 *     (empty overlay) and can measure any overlay snapshot it is given;
 *   - app/api/ingest/licence-safe/status/route.ts feeds it the live
 *     `getFundamentalsOverlay()` snapshot to expose the RUNTIME gauge.
 *
 * PURITY CONTRACT
 * ---------------
 * No I/O, no timers, no globalThis, no `server-only` import and no module
 * that carries them. The universe record, the overlay snapshot and the
 * per-symbol classifier are all INJECTED, so the counting logic is unit
 * testable with three fake rows and a fake classifier. Production wiring
 * passes the real `STOCKS`, the real overlay `Map`, and the real
 * `overlayVerdict` (lib/screener/overlayVerdict) as `classify`.
 *
 * COUNTING SEMANTICS (stable — changing these changes the numbers)
 * ----------------------------------------------------------------
 * - `total`         = number of universe keys (`Object.keys(stocks).length`).
 * - `overlayKeys`   = universe keys that have an entry in the overlay map
 *                    (the coverage numerator — an intersection, NOT the raw
 *                    map size; a stray map key absent from the universe does
 *                    not inflate coverage). Callers that also want the raw
 *                    store size read `overlay.size` (the status route
 *                    exposes it as `symbols`).
 * - `byDataQuality` = tally of `verdict.report.dataQuality` across EVERY
 *                    universe key, including seed/missing.
 * - `seedOnly`      = rows whose verdict dataQuality is exactly `"seed"`.
 *                    Note an overlay entry does not guarantee a non-seed
 *                    verdict: overlayVerdict falls back to the seed report
 *                    when resolution fails, so `overlayKeys` and the non-seed
 *                    tally are deliberately different metrics.
 */

/** The minimal verdict shape the tally reads (structurally compatible with
 *  the real OverlayVerdict — its `report.dataQuality` is the closed
 *  live|delayed|seed|missing vocabulary). */
export interface CoverageVerdictLike {
  report: {
    dataQuality: string;
  };
}

/** The reproducible coverage summary for one universe + overlay snapshot. */
export interface OverlayCoverageSummary {
  /** Universe rows evaluated. */
  total: number;
  /** Universe symbols with a matching overlay entry (coverage numerator). */
  overlayKeys: number;
  /** Verdict dataQuality tally across every universe row. */
  byDataQuality: Record<string, number>;
  /** Rows whose verdict dataQuality is exactly "seed". */
  seedOnly: number;
}

/**
 * Summarize overlay coverage for `stocks` using the injected `classify`.
 *
 * Generic over the stock row type `S` and overlay entry type `O` so callers
 * keep full type safety (the real wiring infers `Stock` and
 * `FullFundamentals`) while tests can pass minimal fakes.
 */
export function summarizeOverlayCoverage<S, O>(
  stocks: Record<string, S>,
  overlay: Map<string, O>,
  classify: (stock: S, overlay: Map<string, O>) => CoverageVerdictLike,
): OverlayCoverageSummary {
  const keys = Object.keys(stocks);
  const byDataQuality: Record<string, number> = {};
  let overlayKeys = 0;
  let seedOnly = 0;

  for (const key of keys) {
    if (overlay.has(key)) overlayKeys += 1;

    const verdict = classify(stocks[key], overlay);
    const dataQuality = verdict.report.dataQuality;
    byDataQuality[dataQuality] = (byDataQuality[dataQuality] ?? 0) + 1;
    if (dataQuality === 'seed') seedOnly += 1;
  }

  return { total: keys.length, overlayKeys, byDataQuality, seedOnly };
}
