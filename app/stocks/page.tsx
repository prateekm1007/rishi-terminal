// N1 (round 3): the stocks page (renamed from /screener, SR 2026-10-06)
// is a SERVER component. It builds the slim index (free fields only —
// consensus number/category, topBull and topBear summaries, and the
// pe/roe/mktcap/de display-and-filter fields) and hands it to the client
// table via RSC props. The 944-record seed dataset and the scoring engine
// never enter the client bundle; the preset filters and stat pills run on
// the slim rows instead. The screening/query FUNCTION is unchanged — only
// the product surface name changed (founder directive 6, 2026-10-06).
import { getSlimIndex } from '@/lib/scoring/slimIndex';
import { toScreenerRows, type ScreenerPickerRow } from '@/lib/transport/slimWire';
import { ScreenerClient } from '@/components/screener/ScreenerClient';
import { NamespaceProvider } from '@/components/shared/NamespaceProvider';
import { screener } from '@/messages/en.json';
import { routeMetadata } from "@/lib/seo/routeMetadata";

// F008 (consultant P2-2, 2026-12-22): server-side pagination. The page
// used to render ALL 896 rows (~1.9 MB HTML) into one document; it now
// renders exactly one page. Deterministic: the slim index order is the
// seed order (stable), the slice is pure — no Date.now/Math.random in
// the render path (rule 18).
export const PAGE_SIZE = 50;

/** Slice `rows` to the 1-indexed `page` (clamped; invalid -> page 1).
 *  Pure and order-preserving — exported for the F008 contract test. */
export function paginateStocks<T>(rows: readonly T[], page: number): T[] {
  const total = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  let p = Number.isFinite(page) ? Math.floor(page) : 1;
  if (p < 1 || p > total) p = 1;
  const start = (p - 1) * PAGE_SIZE;
  return rows.slice(start, start + PAGE_SIZE);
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
  const all = toScreenerRows(getSlimIndex());
  // F008: render only the requested page server-side. The header subtitle
  // and coverage count still read the FULL universe (totalCount = the
  // whole slim index, so the honest total survives pagination, C9 paired
  // guard); the stat pills count the rendered slice (they live on rows).
  // The full universe stays reachable via the pagination nav below.
  const params = await searchParams;
  const rawPage = Array.isArray(params?.page) ? params?.page?.[0] : params?.page;
  const parsed = Number.parseInt(String(rawPage ?? "1"), 10);
  const rows = paginateStocks(all, Number.isNaN(parsed) ? 1 : parsed);
  const totalPages = Math.max(1, Math.ceil(all.length / PAGE_SIZE));
  const current = Number.isNaN(parsed) || parsed < 1 || parsed > totalPages ? 1 : parsed;
  return (
    <NamespaceProvider ns={{ screener }}>
      <ScreenerClient rows={rows} totalCount={all.length} />
      {/*
        F008: pagination nav rendered SERVER-side — plain <a> links, zero
        client JS (the first cut put it in the client component and CI's
        E6-02 bundle ratchet caught the +2 kB: /stocks 164.9 kB vs the
        162.9 kB ratchet; run 51208862103, step "Bundle budget").
      */}
      <nav aria-label="Pagination" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'center', marginTop: 16 }}>
        {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
          <a
            key={p}
            href={`/stocks?page=${p}`}
            aria-current={p === current ? 'page' : undefined}
            style={{
              padding: '6px 12px', borderRadius: 8, textDecoration: 'none',
              fontSize: 12, fontWeight: 700, fontFamily: 'monospace',
              background: p === current ? 'rgba(212,175,55,0.12)' : 'rgba(31,41,59,0.6)',
              outline: p === current ? '1px solid rgba(212,175,55,0.4)' : '1px solid rgba(51,65,85,0.4)',
              color: p === current ? '#D4AF37' : 'var(--text-muted)',
            }}
          >
            {p}
          </a>
        ))}
      </nav>
    </NamespaceProvider>
  );
}
