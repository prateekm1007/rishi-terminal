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
import { ProvenanceChip } from '../shared/ProvenanceChip';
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

  const { price: livePriceData } = usePrice(asset.symbol);
  const displayPrice = livePriceData?.price && livePriceData.price > 0 ? livePriceData.price : asset.price;
  // U5 (founder round 6, Rule 3): a STATIC reference value never wears a
  // "24h" figure — the seed change24h is a reference number, not an
  // observed day. Live change only; when absent the UI says so.
  const displayChange = livePriceData?.changePercent24h != null ? livePriceData.changePercent24h : null;

  const liveAsset = {
    ...asset,
    price: displayPrice,
    change24h: displayChange,
  };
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

  // PR-K: a null 200D MA (no post-redenomination average) claims no
  // trend direction — never a fabricated above/below verdict.
  const aboveMa200 = asset.moving200d !== null ? liveAsset.price > asset.moving200d : null;
  const maLabel = asset.macd === 'BULLISH' ? 'UPTREND' : asset.macd === 'BEARISH' ? 'DOWNTREND' : 'NEUTRAL';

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
  const onchainEdge = [
    ...(onchain.dominance !== undefined ? [{
      metric: 'Market Dominance',
      stockVal: onchain.dominance, sectorAvg: 5, unit: '%', higherIsBetter: true,
      insight: onchain.dominance > 15
        ? `${onchain.dominance}% dominance — capital concentration, institutional-grade liquidity`
        : onchain.dominance > 2
        ? `${onchain.dominance}% dominance — established mid-cap with real market share`
        : `${onchain.dominance}% dominance — small-cap, higher beta and higher risk`,
    }] : []),
    ...(onchain.fundingRate !== undefined ? [{
      metric: 'Funding Rate (8h Perps)',
      stockVal: onchain.fundingRate, sectorAvg: 0.01, unit: '%', higherIsBetter: false,
      insight: onchain.fundingRate > 0.02
        ? 'Elevated funding — longs crowded, squeeze risk if momentum stalls'
        : onchain.fundingRate < 0
        ? 'Negative funding — shorts pay longs, contrarian bullish setup'
        : 'Neutral funding — leverage balanced, healthy derivatives market',
    }] : []),
    ...(onchain.openInterest !== undefined ? [{
      metric: 'Futures Open Interest',
      stockVal: onchain.openInterest, sectorAvg: 1, unit: '$B', higherIsBetter: true,
      insight: onchain.openInterest > 10
        ? `$${onchain.openInterest}B OI — deep derivatives market, watch for cascading liquidations`
        : `$${onchain.openInterest}B OI — moderate leverage in the system`,
    }] : []),
    ...(onchain.exchangeNetflow !== undefined ? [{
      metric: 'Exchange Netflow (7D)',
      stockVal: onchain.exchangeNetflow, sectorAvg: 0, unit: 'K', higherIsBetter: false,
      insight: onchain.exchangeNetflow < -10
        ? `${Math.abs(onchain.exchangeNetflow)}K coins LEFT exchanges — accumulation / self-custody, bullish`
        : onchain.exchangeNetflow > 10
        ? `${onchain.exchangeNetflow}K coins moved TO exchanges — potential sell pressure`
        : 'Balanced exchange flows — no strong accumulation or distribution signal',
    }] : []),
    ...(onchain.mvrv !== undefined ? [{
      metric: 'MVRV Ratio',
      stockVal: onchain.mvrv, sectorAvg: 1.8, unit: 'x', higherIsBetter: false,
      insight: onchain.mvrv > 3.5
        ? `MVRV ${onchain.mvrv} — historically overvalued zone, average holder in heavy profit`
        : onchain.mvrv < 1
        ? `MVRV ${onchain.mvrv} — below realized value, historically a generational accumulation zone`
        : `MVRV ${onchain.mvrv} — fair-value band, neither euphoria nor capitulation`,
    }] : []),
    ...(onchain.tvl !== undefined ? [{
      metric: 'DeFi TVL',
      stockVal: onchain.tvl, sectorAvg: 2, unit: '$B', higherIsBetter: true,
      insight: onchain.tvl > 10
        ? `$${onchain.tvl}B locked — major DeFi hub, strong protocol revenue base`
        : `$${onchain.tvl}B locked — growing on-chain economic activity`,
    }] : []),
    ...(onchain.activeAddresses !== undefined ? [{
      metric: 'Active Addresses (Daily)',
      stockVal: onchain.activeAddresses, sectorAvg: 100, unit: 'K', higherIsBetter: true,
      insight: onchain.activeAddresses > 500
        ? `${onchain.activeAddresses}K daily actives — strong organic network usage`
        : onchain.activeAddresses > 100
        ? `${onchain.activeAddresses}K daily actives — moderate network adoption`
        : `${onchain.activeAddresses}K daily actives — low usage, speculative valuation`,
    }] : []),
  ];

  const technicalEdge = [
    ...onchainEdge,
    { metric: 'RSI (14)', stockVal: asset.rsi, sectorAvg: 50, unit: '', higherIsBetter: true, insight: asset.rsi > 70 ? 'Overbought — consider waiting for pullback to accumulate' : asset.rsi < 30 ? 'Oversold — Satoshi Bodhi sees this as accumulation zone' : `RSI ${asset.rsi} — healthy momentum, trend continuation likely` },
    // PR-K: null 200D MA renders '—' with an honest note (the metric
    // table's stockVal consumers already render null as '—').
    { metric: 'Price vs 200D MA', stockVal: asset.moving200d === null ? null : Number(((asset.price - asset.moving200d) / asset.moving200d * 100).toFixed(1)), sectorAvg: 0, unit: '%', higherIsBetter: true, insight: asset.moving200d === null ? 'No post-redenomination 200-day average for this asset — unavailable, never estimated' : aboveMa200 ? `${asset.symbol} trades ${((asset.price - asset.moving200d) / asset.moving200d * 100).toFixed(1)}% above 200D MA — long-term bull structure intact` : 'Below 200D MA — bearish long-term structure, high risk' },
    { metric: 'Distance from ATH', stockVal: asset.fromAth, sectorAvg: -30, unit: '%', higherIsBetter: true, insight: asset.fromAth > -20 ? 'Near all-time high — strong momentum and institutional conviction' : asset.fromAth > -50 ? 'Mid-correction phase — accumulation opportunity for HODLers' : 'Deep correction — high risk but also highest reward entry zone' },
    { metric: '7D Change', stockVal: asset.change7d, sectorAvg: 0, unit: '%', higherIsBetter: true, insight: asset.change7d > 10 ? 'Strong weekly momentum — trend following active' : asset.change7d > 0 ? 'Mild weekly gains — consolidation with upward bias' : 'Weekly weakness — watch for support levels' },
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
            {technicalEdge.map((te, i) => {
              // PR-K: a null stockVal (unavailable metric) renders neutral —
              // never a NaN comparison or a fabricated reading.
              const good = te.stockVal === null ? null : te.higherIsBetter ? te.stockVal > te.sectorAvg : te.stockVal < te.sectorAvg;
              return (
                <div key={i} style={{ marginBottom: 10, padding: 12, background: 'rgba(17,24,39,0.8)', border: `1px solid ${good === null ? 'var(--border-subtle)' : good ? 'rgba(34,197,94,0.3)' : 'rgba(239,68,68,0.3)'}`, borderRadius: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: '#F8FAFC' }}>{te.metric}</span>
                    <span style={{ fontSize: 11, color: good === null ? 'var(--text-muted)' : good ? '#22C55E' : '#EF4444', fontWeight: 700 }}>{te.stockVal === null ? '—' : te.stockVal.toFixed(1)}{te.unit}</span>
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
                <span>RSI: {asset.rsi}</span>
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
                ${displayPrice.toLocaleString('en-US', { maximumFractionDigits: 2 })}
                <ProvenanceChip state={livePriceData?.price && livePriceData.price > 0 ? 'live' : 'reference'} title={livePriceData?.price && livePriceData.price > 0 ? 'Live price observation' : 'Static reference price — live price unavailable'} />
              </div>
              <div style={{ fontSize: 14, fontWeight: 700, fontFamily: 'monospace', marginTop: 6, color: displayChange === null ? 'var(--text-muted)' : displayChange >= 0 ? '#22C55E' : '#EF4444' }}>
                {displayChange === null ? '— 24h change not observed' : `${displayChange >= 0 ? '+' : ''}${displayChange.toFixed(2)}% (24h)`}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4, display: 'flex', alignItems: 'baseline', justifyContent: 'flex-end', gap: 6 }}>
                <span>7D: {asset.change7d >= 0 ? '+' : ''}{asset.change7d.toFixed(2)}%</span>
                <ProvenanceChip state="reference" title="Static reference 7-day change — not from live data" />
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
              {/* PR-K: the count is DERIVED from the served verdicts — a
                  dropped card (transient fetch, insufficient data) shows
                  the honest served count, never a hardcoded "3". */}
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

            {/* Key Metrics */}
            <div className="card-sacred" style={{ padding: 24 }}>
              <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 16 }}>KEY METRICS</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 14 }}>
                {[
                  { label: 'Market Cap', value: formatUsdCompact(asset.marketCap), color: 'var(--text-primary)' },
                  { label: '24h Volume', value: formatUsdCompact(asset.volume24h), color: '#60a5fa' },
                  { label: '200D MA', value: asset.moving200d === null ? '—' : `$${asset.moving200d.toLocaleString('en-US', { maximumFractionDigits: 0 })}`, color: aboveMa200 === null ? 'var(--text-muted)' : aboveMa200 ? '#22C55E' : '#EF4444' },
                  { label: 'From ATH', value: `${asset.fromAth.toFixed(1)}%`, color: asset.fromAth > -20 ? '#22C55E' : '#EF4444' },
                  { label: 'RSI (14)', value: asset.rsi.toString(), color: asset.rsi > 70 ? '#EF4444' : asset.rsi < 30 ? '#22C55E' : '#D4AF37' },
                  { label: 'MACD', value: asset.macd, color: asset.macd === 'BULLISH' ? '#22C55E' : asset.macd === 'BEARISH' ? '#EF4444' : '#D4AF37' },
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
                <span>LIVE PRICE CHART</span>
                <ProvenanceChip state="live" title="Chart from live price observations" />
              </div>
              {/* Universal asset header (Commit 4: adapters wired; the
                  AI-context disclosure shows the exact prompt block the
                  evidence pipeline assembles for this asset). */}
              <AssetTerminal asset={chartAsset} />
              <AssetPriceChart asset={chartAsset} />
            </div>

            {/* Technical Signals — static reference analytics (P1) */}
            <div className="card-sacred" style={{ padding: 24 }}>
              <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 16, display: 'flex', alignItems: 'center' }}>
                <span>TECHNICAL SIGNALS</span>
                <ProvenanceChip state="reference" title="RSI / moving averages / ATH distance are static reference analytics — not computed from live data" />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
                {[
                  { label: 'RSI (14)', value: asset.rsi.toString(), signal: asset.rsi > 70 ? 'OVERBOUGHT' : asset.rsi < 30 ? 'OVERSOLD' : 'NEUTRAL' },
                  { label: 'MACD', value: asset.macd, signal: maLabel },
                  { label: '200D MA', value: aboveMa200 ? 'ABOVE' : 'BELOW', signal: aboveMa200 ? 'UPTREND' : 'DOWNTREND' },
                  { label: '24h Momentum', value: `${asset.change24h >= 0 ? '+' : ''}${asset.change24h.toFixed(2)}%`, signal: asset.change24h > 2 ? 'POSITIVE' : asset.change24h < -2 ? 'NEGATIVE' : 'NEUTRAL' },
                  { label: '7D Momentum', value: `${asset.change7d >= 0 ? '+' : ''}${asset.change7d.toFixed(2)}%`, signal: asset.change7d > 5 ? 'POSITIVE' : asset.change7d < -5 ? 'NEGATIVE' : 'NEUTRAL' },
                  { label: 'ATH Distance', value: `${asset.fromAth.toFixed(1)}%`, signal: asset.fromAth > -20 ? 'STRONG' : asset.fromAth > -50 ? 'NEUTRAL' : 'WEAK' },
                ].map(ind => (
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
              {technicalEdge.map((te, i) => {
                // PR-K: null stockVal → neutral, never NaN comparisons.
                const good = te.stockVal === null ? null : te.higherIsBetter ? te.stockVal > te.sectorAvg : te.stockVal < te.sectorAvg;
                return (
                  <div key={i} style={{ marginBottom: 16, padding: 14, background: 'var(--bg-secondary)', borderRadius: 8, border: `1px solid ${good === null ? 'var(--border-subtle)' : good ? 'rgba(34,197,94,0.3)' : 'rgba(239,68,68,0.3)'}` }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                      <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)' }}>{te.metric}</span>
                      <span style={{ fontSize: 12, fontWeight: 700, color: good === null ? 'var(--text-muted)' : good ? '#22C55E' : '#EF4444' }}>{te.stockVal === null ? '—' : te.stockVal.toFixed(1)}{te.unit}</span>
                    </div>
                    <div style={{ height: 6, background: 'rgba(51,65,85,0.5)', borderRadius: 3, marginBottom: 8, overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: Math.min(100, Math.max(0, Math.abs(te.stockVal))) + '%', background: good ? '#22C55E' : '#EF4444', borderRadius: 3 }} />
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
              {technicalEdge.map((te, i) => {
                // PR-K: null stockVal → neutral chip, never NaN comparisons.
                const good = te.stockVal === null ? null : te.higherIsBetter ? te.stockVal > te.sectorAvg : te.stockVal < te.sectorAvg;
                return (
                  <div key={i} style={{ marginBottom: 14, padding: 16, background: 'rgba(17,24,39,0.8)', border: `1px solid ${good === null ? 'var(--border-subtle)' : good ? 'rgba(34,197,94,0.4)' : 'rgba(239,68,68,0.4)'}`, borderRadius: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                      <span style={{ fontSize: 13, fontWeight: 700, color: '#F1F5F9' }}>{te.metric}</span>
                      <div style={{ padding: '4px 12px', background: good === null ? 'rgba(148,163,184,0.12)' : good ? 'rgba(34,197,94,0.15)' : 'rgba(239,68,68,0.15)', color: good === null ? '#94A3B8' : good ? '#22C55E' : '#EF4444', borderRadius: 6, fontSize: 11, fontWeight: 700 }}>
                        {good === null ? 'UNAVAILABLE' : good ? 'POSITIVE' : 'NEGATIVE'}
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
