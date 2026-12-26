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
//
// PR-W5 (auditor round, 2026-12-26) — the SHARED QUOTE ⇄ CHART CONTRACT:
//   1. The chart no longer prints the SEED price while the series loads.
//      The audit's "hardcoded loading-flash prices" were exactly that
//      fallback: the seed price printed while the series loaded — 985 on
//      /stock/360ONE, 3,600 on /stock/TCS — numbers from data/stocks that
//      are not observations of anything. Unloaded is `—` (skeleton).
//   2. The chart header and the page header now read one contract
//      (lib/quoteChartContract). The chart prints the SERIES value with its
//      own as-of date; when the series and the header quote disagree on
//      date or price, a banner names both observations instead of leaving
//      the reader to find two prices on one screen.
//   3. Currency + precision come from the contract (₹ with 2 decimals on
//      INR equities) — the audit's "1,233.7 vs 1,187.70" also carried a
//      precision split.
'use client';

import React, { useState } from 'react';
import dynamic from 'next/dynamic';
import { useLanguage } from '../../lib/language';
import { Stock } from '../../lib/types';
import { usePriceHistory, type Timeframe } from '../../hooks/usePriceHistory';
import {
  chartQuoteCoherence,
  formatInstrumentPrice,
  formatIstClock,
  formatIstDate,
  formatSignedPercent,
  summariseSeries,
  type QuoteObservationLike,
} from '../../lib/quoteChartContract';

// The lightweight-charts adapter loads as an async chunk after hydration —
// never in the first-load script tags.
const LwcSeriesChart = dynamic(
  () => import('./LwcSeriesChart').then((m) => m.LwcSeriesChart),
  { ssr: false },
);

interface Props {
  stock: Stock;
  /** PR-W5: the SAME observation the page header renders (the SSR quote
   *  peek). Optional — absent means "no quote to compare", never a guess. */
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

  // PR-W5: the series is the ONLY price source in this card. No seed
  // fallback, no seed-price read anywhere — a fetch that has not landed
  // renders `—`, not a number the data never produced.
  const series = summariseSeries(points);
  const coherence = chartQuoteCoherence({ quote, series });
  const lastPrice = series ? formatInstrumentPrice(series.last, 'inr-equity') : null;
  const changeText = series ? formatSignedPercent(series.changePct) : null;
  const pos = (series?.changePct ?? 0) >= 0;
  const seriesDate = series ? formatIstDate(series.endedAtMs) : null;
  const seriesClock = tf === '1D' && series ? formatIstClock(series.endedAtMs) : null;

  return (
    <div className="card-sacred p-6">
      <div style={{ display:'flex', alignItems:'flex-start', justifyContent:'space-between', marginBottom:20, flexWrap:'wrap', gap:12 }}>
        <div>
          <div style={{ fontSize:10, color:'var(--text-muted)', letterSpacing:'0.1em', fontFamily:'Cinzel,serif', marginBottom:8 }}>{t("chart.priceChart")}</div>
          <div
            data-testid="chart-series-price"
            style={{ fontSize:36, fontWeight:700, fontFamily:'JetBrains Mono,monospace', color:'var(--text-primary)' }}
          >
            {loading && !series ? '\u2014' : (lastPrice?.text ?? '\u2014')}
          </div>
          <div style={{ fontSize:13, fontFamily:'monospace', marginTop:6, color: changeText === null ? 'var(--text-muted)' : pos ? 'var(--accent-green)' : 'var(--accent-red)' }}>
            {loading && !series ? t("chart.loading") : changeText === null ? '\u2014' : `${changeText} (${TF_LABEL[tf]})`}
          </div>
          {/* PR-W5: the chart says WHICH observation it is drawing. Without
              this line the card's number silently competed with the header. */}
          <div style={{ fontSize:10, color:'var(--text-muted)', fontFamily:'monospace', marginTop:4 }}>
            {series && seriesDate
              ? `SERIES CLOSE · ${seriesDate}${seriesClock ? ` ${seriesClock} IST` : ''}`
              : t("chart.noData")}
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

      {/* PR-W5 banner: divergent observations are STATED, never silently
          rendered side by side (C1). Only ever rendered for `divergent` —
          an aligned pair needs no disclaimer, and `unknown` (no quote)
          implies nothing about the header. */}
      {coherence.state === 'divergent' && coherence.message && (
        <div
          role="status"
          data-testid="chart-quote-divergence"
          style={{
            marginBottom: 12,
            padding: '8px 12px',
            borderRadius: 8,
            border: '1px solid rgba(212,175,55,0.35)',
            background: 'rgba(212,175,55,0.08)',
            color: 'var(--text-secondary)',
            fontSize: 11,
            fontFamily: 'monospace',
            lineHeight: 1.5,
          }}
        >
          {coherence.message}
        </div>
      )}

      <div style={{ height:240, background:'rgba(255,255,255,0.02)', borderRadius:8, border:'1px solid var(--border-subtle)', position:'relative', overflow:'hidden' }}>
        {loading && <div style={{ position:'absolute',inset:0,display:'flex',alignItems:'center',justifyContent:'center',color:'var(--text-muted)',fontSize:12,fontFamily:'monospace' }}>{t("chart.loading")}</div>}
        {!loading && error && <div style={{ position:'absolute',inset:0,display:'flex',alignItems:'center',justifyContent:'center',color:'var(--accent-red)',fontSize:11,fontFamily:'monospace' }}>{t("chart.loadFailed")}</div>}
        {!loading && !error && points.length>=2 && <LwcSeriesChart points={points} positive={pos} timeframe={tf} />}
        {!loading && !error && points.length<2 && <div style={{ position:'absolute',inset:0,display:'flex',alignItems:'center',justifyContent:'center',color:'var(--text-muted)',fontSize:11 }}>{t("chart.noData")}</div>}
      </div>

      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginTop:8, flexWrap:'wrap', gap:4 }}>
        <span style={{ fontSize:10, color:'var(--text-muted)', fontFamily:'monospace' }}>Source: {source??'\u2014'} · {points.length} pts · Hover to inspect</span>
        {/* PR-W5.3: the internal code "AO" is gone from user-facing copy. */}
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
