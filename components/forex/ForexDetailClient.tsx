'use client';

import { Suspense, useCallback, useEffect, useState, type CSSProperties } from 'react';
import { useSearchParams } from 'next/navigation';
import { FOREX_MACRO_RISHIS } from '../../lib/forex/roster'; // PR-U: canonical roster
// Audit 2026-12-27: the lens formulas are pure and live beside the roster,
// so the roster and the maths can never name different Rishis.
import { forexLensDisclosure, scoreMacroRishi } from '../../lib/forex/macroLens';
import { useLanguage } from '../../lib/language';
import Link from 'next/link';
import type { ForexPair } from '../../data/forex';
import { usePrice } from '../../hooks/useLivePrices';
import { AssetPriceChart } from '../terminal/AssetPriceChart';
import { AssetTerminal } from '../terminal/AssetTerminal';
import { adaptForex } from '../../lib/adapters/forexAdapter';
import { cipForward, policyRateForCurrency, CIP_TENOR_MONTHS, type PolicyRateObs } from '../../lib/forex/cip';
import { dataQualityFromAssetInputs, verdictsAllowed } from '../../lib/dataQuality';
import { presentationState, priceChartHeading } from '../../lib/pricePresentation';
import { ProvenanceChip, chipStateForPresentation } from '../shared/ProvenanceChip';
// cross-asset-evidence-and-copy: the metric-level Evidence Drawer — the
// stock detail's [data-evidence] convention, on the forex page too.
import { EvidenceDrawer } from '../ui/EvidenceDrawer';
import { EvidenceRecordList } from '../shared/EvidenceRecordList';
import {
  forexQuoteEvidenceRecords,
  evidenceRecordsForTrigger,
} from '../../lib/assetsDetail/evidence';
import type { StockEvidenceRecord } from '../../lib/stockDetail/evidence';

const evidenceTriggerStyle: CSSProperties = {
  fontSize: 10,
  fontWeight: 700,
  letterSpacing: 0.5,
  fontFamily: 'monospace',
  padding: '2px 8px',
  borderRadius: 4,
  border: '1px solid rgba(212,175,55,0.35)',
  background: 'transparent',
  color: '#D4AF37',
  cursor: 'pointer',
};

const TABS = [
  { id: 'overview',     label: 'Overview',         desc: 'Pair snapshot' },
  { id: 'fundamentals', label: 'Rates & Fund.',    desc: 'Rates and forwards' },
  { id: 'technical',    label: 'Technicals',       desc: 'Chart' },
  { id: 'indicators',   label: 'Indicators',       desc: 'Carry, PPP, volatility' },
  { id: 'wisdom',       label: 'Macro Wisdom',     desc: 'Macro lenses' },
  { id: 'central-bank', label: 'Central Bank',     desc: 'Policy stance' },
  { id: 'knowledge',    label: 'Knowledge Graph',  desc: 'Macro graph' },
  { id: 'bulls-bears',  label: 'Bulls vs Bears',   desc: 'Edge' },
];

// PR-U: ONE canonical forex macro roster (lib/forex/roster) — this list
// and /forex/rishis used to ship different hand-written rosters.
const MACRO_RISHIS = FOREX_MACRO_RISHIS;
function trendColor(val: number | null) { return val === null ? 'var(--text-muted)' : val >= 0 ? '#22C55E' : '#EF4444'; }
function volColor(vol: number | null) { return vol === null ? 'var(--text-muted)' : vol < 5 ? '#22C55E' : vol < 7 ? '#D4AF37' : '#EF4444'; }
function scoreColor(s: number | null) { return s === null ? 'var(--text-muted)' : s >= 75 ? '#22C55E' : s >= 55 ? '#D4AF37' : '#EF4444'; }


function normalizeForexTab(raw: string | null): string {
  const tab = (raw ?? 'overview').toLowerCase();
  if (tab === 'technicals') return 'technical';
  return tab;
}

function ForexTabSync({ onTab }: { onTab: (tab: string) => void }) {
  const searchParams = useSearchParams();
  const tabFromUrl = normalizeForexTab(searchParams.get('tab'));
  useEffect(() => {
    onTab(tabFromUrl);
  }, [tabFromUrl, onTab]);
  return null;
}

/** The tabs the sub-tab strip actually offers (lib/shell/subtabs.ts).
 *  P1 (live audit 2026-12-28): ?tab=history (and any other unknown value)
 *  used to render a BLANK content area below the header — an unlabelled
 *  empty route. Unknown values now fall back to the overview tab instead
 *  of a silent nothing. */
const FOREX_TABS = new Set(['overview', 'fundamentals', 'technical', 'indicators', 'wisdom', 'central-bank', 'knowledge', 'bulls-bears']);

export function ForexDetailClient({ pair }: { pair: ForexPair }) {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState('overview');
  const syncTab = useCallback((tab: string) => {
    setActiveTab(FOREX_TABS.has(tab) ? tab : 'overview');
  }, []);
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

  // P1-9 cbef6a61 (live audit 2026-12-28): the observed policy rates for the
  // pair's currencies, from the licence-safe macro surface (/api/macro/live
  // — stored FRED observations with a bounded keyless FRED fallback for
  // FEDFUNDS + INDIRLTLT01STM). Null until observed; a failed read keeps
  // the static-reference behaviour (never a fabricated rate).
  const [policyRates, setPolicyRates] = useState<{ usd: PolicyRateObs | null; inr: PolicyRateObs | null } | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch('/api/macro/live')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { fedFundsPct?: PolicyRateObs | null; india10yPct?: PolicyRateObs | null } | null) => {
        if (cancelled || !data) return;
        setPolicyRates({
          usd: data.fedFundsPct ?? null,
          inr: data.india10yPct ?? null,
        });
      })
      .catch(() => {
        // Unavailable stays unavailable — the tab renders the static
        // reference values with their own labels.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const basePolicyRate = policyRateForCurrency(livePair.baseCurrency, policyRates?.usd ?? null, policyRates?.inr ?? null);
  const quotePolicyRate = policyRateForCurrency(livePair.quoteCurrency, policyRates?.usd ?? null, policyRates?.inr ?? null);
  const hasPolicyPair = basePolicyRate !== null && quotePolicyRate !== null;
  // CIP forwards derive ONLY from an observed spot + an observed policy pair;
  // anything missing keeps the honest Unavailable state (rule 16).
  const cipForwards: Array<{ months: number; value: number | null }> =
    hasPolicyPair && livePair.spotRate !== null && basePolicyRate !== null && quotePolicyRate !== null
      ? CIP_TENOR_MONTHS.map((months) => ({
          months,
          value: cipForward(livePair.spotRate, basePolicyRate.value, quotePolicyRate.value, months),
        }))
      : [];
  const policyDiff = hasPolicyPair && basePolicyRate !== null && quotePolicyRate !== null
    ? basePolicyRate.value - quotePolicyRate.value
    : null;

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

  // cross-asset-evidence-and-copy: the metric-level Evidence Drawer — the
  // same 9-field record shape the stock detail shows, built ONLY from what
  // this page's wire actually observed (the spot entry) and the registry's
  // static legs. No leg is observed anywhere (the wire carries a single
  // rate), so the leg records render explicit UNAVAILABLE with their why
  // (C36) — never an invented observation.
  const evidenceRecords: StockEvidenceRecord[] = forexQuoteEvidenceRecords({
    symbol: forexSymbol,
    baseCurrency: pair.baseCurrency,
    quoteCurrency: pair.quoteCurrency,
    bid: pair.bid,
    ask: pair.ask,
    spread: pair.spread,
    entry: livePriceData,
  });
  const [evidenceDrawer, setEvidenceDrawer] = useState<{ title: string; records: StockEvidenceRecord[] } | null>(null);
  // The stock detail's shared [data-evidence] convention: any control on the
  // page naming a registered key opens the drawer for that metric.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const key = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-evidence]')?.dataset.evidence;
      if (!key) return;
      const opened = evidenceRecordsForTrigger(evidenceRecords, key);
      if (opened !== null) setEvidenceDrawer(opened);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [evidenceRecords]);
  const macroQuality = dataQualityFromAssetInputs({
    spotRate: { source: hasLiveSpot ? 'live' : 'reference', value: livePair.spotRate },
    change24h: { source: hasLiveSpot ? 'live' : 'reference', value: livePair.change24h },
    carry: { source: 'reference', value: livePair.interestDiff.diff },
    volatility: { source: 'reference', value: livePair.volatility },
    pppDeviation: { source: 'reference', value: pppDeviation },
  });
  const verdictsAllowedHere = verdictsAllowed(macroQuality);

  const lensInput = {
    baseCurrency: livePair.baseCurrency,
    quoteCurrency: livePair.quoteCurrency,
    spotRate: livePair.spotRate,
    pppValue: livePair.pppValue,
    interestDiff: livePair.interestDiff.diff,
    volatility: livePair.volatility,
    change24h: livePair.change24h,
  };
  const rishiScores = MACRO_RISHIS.map(r => ({ ...r, result: scoreMacroRishi(lensInput, r.name) }));
  const scoredRishis = rishiScores.filter(r => r.result.score !== null);
  const avgScore: number | null = scoredRishis.length > 0 ? Math.round(scoredRishis.reduce((s, r) => s + (r.result.score as number), 0) / scoredRishis.length) : null;

  const bulls = rishiScores.filter(r => r.result.score !== null && r.result.score >= 65);
  const bears = rishiScores.filter(r => r.result.score !== null && r.result.score < 45);
  const neutrals = rishiScores.filter(r => r.result.score !== null && r.result.score >= 45 && r.result.score < 65);

  const technicalEdge = [
    { metric: 'Carry Trade Yield', stockVal: livePair.interestDiff.diff === null ? null : Math.abs(livePair.interestDiff.diff), sectorAvg: 1.5, unit: '%', higherIsBetter: true, insight: livePair.interestDiff.diff === null ? 'Carry unavailable — no rate observation.' : livePair.interestDiff.diff > 1.5 ? `Strong positive carry of ${livePair.interestDiff.diff.toFixed(2)}% favors ${livePair.baseCurrency} longs` : 'Low carry yield — FX gains required for profitability' },
    { metric: 'PPP Deviation', stockVal: pppDeviation === null ? null : Math.abs(pppDeviation), sectorAvg: 5, unit: '%', higherIsBetter: false, insight: pppDeviation === null ? (livePair.pppValue === null ? 'PPP deviation unavailable — no PPP fair-value reference for this pair.' : 'PPP deviation unavailable — no spot observation.') : `${livePair.baseCurrency} is ${isOvervalued ? 'overvalued' : 'undervalued'} by ${Math.abs(pppDeviation).toFixed(1)}% vs PPP fair value` },
    { metric: 'Volatility', stockVal: livePair.volatility, sectorAvg: 5, unit: '%', higherIsBetter: false, insight: livePair.volatility === null ? 'Volatility unavailable — no observation.' : livePair.volatility < 5 ? 'Low volatility — stable trend regime' : livePair.volatility < 7 ? 'Moderate volatility — size positions carefully' : 'High volatility — use tighter stops' },
    { metric: 'Rate Differential', stockVal: livePair.interestDiff.base, sectorAvg: livePair.interestDiff.quote, unit: '%', higherIsBetter: true, insight: (livePair.interestDiff.base === null || livePair.interestDiff.quote === null) ? 'Rate differential unavailable — no policy-rate observation.' : `${livePair.baseCurrency} at ${livePair.interestDiff.base.toFixed(2)}% vs ${livePair.quoteCurrency} at ${livePair.interestDiff.quote.toFixed(2)}%` },
  ];

  return (
    <div className="page-container">
      <Suspense fallback={null}>
        <ForexTabSync onTab={syncTab} />
      </Suspense>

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
                    <span style={{ fontSize: 11, color: good ? '#22C55E' : '#EF4444', fontWeight: 700 }}>{te.stockVal === null ? 'Unavailable' : `${te.stockVal.toFixed(2)}${te.unit}`}</span>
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
              <div style={{ marginTop: 6, display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'flex-end' }}>
                <ProvenanceChip state={chipStateForPresentation(spotPresentationState)} />
                <button type="button" data-evidence="forex.spot_rate" aria-label="Observed FX rate evidence" style={evidenceTriggerStyle}>
                  Evidence
                </button>
              </div>
              <div className="bento-card" style={{ marginTop: 12, textAlign: 'left', borderColor: 'var(--warn-border)', background: 'var(--bg-elevated)' }}>
                Heuristic-Reference Disclaimer (Required): Displayed macro-Rishi scores are deterministic heuristic references — NOT the canonical Rishi consensus engine.
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Content — Row 2 shell sub-tabs own the strip (no duplicate). */}
      <div className="content-wrapper" style={{ padding: '28px 24px' }}>

        {/* OVERVIEW TAB */}
        {activeTab === 'overview' && (
          <div style={{ display: 'grid', gap: 20 }}>

            {/* Macro Consensus Hero */}
            <div className="card-sacred" style={{ padding: 32, textAlign: 'center', position: 'relative', overflow: 'hidden' }}>
              <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 2, background: 'linear-gradient(90deg, transparent, var(--accent-gold), transparent)' }} />
              <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 3, marginBottom: 12 }}>{MACRO_RISHIS.length} MACRO RISHI CONSENSUS · HEURISTIC REFERENCE</div>
              <div style={{ fontSize: 8, color: 'var(--text-muted)', letterSpacing: 1, marginBottom: 12, opacity: 0.8 }}>{forexLensDisclosure()}</div>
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
              <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 16, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span>BID / ASK / SPREAD</span>
                <button type="button" data-evidence="forex.quote_legs" aria-label="Quote legs evidence" style={evidenceTriggerStyle}>
                  Evidence
                </button>
              </div>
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
              {/* cross-asset-evidence-and-copy (audit disclosure): the quote
                  legs render their em dashes while the rate above prints.
                  The wire (lib/livePrice's forex transports — Yahoo quote or
                  the ExchangeRate-API rate table) carries ONE rate and no
                  legs, and the pair registry carries none either (S0G-2), so
                  the legs are simply NOT OBSERVED — this is not a second
                  snapshot of a two-sided quote, and no mid is derived
                  without both legs (C36). */}
              {hasLiveSpot && livePair.spotRate !== null && (livePair.bid === null || livePair.ask === null) && (
                <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 14, lineHeight: 1.6 }}>
                  Bid and ask are not observed — the wire carries a single observed rate, not a two-sided quote; the mid cannot be derived without both legs.
                </div>
              )}
            </div>

          </div>
        )}

        {activeTab === 'fundamentals' && (
          <div style={{ display: 'grid', gap: 20 }}>

            {/* Forward Rates — CIP-derived when the policy pair is observed
                (P1-9 cbef6a61); the static seed forwards are all null since
                S0G-2, so without the derivation this grid was permanently
                "Unavailable". */}
            <div className="card-sacred" style={{ padding: 24 }}>
              <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 16 }}>FORWARD RATES</div>
              {cipForwards.length > 0 ? (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 12 }}>
                    {cipForwards.map(f => (
                      <div key={f.months} style={{ padding: 14, background: 'var(--bg-secondary)', borderRadius: 8, border: '1px solid var(--border-subtle)' }}>
                        <div style={{ fontSize: 9, color: 'var(--text-muted)', marginBottom: 6 }}>{f.months === 1 ? '1 Month' : `${f.months} Months`}</div>
                        <div style={{ fontSize: 18, fontWeight: 700, fontFamily: 'monospace', color: 'var(--text-primary)' }}>{f.value === null ? 'Unavailable' : f.value.toFixed(4)}</div>
                      </div>
                    ))}
                  </div>
                  <div style={{ fontSize: 9, color: 'var(--text-muted)', marginTop: 12, lineHeight: 1.6 }}>
                    CIP-derived from policy rates — not a market quote. {livePair.baseCurrency} {basePolicyRate?.value.toFixed(2)}% (FRED FEDFUNDS) · {livePair.quoteCurrency} {quotePolicyRate?.value.toFixed(2)}% (India 10Y G-Sec, FRED INDIRLTLT01STM), as of {quotePolicyRate?.asOf}. Source: FRED, Federal Reserve Bank of St. Louis.
                  </div>
                </>
              ) : (
                <>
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
                  <div style={{ fontSize: 9, color: 'var(--text-muted)', marginTop: 12, lineHeight: 1.6 }}>
                    Forwards need an observed policy-rate pair for both currencies (FRED FEDFUNDS + India 10Y G-Sec) and a spot observation — no input, no number.
                  </div>
                </>
              )}
            </div>

            {/* Interest Rate Differential — observed policy rates when the
                pair is covered (P1-9 cbef6a61), static reference otherwise. */}
            <div className="card-sacred" style={{ padding: 24 }}>
              <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 16 }}>INTEREST RATE DIFFERENTIAL</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16 }}>
                {[
                  { label: `${livePair.baseCurrency} Rate`, value: hasPolicyPair ? `${basePolicyRate?.value.toFixed(2)}%` : livePair.interestDiff.base === null ? 'Unavailable' : `${livePair.interestDiff.base.toFixed(2)}%`, color: '#60a5fa' },
                  { label: `${livePair.quoteCurrency} Rate`, value: hasPolicyPair ? `${quotePolicyRate?.value.toFixed(2)}%` : livePair.interestDiff.quote === null ? 'Unavailable' : `${livePair.interestDiff.quote.toFixed(2)}%`, color: '#c084fc' },
                  { label: 'Differential', value: hasPolicyPair ? `${(policyDiff ?? 0) >= 0 ? '+' : ''}${policyDiff?.toFixed(2)}%` : livePair.interestDiff.diff === null ? 'Unavailable' : `${livePair.interestDiff.diff >= 0 ? '+' : ''}${livePair.interestDiff.diff.toFixed(2)}%`, color: hasPolicyPair ? (policyDiff ?? 0) >= 0 ? '#22C55E' : '#EF4444' : livePair.interestDiff.diff !== null && livePair.interestDiff.diff >= 0 ? '#22C55E' : '#EF4444' },
                ].map(r => (
                  <div key={r.label} style={{ padding: 16, background: 'var(--bg-secondary)', borderRadius: 8, border: '1px solid var(--border-subtle)' }}>
                    <div style={{ fontSize: 9, color: 'var(--text-muted)', marginBottom: 6, letterSpacing: 1 }}>{r.label.toUpperCase()}</div>
                    <div style={{ fontSize: 22, fontWeight: 700, fontFamily: 'monospace', color: r.color }}>{r.value}</div>
                  </div>
                ))}
              </div>
              <div style={{ fontSize: 9, color: 'var(--text-muted)', marginTop: 12, lineHeight: 1.6 }}>
                {hasPolicyPair
                  ? `Observed policy rates — ${livePair.baseCurrency}: FRED FEDFUNDS (as of ${basePolicyRate?.asOf}); ${livePair.quoteCurrency}: India 10Y G-Sec, FRED INDIRLTLT01STM (as of ${quotePolicyRate?.asOf}). Source: FRED, Federal Reserve Bank of St. Louis. The India 10Y G-Sec is a long-term yield proxy for the INR term rate.`
                  : 'Static reference values from the pair dataset — no observed policy-rate pair for both currencies yet.'}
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
                    ? (livePair.spotRate === null ? 'PPP deviation unavailable — no spot observation.' : 'PPP deviation unavailable — no PPP fair value (spot observed).')
                    : isOvervalued
                    ? `${livePair.baseCurrency} is overvalued by ${Math.abs(pppDeviation).toFixed(1)}% vs ${livePair.quoteCurrency} based on PPP — mean-reversion risk is elevated.`
                    : `${livePair.baseCurrency} is undervalued by ${Math.abs(pppDeviation).toFixed(1)}% vs ${livePair.quoteCurrency} based on PPP. Druckenmiller sees potential upside catalyst if macro turns.`}
                </p>
              </div>
            </div>

          </div>
        )}

        {activeTab === 'indicators' && (
          <div style={{ display: 'grid', gap: 20 }}>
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
                      <span style={{ fontSize: 12, fontWeight: 700, color: !hasData ? 'var(--text-muted)' : good ? '#22C55E' : '#EF4444' }}>{te.stockVal === null ? 'Unavailable' : `${te.stockVal.toFixed(2)}${te.unit}`}</span>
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
        {activeTab === 'central-bank' && (
          <div style={{ display: 'grid', gap: 20 }}>

            {/* Central Bank Policy */}
            <div className="card-sacred" style={{ padding: 24 }}>
              <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 16 }}>CENTRAL BANK POLICY STANCE</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
                {[
                  { country: livePair.baseCurrency, rate: livePair.interestDiff.base },
                  { country: livePair.quoteCurrency, rate: livePair.interestDiff.quote },
                ].map(cb => {
                  const stance = cb.rate === null ? 'UNAVAILABLE' : cb.rate > 6 ? 'HAWKISH' : cb.rate > 4 ? 'NEUTRAL' : 'DOVISH';
                  const stanceColor = stance === 'HAWKISH' ? '#EF4444' : stance === 'NEUTRAL' ? '#D4AF37' : '#22C55E';
                  return (
                    <div key={cb.country} style={{ padding: 20, background: 'var(--bg-secondary)', borderRadius: 10, border: '1px solid var(--border-subtle)' }}>
                      <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 12 }}>{cb.country} Central Bank</div>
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

          </div>
        )}

        {activeTab === 'wisdom' && (
          <div style={{ display: 'grid', gap: 20 }}>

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
                    : `Negative carry of ${livePair.interestDiff.diff.toFixed(2)}%. ${livePair.baseCurrency} yields less than ${livePair.quoteCurrency}, so the pair needs strong trend momentum to overcome carry drag.`}
                </p>
              </div>
            </div>

          </div>
        )}

        {activeTab === 'knowledge' && (
          <div className="card-sacred" style={{ padding: 24 }}>
            <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 12 }}>MACRO KNOWLEDGE GRAPH</div>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.7, margin: 0 }}>
              Carry, PPP deviation, and policy-rate differential for {pair.baseCurrency}/{pair.quoteCurrency} are the graph inputs. Missing observations stay unavailable.
            </p>
            <button type="button" onClick={() => setShowGraph(true)} style={{ marginTop: 16, padding: '8px 14px', borderRadius: 8, border: '1px solid var(--accent-gold)', background: 'transparent', color: 'var(--accent-gold)', cursor: 'pointer', fontWeight: 700 }}>
              Open knowledge graph
            </button>
          </div>
        )}

        {/* BULLS VS BEARS TAB */}
        {activeTab === 'bulls-bears' && (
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
                // PR-T: a missing observation is UNAVAILABLE — it is not a
                // negative signal (the old chip printed NEGATIVE red).
                const hasData = te.stockVal !== null && te.sectorAvg !== null;
                const good = hasData && te.stockVal !== null && te.sectorAvg !== null && (te.higherIsBetter ? te.stockVal > te.sectorAvg : te.stockVal < te.sectorAvg);
                return (
                  <div key={i} style={{ marginBottom: 14, padding: 16, background: 'rgba(17,24,39,0.8)', border: `1px solid ${!hasData ? 'rgba(100,116,139,0.4)' : good ? 'rgba(34,197,94,0.4)' : 'rgba(239,68,68,0.4)'}`, borderRadius: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                      <span style={{ fontSize: 13, fontWeight: 700, color: '#F1F5F9' }}>{te.metric}</span>
                      <div style={{ padding: '4px 12px', background: !hasData ? 'rgba(100,116,139,0.15)' : good ? 'rgba(34,197,94,0.15)' : 'rgba(239,68,68,0.15)', color: !hasData ? 'var(--text-muted)' : good ? '#22C55E' : '#EF4444', borderRadius: 6, fontSize: 11, fontWeight: 700 }}>
                        {!hasData ? 'UNAVAILABLE' : good ? 'POSITIVE' : 'NEGATIVE'}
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

      {/* cross-asset-evidence-and-copy: the metric-level Evidence Drawer —
          the shared 9-field records for whatever [data-evidence] control the
          viewer opened (the stock detail's own drawer shape). */}
      <EvidenceDrawer
        open={evidenceDrawer !== null}
        title={evidenceDrawer?.title ?? 'Evidence'}
        onClose={() => setEvidenceDrawer(null)}
      >
        <EvidenceRecordList records={evidenceDrawer?.records ?? []} />
      </EvidenceDrawer>
    </div>
  );
}
