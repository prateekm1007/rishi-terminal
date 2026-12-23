'use client';

// N1 (round 3): the interactive half of /screener. Receives the
// server-generated slim index (free fields only) as RSC props — no
// STOCKS, no engine. Preset filters, stat pills, search and sorting all
// operate on the slim rows; per-Rishi verdicts stay behind the
// tier-gated /api/rishis/[symbol] route.
import { useState, useMemo } from 'react';
import dynamic from 'next/dynamic';
import type { ScreenerPickerRow } from '@/lib/transport/slimWire';
import type { StatPillCounts } from '@/app/stocks/page';
import { StockTable } from '@/components/screener/StockTable';
import { useLanguage } from '@/lib/language';
import { SCREENER_PRESETS, applyFilters } from '@/lib/screener/presets';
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

interface Props {
  rows: ScreenerPickerRow[];
  /** F008: the honest universe count (the page renders one slice). */
  totalCount: number;
  /** F008 C1 fix: the five pill counts, computed server-side over the
   *  FULL universe (see app/stocks/page.tsx statPillCounts) — the client
   *  never recounts them over the 50-row slice. */
  pillCounts: StatPillCounts;
}

export function ScreenerClient({ rows, totalCount, pillCounts }: Props) {
  const { t, locale } = useLanguage();
  const [activePreset, setActivePreset] = useState<string | null>(null);
  // X3-05: custom-expression results (server-evaluated). Null = the
  // expression mode is off; a custom query takes precedence over the
  // presets until cleared, because the user's explicit query is the
  // most recent intent. The API's rows are a superset of the picker
  // shape (extra fields are ignored at runtime).
  const [queryRows, setQueryRows] = useState<ScreenerPickerRow[] | null>(null);
  // INT-D2: the ONE drawer subject — null = closed. Opening another row
  // re-keys the drawer (the last-opened subject wins, no state bleed);
  // closing nulls it and aborts the in-flight request (the drawer's
  // unmount cleanup).
  const [intelligenceSubject, setIntelligenceSubject] = useState<string | null>(null);

  const filteredStocks = useMemo(() => {
    if (queryRows) return queryRows;
    if (!activePreset) return rows;
    const preset = SCREENER_PRESETS.find(p => p.id === activePreset);
    if (!preset) return rows;
    return applyFilters(rows, preset.filters);
  }, [rows, activePreset, queryRows]);

  const activePresetData = SCREENER_PRESETS.find(p => p.id === activePreset);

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
    { label: t('screener.highConviction'),  count: pillCounts.highConviction, color: 'var(--accent-green)', bg: 'rgba(16,185,129,0.08)',  border: 'rgba(16,185,129,0.2)',  title: 'Consensus >= 75 (High Conviction / Legendary bands)' },
    { label: t('screener.lowPE'), count: pillCounts.lowPE,  color: 'var(--accent-gold)',  bg: 'rgba(245,158,11,0.08)', border: 'rgba(245,158,11,0.2)', title: 'P/E below 20 with positive earnings' },
    { label: t('screener.largeCap'),   count: pillCounts.largeCap,     color: '#c084fc',             bg: 'rgba(192,132,252,0.08)', border: 'rgba(192,132,252,0.2)', title: 'Top 100 by market cap (AMFI definition)' },
    { label: t('screener.highROE'),    count: pillCounts.highROE,      color: 'var(--accent-green)', bg: 'rgba(16,185,129,0.08)',  border: 'rgba(16,185,129,0.2)',  title: 'ROE above 25%' },
    { label: t('screener.debtFree'),   count: pillCounts.debtFree,     color: '#f472b6',             bg: 'rgba(244,114,182,0.08)', border: 'rgba(244,114,182,0.2)', title: 'Debt-to-equity below 0.3' },
  ];
  return (
    <main className="page-bg">

      <div style={{ background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border-primary)', padding: '40px 24px' }}>
        <div style={{ maxWidth: 1400, margin: '0 auto' }}>

          <p className="page-breadcrumb">
            <Link href="/" style={{ color: 'var(--accent-gold)', textDecoration: 'none' }}>RISHI</Link>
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
                  <><strong style={{ color: '#D4AF37' }}>{activePresetData.emoji} {activePresetData.name}:</strong> {activePresetData.description}</>
                ) : (
                  `Filter ${totalCount} Indian stocks by Rishi wisdom — Buffett Mode, Damani Mode, Graham Mode, Deterioration Mode & more`
                )}
              </p>
            </div>

            <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-primary)', borderRadius: 12, padding: '16px 24px', minWidth: 160, textAlign: 'center' }}>
              <div style={{ fontSize: 10, fontFamily: 'monospace', color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 8 }}>
                {activePreset || queryRows ? 'FILTERED' : 'TOTAL COVERAGE'}
              </div>
              {/* F008 C1 fix: TOTAL COVERAGE shows the FULL universe count
                  (server-provided totalCount) — never the 50-row slice
                  length; FILTERED stays the interactive count. */}
              <div style={{ fontSize: 48, fontFamily: 'monospace', fontWeight: 700, color: 'var(--accent-gold)', lineHeight: 1 }}>
                {activePreset || queryRows ? filteredStocks.length : totalCount}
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
                onClick={() => setActivePreset(null)}
                style={{
                  padding: '9px 16px', borderRadius: 10, border: 'none', cursor: 'pointer',
                  background: !activePreset ? 'rgba(212,175,55,0.12)' : 'rgba(31,41,59,0.6)',
                  outline: !activePreset ? '1px solid rgba(212,175,55,0.4)' : '1px solid rgba(51,65,85,0.4)',
                  color: !activePreset ? '#D4AF37' : 'var(--text-muted)',
                  fontSize: 12, fontWeight: 700, transition: 'all 0.15s',
                }}
              >
                All Stocks
              </button>
              {SCREENER_PRESETS.map(preset => (
                <button
                  key={preset.id}
                  onClick={() => setActivePreset(preset.id === activePreset ? null : preset.id)}
                  style={{
                    padding: '9px 16px', borderRadius: 10, border: 'none', cursor: 'pointer',
                    background: activePreset === preset.id ? 'rgba(212,175,55,0.12)' : 'rgba(31,41,59,0.6)',
                    outline: activePreset === preset.id ? '1px solid rgba(212,175,55,0.4)' : '1px solid rgba(51,65,85,0.4)',
                    color: activePreset === preset.id ? '#D4AF37' : 'var(--text-muted)',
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
              setQueryRows(resultRows);
              if (resultRows) setActivePreset(null);
            }}
          />

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 12 }}>
            {STAT_PILLS.map(stat => (
              <div key={stat.label} title={stat.title} style={{ background: stat.bg, border: '1px solid ' + stat.border, borderRadius: 10, padding: '12px 16px' }}>
                <div style={{ fontSize: 10, fontFamily: 'monospace', color: 'var(--text-muted)', marginBottom: 4, letterSpacing: 1 }}>
                  {stat.label.toUpperCase()}
                </div>
                <div style={{ fontSize: 28, fontFamily: 'monospace', fontWeight: 700, color: stat.color }}>
                  {stat.count}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div style={{ maxWidth: 1400, margin: '0 auto', padding: '32px 24px' }}>
        <SeedDataBanner suffix="all fundamentals on this page are illustrative placeholders" />
        <StockTable stocks={filteredStocks} onOpenIntelligence={setIntelligenceSubject} />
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
