import 'server-only';

// Types moved to ./wireIndex (R16 C5) so client components import the
// transport codec without touching this server-only module — one source
// of truth (Constitution 14); the re-exports below keep every existing
// import path working.
import type {
  SlimStockRow,
  SlimVerdictSummary,
  SlimVerdictScore,
} from '../transport/slimWire';

export type { SlimStockRow, SlimVerdictSummary, SlimVerdictScore };

// N1 (round 3): the slim index — what client LIST surfaces may receive.
//
// The auditor's finding: the full 944-record seed dataset and the scoring
// engine shipped in the public JS bundle, so any browser could recompute
// every per-Rishi verdict. Client components now receive RESULTS, not
// engines:
//
//   - list/sort surfaces (screener, lab tabs, chat picker) consume this
//     slim index via RSC props: the consensus number and category, the
//     topBull/topBear summaries, and pe/roe/mktcap/de display and
//     preset-filter fields.
//   - the FULL per-Rishi verdict set is served per-symbol: by the stock
//     page RSC (everyone — Commit M3 free access) and by
//     GET /api/rishis/[symbol] (authenticated client upgrades).
//   - the per-stock display record crosses via RSC props on
//     /stock/[symbol] or GET /api/stock/[symbol].
//
// The row is deliberately NARROW: it must never grow engine inputs
// (ocf, rev, np, dep, capex, ca, tl, sh, bvps, promo, fcf, price …),
// because the dataset + engine is exactly what N1 removes from the
// client. test/clientBoundary.test.ts and the ESLint
// no-server-only-imports-in-client rule enforce the boundary.

import { STOCKS } from '@/data/stocks';
import { getStockScore } from './index';
import { verdictsAllowed } from '@/lib/dataQuality';
import { overlayVerdict } from '../screener/overlayVerdict';
import type { FullFundamentals } from '../liveFundamentals';
import type { Stock } from '../../lib/types';

/** Per-Rishi verdict summary (name/label/score/origin only). */
// (interface SlimVerdictSummary lives in wireIndex.ts — see the re-export above.)

/**
 * One stock's free, display-safe fields. Deliberately narrow — see the
 * module header before adding anything. (Interface lives in wireIndex.ts;
 * re-exported above.)
 */
// interface SlimStockRow lives in wireIndex.ts.

/** Free-slice per-Rishi verdict (name/full/label/score/origin only). */
// (interface SlimVerdictScore lives in wireIndex.ts — re-exported above.)

function toSummary(v: {
  name: string;
  full: string;
  label: string;
  score: number | null;
} | null | undefined): SlimVerdictSummary | null {
  // D1 (Round 61): a fully-suppressed topBull/topBear (verdict-blocked
  // record) is null in and null out — the list surfaces render "—".
  if (!v) return null;
  return { name: v.name, full: v.full, label: v.label, score: v.score };
}

let cache: SlimStockRow[] | null = null;

/** How many per-verdict summary rows a LIST row carries (see the
 *  summaryScores field comment — payload budget, not an entitlement). */
const LIST_SUMMARY_VERDICTS = 5;

/**
 * Server-generated slim index for all seed symbols. Deterministic
 * (seed + engine are static), so it is computed once per process and
 * passed to client components as RSC props — the 944-row flight payload
 * stays out of the shared client chunks (N1 acceptance greps
 * .next/static for the seed and engine literals and must find none).
 */
export function getSlimIndex(): SlimStockRow[] {
  if (cache) return cache;

  cache = Object.values(STOCKS).map((stock) => {
    const report = getStockScore(stock);
    // P0-1 (founder audit 2026-10-11): a seed/missing record ships NO
    // verdict display fields — the consensus is already null (the gate on
    // getStockScore) and the verdict attributions/summary slice are
    // withheld here, at the list-payload boundary, so every list surface
    // (screener, lab tabs, chat picker) renders the honest nulls.
    const allowed = verdictsAllowed(report.dataQuality);
    return {
      symbol: stock.symbol,
      name: stock.name,
      sector: stock.sector,
      consensus: report.consensus,
      category: report.category,
      dataQuality: report.dataQuality,
      topBull: allowed ? toSummary(report.topBull) : null,
      topBear: allowed ? toSummary(report.topBear) : null,
      // F007: derived judgements die with the suppressed verdicts.
      tension: allowed ? report.tension : null,
      tensionSpread: allowed ? report.tensionSpread : null,
      summaryScores: allowed
        ? report.scores.slice(0, LIST_SUMMARY_VERDICTS).map((rs) => ({
            name: rs.name,
            full: rs.full,
            label: rs.label,
            score: rs.score,
            origin: rs.origin,
          }))
        : [],
      pe: stock.pe,
      roe: stock.roe,
      // P2-4/P0-2: P/B from the record's own price/book-value only when
      // both inputs are valid (same rule as data/stockDetails.toPeerRow);
      // ROCE ships as recorded (placeholder 0 nulled at render).
      pb:
        typeof stock.price === 'number' && stock.price > 0 && typeof stock.bvps === 'number' && stock.bvps > 0
          ? Math.round((stock.price / stock.bvps) * 10) / 10
          : null,
      roce: stock.roce,
      mktcap: stock.mktcap,
      de: stock.de,
      revcagr: stock.revcagr,
      fcf: stock.fcf,
    };
  });

  return cache;
}

/** Lookup map keyed by symbol (clients build this once per session). */
export function getSlimIndexBySymbol(): Map<string, SlimStockRow> {
  return new Map(getSlimIndex().map((row) => [row.symbol, row]));
}

// ── AUDIT 2026-12-27 (C3): ONE fundamentals resolver for every surface ──
// The list surfaces previously rendered the SEED dataset while the detail
// page resolved live vendor fundamentals per symbol — two datasets, no
// precedence rule (ADANIENT P/E 85.0x on the table vs 96.3x on the page;
// RELIANCE 28.0x/14.0% vs 20.2x/8.9%). When the live overlay holds an
// observation for a symbol, its row is rebuilt through THE SAME resolver
// the detail page uses (resolveStockMetrics + getStockScore), so the
// table, the stat pills, the verdict gate and the detail page all read
// identical numbers. Symbols without a live observation keep the cached
// seed row (honestly labelled, verdicts suppressed) — nothing is mixed.
//
// P0-1 (live audit 2026-12-28): the verdict half of that resolver now
// lives in ONE place — lib/screener/overlayVerdict — consumed by this
// module AND by /stock/[symbol] and /api/rishis/[symbol], so the table
// and the detail surfaces cannot score the same symbol differently.

/**
 * The slim index with the live-fundamentals overlay applied. Pure: rows
 * for symbols present in `overlay` are recomputed through
 * overlayVerdict (the ONE resolution path all verdict surfaces share)
 * while every other row stays the cached seed row. Deterministic per
 * snapshot.
 */
export function slimIndexWithFundamentals(
  overlay: Map<string, FullFundamentals>,
): SlimStockRow[] {
  if (overlay.size === 0) return getSlimIndex();
  return getSlimIndex().map((row) => {
    const seed = STOCKS[row.symbol];
    if (!seed) return row;
    const { report, resolved } = overlayVerdict(seed, overlay);
    if (!resolved) return row;
    const allowed = verdictsAllowed(report.dataQuality);
    return {
      symbol: row.symbol,
      name: row.name,
      sector: row.sector,
      consensus: report.consensus,
      category: report.category,
      dataQuality: report.dataQuality,
      topBull: allowed ? toSummary(report.topBull) : null,
      topBear: allowed ? toSummary(report.topBear) : null,
      tension: allowed ? report.tension : null,
      tensionSpread: allowed ? report.tensionSpread : null,
      summaryScores: allowed
        ? report.scores.slice(0, LIST_SUMMARY_VERDICTS).map((rs) => ({
            name: rs.name,
            full: rs.full,
            label: rs.label,
            score: rs.score,
            origin: rs.origin,
          }))
        : [],
      // The MERGED stock (live overrides seed) — the same values the
      // detail page renders, never a second dataset.
      pe: resolved.stock.pe,
      roe: resolved.stock.roe,
      pb:
        typeof resolved.stock.price === 'number' && resolved.stock.price > 0 && typeof resolved.stock.bvps === 'number' && resolved.stock.bvps > 0
          ? Math.round((resolved.stock.price / resolved.stock.bvps) * 10) / 10
          : null,
      roce: resolved.stock.roce,
      mktcap: resolved.stock.mktcap,
      de: resolved.stock.de,
      revcagr: resolved.stock.revcagr,
      fcf: resolved.stock.fcf,
    };
  });
}
