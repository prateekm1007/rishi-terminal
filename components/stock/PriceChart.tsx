// components/stock/PriceChart.tsx
// TOOLTIP_CHART_V2 → LWC-CHART (round 56): the series renderer is now
// tradingview/lightweight-charts (Apache-2.0) per the founder's batch-2
// adoption order (docs/evidence/round55/r55-batch2-adoption-record.md),
// dynamically imported so the library stays out of the first-load bundle
// (the bundle-ratchet baseline is untouched — C9 paired guard). The shell
// keeps every existing affordance: timeframes, fetched-series header,
// source line, honest loading/error/no-data states, "Not investment
// advice". NEW per the adoption condition: the TradingView attribution
// (NOTICE text + link) renders in the card footer on every render —
// wherever the chart renders — pinned by
// test/stockPriceChartAttribution.test.ts.
'use client';

import React, { useState } from 'react';
import dynamic from 'next/dynamic';
import { useLanguage } from '../../lib/language';
import { Stock } from '../../lib/types';
import { usePriceHistory, type Timeframe } from '../../hooks/usePriceHistory';
import {
  chartQuoteCoherence,
  formatIstDateTime,
  seriesSummary,
  type QuoteObservationLike,
} from '../../lib/priceChartContract';
import { sourceDisplayName } from '../../lib/pricePresentation';

// The lightweight-charts adapter loads as an async chunk after hydration —
// never in the first-load script tags.
const LwcSeriesChart = dynamic(
  () => import('./LwcSeriesChart').then((m) => m.LwcSeriesChart),
  { ssr: false },
);

interface Props {
  stock: Stock;
  /** PR-W5: the SAME observation the page header renders (the SSR quote
   *  peek). Optional — absent means "no quote to compare against", never a
   *  fabricated match. */
  quote?: QuoteObservationLike | null;
}
// ── TIMEFRAMES ──────────────────────────────────────────────
const TIMEFRAMES: Timeframe[] = ['1D','1W','1M','3M','6M','1Y','3Y','5Y','MAX'];
const TF_LABEL: Record<Timeframe,string> = {
  '1D':'1 Day','1W':'1 Week','1M':'1 Month','3M':'3 Months',
  '6M':'6 Months','1Y':'1 Year','3Y':'3 Years','5Y':'5 Years','MAX':'All Time',
};

export function PriceChart({ stock, quote = null }: Props) {
  const { t } = useLanguage();
  const [tf, setTf] = useState<Timeframe>('1M');
  const { points, loading, error, source } = usePriceHistory(stock?.symbol ?? '', tf);
  if (!stock) return null;

  // PR-W5: header price/%/as-of all come from the fetched series. The
  // seed stock.price is never a fallback (it flashed 985/3600 for
  // 360ONE/TCS while loading); no series -> null -> em dash.
  const summary = seriesSummary(points);
  const pos = summary.positive;
  // PR-W5: the header tile and this card read different sources (shared
  // quote cache vs vendor series). When they disagree — different IST
  // session, or a gap above the printed precision — the card says so
  // instead of leaving two prices on one screen (C1).
  const coherence = chartQuoteCoherence({ quote, series: summary });

  return (
    <div className="card-sacred p-6">
      <div style={{ display:'flex', alignItems:'flex-start', justifyContent:'space-between', marginBottom:20, flexWrap:'wrap', gap:12 }}>
        <div>
          <div style={{ fontSize:10, color:'var(--text-muted)', letterSpacing:'0.1em', fontFamily:'Cinzel,serif', marginBottom:8 }}>{t("chart.priceChart")}</div>
          <div style={{ fontSize:36, fontWeight:700, fontFamily:'JetBrains Mono,monospace', color:'var(--text-primary)' }}>
            {loading || summary.last == null ? '—' : '₹' + summary.last.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div style={{ fontSize:13, fontFamily:'monospace', marginTop:6, color: pos ? 'var(--accent-green)' : 'var(--accent-red)' }}>
            {loading ? 'Loading…' : summary.changePct == null ? '—' : `${pos?'▲':'▼'} ${Math.abs(summary.changePct).toFixed(2)}% (${TF_LABEL[tf]})`}
          </div>
        </div>
        <div style={{ display:'flex', gap:6, flexWrap:'wrap' }}>
          {TIMEFRAMES.map(t=>(
            <button key={t} onClick={()=>setTf(t)} style={{
              padding:'5px 10px', fontSize:10, fontFamily:'monospace', borderRadius:6,
              border: tf===t ? '1px solid var(--accent-gold)' : '1px solid var(--border-primary)',
              background: tf===t ? 'rgba(255,215,0,0.15)' : 'transparent',
              color: tf===t ? 'var(--accent-gold)' : 'var(--text-muted)',
              cursor:'pointer', transition:'all 0.15s',
            }}>{t}</button>
          ))}
        </div>
      </div>

      {coherence.state === 'divergent' && coherence.message && (
        <div
          role="status"
          data-testid="chart-quote-divergence"
          style={{
            marginBottom: 12, padding: '8px 12px', borderRadius: 8,
            border: '1px solid rgba(212,175,55,0.35)', background: 'rgba(212,175,55,0.08)',
            color: 'var(--text-secondary)', fontSize: 11, fontFamily: 'monospace', lineHeight: 1.5,
          }}
        >
          {coherence.message}
        </div>
      )}

      <div style={{ height:240, background:'rgba(255,255,255,0.02)', borderRadius:8, border:'1px solid var(--border-subtle)', position:'relative', overflow:'hidden' }}>
        {loading && <div style={{ position:'absolute',inset:0,display:'flex',alignItems:'center',justifyContent:'center',color:'var(--text-muted)',fontSize:12,fontFamily:'monospace' }}>Loading…</div>}
        {!loading && error && <div style={{ position:'absolute',inset:0,display:'flex',alignItems:'center',justifyContent:'center',color:'var(--accent-red)',fontSize:11,fontFamily:'monospace' }}>{t("chart.loadFailed")}</div>}
        {!loading && !error && points.length>=2 && <LwcSeriesChart points={points} positive={pos} />}
        {!loading && !error && points.length<2 && <div style={{ position:'absolute',inset:0,display:'flex',alignItems:'center',justifyContent:'center',color:'var(--text-muted)',fontSize:11 }}>{t("chart.noData")}</div>}
      </div>

      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginTop:8, flexWrap:'wrap', gap:4 }}>
        <span style={{ fontSize:10, color:'var(--text-muted)', fontFamily:'monospace' }}>{source ? sourceDisplayName(source) : '—'} · {points.length} pts · {summary.lastT != null ? `As of ${formatIstDateTime(summary.lastT)} · ` : ''}Hover to inspect</span>
        <span style={{ fontSize:10, color:'var(--text-muted)', fontFamily:'monospace' }}>Not investment advice</span>
      </div>
      <div style={{ marginTop:4 }}>
        <a
          href="https://www.tradingview.com/"
          target="_blank"
          rel="noopener noreferrer"
          style={{ fontSize:10, color:'var(--text-muted)', fontFamily:'monospace', textDecoration:'underline' }}
        >
          TradingView Lightweight Charts™ · Copyright (с) 2025 TradingView, Inc.
        </a>
      </div>
    </div>
  );
}
