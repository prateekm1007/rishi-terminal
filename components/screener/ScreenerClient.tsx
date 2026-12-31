'use client';

// N1 (round 3): the interactive half of /screener. Receives the
// server-generated slim index (free fields only) as RSC props — no
// STOCKS, no engine. Preset filters, stat pills, search and sorting all
// operate on the slim rows; per-Rishi verdicts stay behind the
// tier-gated /api/rishis/[symbol] route.
//
// W1 (master brief PR-W1): presets, search, sector and sort are URL
// state (server mode) — the page runs the whole-dataset query BEFORE
// pagination, so a preset or a symbol search can no longer be confined
// to the 50-row slice. This client owns only two local modes: the
// custom NL-query result set (server-evaluated rows, queried in-memory
// with the same lib/screener/query pipeline) and the intelligence
// drawer subject. Control changes in server mode are router.replace
// navigations (scroll preserved); in custom-query mode they are local.
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { readScreenerBack, saveScreenerBack } from '@/lib/screener/backContext';
import type { ScreenerPickerRow } from '@/lib/transport/slimWire';
import type { StatPillCounts } from '@/app/stocks/page';
import { StockTable, type StockTableQuery } from '@/components/screener/StockTable';
import { useLanguage } from '@/lib/language';
import { SCREENER_PRESETS } from '@/lib/screener/presets';
import {
  applyStocksQuery,
  stocksHref,
  STOCKS_PAGE_SIZE,
  type StocksQuery,
} from '@/lib/screener/query';
import SeedDataBanner from '@/components/shared/SeedDataBanner';
import Link from 'next/link';

// INT-D2: the intelligence drawer rides a dynamic ssr:false chunk (the
// C1 bundle pattern) — the drawer code adds ZERO first-load JS to
// /stocks (the 162.0 kB ratchet). Mounted ONCE below; the badge in the
// table only opens it for the clicked row's SERVER-rendered symbol.
const IntelligenceDrawer = dynamic(
  () => import('@/components/screener/IntelligenceDrawer').then(m => m.IntelligenceDrawer),
  { ssr: false },
);

// F008 (E6-02 bundle ratchet, run 51208862103): the custom-query bar is
// an on-demand mode — it rode the FIRST-LOAD bundle statically and CI's
// ratchet caught /stocks at 164.9 kB vs the 162.9 kB floor. Same C1
// pattern as IntelligenceDrawer above: ssr:false, zero first-load JS.
const ScreenerQueryBar = dynamic(
  () => import('@/components/screener/ScreenerQueryBar').then(m => m.ScreenerQueryBar),
  { ssr: false, loading: () => null },
);

export interface StocksPageQuery extends Required<StocksQuery> {
  page: number;
  totalPages: number;
}

interface Props {
  /** The server-rendered display slice (already queried + paginated). */
  rows: ScreenerPickerRow[];
  /** W1: rows matching the active server query (preset/search/sector). */
  totalCount: number;
  /** The honest full-universe count (F008 totalCoverage). */
  universeCount: number;
  /** F008 C1 fix: the five pill counts, computed server-side over the
   *  FULL universe (see statPillCounts in app/stocks/page.tsx) — the client
   *  never recounts them over the 50-row slice. */
  pillCounts: StatPillCounts;
  /** Why the pills read zero, in words (null when every row is eligible). */
  pillNote: string | null;
  /** Full-dataset sector vocabulary for the table's sector select. */
  sectors: string[];
  /** The validated server query (URL state) + pagination position. */
  query: StocksPageQuery;
}

export function ScreenerClient({ rows, totalCount, universeCount, pillCounts, pillNote, sectors, query }: Props) {
  const { t } = useLanguage();
  const router = useRouter();
  // X3-05: custom-expression results (server-evaluated). Null = the
  // expression mode is off; a custom query takes precedence over the
  // presets until cleared, because the user's explicit query is the
  // most recent intent. The API's rows are a superset of the picker
  // shape (extra fields are ignored at runtime).
  const [queryRows, setQueryRows] = useState<ScreenerPickerRow[] | null>(null);
  // Custom-query mode controls + page (local mirrors of the server query
  // shape, snapshotted when the mode engages).
  const [localQuery, setLocalQuery] = useState<StockTableQuery>({
    q: query.q, sector: query.sector, sort: query.sort, dir: query.dir,
  });
  const [queryPage, setQueryPage] = useState(1);
  // INT-D2: the ONE drawer subject — null = closed. Opening another row
  // re-keys the drawer (the last-opened subject wins, no state bleed);
  // closing nulls it and aborts the in-flight request (the drawer's
  // unmount cleanup).
  const [intelligenceSubject, setIntelligenceSubject] = useState<string | null>(null);

  const [pendingPreset, setPendingPreset] = useState<string | null | undefined>(undefined);

  // P0-4 (founder fix queue 2026-01-01): save the screener's last view
  // (URL search + scroll) when the user LEAVES for a detail page, and
  // restore the scroll best-effort when they come back to the same view
  // (the "← Back to Screener" link pushes the saved search). Fail-closed:
  // no/corrupt entry, or a different view -> nothing is restored.
  useEffect(() => {
    const saved = readScreenerBack();
    if (!saved) return;
    if (window.location.search !== saved.search) return;
    const frame = requestAnimationFrame(() => window.scrollTo(0, saved.scrollY));
    return () => cancelAnimationFrame(frame);
  }, []);
  useEffect(() => {
    return () => {
      saveScreenerBack(window.location.search, window.scrollY);
    };
  }, []);
  const activePreset = queryRows ? null : (pendingPreset !== undefined ? pendingPreset : query.preset);
  const activePresetData = SCREENER_PRESETS.find(p => p.id === activePreset);
  useEffect(() => {
    if (pendingPreset !== undefined && pendingPreset === query.preset) {
      setPendingPreset(undefined);
    }
  }, [pendingPreset, query.preset]);

  // Custom-query mode runs the SAME whole-dataset pipeline in memory
  // over the expression result set (W1: one query semantics everywhere).
  const queryFiltered = useMemo(
    () => (queryRows ? applyStocksQuery(queryRows, localQuery) : null),
    [queryRows, localQuery],
  );
  const queryTotalPages = queryFiltered
    ? Math.max(1, Math.ceil(queryFiltered.length / STOCKS_PAGE_SIZE))
    : 1;
  const safeQueryPage = Math.min(queryPage, queryTotalPages);
  const displayRows = queryFiltered
    ? queryFiltered.slice((safeQueryPage - 1) * STOCKS_PAGE_SIZE, safeQueryPage * STOCKS_PAGE_SIZE)
    : rows;
  const filteredCount = queryFiltered ? queryFiltered.length : totalCount;
  const tableQuery: StockTableQuery = queryRows
    ? localQuery
    : { q: query.q, sector: query.sector, sort: query.sort, dir: query.dir };

  const navigate = useCallback((next: StocksQuery, page = 1) => {
    router.replace(stocksHref(next, page), { scroll: false });
  }, [router]);

  /** Table controls: local in custom-query mode; URL state (server
   *  re-renders the queried slice) otherwise. Filter changes reset to
   *  page 1 — a deep page of a shrinking result set is an empty table. */
  const handleTableQueryChange = useCallback((patch: Partial<StockTableQuery>) => {
    if (queryRows) {
      setLocalQuery(prev => ({ ...prev, ...patch }));
      setQueryPage(1);
      return;
    }
    navigate({ ...query, ...patch }, 1);
  }, [queryRows, navigate, query]);

  const handlePresetClick = useCallback((presetId: string) => {
    setQueryRows(null);
    const next = query.preset === presetId ? null : presetId;
    setPendingPreset(next);
    navigate({ ...query, preset: next, q: query.q, sector: query.sector, sort: query.sort, dir: query.dir }, 1);
  }, [navigate, query]);

  const handleQueryResult = useCallback((resultRows: ScreenerPickerRow[] | null) => {
    setQueryRows(resultRows);
    if (resultRows) {
      // Custom query is the most recent intent: clear the preset from
      // the URL (row set is local now) and snapshot the visible controls.
      setLocalQuery({ q: query.q, sector: query.sector, sort: query.sort, dir: query.dir });
      setQueryPage(1);
      navigate({ ...query, preset: null }, query.page);
    }
  }, [navigate, query]);

  // F008 C1 fix (run-1341 follow-up): the pill COUNTS arrive from the
  // server (computed over the FULL universe — see statPillCounts in
  // app/stocks/page.tsx); this client block only attaches the labels,
  // colors and tooltip titles. The old code recounted here over `rows`
  // — the 50-row page slice — so the comments' "FULL universe" claim
  // was false twice over (rule 1/2): the LARGE CAP pill ("top 100 by
  // market cap") was structurally capped at 50, and every pill shrank
  // with the slice. Round-5 semantics (>= 75 = High Conviction /
  // Legendary; LARGE CAP = actual top-100-by-mktcap; verdict-ALLOWED
  // pool only — seed/missing rows count in none of the pills) are
  // unchanged, just computed at the honest scope.
  const STAT_PILLS = [
    { label: t('screener.highConviction'),  count: pillCounts.highConviction, color: 'var(--accent)', bg: 'var(--accent-bg)',  border: 'var(--accent)',  title: 'Consensus >= 75 (High Conviction / Legendary bands)' },
    { label: t('screener.lowPE'), count: pillCounts.lowPE,  color: 'var(--warn-fg)',  bg: 'var(--bg-elevated)', border: 'var(--warn-border)', title: 'P/E below 20 with positive earnings' },
    { label: t('screener.largeCap'),   count: pillCounts.largeCap,     color: 'var(--info-cyan)',             bg: 'var(--bg-elevated)', border: 'var(--border-subtle)', title: 'Top 100 by market cap (AMFI definition)' },
    { label: t('screener.highROE'),    count: pillCounts.highROE,      color: 'var(--accent)', bg: 'var(--accent-bg)',  border: 'var(--accent)', title: 'ROE above 25%' },
    { label: t('screener.debtFree'),   count: pillCounts.debtFree,     color: 'var(--neg-fg)',             bg: 'var(--neg-bg)', border: 'var(--neg-fg)', title: 'Debt-to-equity below 0.3' },
  ];

  const pageLinkStyle = (active: boolean): CSSProperties => ({
    padding: '6px 12px', borderRadius: 8, textDecoration: 'none', cursor: 'pointer',
    fontSize: 12, fontWeight: 700, fontFamily: 'monospace',
    background: active ? 'var(--accent-bg)' : 'var(--bg-elevated)',
    border: active ? '1px solid var(--accent)' : '1px solid var(--border-subtle)',
    color: active ? 'var(--accent)' : 'var(--text-muted)',
  });

  return (
    <main className="page-bg">

      <div style={{ background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border-primary)', padding: '40px 24px' }}>
        <div style={{ maxWidth: 1400, margin: '0 auto' }}>

          <p className="page-breadcrumb">
            <Link href="/" style={{ color: 'var(--accent)', textDecoration: 'underline' }}>RISHI</Link>
            <span style={{ margin: '0 8px' }}>&rsaquo;</span>
            {/* BCRUMB (founder direction 3, 2026-10-10): the canonical
                route's breadcrumb names the canonical page — /screener
                308-redirects here; the stale SCREENER label belonged to
                the pre-canonical era. Route-crawl pinned by
                test/smoke/breadcrumb.spec.ts. */}
            <span>STOCKS</span>
          </p>

          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 24, marginBottom: 32 }}>
            <div>
              <h1 className="page-title" style={{ fontSize: 42, marginBottom: 8 }}>
                {t('screener.title')}
              </h1>
              <p className="page-subtitle" style={{ maxWidth: 520 }}>
                {activePresetData ? (
                  <><strong style={{ color: 'var(--accent)' }}>{activePresetData.emoji} {activePresetData.name}:</strong> {activePresetData.description}</>
                ) : (
                  `Filter ${universeCount} Indian stocks by Rishi wisdom — Buffett Mode, Damani Mode, Graham Mode, Deterioration Mode & more`
                )}
              </p>
            </div>

            <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-primary)', borderRadius: 12, padding: '16px 24px', minWidth: 160, textAlign: 'center' }}>
              <div style={{ fontSize: 10, fontFamily: 'monospace', color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 8 }}>
                {activePreset || queryRows ? 'FILTERED' : 'TOTAL COVERAGE'}
              </div>
              {/* F008 C1 fix: TOTAL COVERAGE shows the FULL universe count
                  (server-provided universeCount) — never the 50-row slice
                  length; FILTERED stays the interactive count. */}
              <div style={{ fontSize: 48, fontFamily: 'monospace', fontWeight: 700, color: 'var(--accent-gold)', lineHeight: 1 }}>
                {activePreset || queryRows ? filteredCount : universeCount}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 6 }}>
                {activePreset ? 'stocks matching' : 'NSE / BSE stocks'}
              </div>
            </div>
          </div>

          <div style={{ marginBottom: 28 }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.12em', marginBottom: 10 }}>
              RISHI SCREENING MODES
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                onClick={() => { setQueryRows(null); setPendingPreset(null); navigate({ ...query, preset: null }, 1); }}
                style={{
                  padding: '9px 16px', borderRadius: 10, border: 'none', cursor: 'pointer',
                  background: !activePreset ? 'var(--accent-bg)' : 'var(--bg-elevated)',
                  outline: !activePreset ? '1px solid rgba(212,175,55,0.4)' : '1px solid rgba(51,65,85,0.4)',
                  color: !activePreset ? 'var(--accent)' : 'var(--text-muted)',
                  fontSize: 12, fontWeight: 700, transition: 'all 0.15s',
                }}
              >
                All Stocks
              </button>
              {SCREENER_PRESETS.map(preset => (
                <button
                  key={preset.id}
                  onClick={() => handlePresetClick(preset.id)}
                  style={{
                    padding: '9px 16px', borderRadius: 10, border: 'none', cursor: 'pointer',
                    background: activePreset === preset.id ? 'var(--accent-bg)' : 'var(--bg-elevated)',
                    outline: activePreset === preset.id ? '1px solid rgba(212,175,55,0.4)' : '1px solid rgba(51,65,85,0.4)',
                    color: activePreset === preset.id ? 'var(--accent)' : 'var(--text-muted)',
                    fontSize: 12, fontWeight: 700, transition: 'all 0.15s',
                    display: 'flex', alignItems: 'center', gap: 5,
                  }}
                >
                  <span>{preset.emoji}</span>
                  <span>{preset.name}</span>
                </button>
              ))}
            </div>
          </div>

          <ScreenerQueryBar
            onQueryResult={(resultRows) => {
              handleQueryResult(resultRows);
            }}
          />

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 12 }}>
            {STAT_PILLS.map(stat => (
              <div key={stat.label} title={stat.title} style={{ background: stat.bg, border: '1px solid ' + stat.border, borderRadius: 10, padding: '12px 16px' }}>
                <div style={{ fontSize: 10, fontFamily: 'monospace', color: 'var(--text-muted)', marginBottom: 4, letterSpacing: 1 }}>
                  {stat.label.toUpperCase()}
                </div>
                {stat.count === 0 ? (
                  // AUDIT 2026-12-27 (item 5): a bare 0 hid why. Say what the
                  // denominator is and what is missing, in plain English.
                  <div style={{ fontFamily: 'monospace', color: stat.color }}>
                    <div style={{ fontSize: 22, fontWeight: 700 }}>0 of {universeCount}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4, lineHeight: 1.4 }}>
                      qualify — no live-fundamentals row yet
                    </div>
                  </div>
                ) : (
                  <>
                    <div style={{ fontSize: 28, fontFamily: 'monospace', fontWeight: 700, color: stat.color }}>
                      {stat.count}
                    </div>
                    {pillCounts.total > 0 && (
                      <div style={{ fontSize: 9, fontFamily: 'monospace', color: 'var(--text-muted)', marginTop: 2 }}>
                        of {pillCounts.eligible.toLocaleString('en-IN')} screenable
                      </div>
                    )}
                  </>
                )}
              </div>
            ))}
          </div>
          {pillNote && (
            <p
              data-screener-pill-note
              style={{ margin: '10px 2px 0', fontSize: 11, lineHeight: 1.5, color: 'var(--text-muted)' }}
            >
              {pillNote}
            </p>
          )}
        </div>
      </div>

      <div style={{ maxWidth: 1400, margin: '0 auto', padding: '32px 24px' }}>
        <SeedDataBanner suffix="fundamentals on this page are illustrative seed placeholders; a Verdict cell shows a number only where the row data-quality gate allows one" />
        <StockTable
          stocks={displayRows}
          sectors={sectors}
          query={tableQuery}
          onQueryChange={handleTableQueryChange}
          onOpenIntelligence={setIntelligenceSubject}
        />
        {/* W1 pagination: moved from the server page into this client so
            ONE nav serves both modes (server slice links preserve the
            whole query; custom-query mode pages locally). Still rendered
            in the first byte via SSR — the hydration-pins breadth guard
            (>= 18 page links for the 896-row universe) holds. */}
        <nav aria-label="Pagination" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'center', marginTop: 16 }}>
          {queryRows
            ? Array.from({ length: queryTotalPages }, (_, i) => i + 1).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setQueryPage(p)}
                  aria-current={p === safeQueryPage ? 'page' : undefined}
                  style={pageLinkStyle(p === safeQueryPage)}
                >
                  {p}
                </button>
              ))
            : Array.from({ length: query.totalPages }, (_, i) => i + 1).map((p) => (
                <a
                  key={p}
                  href={stocksHref(query, p)}
                  onClick={(e) => {
                    e.preventDefault();
                    router.push(stocksHref(query, p), { scroll: false });
                  }}
                  aria-current={p === query.page ? 'page' : undefined}
                  style={pageLinkStyle(p === query.page)}
                >
                  {p}
                </a>
              ))}
        </nav>
      </div>

      {intelligenceSubject && (
        <IntelligenceDrawer
          key={intelligenceSubject}
          subject={intelligenceSubject}
          onClose={() => setIntelligenceSubject(null)}
        />
      )}

    </main>
  );
}
