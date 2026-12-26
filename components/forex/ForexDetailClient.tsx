'use client';

import { useState } from 'react';
import { useLanguage } from '../../lib/language';
import Link from 'next/link';
import type { ForexPair } from '../../data/forex';
import { usePrice } from '../../hooks/useLivePrices';
import { AssetPriceChart } from '../terminal/AssetPriceChart';
import { AssetTerminal } from '../terminal/AssetTerminal';
import { adaptForex } from '../../lib/adapters/forexAdapter';
import { dataQualityFromAssetInputs, verdictsAllowed } from '../../lib/dataQuality';
import { presentationState, priceChartHeading } from '../../lib/pricePresentation';
import { ProvenanceChip, chipStateForPresentation } from '../shared/ProvenanceChip';

const TABS = [
  { id: 'overview',   label: 'Overview',       desc: 'Rates & Fundamentals'        },
  { id: 'technical',  label: 'Technicals',     desc: 'Indicators & Signals'        },
  { id: 'wisdom',     label: 'Macro Wisdom',   desc: 'Central Bank & Economic Analysis' },
  { id: 'knowledge',  label: 'Knowledge Graph', desc: 'Bulls vs Bears & Edge'      },
];

const MACRO_RISHIS = [
  {
    name: 'George Soros',
    initials: 'GS',
    lens: 'Reflexivity',
    philosophy: 'Markets are always biased in one direction or another. The key is to find the bias.',
    bio: 'Co-founder of Quantum Fund. Broke the Bank of England. Father of reflexivity theory.',
  },
  {
    name: 'Ray Dalio',
    initials: 'RD',
    lens: 'Debt Cycles',
    philosophy: 'Understand the machine — interest rates and debt cycles drive all major currency moves.',
    bio: 'Founder of Bridgewater. Creator of the economic machine framework. All-weather portfolio pioneer.',
  },
  {
    name: 'Stanley Druckenmiller',
    initials: 'SD',
    lens: 'Macro Momentum',
    philosophy: 'Earnings don\u2019t move the overall market; the Federal Reserve does.',
    bio: 'Managed the Quantum Fund alongside Soros (public record). Macro, currency and rate specialist.',
  },
];

/**
 * W6.2 (master brief PR-W6): the stance cards were titled with the currency
 * code — "GBP Central Bank", "USD Central Bank" — which names nothing real.
 * A central bank is a named institution; the code rides beside it.
 */
const CENTRAL_BANKS: Record<string, string> = {
  INR: 'Reserve Bank of India',
  USD: 'US Federal Reserve',
  EUR: 'European Central Bank',
  GBP: 'Bank of England',
  JPY: 'Bank of Japan',
  CHF: 'Swiss National Bank',
  AUD: 'Reserve Bank of Australia',
  CAD: 'Bank of Canada',
  CNY: 'People\u2019s Bank of China',
  HKD: 'Hong Kong Monetary Authority',
  SGD: 'Monetary Authority of Singapore',
  NZD: 'Reserve Bank of New Zealand',
  SEK: 'Sveriges Riksbank',
  NOK: 'Norges Bank',
  ZAR: 'South African Reserve Bank',
  BRL: 'Banco Central do Brasil',
  RUB: 'Bank of Russia',
  TRY: 'Central Bank of the Republic of T\u00fcrkiye',
};

function centralBankName(code: string): string {
  return CENTRAL_BANKS[code] ?? `${code} monetary authority`;
}

function trendColor(val: number | null) { return val === null ? 'var(--text-muted)' : val >= 0 ? '#22C55E' : '#EF4444'; }
function volColor(vol: number | null) { return vol === null ? 'var(--text-muted)' : vol < 5 ? '#22C55E' : vol < 7 ? '#D4AF37' : '#EF4444'; }
function scoreColor(s: number | null) { return s === null ? 'var(--text-muted)' : s >= 75 ? '#22C55E' : s >= 55 ? '#D4AF37' : '#EF4444'; }

// G6: the live overlay makes change24h nullable (unobserved = null). An
// unobserved trend is scored as not-bullish and labelled 'unobserved' —
// it is never read as a 0% move.
function scoreMacroRishi(pair: Omit<ForexPair, 'change24h'> & { change24h: number | null }, rishiName: string): { score: number | null; signal: string; reasoning: string; comps: Array<{ label: string; v: number; detail: string }> } {
  // S0G-2: unobserved spot/PPP/carry/volatility -> score null, never a
  // verdict computed from null-as-zero inputs.
  if (pair.spotRate === null || pair.pppValue === null || pair.pppValue === 0 || pair.interestDiff.diff === null || pair.volatility === null) {
    return { score: null, signal: 'UNAVAILABLE', reasoning: 'Insufficient Data — no live price observation.', comps: [] };
  }
  const pppDev = Math.abs((pair.spotRate - pair.pppValue) / pair.pppValue * 100);
  const carryScore = Math.min(100, Math.max(0, 50 + pair.interestDiff.diff * 10));
  const volScore = pair.volatility < 5 ? 80 : pair.volatility < 7 ? 60 : 40;
  const pppScore = pppDev < 5 ? 80 : pppDev < 10 ? 60 : 40;
  const trendScore = pair.change24h != null && pair.change24h > 0 ? 65 : 45;

  let totalScore = 0;
  let reasoning = '';

  if (rishiName === 'George Soros') {
    totalScore = Math.round(carryScore * 0.35 + trendScore * 0.35 + volScore * 0.30);
    reasoning = `Reflexivity lens: ${pair.baseCurrency}/${pair.quoteCurrency} shows ${pair.interestDiff.diff > 0 ? 'positive' : 'negative'} carry of ${pair.interestDiff.diff.toFixed(2)}%. Market bias ${pair.change24h == null ? 'unobserved' : pair.change24h > 0 ? 'bullish' : 'bearish'} on 24h trend.`;
  } else if (rishiName === 'Ray Dalio') {
    totalScore = Math.round(pppScore * 0.40 + carryScore * 0.35 + volScore * 0.25);
    reasoning = `Debt cycle lens: PPP deviation of ${pppDev.toFixed(1)}% signals ${pair.spotRate > pair.pppValue ? 'overvaluation' : 'undervaluation'}. Interest differential ${pair.interestDiff.diff > 0 ? 'favors' : 'disfavors'} ${pair.baseCurrency}.`;
  } else {
    totalScore = Math.round(trendScore * 0.40 + carryScore * 0.35 + volScore * 0.25);
    reasoning = `Macro momentum lens: ${pair.volatility.toFixed(1)}% volatility is ${pair.volatility < 5 ? 'low — trend continuation likely' : 'elevated — caution on sizing'}. Rate differential drives directional bias.`;
  }

  const signal = totalScore >= 70 ? 'BULLISH' : totalScore >= 50 ? 'NEUTRAL' : 'BEARISH';

  return {
    score: totalScore,
    signal,
    reasoning,
    comps: [
      { label: 'Carry Trade', v: Math.round(carryScore), detail: `${pair.interestDiff.diff.toFixed(2)}% rate differential` },
      { label: 'PPP Alignment', v: Math.round(pppScore), detail: `${pppDev.toFixed(1)}% from fair value` },
      { label: 'Volatility', v: Math.round(volScore), detail: `${pair.volatility.toFixed(1)}% annualized vol` },
      { label: 'Momentum', v: Math.round(trendScore), detail: pair.change24h == null ? '24h change not observed' : `${pair.change24h >= 0 ? '+' : ''}${pair.change24h.toFixed(2)}% 24h` },
    ],
  };
}

export function ForexDetailClient({ pair }: { pair: ForexPair }) {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState('overview');
  const [showGraph, setShowGraph] = useState(false);
  const forexSymbol = `${pair.baseCurrency}/${pair.quoteCurrency}`;
const { price: livePriceData, loading: liveLoading } = usePrice(forexSymbol);
  // G7/G6 pattern (mirrors BondDetailClient): value + source state travel
  // together; an unobserved 24h change is null and renders '—', never 0.00%.
  const displayRate = livePriceData?.price && livePriceData.price > 0 ? livePriceData.price : pair.spotRate;
  const displayChange: number | null = livePriceData
    ? (typeof livePriceData.changePercent24h === 'number' ? livePriceData.changePercent24h : null)
    : pair.change24h;
  
  const livePair = {
    ...pair,
    spotRate: displayRate,
    change24h: displayChange,
  };

  const change1D: number | null = livePair.change24h;
  const pppDeviation: number | null = (livePair.spotRate === null || livePair.pppValue === null || livePair.pppValue === 0) ? null : ((livePair.spotRate - livePair.pppValue) / livePair.pppValue * 100);
  const isOvervalued = livePair.spotRate !== null && livePair.pppValue !== null && livePair.spotRate > livePair.pppValue;

  // P0-5 (round 47, founder order: every surface calls the ONE verdict
  // gate): the macro-rishi cards score this pair from carry, volatility
  // and PPP — all STATIC reference values (data/forex.ts). The spot rate
  // may be a live observation, but a verdict built on reference
  // indicators is a seed verdict: mixed provenance gates to no verdict.
  const hasLiveSpot = !!(livePriceData?.price && livePriceData.price > 0);
  // Audit follow-up (2026-12-25): the spot's presentation state derives
  // from the observation's own status — a CACHED replay or STATIC
  // reference must never render bare (chip) or under a LIVE chart
  // heading. pricePresentation is the ONE owner of these states.
  const spotPresentationState = presentationState(livePriceData);
  const macroQuality = dataQualityFromAssetInputs({
    spotRate: { source: hasLiveSpot ? 'live' : 'reference', value: livePair.spotRate },
    change24h: { source: hasLiveSpot ? 'live' : 'reference', value: livePair.change24h },
    carry: { source: 'reference', value: livePair.interestDiff.diff },
    volatility: { source: 'reference', value: livePair.volatility },
    pppDeviation: { source: 'reference', value: pppDeviation },
  });
  const verdictsAllowedHere = verdictsAllowed(macroQuality);

  const rishiScores = MACRO_RISHIS.map(r => ({ ...r, result: scoreMacroRishi(livePair, r.name) }));
  const scoredRishis = rishiScores.filter(r => r.result.score !== null);
  const avgScore: number | null = scoredRishis.length > 0 ? Math.round(scoredRishis.reduce((s, r) => s + (r.result.score as number), 0) / scoredRishis.length) : null;

  const bulls = rishiScores.filter(r => r.result.score !== null && r.result.score >= 65);
  const bears = rishiScores.filter(r => r.result.score !== null && r.result.score < 45);
  const neutrals = rishiScores.filter(r => r.result.score !== null && r.result.score >= 45 && r.result.score < 65);

  const technicalEdge = [
    { metric: 'Carry Trade Yield', stockVal: livePair.interestDiff.diff === null ? null : Math.abs(livePair.interestDiff.diff), sectorAvg: 1.5, unit: '%', higherIsBetter: true, insight: livePair.interestDiff.diff === null ? 'Carry unavailable — no rate observation.' : livePair.interestDiff.diff > 1.5 ? `Strong positive carry of ${livePair.interestDiff.diff.toFixed(2)}% favors ${livePair.baseCurrency} longs` : 'Low carry yield — FX gains required for profitability' },
    { metric: 'PPP Deviation', stockVal: pppDeviation === null ? null : Math.abs(pppDeviation), sectorAvg: 5, unit: '%', higherIsBetter: false, insight: pppDeviation === null ? 'PPP deviation unavailable — no spot observation.' : `${livePair.baseCurrency} is ${isOvervalued ? 'overvalued' : 'undervalued'} by ${Math.abs(pppDeviation).toFixed(1)}% vs PPP fair value` },
    { metric: 'Volatility', stockVal: livePair.volatility, sectorAvg: 5, unit: '%', higherIsBetter: false, insight: livePair.volatility === null ? 'Volatility unavailable — no observation.' : livePair.volatility < 5 ? 'Low volatility — stable trend regime' : livePair.volatility < 7 ? 'Moderate volatility — size positions carefully' : 'High volatility — use tighter stops' },
    { metric: 'Rate Differential', stockVal: livePair.interestDiff.base, sectorAvg: livePair.interestDiff.quote, unit: '%', higherIsBetter: true, insight: (livePair.interestDiff.base === null || livePair.interestDiff.quote === null) ? 'Rate differential unavailable — no policy-rate observation.' : `${livePair.baseCurrency} at ${livePair.interestDiff.base.toFixed(2)}% vs ${livePair.quoteCurrency} at ${livePair.interestDiff.quote.toFixed(2)}%` },
  ];

  return (
    <div className="page-container">

      {/* Knowledge Graph Modal */}
      {showGraph && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', zIndex: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <div style={{ background: '#0A0F1C', border: '1px solid rgba(212,175,55,0.3)', borderRadius: 16, width: '100%', maxWidth: 900, maxHeight: '85vh', overflow: 'auto', padding: 32, position: 'relative' }}>
            <button onClick={() => setShowGraph(false)} style={{ position: 'absolute', top: 16, right: 16, background: 'rgba(239,68,68,0.1)', border: '1px solid #EF4444', color: '#EF4444', borderRadius: 6, padding: '6px 12px', cursor: 'pointer', fontSize: 12, fontWeight: 700 }}>{t("kg.close")}</button>
            <div style={{ fontSize: 14, fontWeight: 700, color: '#D4AF37', marginBottom: 24 }}>{livePair.baseCurrency}/{livePair.quoteCurrency} — {t("kg.macroKnowledgeGraph")}</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 24 }}>
              <div style={{ background: 'rgba(34,197,94,0.05)', border: '1px solid rgba(34,197,94,0.3)', borderRadius: 12, padding: 16 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#22C55E', marginBottom: 12 }}>{t("kg.bullishMacro")} ({bulls.length})</div>
                {bulls.length === 0 && <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{t("kg.noBullishSignals")}</div>}
                {bulls.map((r, i) => (
                  <div key={i} style={{ marginBottom: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                      <span style={{ fontSize: 12, fontWeight: 700, color: '#F8FAFC' }}>{r.name}</span>
                      <span style={{ color: '#22C55E', fontWeight: 700 }}>{r.result.score ?? '—'}</span>
                    </div>
                    <div style={{ fontSize: 10, color: '#94A3B8' }}>{r.result.reasoning}</div>
                  </div>
                ))}
              </div>
              <div style={{ background: 'rgba(239,68,68,0.05)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 12, padding: 16 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#EF4444', marginBottom: 12 }}>{t("kg.bearishMacro")} ({bears.length})</div>
                {bears.length === 0 && <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>No bearish signals at current levels</div>}
                {bears.map((r, i) => (
                  <div key={i} style={{ marginBottom: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                      <span style={{ fontSize: 12, fontWeight: 700, color: '#F8FAFC' }}>{r.name}</span>
                      <span style={{ color: '#EF4444', fontWeight: 700 }}>{r.result.score ?? '—'}</span>
                    </div>
                    <div style={{ fontSize: 10, color: '#94A3B8' }}>{r.result.reasoning}</div>
                  </div>
                ))}
              </div>
            </div>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#D4AF37', marginBottom: 12 }}>MACRO EDGE</div>
            {technicalEdge.map((te, i) => {
              const good = te.stockVal !== null && te.sectorAvg !== null && (te.higherIsBetter ? te.stockVal > te.sectorAvg : te.stockVal < te.sectorAvg);
              return (
                <div key={i} style={{ marginBottom: 10, padding: 12, background: 'rgba(17,24,39,0.8)', border: `1px solid ${good ? 'rgba(34,197,94,0.3)' : 'rgba(239,68,68,0.3)'}`, borderRadius: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: '#F8FAFC' }}>{te.metric}</span>
                    <span style={{ fontSize: 11, color: good ? '#22C55E' : '#EF4444', fontWeight: 700 }}>{te.stockVal === null ? 'Unavailable' : te.stockVal.toFixed(2)}{te.unit}</span>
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
            <Link href="/forex" style={{ color: 'var(--accent-gold)', textDecoration: 'none' }}>FOREX</Link>
            {' > ' + livePair.symbol}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 24 }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 6 }}>
                <span style={{ fontSize: 32 }}>💱</span>
                <h1 className="philosophy-heading" style={{ fontSize: 28, color: 'var(--accent-gold)', letterSpacing: 2 }}>{livePair.baseCurrency}/{livePair.quoteCurrency}</h1>
                <span style={{ fontFamily: 'monospace', fontSize: 11, padding: '3px 8px', background: 'rgba(255,215,0,0.1)', border: '1px solid rgba(255,215,0,0.3)', borderRadius: 4, color: 'var(--accent-gold)' }}>{livePair.symbol}</span>
              </div>
              <div style={{ display: 'flex', gap: 16, fontSize: 12, color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                <span>{livePair.name}</span>
                <span>|</span>
                <span>Vol: —</span>
                <span>|</span>
                <span style={{ color: verdictsAllowedHere ? scoreColor(avgScore) : 'var(--text-muted)', fontWeight: 600 }}>{verdictsAllowedHere ? `Macro Consensus: ${avgScore}/100` : 'Macro Consensus: —'}</span>
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: 36, fontWeight: 700, fontFamily: 'monospace', color: 'var(--text-primary)', lineHeight: 1 }}>{hasLiveSpot && livePair.spotRate !== null ? livePair.spotRate.toFixed(4) : '—'}</div>
              <div style={{ fontSize: 14, fontWeight: 700, fontFamily: 'monospace', marginTop: 6, color: change1D === null ? 'var(--text-muted)' : trendColor(change1D) }}>
                {change1D === null ? '— 24h change not observed' : `${change1D >= 0 ? '+' : ''}${change1D.toFixed(2)}%`}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>Spread: {hasLiveSpot && livePair.spread !== null ? livePair.spread.toFixed(4) : '—'}</div>
              <div style={{ marginTop: 6 }}><ProvenanceChip state={chipStateForPresentation(spotPresentationState)} /></div>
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

            {/* Macro Consensus Hero */}
            <div className="card-sacred" style={{ padding: 32, textAlign: 'center', position: 'relative', overflow: 'hidden' }}>
              <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 2, background: 'linear-gradient(90deg, transparent, var(--accent-gold), transparent)' }} />
              <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 3, marginBottom: 12 }}>3 MACRO RISHI CONSENSUS · HEURISTIC REFERENCE</div>
              <div style={{ fontSize: 8, color: 'var(--text-muted)', letterSpacing: 1, marginBottom: 12, opacity: 0.8 }}>Deterministic heuristic reference scores — not the canonical Rishi consensus engine. Rishi names label simulated lenses on public frameworks. Soros, Dalio and Druckenmiller are real investors whose published views are referenced; this score is a heuristic illustration and is NOT their views, positions or recommendations.</div>
              <div style={{ fontSize: 80, fontWeight: 900, fontFamily: 'monospace', color: verdictsAllowedHere ? scoreColor(avgScore) : 'var(--text-muted)', lineHeight: 1 }}>{verdictsAllowedHere ? avgScore : '—'}</div>
              <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 8 }}>
                {verdictsAllowedHere
                  ? (avgScore !== null && avgScore >= 70 ? 'Bullish — Macro conditions favor ' + livePair.baseCurrency : avgScore !== null && avgScore >= 50 ? 'Neutral — Mixed signals, range-bound likely' : 'Bearish — Macro headwinds for ' + livePair.baseCurrency)
                  : 'No Verdict — the carry, volatility and PPP inputs are static reference data'}
              </div>
              <div style={{ display: 'flex', justifyContent: 'center', gap: 24, marginTop: 24 }}>
                {rishiScores.map(r => (
                  <div key={r.name} style={{ textAlign: 'center' }}>
                    <div style={{ width: 48, height: 48, borderRadius: '50%', background: 'rgba(212,175,55,0.1)', border: `2px solid ${verdictsAllowedHere ? scoreColor(r.result.score) : 'var(--border-primary)'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700, color: verdictsAllowedHere ? scoreColor(r.result.score) : 'var(--text-muted)', margin: '0 auto 6px' }}>{r.initials}</div>
                    <div style={{ fontSize: 16, fontWeight: 700, color: verdictsAllowedHere ? scoreColor(r.result.score) : 'var(--text-muted)' }}>{verdictsAllowedHere ? r.result.score : '—'}</div>
                    <div style={{ fontSize: 9, color: 'var(--text-muted)' }}>{r.name.split(' ')[0]}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Bid/Ask/Spread */}
            <div className="card-sacred" style={{ padding: 24 }}>
              <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 16 }}>BID / ASK / SPREAD</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 14 }}>
                {[
                  { label: 'Bid', value: hasLiveSpot && livePair.bid !== null ? livePair.bid.toFixed(4) : '—', color: '#22C55E' },
                  { label: 'Ask', value: hasLiveSpot && livePair.ask !== null ? livePair.ask.toFixed(4) : '—', color: '#EF4444' },
                  { label: 'Spread', value: hasLiveSpot && livePair.spread !== null ? livePair.spread.toFixed(4) : '—', color: '#D4AF37' },
                  { label: 'Mid', value: (livePair.bid !== null && livePair.ask !== null) ? ((livePair.bid + livePair.ask) / 2).toFixed(4) : '—', color: 'var(--text-primary)' },
                ].map(m => (
                  <div key={m.label} style={{ padding: 14, background: 'var(--bg-secondary)', borderRadius: 8, border: '1px solid var(--border-subtle)' }}>
                    <div style={{ fontSize: 9, color: 'var(--text-muted)', marginBottom: 6, letterSpacing: 1 }}>{m.label.toUpperCase()}</div>
                    <div style={{ fontSize: 20, fontWeight: 700, fontFamily: 'monospace', color: m.color }}>{m.value}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Forward Rates */}
            <div className="card-sacred" style={{ padding: 24 }}>
              <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 16 }}>FORWARD RATES</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 12 }}>
                {[
                  { label: '1 Month', value: livePair.forward1M === null ? 'Unavailable' : livePair.forward1M.toFixed(4) },
                  { label: '3 Months', value: livePair.forward3M === null ? 'Unavailable' : livePair.forward3M.toFixed(4) },
                  { label: '6 Months', value: livePair.forward6M === null ? 'Unavailable' : livePair.forward6M.toFixed(4) },
                  { label: '12 Months', value: livePair.forward12M === null ? 'Unavailable' : livePair.forward12M.toFixed(4) },
                ].map(f => (
                  <div key={f.label} style={{ padding: 14, background: 'var(--bg-secondary)', borderRadius: 8, border: '1px solid var(--border-subtle)' }}>
                    <div style={{ fontSize: 9, color: 'var(--text-muted)', marginBottom: 6 }}>{f.label}</div>
                    <div style={{ fontSize: 18, fontWeight: 700, fontFamily: 'monospace', color: 'var(--text-primary)' }}>{f.value}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Interest Rate Differential */}
            <div className="card-sacred" style={{ padding: 24 }}>
              <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 16 }}>INTEREST RATE DIFFERENTIAL</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16 }}>
                {[
                  { label: `${livePair.baseCurrency} Rate`, value: livePair.interestDiff.base === null ? 'Unavailable' : `${livePair.interestDiff.base.toFixed(2)}%`, color: '#60a5fa' },
                  { label: `${livePair.quoteCurrency} Rate`, value: livePair.interestDiff.quote === null ? 'Unavailable' : `${livePair.interestDiff.quote.toFixed(2)}%`, color: '#c084fc' },
                  { label: 'Differential', value: livePair.interestDiff.diff === null ? 'Unavailable' : `${livePair.interestDiff.diff >= 0 ? '+' : ''}${livePair.interestDiff.diff.toFixed(2)}%`, color: livePair.interestDiff.diff !== null && livePair.interestDiff.diff >= 0 ? '#22C55E' : '#EF4444' },
                ].map(r => (
                  <div key={r.label} style={{ padding: 16, background: 'var(--bg-secondary)', borderRadius: 8, border: '1px solid var(--border-subtle)' }}>
                    <div style={{ fontSize: 9, color: 'var(--text-muted)', marginBottom: 6, letterSpacing: 1 }}>{r.label.toUpperCase()}</div>
                    <div style={{ fontSize: 22, fontWeight: 700, fontFamily: 'monospace', color: r.color }}>{r.value}</div>
                  </div>
                ))}
              </div>
            </div>

          </div>
        )}

        {/* TECHNICAL TAB */}
        {activeTab === 'technical' && (
          <div style={{ display: 'grid', gap: 20 }}>

            {/* Chart heading derives from the observation state (audit
                follow-up 2026-12-25): LIVE only over a live observation,
                LAST OBSERVED over a cached replay — never hard-coded. */}
            <div className="card-sacred" style={{ padding: 24 }}>
              <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 16 }}>
                {priceChartHeading(spotPresentationState, liveLoading)}
              </div>

              {/* Commit 4 (audit 2026-12): the UniversalAsset is built by the
                  ONE forexAdapter (lib/adapters) over the live-observed
                  pair — the adapter carries the full ForexPair metadata and
                  the honest null change (rule 16), replacing the previous
                  hand-rolled partial `as any` shape. The universal header
                  discloses the AI context assembled for this pair. */}
              <AssetTerminal
                asset={adaptForex({
                  ...pair,
                  spotRate: livePair.spotRate,
                  change24h: displayChange,
                })}
              />
              <AssetPriceChart
                asset={adaptForex({
                  ...pair,
                  spotRate: livePair.spotRate,
                  change24h: displayChange,
                })}
              />
            </div>

            {/* Performance */}
            <div className="card-sacred" style={{ padding: 24 }}>
              <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 16 }}>PERFORMANCE</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 14 }}>
                {[
                  { label: '1 Day', value: change1D },
                  { label: 'Volatility', value: livePair.volatility, isVol: true },
                  { label: 'From 52W High', value: (livePair.high52w === null || livePair.spotRate === null || livePair.high52w === 0) ? null : -Math.abs(((livePair.high52w - livePair.spotRate) / livePair.high52w) * 100) },
                  { label: 'From 52W Low', value: (livePair.low52w === null || livePair.spotRate === null || livePair.low52w === 0) ? null : Math.abs(((livePair.spotRate - livePair.low52w) / livePair.low52w) * 100) },
                ].map(p => (
                  <div key={p.label} style={{ padding: 14, background: 'var(--bg-secondary)', borderRadius: 8, border: '1px solid var(--border-subtle)' }}>
                    <div style={{ fontSize: 9, color: 'var(--text-muted)', marginBottom: 6 }}>{p.label}</div>
                    {/* G6: null (unobserved) renders '—', never a 0.00% claim */}
                    <div style={{ fontSize: 20, fontWeight: 700, fontFamily: 'monospace', color: p.value === null ? 'var(--text-muted)' : p.isVol ? volColor(p.value) : trendColor(p.value) }}>
                      {p.value === null ? '—' : p.isVol ? `${p.value.toFixed(1)}%` : `${p.value >= 0 ? '+' : ''}${p.value.toFixed(2)}%`}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* PPP Analysis */}
            <div className="card-sacred" style={{ padding: 24 }}>
              <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 16 }}>PURCHASING POWER PARITY (PPP)</div>
              {/* Round-5 audit (finding 14): PPP "fair value" here is a
                  static illustrative model estimate, not a measured parity —
                  the label must say so before the number invites trust. */}
              <div style={{ fontSize: 9, color: 'var(--accent-gold)', fontFamily: 'monospace', marginBottom: 12, letterSpacing: 1 }}>
                ILLUSTRATIVE MODEL ESTIMATE — STATIC REFERENCE, NOT A MEASURED PARITY
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 14, marginBottom: 16 }}>
                {[
                  { label: 'Spot Rate', value: livePair.spotRate === null ? 'Unavailable' : livePair.spotRate.toFixed(4), color: 'var(--text-primary)' },
                  { label: 'PPP Fair Value', value: livePair.pppValue === null ? 'Unavailable' : livePair.pppValue.toFixed(4), color: '#D4AF37' },
                  { label: 'Over/Under Valued', value: pppDeviation === null ? 'Unavailable' : `${pppDeviation >= 0 ? '+' : ''}${pppDeviation.toFixed(1)}%`, color: isOvervalued ? '#EF4444' : '#22C55E' },
                ].map(p => (
                  <div key={p.label} style={{ padding: 14, background: 'var(--bg-secondary)', borderRadius: 8, border: '1px solid var(--border-subtle)' }}>
                    <div style={{ fontSize: 9, color: 'var(--text-muted)', marginBottom: 6, letterSpacing: 1 }}>{p.label.toUpperCase()}</div>
                    <div style={{ fontSize: 18, fontWeight: 700, fontFamily: 'monospace', color: p.color }}>{p.value}</div>
                  </div>
                ))}
              </div>
              <div style={{ padding: 14, background: 'var(--bg-secondary)', borderRadius: 8, borderLeft: '3px solid #D4AF37' }}>
                <p style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.6, margin: 0 }}>
                  {pppDeviation === null
                    ? 'PPP deviation unavailable — no spot observation.'
                    : isOvervalued
                    ? `${livePair.baseCurrency} is overvalued by ${Math.abs(pppDeviation).toFixed(1)}% vs ${livePair.quoteCurrency} based on PPP. Ray Dalio's debt cycle model suggests mean reversion risk.`
                    : `${livePair.baseCurrency} is undervalued by ${Math.abs(pppDeviation).toFixed(1)}% vs ${livePair.quoteCurrency} based on PPP. Druckenmiller sees potential upside catalyst if macro turns.`}
                </p>
              </div>
            </div>

            {/* Macro Edge Bars */}
            <div className="card-sacred" style={{ padding: 24 }}>
              <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 16 }}>MACRO EDGE ANALYSIS</div>
              {technicalEdge.map((te, i) => {
                // PR-T: missing observation → UNAVAILABLE, never NEGATIVE.
                const hasData = te.stockVal !== null && te.sectorAvg !== null;
                const good = hasData && te.stockVal !== null && te.sectorAvg !== null && (te.higherIsBetter ? te.stockVal > te.sectorAvg : te.stockVal < te.sectorAvg);
                return (
                  <div key={i} style={{ marginBottom: 14, padding: 14, background: 'var(--bg-secondary)', borderRadius: 8, border: `1px solid ${!hasData ? 'rgba(100,116,139,0.3)' : good ? 'rgba(34,197,94,0.3)' : 'rgba(239,68,68,0.3)'}` }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                      <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)' }}>{te.metric}</span>
                      <span style={{ fontSize: 12, fontWeight: 700, color: !hasData ? 'var(--text-muted)' : good ? '#22C55E' : '#EF4444' }}>{te.stockVal === null ? 'Unavailable' : te.stockVal.toFixed(2)}{te.unit}</span>
                    </div>
                    <div style={{ height: 6, background: 'rgba(51,65,85,0.5)', borderRadius: 3, marginBottom: 8, overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: (te.stockVal === null ? 0 : Math.min(100, Math.abs(te.stockVal) * 10)) + '%', background: !hasData ? 'rgba(100,116,139,0.5)' : good ? '#22C55E' : '#EF4444', borderRadius: 3 }} />
                    </div>
                    <div style={{ fontSize: 10, color: '#D4AF37' }}>{te.insight}</div>
                  </div>
                );
              })}
            </div>

            {/* 24H Stats */}
            <div className="card-sacred" style={{ padding: 24 }}>
              <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 16 }}>24H TRADING STATISTICS</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
                {[
                  { label: '24h Volume', value: livePair.volume24h === null ? 'Unavailable' : `$${(livePair.volume24h / 1e9).toFixed(2)}B`, color: '#60a5fa' },
                  { label: 'Liquidity', value: livePair.liquidity, color: livePair.liquidity === 'HIGH' ? '#22C55E' : '#D4AF37' },
                  { label: 'Volatility Class', value: livePair.volatility === null ? 'UNAVAILABLE' : livePair.volatility < 5 ? 'LOW' : livePair.volatility < 7 ? 'MEDIUM' : 'HIGH', color: volColor(livePair.volatility) },
                ].map(s => (
                  <div key={s.label} style={{ padding: 14, background: 'var(--bg-secondary)', borderRadius: 8, border: '1px solid var(--border-subtle)' }}>
                    <div style={{ fontSize: 9, color: 'var(--text-muted)', marginBottom: 6 }}>{s.label}</div>
                    <div style={{ fontSize: 18, fontWeight: 700, fontFamily: 'monospace', color: s.color }}>{s.value}</div>
                  </div>
                ))}
              </div>
            </div>

          </div>
        )}




        {/* WISDOM TAB */}
        {activeTab === 'wisdom' && (
          <div style={{ display: 'grid', gap: 20 }}>

            {/* Central Bank Policy */}
            <div className="card-sacred" style={{ padding: 24 }}>
              <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 16 }}>CENTRAL BANK POLICY STANCE</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
                {[
                  { country: livePair.baseCurrency, rate: livePair.interestDiff.base },
                  { country: livePair.quoteCurrency, rate: livePair.interestDiff.quote },
                ].map(cb => {
                  // W6.2: an unobserved policy rate used to fall through to
                  // DOVISH and render a green stance badge over "Unavailable".
                  const stance = cb.rate === null ? 'UNAVAILABLE' : cb.rate > 6 ? 'HAWKISH' : cb.rate > 4 ? 'NEUTRAL' : 'DOVISH';
                  const stanceColor = stance === 'HAWKISH' ? '#EF4444' : stance === 'NEUTRAL' ? '#D4AF37' : stance === 'DOVISH' ? '#22C55E' : 'var(--text-secondary)';
                  return (
                    <div key={cb.country} style={{ padding: 20, background: 'var(--bg-secondary)', borderRadius: 10, border: '1px solid var(--border-subtle)' }}>
                      <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 12 }}>
                        {centralBankName(cb.country)}{' '}
                        <span style={{ fontSize: 10, color: 'var(--text-muted)', fontFamily: 'monospace' }}>({cb.country})</span>
                      </div>
                      <div style={{ marginBottom: 10 }}>
                        <div style={{ fontSize: 9, color: 'var(--text-muted)', marginBottom: 4 }}>POLICY RATE</div>
                        <div style={{ fontSize: 24, fontWeight: 700, fontFamily: 'monospace', color: '#D4AF37' }}>{cb.rate === null ? 'Unavailable' : `${cb.rate.toFixed(2)}%`}</div>
                      </div>
                      <span style={{ fontSize: 11, fontWeight: 700, padding: '4px 10px', borderRadius: 6, background: stanceColor + '20', color: stanceColor }}>{stance}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Macro Rishis — P0-5: gated by the ONE verdict gate; the
                no-verdict card state names the reference-input reason. */}
            {rishiScores.map(r => (
              <div key={r.name} className="card-sacred" style={{ padding: 24, position: 'relative', overflow: 'hidden' }}>
                <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 2, background: `linear-gradient(90deg, transparent, ${verdictsAllowedHere ? scoreColor(r.result.score) : 'var(--border-primary)'}, transparent)` }} />
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                    <div style={{ width: 56, height: 56, borderRadius: '50%', background: 'rgba(212,175,55,0.1)', border: `2px solid ${verdictsAllowedHere ? scoreColor(r.result.score) : 'var(--border-primary)'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, fontWeight: 700, color: verdictsAllowedHere ? scoreColor(r.result.score) : 'var(--text-muted)' }}>{r.initials}</div>
                    <div>
                      <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 4 }}>{r.name}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{r.lens} • {verdictsAllowedHere ? r.result.signal : 'no verdict'}</div>
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: 52, fontWeight: 900, fontFamily: 'monospace', color: verdictsAllowedHere ? scoreColor(r.result.score) : 'var(--text-muted)', lineHeight: 1 }}>{verdictsAllowedHere ? r.result.score : '—'}</div>
                    {!verdictsAllowedHere && <div style={{ fontSize: 9, color: 'var(--text-muted)', marginTop: 4 }}>No Verdict — Seed Data</div>}
                  </div>
                </div>
                <div style={{ padding: 16, background: 'var(--bg-secondary)', borderRadius: 8, borderLeft: `3px solid ${verdictsAllowedHere ? scoreColor(r.result.score) : 'var(--border-primary)'}`, marginBottom: 16 }}>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: 1, marginBottom: 8 }}>ANALYSIS</div>
                  <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.7, margin: 0 }}>
                    {verdictsAllowedHere
                      ? r.result.reasoning
                      : 'No verdict — this framework reads carry, volatility and PPP from static reference data. Verdicts return when live-sourced macro inputs land.'}
                  </p>
                </div>
                <div style={{ padding: 14, background: 'rgba(212,175,55,0.05)', borderRadius: 8, borderLeft: '3px solid rgba(212,175,55,0.4)', marginBottom: 16 }}>
                  <div style={{ fontSize: 10, color: '#D4AF37', fontStyle: 'italic' }}>&quot;{r.philosophy}&quot;</div>
                  <div style={{ fontSize: 9, color: 'var(--text-muted)', marginTop: 6 }}>{r.bio}</div>
                </div>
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
              </div>
            ))}

            {/* Carry Trade */}
            <div className="card-sacred" style={{ padding: 24 }}>
              <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 16 }}>CARRY TRADE ANALYSIS</div>
              <div style={{ padding: 20, background: 'var(--bg-secondary)', borderRadius: 10, borderLeft: `3px solid ${livePair.interestDiff.diff !== null && livePair.interestDiff.diff >= 0 ? '#22C55E' : '#EF4444'}`, marginBottom: 12 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: livePair.interestDiff.diff !== null && livePair.interestDiff.diff >= 0 ? '#22C55E' : '#EF4444', marginBottom: 8 }}>
                  {livePair.interestDiff.diff === null ? 'CARRY UNAVAILABLE — NO RATE OBSERVATION' : livePair.interestDiff.diff >= 0 ? 'POSITIVE CARRY OPPORTUNITY' : 'NEGATIVE CARRY — REVERSE TRADE'}
                </div>
                <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.7, margin: 0 }}>
                  {livePair.interestDiff.diff === null
                    ? 'Carry unavailable — policy-rate differential not observed.'
                    : livePair.interestDiff.diff >= 0 && livePair.interestDiff.quote !== null && livePair.interestDiff.base !== null
                    ? `Borrowing ${livePair.quoteCurrency} at ${livePair.interestDiff.quote.toFixed(2)}% to invest in ${livePair.baseCurrency} at ${livePair.interestDiff.base.toFixed(2)}% yields +${livePair.interestDiff.diff.toFixed(2)}% annually (excluding FX risk). Soros would size this based on trend confirmation.`
                    : `Negative carry of ${livePair.interestDiff.diff.toFixed(2)}%. ${livePair.baseCurrency} yields less than ${livePair.quoteCurrency}. Dalio suggests this pair needs strong trend momentum to overcome carry drag.`}
                </p>
              </div>
            </div>

          </div>
        )}

        {/* KNOWLEDGE GRAPH TAB */}
        {activeTab === 'knowledge' && (
          <div style={{ display: 'grid', gap: 20 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
              <div className="card-sacred" style={{ padding: 24, borderTop: '2px solid #22C55E' }}>
                <div style={{ fontSize: 9, color: '#22C55E', letterSpacing: 2, marginBottom: 16 }}>{t("kg.bullishMacro")} ({bulls.length})</div>
                {bulls.length === 0 && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t("kg.noBullishMacro")}</div>}
                {bulls.map((r, i) => (
                  <div key={i} style={{ marginBottom: 14, padding: 14, background: 'rgba(34,197,94,0.05)', border: '1px solid rgba(34,197,94,0.2)', borderRadius: 10 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                      <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>{r.name}</span>
                      <span style={{ fontSize: 16, fontWeight: 700, color: '#22C55E' }}>{r.result.score}</span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.6, marginBottom: 8 }}>{r.result.reasoning}</div>
                    <div style={{ fontSize: 10, color: 'var(--text-muted)', fontStyle: 'italic', borderLeft: '2px solid #22C55E', paddingLeft: 8 }}>{r.philosophy}</div>
                  </div>
                ))}
              </div>
              <div className="card-sacred" style={{ padding: 24, borderTop: '2px solid #EF4444' }}>
                <div style={{ fontSize: 9, color: '#EF4444', letterSpacing: 2, marginBottom: 16 }}>{t("kg.bearishMacro")} ({bears.length})</div>
                {bears.length === 0 && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t("kg.noBearishMacro")}</div>}
                {bears.map((r, i) => (
                  <div key={i} style={{ marginBottom: 14, padding: 14, background: 'rgba(239,68,68,0.05)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: 10 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                      <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>{r.name}</span>
                      <span style={{ fontSize: 16, fontWeight: 700, color: '#EF4444' }}>{r.result.score}</span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.6, marginBottom: 8 }}>{r.result.reasoning}</div>
                    <div style={{ fontSize: 10, color: 'var(--text-muted)', fontStyle: 'italic', borderLeft: '2px solid #EF4444', paddingLeft: 8 }}>{r.philosophy}</div>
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
                      <span style={{ fontSize: 16, fontWeight: 700, color: '#D4AF37' }}>{r.result.score}</span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{r.result.reasoning}</div>
                  </div>
                ))}
              </div>
            )}
            <div className="card-sacred" style={{ padding: 24 }}>
              <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 16 }}>MACRO EDGE</div>
              {technicalEdge.map((te, i) => {
                // W6.2 (master brief PR-W6): with no observation on either
                // side, `good` fell to false and every row badged the missing
                // data NEGATIVE — Carry, PPP deviation, Volatility and the
                // rate differential all read as bearish signals on /forex.
                // Missing data is its own state: UNAVAILABLE, neutral grey.
                const observed = te.stockVal !== null && te.sectorAvg !== null;
                const good = observed && (te.higherIsBetter ? te.stockVal! > te.sectorAvg! : te.stockVal! < te.sectorAvg!);
                const tone = !observed
                  ? { border: 'rgba(148,163,184,0.35)', chipBg: 'rgba(148,163,184,0.15)', chipFg: 'var(--text-secondary)', bodyBg: 'rgba(148,163,184,0.08)', label: 'UNAVAILABLE' }
                  : good
                    ? { border: 'rgba(34,197,94,0.4)', chipBg: 'rgba(34,197,94,0.15)', chipFg: '#22C55E', bodyBg: 'rgba(34,197,94,0.08)', label: 'POSITIVE' }
                    : { border: 'rgba(239,68,68,0.4)', chipBg: 'rgba(239,68,68,0.15)', chipFg: '#EF4444', bodyBg: 'rgba(239,68,68,0.08)', label: 'NEGATIVE' };
                return (
                  <div key={i} style={{ marginBottom: 14, padding: 16, background: 'rgba(17,24,39,0.8)', border: `1px solid ${tone.border}`, borderRadius: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                      <span style={{ fontSize: 13, fontWeight: 700, color: '#F1F5F9' }}>{te.metric}</span>
                      <div style={{ padding: '4px 12px', background: tone.chipBg, color: tone.chipFg, borderRadius: 6, fontSize: 11, fontWeight: 700 }}>
                        {tone.label}
                      </div>
                    </div>
                    <div style={{ padding: 10, background: tone.bodyBg, borderRadius: 6, fontSize: 11, color: '#E2E8F0', lineHeight: 1.5 }}>
                      {observed ? te.insight : 'No observation on this pair — no directional claim is made.'}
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
