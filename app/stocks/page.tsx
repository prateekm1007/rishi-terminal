// N1 (round 3): the stocks page (renamed from /screener, SR 2026-10-06)
// is a SERVER component. It builds the slim index (free fields only —
// consensus number/category, topBull and topBear summaries, and the
// pe/roe/mktcap/de display-and-filter fields) and hands it to the client
// table via RSC props. The 944-record seed dataset and the scoring engine
// never enter the client bundle; the preset filters and stat pills run on
// the slim rows instead. The screening/query FUNCTION is unchanged — only
// the product surface name changed (founder directive 6, 2026-10-06).
import { slimIndexWithFundamentals } from '@/lib/scoring/slimIndex';
import { getFundamentalsOverlay } from '@/lib/screener/liveOverlay';
import { toScreenerRows, type ScreenerPickerRow } from '@/lib/transport/slimWire';
import { verdictsAllowed } from '@/lib/dataQuality';
import { applyStocksQuery, parseStocksParams, stocksHref, STOCKS_PAGE_SIZE } from '@/lib/screener/query';
import { ScreenerClient } from '@/components/screener/ScreenerClient';
// stocks-unified v2/v9 (founder order 2027-01-02): the Quick Snippet flow, the
// On-click preference, My Brief, the multi-metric sliders, saved screens, the
// compare tray, the CSV export and the ⌘K palette wrap the existing screener.
// v9's explicit 900-stock exclusion: NO scatter plot on this page.
import { StocksUnifiedGate, type SuStockRef } from '@/components/stocksUnified/StocksUnifiedGate';
import { ScreenerV9Bar } from '@/components/stocksUnified/ScreenerV9Bar';
import { identityFieldsFor } from '@/lib/registry/equityIdentityTable';
import { buildScreenerMedians } from '@/lib/stocksUnified/server';
import { NamespaceProvider } from '@/components/shared/NamespaceProvider';
import { screener } from '@/messages/en.json';
import { routeMetadata } from "@/lib/seo/routeMetadata";

// W1 (master brief PR-W1): the query pipeline lives in
// lib/screener/query (pure, client-safe) and runs HERE over the full
// slim universe BEFORE pagination — preset, text search, sector and
// sort all see every row; the slice is cut last. Re-exported so the
// W1 contract test imports the same symbol the page renders with.
export { applyStocksQuery } from '@/lib/screener/query';
export type { StocksQuery, StocksSortKey, StocksSortDir } from '@/lib/screener/query';

// F008 (consultant P2-2, 2026-12-22): server-side pagination. The page
// used to render the full universe rows (~1.9 MB HTML) into one document; it now
// renders exactly one page. Deterministic: the slim index order is the
// seed order (stable), the slice is pure — no Date.now/Math.random in
// the render path (rule 18). The constant itself lives in
// lib/screener/query (client-safe) so ScreenerClient slices its
// custom-query mode with the identical size; F008 imports PAGE_SIZE here.
export const PAGE_SIZE = STOCKS_PAGE_SIZE;

/** Slice `rows` to the 1-indexed `page` (clamped; invalid -> page 1).
 *  Pure and order-preserving — exported for the F008 contract test. */
export function paginateStocks<T>(rows: readonly T[], page: number): T[] {
  const total = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  let p = Number.isFinite(page) ? Math.floor(page) : 1;
  if (p < 1 || p > total) p = 1;
  const start = (p - 1) * PAGE_SIZE;
  return rows.slice(start, start + PAGE_SIZE);
}

/** F008 C1 fix (2026-12-23, run-1341 follow-up): the five stat-pill
 * counts are computed HERE, server-side, over the FULL universe — the
 * run-1341 defect had them computed in the client over the 50-row
 * slice, so the LARGE CAP pill ("top 100 by market cap") was
 * structurally capped at 50 and every pill shrank with the slice.
 * Pure, deterministic, zero client JS (rule 18; the E6-02 bundle
 * ratchet is untouched). Round-5 semantics preserved verbatim: the
 * pool is the verdict-ALLOWED rows only (live | delayed) — seed/
 * missing rows carry no verdict, so they count in none of the pills;
 * on the current placeholder dataset the counts are honestly 0. */
export interface StatPillCounts {
  highConviction: number;
  lowPE: number;
  largeCap: number;
  highROE: number;
  debtFree: number;
  /** Rows whose data quality allows a verdict — the only rows a pill counts. */
  eligible: number;
  /** Every row in the universe (eligible + seed/placeholder/missing). */
  total: number;
}

/**
 * Why the pills say zero — in words, next to the zeros (audit 2026-12-27).
 *
 * The pills count only `verdictsAllowed(dataQuality)` rows, which is correct:
 * a seed row must never be screened as if it were observed. But the page
 * renders the raw count, so a reader sees `LOW P/E 0` directly beneath rows
 * showing `P/E 32.0x` and concludes the screen is broken. The count was
 * honest; the explanation was missing.
 *
 * Returns null when there is nothing to explain (every row is eligible).
 */
export function pillExplanation(counts: StatPillCounts): string | null {
  const { eligible, total } = counts;
  if (total === 0) return null;
  if (eligible === 0) {
    return `0 of ${total.toLocaleString('en-IN')} rows can be screened — no live-fundamentals row yet (all ${total.toLocaleString('en-IN')} carry illustrative seed data, and a seed row never qualifies for a screen)`;
  }
  if (eligible < total) {
    const rest = total - eligible;
    return `${eligible.toLocaleString('en-IN')} of ${total.toLocaleString('en-IN')} rows are screenable — the other ${rest.toLocaleString('en-IN')} carry seed data or no live observation`;
  }
  return null;
}

export function statPillCounts(
  rows: readonly ScreenerPickerRow[],
): StatPillCounts {
  const okRows = rows.filter(s => verdictsAllowed(s.dataQuality));
  const largeCapCount = [...okRows]
    .sort((a, b) => b.mktcap - a.mktcap)
    .slice(0, 100)
    .filter(s => s.mktcap > 0).length;
  return {
    highConviction: okRows.filter(s => s.consensus !== null && s.consensus >= 75).length,
    lowPE: okRows.filter(s => s.pe !== null && s.pe < 20 && s.pe > 0).length,
    largeCap: largeCapCount,
    highROE: okRows.filter(s => s.roe !== null && s.roe > 25).length,
    debtFree: okRows.filter(s => s.de !== null && s.de < 0.3).length,
    eligible: okRows.length,
    total: rows.length,
  };
}

// X4 (Round 11): the stocks namespace arrives from the server (see the
// homepage's note) — the page carries only its own strings. The message
// namespace key stays `screener` (internal transport; renaming it would
// churn 8 locale files for zero user-visible value — the VALUES carry the
// product name now).

// Round-5 audit (finding 18): per-page title/description.
export const metadata = routeMetadata({
  path: "/stocks",
  title: "Stocks — India equities | Rishi Terminal",
  description: "Browse and screen India equities by consensus score, valuation, quality and leverage. Free tier shows the top-5 Rishi verdicts.",
});

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function StocksPage({ searchParams }: PageProps) {
  // R16 C5: the stocks surface renders/filters FLAT fields only (table
  // columns, stat pills, presets, search) — verdict summaries, tension and
  // fcf never ship to this page's flight payload. The custom-query results
  // from /api/screener/query arrive as on-demand JSON (a superset of this
  // shape) and remain assignable (API routes keep their paths — internal
  // transport, not the product surface).
  // AUDIT 2026-12-27 (C3): ONE fundamentals resolver for every surface.
  // The live overlay (lib/screener/liveOverlay — cron-refreshed, in-process
  // per the storage policy) carries live vendor fundamentals per symbol;
  // rows it covers are rebuilt through resolveStockMetrics + getStockScore
  // — the SAME resolver the stock detail page uses — so the table, the
  // stat pills and the verdict gate read identical numbers. Symbols the
  // overlay does not cover keep the cached seed row (honestly labelled).
  const overlay = await getFundamentalsOverlay();
  const all = toScreenerRows(slimIndexWithFundamentals(overlay));
  // F008 + W1: the FULL universe is queried first (preset/search/sector/
  // sort over every row), THEN sliced to the requested page — the slice
  // can no longer hide rows from the controls (the live TCS defect).
  // The stat-pill counts and the coverage count read the FULL universe
  // (computed here via statPillCounts; passed down as pillCounts +
  // universeCount) so the honest totals survive the pagination (C9).
  const params = await searchParams;
  const { query, page } = parseStocksParams(params);
  const filtered = applyStocksQuery(all, query);
  const rows = paginateStocks(filtered, page);
  const pills = statPillCounts(all);
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = page < 1 || page > totalPages ? 1 : page;
  const sectors = ["All", ...Array.from(new Set(all.map((s) => s.sector))).sort()];
  // Canonical identity for every row this page renders: the snippet API is
  // keyed by instrument_id, never by a bare ticker (C34). Rows the identity
  // table does not cover have no entry and navigate as plain links.
  const stockRefs: Record<string, SuStockRef> = {};
  const instrumentIds: Record<string, string> = {};
  for (const r of filtered) {
    const id = identityFieldsFor(r.symbol)?.instrumentId;
    if (id && !(r.symbol in instrumentIds)) {
      instrumentIds[r.symbol] = id;
      stockRefs[r.symbol] = { id, name: r.name, sector: r.sector };
    }
  }
  // v9 §3.4: the filtered median covers the WHOLE filtered set (one cache read), not the 50-row slice.
  const medians = await buildScreenerMedians(filtered);
  // The export runs this page's own pipeline with this page's own parameters.
  const exportHref = stocksHref(query).replace(/^\/stocks(?=\?|$)/, '/api/v1/stocks/screener/export.csv');
  return (
    <NamespaceProvider ns={{ screener }}>
      <StocksUnifiedGate stocks={stockRefs}>
      <ScreenerV9Bar query={query} exportHref={exportHref} />
      <ScreenerClient
        rows={rows}
        totalCount={filtered.length}
        universeCount={all.length}
        pillCounts={pills}
        pillNote={pillExplanation(pills)}
        sectors={sectors}
        query={{ ...query, page: current, totalPages }}
        filteredMedians={medians}
        instrumentIds={instrumentIds}
      />
      </StocksUnifiedGate>
    </NamespaceProvider>
  );
}
