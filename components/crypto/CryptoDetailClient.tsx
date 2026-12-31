'use client';

import { useState, useEffect } from 'react';
import { useLanguage } from '../../lib/language';
import Link from 'next/link';
import type { CryptoAsset } from '../../data/crypto';
import { formatUsdCompact } from '../../lib/format';
import { usePrice } from '../../hooks/useLivePrices';
import { CRYPTO_ONCHAIN } from '../../data/crypto';
import type { UniversalAsset } from '../../lib/types/asset';
import { AssetPriceChart } from '../terminal/AssetPriceChart';
import { AssetTerminal } from '../terminal/AssetTerminal';
import { adaptCrypto } from '../../lib/adapters/cryptoAdapter';
import { CRYPTO_GURUS } from '../../lib/gurus/crypto';
import { ProvenanceChip, chipStateForPresentation } from '../shared/ProvenanceChip';
import { presentationState, priceChartHeading } from '../../lib/pricePresentation';
import { analyticsChipState } from '../../lib/ingest/cryptoAnalyticsPresentation';
import GuruHeuristicNote from '../shared/GuruHeuristicNote';
import SimulatedPersonaChip from '../shared/SimulatedPersonaChip';
import type { GuruOutputType, } from '../../lib/gurus/gate';
import { guruCategory } from '../../lib/gurus/gate';

const TABS = [
  { id: 'overview',   label: 'Overview',       desc: 'Price & Market Data'          },
  { id: 'technical',  label: 'Technicals',     desc: 'RSI, MACD, Indicators'        },
  { id: 'wisdom',     label: 'Crypto Wisdom',  desc: 'Philosopher Scores & Insights'},
  { id: 'knowledge',  label: 'Knowledge Graph', desc: 'Bulls vs Bears & Edge'       },
];

// AUDIT 2026-12-27 (H4): client-side shape of one coin's live analytics
// (the server route owns the values; every field is nullable by contract).
interface CoinAnalytics {
  price: number | null;
  change24h: number | null;
  change7d: number | null;
  marketCap: number | null;
  volume24h: number | null;
  ath: number | null;
  fromAthPct: number | null;
  athDate: string | null;
  rsi14: number | null;
  macd: number | null;
  macdSignal: number | null;
  macdHistogram: number | null;
  sma50: number | null;
  sma200: number | null;
  bollingerUpper: number | null;
  bollingerMiddle: number | null;
  bollingerLower: number | null;
  quoteSource: string | null;
  quoteAsOf: string | null;
  historySource: string | null;
  historyAsOf: string | null;
}


function scoreColor(s: number) {
  return s >= 75 ? '#22C55E' : s >= 55 ? '#D4AF37' : s >= 35 ? '#f59e0b' : '#EF4444';
}
function scoreBg(s: number) {
  return s >= 75 ? 'rgba(34,197,94,0.1)' : s >= 55 ? 'rgba(212,175,55,0.1)' : 'rgba(239,68,68,0.1)';
}

// T11: null-safe variants — null score ("insufficient data") renders muted.
function scoreColorN(s: number | null) {
  return s === null ? 'var(--text-muted)' : scoreColor(s);
}
function scoreBgN(s: number | null) {
  return s === null ? 'var(--bg-secondary)' : scoreBg(s);
}
function scoreDisp(s: number | null) {
  return s === null ? '—' : String(s);
}
function signalColor(s: string) {
  if (s === 'FAVORABLE' || s === 'STRONGLY FAVORABLE' || s === 'BULLISH' || s === 'POSITIVE' || s === 'UPTREND') return '#22C55E';
  if (s === 'UNFAVORABLE' || s === 'BEARISH') return '#EF4444';
  return '#D4AF37';
}

export function CryptoDetailClient({ asset }: { asset: CryptoAsset }) {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState('overview');
  const [showGraph, setShowGraph] = useState(false);

  const { price: livePriceData, loading: liveLoading } = usePrice(asset.symbol);
  // AUDIT P0: the typed registry price is never rendered as a price.
  // Full-tab audit 2026-12-27: liveness derived from price-presence, so a
  // CACHED stored replay wore the LIVE chip + "LIVE PRICE CHART" heading.
  // The state now derives from the entry status via the ONE presentation
  // owner (mirrors ForexDetailClient); the static registry price no
  // longer feeds the chart asset either — unobserved is null.
  const priceSt = presentationState(livePriceData);
  const hasObservedPrice = priceSt === 'live' || priceSt === 'cached';
  const displayPrice = hasObservedPrice ? (livePriceData!.price as number) : null;
  // U5 (founder round 6, Rule 3): a STATIC reference value never wears a
  // "24h" figure — the seed change24h is a reference number, not an
  // observed day. Live change only; when absent the UI says so.
  const displayChange = livePriceData?.changePercent24h != null ? livePriceData.changePercent24h : null;

  // AUDIT 2026-12-27 (H4): the technicals/KEY METRICS panels previously
  // hardcoded every indicator UNAVAILABLE. The analytics wire now serves
  // per-coin RSI(14) / MACD(12,26,9) / SMA(50)/SMA(200) / Bollinger /
  // ATH-distance computed from REAL provider history (CoinGecko daily
  // closes) plus real market-cap/volume from CoinMarketCap. Every field
  // stays null when its provider did not disclose one — the panels then
  // render the honest '—' exactly as before, never a fabricated number.
  const [coinAnalytics, setCoinAnalytics] = useState<CoinAnalytics | null>(null);
  // Key-metrics badge (task crypto-metrics-chip): from the analytics payload's
  // own observation time — a payload's presence is not a live observation.
  // The clock is read when the payload arrives (effect), never during render;
  // before the browser fetch the payload is null and the chip is
  // deterministically `unavailable`.
  const [analyticsNow, setAnalyticsNow] = useState(0);
  const analyticsChip = analyticsChipState(coinAnalytics, analyticsNow);
  useEffect(() => {
    let cancelled = false;
    fetch('/api/crypto/analytics', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d && typeof d === 'object') {
          const coins = (d as { coins?: Record<string, CoinAnalytics> }).coins;
          const mine = coins?.[asset.symbol];
          if (mine) {
            setCoinAnalytics(mine);
            setAnalyticsNow(Date.now());
          }
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [asset.symbol]);
  const fmtNum = (v: number | null, dp = 2): string =>
    v === null ? '—' : v.toLocaleString('en-US', { maximumFractionDigits: dp });

  // R3 (round 2) + Commit M3 (free access): guru verdicts come from
  // /api/gurus (server-computed, the full verdict set for every caller).
  // This component renders only what it is served. FD-23 (11 Oct 2026):
  // on reference data the wire serves the heuristic-reference output —
  // score + P0-6 category + the founder's label; verdict content withheld.
  const [verdicts, setVerdicts] = useState<Array<{
    id: string; name: string; outputType: GuruOutputType;
    score: number | null; category: string | null; label: string;
    insight?: string;
    comps?: Array<{ label: string; v: number; wt: number; detail: string }>;
  }> | null>(null);
  // P0-5 (round 47): the record's dataQuality rides the wire — the hero
  // reads it so the no-verdict state names the gate reason (seed inputs).
  const [recordQuality, setRecordQuality] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/gurus?kind=crypto&symbol=${encodeURIComponent(asset.symbol)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled) return;
        if (Array.isArray(d?.gurus)) setVerdicts(d.gurus);
        if (typeof d?.dataQuality === 'string') setRecordQuality(d.dataQuality);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [asset.symbol]);

  const rishiScores = (verdicts ?? []).map(v => {
    const meta = CRYPTO_GURUS.find(g => g.id === v.id);
    return {
      name: v.name,
      initials: meta?.initials ?? v.name.slice(0, 2).toUpperCase(),
      framework: meta?.framework ?? '',
      focus: meta?.focus ?? '',
      bio: meta?.bio ?? '',
      result: { outputType: v.outputType, score: v.score, category: v.category, label: v.label, insight: v.insight ?? '', comps: v.comps ?? [] },
    };
  });
  // FD-23: the heuristic-reference state — at least one served card is a
  // heuristic (reference inputs); the label + provenance render on the
  // cards that show those scores.
  const anyHeuristic = rishiScores.some(r => r.result.outputType === 'heuristic-reference');
  const validScores = rishiScores.filter(r => r.result.score !== null); // T11: insufficient data excluded
  // Audit 2026-10-02 (P1): no valid scorer results -> NULL (Insufficient
  // Data), never 0 — "Crypto Consensus: 0/100" claimed a real zero score.
  const avgScore: number | null = validScores.length > 0
    ? Math.round(validScores.reduce((s, r) => s + (r.result.score as number), 0) / validScores.length)
    : null;

  // FD-23: the P0-6 category of the heuristic average (null with avg).
  const avgCategory = avgScore === null ? null : guruCategory(avgScore);
  // FD-23: on heuristic-reference output the verdict text is withheld —
  // the summary lines render the P0-6 category instead.
  const insightLine = (r: { result: { insight: string; category: string | null } }) =>
    r.result.insight || (r.result.category !== null ? `Heuristic category: ${r.result.category}` : '—');

  const bulls = rishiScores.filter(r => r.result.score !== null && r.result.score >= 65);
  const bears = rishiScores.filter(r => r.result.score !== null && r.result.score < 45);
  const neutrals = rishiScores.filter(r => r.result.score !== null && r.result.score >= 45 && r.result.score < 65);

  // Commit 4 (audit 2026-12): the UniversalAsset is built by the ONE
  // cryptoAdapter (lib/adapters) — live price/change observations override
  // the seed values on the adapter output, keeping the honest null state
  // (rule 16) instead of hand-rolling the shape inline.
  const chartAsset: UniversalAsset = {
    ...adaptCrypto(asset),
    price: displayPrice,
    change24h: displayChange,
  };

  const onchain = CRYPTO_ONCHAIN[asset.symbol] ?? {};
  // S0G audit: the ungrounded static on-chain metrics are null in the data
  // layer; a nulled field renders NO row (its insight was a claim the data
  // never supported). The remaining rows (dominance, any future sourced
  // feed) carry their own provenance at the render site.
  const onchainEdge = [
    ...(onchain.dominance !== undefined && onchain.dominance !== null ? [{
      metric: 'Market Dominance',
      stockVal: onchain.dominance, sectorAvg: 5, unit: '%', higherIsBetter: true,
      insight: onchain.dominance > 15
        ? `${onchain.dominance}% dominance — capital concentration, institutional-grade liquidity`
        : onchain.dominance > 2
        ? `${onchain.dominance}% dominance — established mid-cap with real market share`
        : `${onchain.dominance}% dominance — small-cap, higher beta and higher risk`,
    }] : []),
    ...(onchain.fundingRate !== undefined && onchain.fundingRate !== null ? [{
      metric: 'Funding Rate (8h Perps)',
      stockVal: onchain.fundingRate, sectorAvg: 0.01, unit: '%', higherIsBetter: false,
      insight: onchain.fundingRate > 0.02
        ? 'Elevated funding — longs crowded, squeeze risk if momentum stalls'
        : onchain.fundingRate < 0
        ? 'Negative funding — shorts pay longs, contrarian bullish setup'
        : 'Neutral funding — leverage balanced, healthy derivatives market',
    }] : []),
    ...(onchain.openInterest !== undefined && onchain.openInterest !== null ? [{
      metric: 'Futures Open Interest',
      stockVal: onchain.openInterest, sectorAvg: 1, unit: '$B', higherIsBetter: true,
      insight: onchain.openInterest > 10
        ? `$${onchain.openInterest}B OI — deep derivatives market, watch for cascading liquidations`
        : `$${onchain.openInterest}B OI — moderate leverage in the system`,
    }] : []),
    ...(onchain.exchangeNetflow !== undefined && onchain.exchangeNetflow !== null ? [{
      metric: 'Exchange Netflow (7D)',
      stockVal: onchain.exchangeNetflow, sectorAvg: 0, unit: 'K', higherIsBetter: false,
      insight: onchain.exchangeNetflow < -10
        ? `${Math.abs(onchain.exchangeNetflow)}K coins LEFT exchanges — accumulation / self-custody, bullish`
        : onchain.exchangeNetflow > 10
        ? `${onchain.exchangeNetflow}K coins moved TO exchanges — potential sell pressure`
        : 'Balanced exchange flows — no strong accumulation or distribution signal',
    }] : []),
    ...(onchain.mvrv !== undefined && onchain.mvrv !== null ? [{
      metric: 'MVRV Ratio',
      stockVal: onchain.mvrv, sectorAvg: 1.8, unit: 'x', higherIsBetter: false,
      insight: onchain.mvrv > 3.5
        ? `MVRV ${onchain.mvrv} — historically overvalued zone, average holder in heavy profit`
        : onchain.mvrv < 1
        ? `MVRV ${onchain.mvrv} — below realized value, historically a generational accumulation zone`
        : `MVRV ${onchain.mvrv} — fair-value band, neither euphoria nor capitulation`,
    }] : []),
    ...(onchain.tvl !== undefined && onchain.tvl !== null ? [{
      metric: 'DeFi TVL',
      stockVal: onchain.tvl, sectorAvg: 2, unit: '$B', higherIsBetter: true,
      insight: onchain.tvl > 10
        ? `$${onchain.tvl}B locked — major DeFi hub, strong protocol revenue base`
        : `$${onchain.tvl}B locked — growing on-chain economic activity`,
    }] : []),
    ...(onchain.activeAddresses !== undefined && onchain.activeAddresses !== null ? [{
      metric: 'Active Addresses (Daily)',
      stockVal: onchain.activeAddresses, sectorAvg: 100, unit: 'K', higherIsBetter: true,
      insight: onchain.activeAddresses > 500
        ? `${onchain.activeAddresses}K daily actives — strong organic network usage`
        : onchain.activeAddresses > 100
        ? `${onchain.activeAddresses}K daily actives — moderate network adoption`
        : `${onchain.activeAddresses}K daily actives — low usage, speculative valuation`,
    }] : []),
  ];

  // AUDIT P0: the typed RSI / 200D-MA / ATH / 7D entries are removed —
  // indicators are unavailable until computed from live observations.
  const technicalEdge = [
    ...onchainEdge,
  ];

  return (
    <div className="page-container">

      {/* Knowledge Graph Modal */}
      {showGraph && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', zIndex: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <div style={{ background: '#0A0F1C', border: '1px solid rgba(212,175,55,0.3)', borderRadius: 16, width: '100%', maxWidth: 900, maxHeight: '85vh', overflow: 'auto', padding: 32, position: 'relative' }}>
            <button onClick={() => setShowGraph(false)} style={{ position: 'absolute', top: 16, right: 16, background: 'rgba(239,68,68,0.1)', border: '1px solid #EF4444', color: '#EF4444', borderRadius: 6, padding: '6px 12px', cursor: 'pointer', fontSize: 12, fontWeight: 700 }}>{t("kg.close")}</button>
            <div style={{ fontSize: 14, fontWeight: 700, color: '#D4AF37', marginBottom: 24 }}>{asset.name} — {t("kg.knowledgeGraph")}</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 24 }}>
              <div style={{ background: 'rgba(34,197,94,0.05)', border: '1px solid rgba(34,197,94,0.3)', borderRadius: 12, padding: 16 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#22C55E', marginBottom: 12 }}>{t("kg.bullCase")} ({bulls.length})</div>
                {anyHeuristic && <div style={{ marginBottom: 10 }}><GuruHeuristicNote compact /></div>}
                {bulls.length === 0 && <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{t("kg.noBulls")}</div>}
                {bulls.map((r, i) => (
                  <div key={i} style={{ marginBottom: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                      <span style={{ fontSize: 12, fontWeight: 700, color: '#F8FAFC' }}>{r.name}</span>
                      <span style={{ color: '#22C55E', fontWeight: 700 }}>{scoreDisp(r.result.score)}</span>
                    </div>
                    <div style={{ fontSize: 10, color: '#94A3B8' }}>{insightLine(r)}</div>
                  </div>
                ))}
              </div>
              <div style={{ background: 'rgba(239,68,68,0.05)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 12, padding: 16 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#EF4444', marginBottom: 12 }}>{t("kg.bearCase")} ({bears.length})</div>
                {bears.length === 0 && <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{t("kg.noBears")}</div>}
                {bears.map((r, i) => (
                  <div key={i} style={{ marginBottom: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                      <span style={{ fontSize: 12, fontWeight: 700, color: '#F8FAFC' }}>{r.name}</span>
                      <span style={{ color: '#EF4444', fontWeight: 700 }}>{scoreDisp(r.result.score)}</span>
                    </div>
                    <div style={{ fontSize: 10, color: '#94A3B8' }}>{insightLine(r)}</div>
                  </div>
                ))}
              </div>
            </div>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#D4AF37', marginBottom: 12 }}>TECHNICAL EDGE</div>
            {technicalEdge.length === 0 && (
              <div style={{ fontSize: 11, color: '#94A3B8', marginBottom: 12 }}>Unavailable — no sourced on-chain or technical observations for this asset yet.</div>
            )}
            {technicalEdge.map((te, i) => {
              const good = te.stockVal !== null && (te.higherIsBetter ? te.stockVal > te.sectorAvg : te.stockVal < te.sectorAvg);
              return (
                <div key={i} style={{ marginBottom: 10, padding: 12, background: 'rgba(17,24,39,0.8)', border: `1px solid ${good ? 'rgba(34,197,94,0.3)' : 'rgba(239,68,68,0.3)'}`, borderRadius: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: '#F8FAFC' }}>{te.metric}</span>
                    <span style={{ fontSize: 11, color: good ? '#22C55E' : '#EF4444', fontWeight: 700 }}>{te.stockVal === null ? 'Unavailable' : te.stockVal.toFixed(1)}{te.unit}</span>
                  </div>
                  <div style={{ fontSize: 10, color: '#D4AF37' }}>{te.insight}</div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Knowledge Graph Button */}
      <button onClick={() => setShowGraph(true)} style={{ position: 'fixed', bottom: 32, right: 32, width: 64, height: 64, borderRadius: '50%', background: 'linear-gradient(135deg, #D4AF37, #A78BFA)', border: 'none', boxShadow: '0 8px 24px rgba(212,175,55,0.4)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', zIndex: 100, cursor: 'pointer' }}>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#000" strokeWidth="2">
          <circle cx="12" cy="12" r="3" /><circle cx="6" cy="6" r="2" /><circle cx="18" cy="6" r="2" />
          <circle cx="6" cy="18" r="2" /><circle cx="18" cy="18" r="2" />
          <line x1="9" y1="7" x2="9.5" y2="10" /><line x1="15" y1="7" x2="14.5" y2="10" />
          <line x1="9" y1="17" x2="9.5" y2="14" /><line x1="15" y1="17" x2="14.5" y2="14" />
        </svg>
        <span style={{ fontSize: 7, fontWeight: 700, color: '#000', marginTop: 2 }}>GRAPH</span>
      </button>

      {/* Header */}
      <div className="page-header">
        <div className="content-wrapper">
          <div style={{ fontSize: 11, fontFamily: 'monospace', color: 'var(--text-muted)', marginBottom: 12, letterSpacing: 2 }}>
            <Link href="/" style={{ color: 'var(--accent-gold)', textDecoration: 'none' }}>RISHI TERMINAL</Link>
            {' > '}
            <Link href="/crypto" style={{ color: 'var(--accent-gold)', textDecoration: 'none' }}>CRYPTO</Link>
            {' > ' + asset.symbol}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 24 }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 6 }}>
                <span style={{ fontSize: 40 }}>{asset.emoji}</span>
                <h1 className="philosophy-heading" style={{ fontSize: 28, color: 'var(--accent-gold)', letterSpacing: 2 }}>{asset.name}</h1>
                <span style={{ fontFamily: 'monospace', fontSize: 11, padding: '3px 8px', background: 'rgba(255,215,0,0.1)', border: '1px solid rgba(255,215,0,0.3)', borderRadius: 4, color: 'var(--accent-gold)' }}>{asset.symbol}</span>
              </div>
              <div style={{ display: 'flex', gap: 16, fontSize: 12, color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                <span>{asset.sector}</span>
                <span>|</span>
                <span>RSI: {coinAnalytics?.rsi14 == null ? '—' : coinAnalytics.rsi14.toFixed(1)}</span>
                <span>|</span>
                <span style={{ color: avgScore === null ? '#94A3B8' : scoreColor(avgScore), fontWeight: 600 }}>
                  Crypto Consensus:{' '}
                  {avgScore === null
                    ? (recordQuality === 'seed' || recordQuality === 'missing'
                        ? '— No Verdict (reference indicators)'
                        : '— Insufficient Data')
                    : avgScore + '/100' + (anyHeuristic ? ' — heuristic reference' : '')}
                </span>
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: 36, fontWeight: 700, fontFamily: 'monospace', color: 'var(--text-primary)', lineHeight: 1, display: 'flex', alignItems: 'baseline', justifyContent: 'flex-end', gap: 8 }}>
                {hasObservedPrice && displayPrice !== null ? `$${displayPrice.toLocaleString('en-US', { maximumFractionDigits: 2 })}` : '—'}
                <ProvenanceChip state={chipStateForPresentation(priceSt)} title={priceSt === 'live' ? 'Live price observation' : priceSt === 'cached' ? 'Cached observation — a replay, not a fresh quote' : 'Live price unavailable — static reference price withheld (AUDIT P0)'} />
              </div>
              <div style={{ fontSize: 14, fontWeight: 700, fontFamily: 'monospace', marginTop: 6, color: displayChange === null ? 'var(--text-muted)' : displayChange >= 0 ? '#22C55E' : '#EF4444' }}>
                {displayChange === null ? '— 24h change not observed' : `${displayChange >= 0 ? '+' : ''}${displayChange.toFixed(2)}% (24h)`}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4, display: 'flex', alignItems: 'baseline', justifyContent: 'flex-end', gap: 6 }}>
                <span>7D: {coinAnalytics?.change7d == null ? '—' : `${coinAnalytics.change7d >= 0 ? '+' : ''}${coinAnalytics.change7d.toFixed(2)}%`}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Tab Bar */}
      <div style={{ borderBottom: '1px solid var(--border-primary)', background: 'var(--bg-secondary)', position: 'sticky', top: 0, zIndex: 30 }}>
        <div className="content-wrapper">
          <div style={{ display: 'flex', gap: 0 }}>
            {TABS.map(tab => (
              <button key={tab.id} onClick={() => setActiveTab(tab.id)} style={{ padding: '16px 28px', fontSize: 12, fontFamily: 'monospace', fontWeight: activeTab === tab.id ? 700 : 400, background: 'transparent', border: 'none', borderBottom: activeTab === tab.id ? '2px solid var(--accent-gold)' : '2px solid transparent', color: activeTab === tab.id ? 'var(--accent-gold)' : 'var(--text-muted)', cursor: 'pointer', transition: 'all 0.2s', display: 'flex', flexDirection: 'column', gap: 2 }}>
                <span>{tab.label}</span>
                <span style={{ fontSize: 9, opacity: 0.6, fontWeight: 400 }}>{tab.desc}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="content-wrapper" style={{ padding: '28px 24px' }}>

        {/* OVERVIEW TAB */}
        {activeTab === 'overview' && (
          <div style={{ display: 'grid', gap: 20 }}>

            {/* Consensus Hero */}
            <div className="card-sacred" style={{ padding: 32, textAlign: 'center', position: 'relative', overflow: 'hidden' }}>
              <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 2, background: 'linear-gradient(90deg, transparent, var(--accent-gold), transparent)' }} />
              <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 3, marginBottom: 12 }}>{rishiScores.length} CRYPTO RISHI CONSENSUS · HEURISTIC REFERENCE</div>
              <div style={{ fontSize: 8, color: 'var(--text-muted)', letterSpacing: 1, marginBottom: 12, opacity: 0.8 }}>Deterministic heuristic reference scores — not the canonical Rishi consensus engine (lib/scoring). Rishi names mark simulated lenses on public frameworks — Michael Saylor is a real analyst and these scores are NOT his views; Satoshi Bodhi and Vitalik Veda are fictional archetypes.</div>
              {/* FD-23: the founder's label + provenance on the consensus
                  card whenever it shows heuristic-reference scores. */}
              {anyHeuristic && (
                <div style={{ marginBottom: 16, textAlign: 'center' }}>
                  <GuruHeuristicNote />
                </div>
              )}
              <div style={{ fontSize: 80, fontWeight: 900, fontFamily: 'monospace', color: avgScore === null ? 'var(--text-muted)' : scoreColor(avgScore), lineHeight: 1 }}>{avgScore === null ? '—' : avgScore}</div>
              <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 8 }}>
                {/* FD-23: the P0-6 category of the heuristic average. */}
                {avgScore === null ? 'Insufficient Data — fewer than the minimum valid scorers' : avgCategory}
              </div>
              <div style={{ display: 'flex', justifyContent: 'center', gap: 24, marginTop: 24 }}>
                {rishiScores.map(r => (
                  <div key={r.name} style={{ textAlign: 'center' }}>
                    <div style={{ width: 48, height: 48, borderRadius: '50%', background: scoreBgN(r.result.score), border: `2px solid ${scoreColorN(r.result.score)}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700, color: scoreColorN(r.result.score), margin: '0 auto 6px' }}>{r.initials}</div>
                    <div style={{ fontSize: 16, fontWeight: 700, color: scoreColorN(r.result.score) }}>{scoreDisp(r.result.score)}</div>
                    <div style={{ fontSize: 9, color: 'var(--text-muted)' }}>{r.name.split(' ')[0]}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Key Metrics — AUDIT 2026-12-27 (H4): live analytics where the
                provider disclosed them; '—' remains the honest absent state. */}
            <div className="card-sacred" style={{ padding: 24 }}>
              <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
                <span>KEY METRICS</span>
                <ProvenanceChip
                  state={analyticsChip}
                  title={coinAnalytics
                    ? `Analytics observed ${coinAnalytics.quoteAsOf ?? 'at an undisclosed time'} — ${coinAnalytics.quoteSource ?? 'market data'} (quote) + ${coinAnalytics.historySource ?? 'history'} (indicators); history close ${coinAnalytics.historyAsOf ?? 'time not disclosed'}`
                    : 'Analytics lane not configured — unavailable'}
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 14 }}>
                {[
                  { label: 'Market Cap', value: coinAnalytics?.marketCap != null ? formatUsdCompact(coinAnalytics.marketCap) : '—', color: 'var(--text-primary)' },
                  { label: '24h Volume', value: coinAnalytics?.volume24h != null ? formatUsdCompact(coinAnalytics.volume24h) : (typeof livePriceData?.volume24h === 'number' && livePriceData.volume24h > 0 ? formatUsdCompact(livePriceData.volume24h) : '—'), color: '#60a5fa' },
                  { label: '200D MA', value: fmtNum(coinAnalytics?.sma200 ?? null), color: coinAnalytics?.sma200 != null ? 'var(--text-primary)' : 'var(--text-muted)' },
                  { label: 'From ATH', value: coinAnalytics?.fromAthPct != null ? `${coinAnalytics.fromAthPct.toFixed(2)}%` : '—', color: coinAnalytics?.fromAthPct != null ? '#f59e0b' : 'var(--text-muted)' },
                  { label: 'RSI (14)', value: fmtNum(coinAnalytics?.rsi14 ?? null, 1), color: coinAnalytics?.rsi14 != null ? scoreColor(coinAnalytics.rsi14) : 'var(--text-muted)' },
                  { label: 'MACD', value: fmtNum(coinAnalytics?.macd ?? null, 2), color: coinAnalytics?.macd != null ? (coinAnalytics.macd >= 0 ? '#22C55E' : '#EF4444') : 'var(--text-muted)' },
                ].map(m => (
                  <div key={m.label} style={{ padding: 16, background: 'var(--bg-secondary)', borderRadius: 8, border: '1px solid var(--border-subtle)' }}>
                    <div style={{ fontSize: 9, color: 'var(--text-muted)', marginBottom: 6, letterSpacing: 1 }}>{m.label.toUpperCase()}</div>
                    <div style={{ fontSize: 18, fontWeight: 700, fontFamily: 'monospace', color: m.color }}>{m.value}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Rishi Insights */}
            <div className="card-sacred" style={{ padding: 24 }}>
              <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 16 }}>RISHI INSIGHTS</div>
              {anyHeuristic && (
                <div style={{ marginBottom: 14 }}>
                  <GuruHeuristicNote compact />
                </div>
              )}
              {rishiScores.map(r => (
                <div key={r.name} style={{ marginBottom: 16, padding: 16, background: 'var(--bg-secondary)', borderRadius: 8, borderLeft: `3px solid ${scoreColorN(r.result.score)}` }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                    <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center' }}>{r.name}<SimulatedPersonaChip /></span>
                    <span style={{ fontSize: 14, fontWeight: 700, color: scoreColorN(r.result.score) }}>{scoreDisp(r.result.score)}/100</span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.6, marginBottom: 8 }}>{insightLine(r)}</div>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>{r.framework}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TECHNICAL TAB */}
        {activeTab === 'technical' && (
          <div style={{ display: 'grid', gap: 20 }}>

            {/* Live Price Chart */}
            <div className="card-sacred" style={{ padding: 24 }}>
              <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 16, display: 'flex', alignItems: 'center' }}>
                <span>{priceChartHeading(priceSt, liveLoading)}</span>
                <ProvenanceChip state={chipStateForPresentation(priceSt)} title={priceSt === 'cached' ? 'Chart from the last observed (cached) price' : priceSt === 'live' ? 'Chart from live price observations' : 'No price observation — chart unavailable'} />
              </div>
              {/* Universal asset header (Commit 4: adapters wired; the
                  AI-context disclosure shows the exact prompt block the
                  evidence pipeline assembles for this asset). */}
              <AssetTerminal asset={chartAsset} />
              <AssetPriceChart asset={chartAsset} />
            </div>

            {/* Technical Signals — AUDIT 2026-12-27 (H4): computed from REAL
                CoinGecko daily closes when the analytics lane is configured;
                the honest '—'/UNAVAILABLE states remain when it is not. */}
            <div className="card-sacred" style={{ padding: 24 }}>
              <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 16, display: 'flex', alignItems: 'center' }}>
                <span>TECHNICAL SIGNALS</span>
                <ProvenanceChip
                  state={coinAnalytics?.historySource ? 'derived' : 'unavailable'}
                  title={coinAnalytics?.historySource
                    ? `Computed here from provider daily closes (${coinAnalytics.historySource}), last close ${coinAnalytics.historyAsOf ?? 'time not disclosed'} — derived, not a live quote`
                    : 'RSI / MACD / moving averages are not computed from live data — unavailable (AUDIT P0)'}
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
                {(() => {
                  const a = coinAnalytics;
                  const rsiSig = a?.rsi14 == null ? 'UNAVAILABLE'
                    : a.rsi14 >= 70 ? 'OVERBOUGHT' : a.rsi14 <= 30 ? 'OVERSOLD' : 'NEUTRAL';
                  const macdSig = a?.macd == null || a?.macdSignal == null ? 'UNAVAILABLE'
                    : a.macd > a.macdSignal ? 'BULLISH' : 'BEARISH';
                  const sma200Sig = a?.sma200 == null || a?.price == null ? 'UNAVAILABLE'
                    : a.price > a.sma200 ? 'UPTREND' : 'DOWNTREND';
                  const mom7Sig = a?.change7d == null ? 'UNAVAILABLE'
                    : a.change7d > 2 ? 'POSITIVE' : a.change7d < -2 ? 'NEGATIVE' : 'NEUTRAL';
                  const athSig = a?.fromAthPct == null ? 'UNAVAILABLE'
                    : a.fromAthPct > -10 ? 'NEAR ATH' : a.fromAthPct < -50 ? 'DEEP DRAWDOWN' : 'MID RANGE';
                  return [
                    { label: 'RSI (14)', value: fmtNum(a?.rsi14 ?? null, 1), signal: rsiSig },
                    { label: 'MACD (12,26,9)', value: a?.macd == null ? '—' : `${fmtNum(a.macd, 2)} · Signal ${fmtNum(a.macdSignal ?? null, 2)}`, signal: macdSig },
                    { label: '200D MA', value: fmtNum(a?.sma200 ?? null), signal: sma200Sig },
                    { label: '24h Momentum', value: displayChange === null ? '—' : `${displayChange >= 0 ? '+' : ''}${displayChange.toFixed(2)}%`, signal: displayChange === null ? 'UNAVAILABLE' : displayChange > 2 ? 'POSITIVE' : displayChange < -2 ? 'NEGATIVE' : 'NEUTRAL' },
                    { label: '7D Momentum', value: a?.change7d == null ? '—' : `${a.change7d >= 0 ? '+' : ''}${a.change7d.toFixed(2)}%`, signal: mom7Sig },
                    { label: 'ATH Distance', value: a?.fromAthPct == null ? '—' : `${a.fromAthPct.toFixed(2)}%`, signal: athSig },
                  ];
                })().map(ind => (
                  <div key={ind.label} style={{ padding: 14, background: 'var(--bg-secondary)', borderRadius: 8, border: '1px solid var(--border-subtle)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                      <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>{ind.label}</span>
                      <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 4, background: signalColor(ind.signal) + '20', color: signalColor(ind.signal) }}>{ind.signal}</span>
                    </div>
                    <div style={{ fontSize: 16, fontWeight: 700, fontFamily: 'monospace', color: 'var(--text-primary)' }}>{ind.value}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Technical Edge */}
            <div className="card-sacred" style={{ padding: 24 }}>
              <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 16 }}>TECHNICAL EDGE ANALYSIS</div>
              {technicalEdge.length === 0 && (
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Unavailable — no sourced on-chain or technical observations for this asset yet; nothing is estimated.</div>
              )}
              {technicalEdge.map((te, i) => {
                const good = te.stockVal !== null && (te.higherIsBetter ? te.stockVal > te.sectorAvg : te.stockVal < te.sectorAvg);
                return (
                  <div key={i} style={{ marginBottom: 16, padding: 14, background: 'var(--bg-secondary)', borderRadius: 8, border: `1px solid ${good ? 'rgba(34,197,94,0.3)' : 'rgba(239,68,68,0.3)'}` }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                      <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)' }}>{te.metric}</span>
                      <span style={{ fontSize: 12, fontWeight: 700, color: good ? '#22C55E' : '#EF4444' }}>{te.stockVal === null ? 'Unavailable' : te.stockVal.toFixed(1)}{te.unit}</span>
                    </div>
                    <div style={{ height: 6, background: 'rgba(51,65,85,0.5)', borderRadius: 3, marginBottom: 8, overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: (te.stockVal === null ? 0 : Math.min(100, Math.max(0, Math.abs(te.stockVal)))) + '%', background: good ? '#22C55E' : '#EF4444', borderRadius: 3 }} />
                    </div>
                    <div style={{ fontSize: 10, color: '#D4AF37' }}>{te.insight}</div>
                  </div>
                );
              })}
            </div>

          </div>
        )}

        {/* WISDOM TAB */}
        {activeTab === 'wisdom' && (
          <div style={{ display: 'grid', gap: 20 }}>
            {rishiScores.map(r => (
              <div key={r.name} className="card-sacred" style={{ padding: 24, position: 'relative', overflow: 'hidden' }}>
                <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 2, background: `linear-gradient(90deg, transparent, ${scoreColorN(r.result.score)}, transparent)` }} />
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                    <div style={{ width: 56, height: 56, borderRadius: '50%', background: scoreBgN(r.result.score), border: `2px solid ${scoreColorN(r.result.score)}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, fontWeight: 700, color: scoreColorN(r.result.score) }}>{r.initials}</div>
                    <div>
                      <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 4, display: 'flex', alignItems: 'center' }}>{r.name}<SimulatedPersonaChip /></div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{r.result.category ?? r.result.label} • {r.focus}</div>
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: 52, fontWeight: 900, fontFamily: 'monospace', color: scoreColorN(r.result.score), lineHeight: 1 }}>{scoreDisp(r.result.score)}</div>
                    {/* FD-23: the category under the score (P0-6). */}
                    <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 4 }}>{r.result.category ?? r.result.label}</div>
                  </div>
                </div>
                {/* FD-23: every guru card that shows a heuristic-reference
                    score carries the founder's label + provenance. */}
                {r.result.outputType === 'heuristic-reference' && (
                  <div style={{ marginBottom: 16 }}>
                    <GuruHeuristicNote />
                  </div>
                )}
                {r.result.insight && (
                  <div style={{ padding: 16, background: 'var(--bg-secondary)', borderRadius: 8, borderLeft: `3px solid ${scoreColorN(r.result.score)}`, marginBottom: 16 }}>
                    <div style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: 1, marginBottom: 8 }}>ANALYSIS</div>
                    <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.7, margin: 0 }}>{r.result.insight}</p>
                  </div>
                )}
                <div style={{ padding: 14, background: 'rgba(212,175,55,0.05)', borderRadius: 8, borderLeft: '3px solid rgba(212,175,55,0.4)', marginBottom: 16 }}>
                  <div style={{ fontSize: 10, color: '#D4AF37' }}>{r.framework}</div>
                  <div style={{ fontSize: 9, color: 'var(--text-muted)', marginTop: 6 }}>{r.bio}</div>
                </div>
                {r.result.comps.length > 0 && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
                  {r.result.comps.map(comp => (
                    <div key={comp.label} style={{ padding: 12, background: 'var(--bg-secondary)', borderRadius: 8, border: '1px solid var(--border-subtle)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                        <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>{comp.label}</span>
                        <span style={{ fontSize: 14, fontWeight: 700, color: scoreColor(comp.v) }}>{comp.v}</span>
                      </div>
                      <div style={{ height: 4, background: 'var(--bg-hover)', borderRadius: 2, overflow: 'hidden', marginBottom: 6 }}>
                        <div style={{ height: '100%', width: `${comp.v}%`, background: scoreColor(comp.v), borderRadius: 2 }} />
                      </div>
                      <div style={{ fontSize: 9, color: 'var(--text-muted)' }}>{comp.detail}</div>
                    </div>
                  ))}
                </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* KNOWLEDGE GRAPH TAB */}
        {activeTab === 'knowledge' && (
          <div style={{ display: 'grid', gap: 20 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
              <div className="card-sacred" style={{ padding: 24, borderTop: '2px solid #22C55E' }}>
                <div style={{ fontSize: 9, color: '#22C55E', letterSpacing: 2, marginBottom: 16 }}>{t("kg.bullCase")} ({bulls.length})</div>
                {anyHeuristic && <div style={{ marginBottom: 12 }}><GuruHeuristicNote compact /></div>}
                {bulls.length === 0 && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t("kg.noBullsPrice")}</div>}
                {bulls.map((r, i) => (
                  <div key={i} style={{ marginBottom: 14, padding: 14, background: 'rgba(34,197,94,0.05)', border: '1px solid rgba(34,197,94,0.2)', borderRadius: 10 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                      <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>{r.name}</span>
                      <span style={{ fontSize: 16, fontWeight: 700, color: '#22C55E' }}>{scoreDisp(r.result.score)}</span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.6, marginBottom: 8 }}>{insightLine(r)}</div>
                    <div style={{ fontSize: 10, color: 'var(--text-muted)', fontStyle: 'italic', borderLeft: '2px solid #22C55E', paddingLeft: 8 }}>{r.framework}</div>
                  </div>
                ))}
              </div>
              <div className="card-sacred" style={{ padding: 24, borderTop: '2px solid #EF4444' }}>
                <div style={{ fontSize: 9, color: '#EF4444', letterSpacing: 2, marginBottom: 16 }}>{t("kg.bearCase")} ({bears.length})</div>
                {bears.length === 0 && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t("kg.noBearsPrice")}</div>}
                {bears.map((r, i) => (
                  <div key={i} style={{ marginBottom: 14, padding: 14, background: 'rgba(239,68,68,0.05)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: 10 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                      <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>{r.name}</span>
                      <span style={{ fontSize: 16, fontWeight: 700, color: '#EF4444' }}>{scoreDisp(r.result.score)}</span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.6, marginBottom: 8 }}>{insightLine(r)}</div>
                    <div style={{ fontSize: 10, color: 'var(--text-muted)', fontStyle: 'italic', borderLeft: '2px solid #EF4444', paddingLeft: 8 }}>{r.framework}</div>
                  </div>
                ))}
              </div>
            </div>
            {neutrals.length > 0 && (
              <div className="card-sacred" style={{ padding: 24, borderTop: '2px solid #D4AF37' }}>
                <div style={{ fontSize: 9, color: '#D4AF37', letterSpacing: 2, marginBottom: 16 }}>NEUTRAL ({neutrals.length})</div>
                {neutrals.map((r, i) => (
                  <div key={i} style={{ marginBottom: 12, padding: 14, background: 'rgba(212,175,55,0.05)', border: '1px solid rgba(212,175,55,0.2)', borderRadius: 10 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                      <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>{r.name}</span>
                      <span style={{ fontSize: 16, fontWeight: 700, color: '#D4AF37' }}>{scoreDisp(r.result.score)}</span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{insightLine(r)}</div>
                  </div>
                ))}
              </div>
            )}
            <div className="card-sacred" style={{ padding: 24 }}>
              <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 16 }}>TECHNICAL EDGE</div>
              {technicalEdge.length === 0 && (
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Unavailable — no sourced on-chain or technical observations for this asset yet; nothing is estimated.</div>
              )}
              {technicalEdge.map((te, i) => {
                const good = te.stockVal !== null && (te.higherIsBetter ? te.stockVal > te.sectorAvg : te.stockVal < te.sectorAvg);
                return (
                  <div key={i} style={{ marginBottom: 14, padding: 16, background: 'rgba(17,24,39,0.8)', border: `1px solid ${good ? 'rgba(34,197,94,0.4)' : 'rgba(239,68,68,0.4)'}`, borderRadius: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                      <span style={{ fontSize: 13, fontWeight: 700, color: '#F1F5F9' }}>{te.metric}</span>
                      <div style={{ padding: '4px 12px', background: good ? 'rgba(34,197,94,0.15)' : 'rgba(239,68,68,0.15)', color: good ? '#22C55E' : '#EF4444', borderRadius: 6, fontSize: 11, fontWeight: 700 }}>
                        {good ? 'POSITIVE' : 'NEGATIVE'}
                      </div>
                    </div>
                    <div style={{ padding: 10, background: good ? 'rgba(34,197,94,0.08)' : 'rgba(239,68,68,0.08)', borderRadius: 6, fontSize: 11, color: '#E2E8F0', lineHeight: 1.5 }}>
                      {te.insight}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
