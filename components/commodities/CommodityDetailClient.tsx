'use client';

// components/commodities/CommodityDetailClient.tsx — the /commodities/[symbol]
// page as the v8.8.4 Commodity instrument research workspace.
//
// One canonical instrument per workspace (C34): the identity header names the
// registry instrument (`.asset-ws-hero`, one <h2> with the instrument name);
// the anchor strip (Chart · Metrics · Research · Evidence · Research Chat) is
// the stock detail's shared AnchorNav; section 1 is the chart workspace fed by
// the symbol bundle (/api/commodity-detail — the only surface that shows bundle
// numbers); the former tabbed modules stay mounted, byte for byte, as the
// Research section (nothing deleted, every pinned C35 hook kept).
//
// C35 (2026-12-25): the only price the header may publish is an OBSERVATION.
// observedPrice() answers with a number for live/cached and null for
// static/derived/unavailable, so the registry row (commodity.price) stays out
// of the header, the 52-week maths, the cost margin and the chart — and the
// state word travels with the number instead of being implied. A DERIVED
// figure (the MCX rows) is shown under its own DERIVED badge only.
//
// v8.8.4: the identity header shows the absolute and the percent change as TWO
// separate values (C36) and names the instrument's kind, unit, currency and
// Yahoo continuous contract.

import { useState, useEffect } from 'react';
import { useLanguage } from '../../lib/language';
import Link from 'next/link';
import type { CommodityData as Commodity } from '../../data/markets';
import { usePrice } from '../../hooks/useLivePrices';
import type { UniversalAsset } from '../../lib/types/asset';
import { AssetPriceChart } from '../terminal/AssetPriceChart';
import { AssetTerminal } from '../terminal/AssetTerminal';
import { formatIstStamp, observedPrice, presentationState, statusLabel } from '@/lib/pricePresentation';
import { adaptCommodity } from '../../lib/adapters/commodityAdapter';
import { COMMODITY_GURUS } from '../../lib/gurus/commodity';
import GuruHeuristicNote from '../shared/GuruHeuristicNote';
import SimulatedPersonaChip from '../shared/SimulatedPersonaChip';
import type { GuruOutputType } from '../../lib/gurus/gate';
import { guruCategory } from '../../lib/gurus/gate'; // R3: verdicts served by /api/gurus
import { currencyForUnit, type CommodityInstrument } from '@/lib/commodityDetail/constants';
import { CommodityWorkspaceLazy } from '@/components/commodityWorkspace/CommodityWorkspaceLazy';
import { CommodityAnchorNav } from '@/components/commodityWorkspace/CommodityAnchorNav';
import { CommodityEvidenceSection } from '@/components/commodityWorkspace/CommodityEvidenceSection';
import { CommodityChatSection } from '@/components/commodityWorkspace/CommodityChatSection';
import '@/components/commodityWorkspace/commodityWorkspace.css';

// The four former tabs — now the Research anchor's modules, in the same order
// with the same labels.
const TABS = [
  { id: 'overview',   label: 'Overview',       desc: 'Price & Fundamentals'         },
  { id: 'technical',  label: 'Technicals',     desc: 'Indicators & Signals'         },
  { id: 'wisdom',     label: 'Rishi Wisdom',   desc: 'Commodity Philosopher Scores' },
  { id: 'knowledge',  label: 'Knowledge Graph', desc: 'Bulls vs Bears & Edge'       },
];

/** The identity sub-line's label for how the registry row is served. */
const KIND_LABEL: Record<CommodityInstrument['instrument_kind'], string> = {
  continuous_front_month_future: 'Continuous front-month future',
  mcx_derived_usd_inr: 'MCX-derived · international future × USD/INR',
  mcx_no_benchmark: 'MCX contract · no benchmark feed connected',
};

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
function signalColor(signal: string) {
  if (signal === 'FAVORABLE' || signal === 'STRONGLY FAVORABLE' || signal === 'POSITIVE' || signal === 'UPTREND') return '#22C55E';
  if (signal === 'UNFAVORABLE') return '#EF4444';
  return '#D4AF37';
}

export interface CommodityDetailClientProps {
  commodity: Commodity;
  /** The former tabbed modules now live under the Research anchor; which one is open first. */
  defaultTab?: string;
  /** The workspace's one canonical instrument (resolved server-side by
   *  lib/commodityDetail/instruments — that resolver is server-only). A
   *  caller that passes none gets the registry row's identity only (the
   *  cents/derived facts then arrive inside the bundle instead). */
  instrument?: CommodityInstrument;
}

const registryInstrument = (c: Commodity): CommodityInstrument => ({
  instrument_id: c.symbol, symbol: c.symbol, name: c.name, category: c.category, unit: c.unit,
  currency: currencyForUnit(c.unit), instrument_kind: 'continuous_front_month_future',
  yahoo_instrument: null, requires_cents_normalisation: false,
});

export function CommodityDetailClient({ commodity, defaultTab = 'overview', instrument: resolved }: CommodityDetailClientProps) {
  // v8.8.4: the identity header and the legacy analytics read the SAME registry
  // observation they always read (usePrice); the chart workspace fetches its
  // own symbol bundle and is the only surface that shows bundle numbers.
  const instrument = resolved ?? registryInstrument(commodity);
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState(defaultTab);
  const [showGraph, setShowGraph] = useState(false);

  const { price: livePriceData } = usePrice(commodity.symbol);
  // C35 (2026-12-25): the only price this page may publish is an OBSERVATION.
  // observedPrice() answers with a number for live/cached and null for
  // static/derived/unavailable, so the registry row (commodity.price) stays
  // out of the header, the 52-week maths, the cost margin and the chart — and
  // the state word travels with the number instead of being implied.
  const observed = observedPrice(livePriceData);
  const state = presentationState(livePriceData);
  const displayChange = typeof livePriceData?.changePercent24h === 'number' ? livePriceData.changePercent24h : null;
  // C36: the absolute and the percent move are two channels — one is never
  // derived from the other for display.
  const displayChangeAbs = typeof livePriceData?.changeAbs === 'number' && Number.isFinite(livePriceData.changeAbs) ? livePriceData.changeAbs : null;
  // A DERIVED figure (the MCX rows) is shown under its DERIVED badge only; it never
  // enters the analytics below (observedPrice answers null for it).
  const derivedValue = state === 'derived' && typeof livePriceData?.price === 'number' && livePriceData.price > 0 ? livePriceData.price : null;
  const heroValue = observed ?? derivedValue;
  const liveCommodity = {
    ...commodity,
    price: observed,
    changePct: displayChange,
    change: livePriceData?.change ?? null,
  }; // R3 (round 2): guru verdicts come from /api/gurus (server-computed).
  // P0-5 (round 47): the wire carries the record's dataQuality. FD-23
  // (11 Oct 2026): on reference data the wire serves the heuristic-
  // reference output — score + P0-6 category + the founder's label; the
  // verdict content stays withheld.
  const [verdicts, setVerdicts] = useState<Array<{
    id: string; name: string; outputType: GuruOutputType;
    score: number | null; category: string | null; label: string;
    insight?: string;
    comps?: Array<{ label: string; v: number; wt: number; detail: string }>;
  }> | null>(null);
  const [recordQuality, setRecordQuality] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/gurus?kind=commodity&symbol=${encodeURIComponent(commodity.symbol)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled) return;
        if (Array.isArray(d?.gurus)) setVerdicts(d.gurus);
        if (typeof d?.dataQuality === 'string') setRecordQuality(d.dataQuality);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [commodity.symbol]);

  const rishiScores = (verdicts ?? []).map(v => {
    const meta = COMMODITY_GURUS.find(g => g.id === v.id);
    return {
      name: v.name,
      initials: meta?.initials ?? v.name.slice(0, 2).toUpperCase(),
      framework: meta?.framework ?? '',
      focus: meta?.focus ?? '',
      bio: meta?.bio ?? '',
      result: { outputType: v.outputType, score: v.score, category: v.category, label: v.label, insight: v.insight ?? '', comps: v.comps ?? [] },
    };
  });
  const validScores = rishiScores.filter(r => r.result.score !== null); // T11: insufficient data excluded
  // P0-5 + rule 16: no valid scorer results -> NULL ("no verdict"), never
  // a neutral 0 — "Rishi Consensus: 0/100" was a fabricated zero score.
  // The gate nulls every seed-quality verdict, so this is the live state
  // until live-sourced indicators land.
  const avgScore: number | null = validScores.length > 0
    ? Math.round(validScores.reduce((s, r) => s + (r.result.score as number), 0) / validScores.length)
    : null;

  // FD-23: the P0-6 category of the heuristic average (null with avg), the
  // heuristic state flag, and the withheld-verdict summary line.
  const avgCategory = avgScore === null ? null : guruCategory(avgScore);
  const anyHeuristic = rishiScores.some(r => r.result.outputType === 'heuristic-reference');
  const insightLine = (r: { result: { insight: string; category: string | null } }) =>
    r.result.insight || (r.result.category !== null ? `Heuristic category: ${r.result.category}` : '—');

  // Commit 4 (audit 2026-12): the UniversalAsset is built by the ONE
  // commodityAdapter (lib/adapters) — live price/change observations
  // override the seed values on the adapter output, keeping the honest
  // null state (rule 16) instead of hand-rolling the shape inline.
  // C35: without an observation there is no asset to chart. UniversalAsset.price
  // is non-nullable, so a missing observation withholds the panels rather than
  // filling them with a reference number.
  const chartAsset: UniversalAsset | null = observed === null ? null : {
    ...adaptCommodity(commodity),
    price: observed,
    change24h: displayChange,
  };

  // S0G-2: seed rows carry null 52W bounds; position is null until observed.
  const range52w = (commodity.high52w === null || commodity.low52w === null) ? null : commodity.high52w - commodity.low52w;
  // C35/C34/C36 (2026-12-25): a 52-week position is a statistic over ONE series.
  // Here the price is an observation from the price channel and the band is a row
  // from the registry reference table — different sources — and the wire carries
  // no per-entry unit (the unit is the instrument table's, see
  // hooks/useLivePrices.ts). So the only scale comparison available without
  // inventing a magnitude window is CONTAINMENT: is the observed price inside the
  // band at all? A genuine 0.68 $/lb cotton observation against a 72-95 $/lb band
  // is ~100x off and used to render "At -310% of 52-week range" with a
  // width:-310% bar — two numbers from different sources, not a position.
  // Outside the band nothing is quantified and both numbers are shown, so the gap
  // stays visible. (A genuine breakout above the band is withheld too —
  // conservative on purpose; a real position needs a band that is itself an
  // observation of the same series. Follow-up, not a silent assumption.)
  const outsideBand = observed !== null && commodity.low52w !== null && commodity.high52w !== null
    && (range52w === null || range52w <= 0 || observed < commodity.low52w || observed > commodity.high52w);
  const pos52w: number | null = (range52w === null || outsideBand || observed === null || commodity.low52w === null)
    ? null
    : ((observed - commodity.low52w) / range52w) * 100;
  const pos52wReason = observed === null
    ? `No price observation for ${commodity.symbol} — no 52-week position is published.`
    : range52w === null || commodity.low52w === null || commodity.high52w === null
      ? `No reference 52-week range for ${commodity.symbol} — no position is published.`
      : outsideBand && observed !== null
        ? `Observed ${observed.toLocaleString('en-US', { maximumFractionDigits: 4 })} ${commodity.unit} is outside the reference 52-week band (${commodity.low52w!.toLocaleString()}-${commodity.high52w!.toLocaleString()} ${commodity.unit}). The band is reference data, not an observation of this price, so no position is published.`
        : '';

  // Knowledge graph data
  const bulls = rishiScores.filter(r => r.result.score !== null && r.result.score >= 65);
  const bears = rishiScores.filter(r => r.result.score !== null && r.result.score < 45);
  const neutrals = rishiScores.filter(r => r.result.score !== null && r.result.score >= 45 && r.result.score < 65);
  // Technical edge vs commodity benchmarks
  // NOTE: For commodities, stock-style RSI/SMA/MACD are low-utility without a true OHLC history pipeline.
  // We instead show commodity-specific fundamentals that matter most: curve structure, inventories, supercycle, cost, seasonality, USD sensitivity.
  const productionCost = commodity.productionCost ?? null;
  const costMargin = commodity.costMargin ??
    (observed !== null && productionCost !== null && productionCost > 0
      ? Number((((observed - productionCost) / productionCost) * 100).toFixed(1))
      : undefined);

  const technicalEdge = [
    ...(commodity.contango !== undefined && commodity.contango !== null ? [{
      metric: 'Contango/Backwardation',
      stockVal: commodity.contango,           // signed (%); negative = backwardation (bullish structure)
      sectorAvg: 0,
      unit: '%',
      higherIsBetter: false,
      insight: commodity.contango > 1
        ? `${commodity.contango.toFixed(1)}% contango — curve suggests oversupply / weak spot demand`
        : commodity.contango < -1
          ? `${Math.abs(commodity.contango).toFixed(1)}% backwardation — tight supply / strong spot demand`
          : 'Flat curve — balanced supply/demand',
    }] : []),

    ...(commodity.inventoryVs5YAvg !== undefined && commodity.inventoryVs5YAvg !== null ? [{
      metric: 'Inventory vs 5Y Avg',
      stockVal: commodity.inventoryVs5YAvg,   // signed (%); negative = tight (bullish)
      sectorAvg: 0,
      unit: '%',
      higherIsBetter: false,
      insight: commodity.inventoryVs5YAvg < -10
        ? `Inventories ${Math.abs(commodity.inventoryVs5YAvg)}% below avg — squeeze risk`
        : commodity.inventoryVs5YAvg > 10
          ? `Inventories ${commodity.inventoryVs5YAvg}% above avg — oversupply`
          : `Near normal inventories (${commodity.inventoryDays ?? 'n/a'} days)`,
    }] : []),

    ...(commodity.supercycleScore !== undefined && commodity.supercycleScore !== null ? [{
      metric: 'Supercycle Position (Rogers)',
      stockVal: commodity.supercycleScore,    // 0-100
      sectorAvg: 50,
      unit: '',
      higherIsBetter: true,
      insight: commodity.supercyclePhase === 'early'
        ? 'Early-cycle — accumulation phase'
        : commodity.supercyclePhase === 'mid'
          ? 'Mid-cycle — fundamentals support continuation'
          : commodity.supercyclePhase === 'late'
            ? 'Late-cycle — exhaustion risk; consider de-risking'
            : commodity.supercyclePhase === 'decline'
              ? 'Decline — wait for capitulation / supply cuts'
              : 'Cycle unknown',
    }] : []),

    ...(costMargin !== undefined && costMargin !== null ? [{
      metric: 'Price vs Production Cost',
      stockVal: costMargin,                  // %
      sectorAvg: 20,
      unit: '%',
      higherIsBetter: false,                 // lower margin = closer to cost (often better forward returns)
      insight: commodity.productionCost
        ? `Breakeven ~${commodity.productionCost.toLocaleString()} ${commodity.unit}; margin ${costMargin.toFixed(0)}%`
        : `Cost margin ${costMargin.toFixed(0)}%`,
    }] : []),

    ...(commodity.seasonalityIndex !== undefined && commodity.seasonalityIndex !== null ? [{
      metric: 'Seasonality Strength',
      stockVal: commodity.seasonalityIndex,  // 0-100
      sectorAvg: 50,
      unit: '',
      higherIsBetter: true,
      insight: commodity.seasonalityIndex > 70
        ? 'Peak seasonal demand period'
        : commodity.seasonalityIndex < 40
          ? 'Off-season — historically weaker demand'
          : 'Normal seasonal conditions',
    }] : []),

    ...(commodity.usdCorrelation !== undefined && commodity.usdCorrelation !== null ? [{
      metric: 'USD Sensitivity (|corr|)',
      stockVal: Math.abs(commodity.usdCorrelation) * 100, // 0..100
      sectorAvg: 50,
      unit: '%',
      higherIsBetter: false,
      insight: `${commodity.usdCorrelation.toFixed(2)} correlation vs USD (DXY). Higher sensitivity = bigger USD-driven swings.`,
    }] : []),

    {
      metric: '52W Range Position',
      stockVal: pos52w,
      sectorAvg: 50,
      unit: '%',
      higherIsBetter: true,
      insight: pos52w === null
        ? (pos52wReason || '52W range position unavailable.')
        : pos52w > 70
        ? 'Near 52W high — strong momentum'
        : pos52w < 30
          ? 'Near 52W low — potential accumulation'
          : 'Mid-range — wait for breakout',
    },

    {
      metric: 'Momentum (1D)',
      stockVal: displayChange,
      sectorAvg: 0,
      unit: '%',
      higherIsBetter: true,
      // G6: an unobserved daily change is stated as such — never read as 0.
      insight: displayChange === null
        ? '1-day change not observed by the upstream'
        : displayChange > 2
        ? 'Strong daily momentum'
        : displayChange < -2
          ? 'Sharp decline — watch reversal / mean reversion'
          : 'Quiet day — consolidation',
    },
  ];

  const kindLabel = KIND_LABEL[instrument.instrument_kind];
  const yahooLabel = instrument.yahoo_instrument
    ? `Yahoo continuous contract ${instrument.yahoo_instrument}`
    : 'no Yahoo history instrument (derived row)';

  return (
    <div className="asset-native-workspace page-container" data-cw-instrument={commodity.symbol}>
      {/* v8.8.4 §09: the scroll-aware anchor strip over the five sections */}
      <CommodityAnchorNav />

      {/* Knowledge Graph Modal */}
      {/* Knowledge Graph Modal */}
      {showGraph && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', zIndex: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <div style={{ background: '#0A0F1C', border: '1px solid rgba(212,175,55,0.3)', borderRadius: 16, width: '100%', maxWidth: 900, maxHeight: '85vh', overflow: 'auto', padding: 32, position: 'relative' }}>
            <button onClick={() => setShowGraph(false)} style={{ position: 'absolute', top: 16, right: 16, background: 'rgba(239,68,68,0.1)', border: '1px solid #EF4444', color: '#EF4444', borderRadius: 6, padding: '6px 12px', cursor: 'pointer', fontSize: 12, fontWeight: 700 }}>
              CLOSE
            </button>
            <div style={{ fontSize: 14, fontWeight: 700, color: '#D4AF37', marginBottom: 24 }}>
              {commodity.name} — {t("kg.knowledgeGraph")}
            </div>

            {/* Bulls vs Bears */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 24 }}>
              <div style={{ background: 'rgba(34,197,94,0.05)', border: '1px solid rgba(34,197,94,0.3)', borderRadius: 12, padding: 16 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#22C55E', marginBottom: 12 }}>
                  {t("kg.bullCase")} ({bulls.length})
                </div>
                {bulls.length === 0 && <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{t("kg.noBulls")}</div>}
                {bulls.map((r, i) => (
                  <div key={i} style={{ marginBottom: 12, padding: 12, background: 'rgba(34,197,94,0.05)', borderRadius: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                      <span style={{ fontSize: 13, fontWeight: 700, color: '#F8FAFC' }}>{r.name}</span>
                      <span style={{ fontSize: 14, color: '#22C55E', fontWeight: 700 }}>{scoreDisp(r.result.score)}</span>
                    </div>
                    <div style={{ fontSize: 11, color: '#94A3B8' }}>{insightLine(r)}</div>
                    <div style={{ fontSize: 10, color: 'var(--text-muted)', fontStyle: 'italic', marginTop: 6, borderLeft: '2px solid #22C55E', paddingLeft: 8 }}>{r.framework}</div>
                  </div>
                ))}
              </div>
              <div style={{ background: 'rgba(239,68,68,0.05)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 12, padding: 16 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#EF4444', marginBottom: 12 }}>
                  {t("kg.bearCase")} ({bears.length})
                </div>
                {bears.length === 0 && <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{t("kg.noBears")}</div>}
                {bears.map((r, i) => (
                  <div key={i} style={{ marginBottom: 12, padding: 12, background: 'rgba(239,68,68,0.05)', borderRadius: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                      <span style={{ fontSize: 13, fontWeight: 700, color: '#F8FAFC' }}>{r.name}</span>
                      <span style={{ fontSize: 14, color: '#EF4444', fontWeight: 700 }}>{scoreDisp(r.result.score)}</span>
                    </div>
                    <div style={{ fontSize: 11, color: '#94A3B8' }}>{insightLine(r)}</div>
                    <div style={{ fontSize: 10, color: 'var(--text-muted)', fontStyle: 'italic', marginTop: 6, borderLeft: '2px solid #EF4444', paddingLeft: 8 }}>{r.framework}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Technical Edge */}
            <div style={{ fontSize: 11, fontWeight: 700, color: '#D4AF37', marginBottom: 16 }}>COMMODITY FUNDAMENTALS</div>
            {technicalEdge.map((te, i) => {
              // G6: null stockVal (unobserved) renders '—' with a neutral
              // bar — it is never compared or coerced to 0.
              const delta = te.stockVal === null ? null : te.stockVal - te.sectorAvg;
              const outperforming = delta === null ? null : (te.higherIsBetter ? delta > 0 : delta < 0);
              return (
                <div key={i} style={{ background: 'rgba(17,24,39,0.8)', border: `1px solid ${outperforming === null ? 'rgba(100,116,139,0.3)' : outperforming ? 'rgba(34,197,94,0.3)' : 'rgba(239,68,68,0.3)'}`, borderRadius: 10, padding: 14, marginBottom: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: '#F8FAFC' }}>{te.metric}</span>
                    <span style={{ fontSize: 12, color: outperforming === null ? 'var(--text-muted)' : outperforming ? '#22C55E' : '#EF4444', fontWeight: 700 }}>
                      {te.stockVal === null ? '—' : `${te.stockVal.toFixed(1)}${te.unit}`}
                    </span>
                  </div>
                  <div style={{ height: 6, background: 'rgba(51,65,85,0.5)', borderRadius: 3, marginBottom: 8, overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: te.stockVal === null ? '0%' : Math.min(100, Math.max(0, Math.abs(te.stockVal))) + '%', background: outperforming === null ? '#64748B' : outperforming ? '#22C55E' : '#EF4444', borderRadius: 3 }} />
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

      {/* Identity header (v8.8.4): one canonical instrument. Structure follows the live equity
          exemplar (/stock/[symbol]), where the page's ONE <h1> is the instrument name: a single
          breadcrumb with the back link in the same row, and no eyebrow repeating the breadcrumb. */}
      <header className="asset-ws-hero" data-cw-hero>
        <div className="cw-head">
          <nav className="cw-crumb" aria-label="Breadcrumb">
            <Link href="/" style={{ color: 'var(--accent-gold)', textDecoration: 'none' }}>RISHI TERMINAL</Link>
            {' / '}
            <Link href="/commodities" style={{ color: 'var(--accent-gold)', textDecoration: 'none' }}>COMMODITIES</Link>
            {' / '}
            <span aria-current="page">{commodity.symbol}</span>
          </nav>
          <Link className="sdw-btn sdw-back" href="/commodities">← Back to Commodities</Link>
        </div>
        <div>
          <h1 className="asset-ws-name">
            <span style={{ fontSize: 26, marginRight: 8 }} aria-hidden="true">{commodity.emoji}</span>
            {commodity.name}
            <span className="cw-sym">{commodity.symbol}</span>
          </h1>
          <p className="cw-sub" data-cw-instrument-line>
            {kindLabel} · {instrument.unit} · {instrument.currency ?? '—'} · {yahooLabel}
          </p>
          <div style={{ display: 'flex', gap: 16, fontSize: 12, color: 'var(--text-muted)', fontFamily: 'monospace' }}>
            <span>{commodity.category}</span>
            <span>|</span>
            <span>Global</span>
            <span>|</span>
            <span style={{ color: avgScore === null ? 'var(--text-muted)' : scoreColor(avgScore), fontWeight: 600 }}>Rishi Consensus: {avgScore === null ? '— No Verdict' : avgScore + '/100' + (anyHeuristic ? ' — heuristic reference' : '')}</span>
          </div>
        </div>
        <div className="cw-quoterow" style={{ textAlign: 'left' }}>
          <div className="cw-quotebox">
            <div className="cw-price" data-testid="commodity-workspace-value">
              {heroValue !== null ? (
                <>
                  {heroValue.toLocaleString('en-US', { maximumFractionDigits: 2 })}
                  <span className="cw-price-unit">{commodity.unit}</span>
                </>
              ) : '—'}
            </div>
            {/* C36: two separate values — absolute and percent are never one another */}
            <div className="cw-changes">
              <span className="cw-change-pair">
                <span>{t('commodityWorkspace.changeAbs')}</span>
                <span className={displayChangeAbs !== null && displayChangeAbs < 0 ? 'cw-change-value cw-down' : 'cw-change-value cw-up'}>
                  {displayChangeAbs === null ? '—' : `${displayChangeAbs >= 0 ? '+' : '−'}${Math.abs(displayChangeAbs).toLocaleString('en-US', { maximumFractionDigits: 2 })} ${commodity.unit}`}
                </span>
              </span>
              <span className="cw-change-pair">
                <span>{t('commodityWorkspace.changePct')}</span>
                <span className={displayChange !== null && displayChange < 0 ? 'cw-change-value cw-down' : 'cw-change-value cw-up'}>
                  {displayChange === null ? '—' : `${displayChange >= 0 ? '+' : '−'}${Math.abs(displayChange).toFixed(2)}%`}
                </span>
              </span>
            </div>
            <div className="cw-stamp" data-testid="commodity-price-state" style={{ fontSize: 10, fontFamily: 'monospace', color: 'var(--text-muted)', letterSpacing: 0.5 }}>
              {statusLabel(state, livePriceData?.source ?? null)}
            </div>
            {/* C35: a replayed observation keeps ITS OWN timestamp — the page
                never stamps itself with the render time. */}
            {livePriceData?.lastUpdated ? (
              <div data-testid="commodity-observed-at" style={{ fontSize: 10, fontFamily: 'monospace', color: 'var(--text-muted)' }}>
                Observed {formatIstStamp(new Date(livePriceData.lastUpdated))}
              </div>
            ) : null}
          </div>
        </div>
      </header>

      {/* 1 · Chart: the v8.8.4 chart workspace (intervals, modes, chart, rail, metrics) */}
      <section id="cw-sec-chart" className="sd-chart-host" aria-label="Chart">
        <CommodityWorkspaceLazy symbol={commodity.symbol} instrument={instrument} />
      </section>

      {/* 3 · Research: the former tabbed modules, mounted as they were */}
      <section id="cw-sec-research" className="sd-section" aria-labelledby="cw-h-research">
        <div className="sd-sec-head">
          <div><span className="lbl">3 · {t('commodityWorkspace.nav.research')}</span><h2 id="cw-h-research">{commodity.name} · {t('commodityWorkspace.researchModules')}</h2></div>
        </div>
      {/* Tab Bar (v8.8.4: the row scrolls on narrow viewports instead of
          running past the workspace edge) */}
      <div style={{ borderBottom: '1px solid var(--border-primary)', background: 'var(--bg-secondary)', position: 'sticky', top: 0, zIndex: 30 }}>
        <div className="content-wrapper">
          <div style={{ display: 'flex', gap: 0, overflowX: 'auto', scrollbarWidth: 'thin' }}>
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
              <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 3, marginBottom: 12 }}>3 COMMODITY RISHI CONSENSUS · HEURISTIC REFERENCE</div>
              <div style={{ fontSize: 8, color: 'var(--text-muted)', letterSpacing: 1, marginBottom: 12, opacity: 0.8 }}>Deterministic heuristic reference scores — not the canonical Rishi consensus engine (lib/scoring). Rishi names mark simulated lenses on public frameworks — Jim Rogers, Daniel Yergin and Rick Rule are real analysts, and these scores are NOT their views.</div>
              {/* FD-23: the founder's label + provenance on the consensus
                  card whenever it shows heuristic-reference scores. */}
              {anyHeuristic && (
                <div style={{ marginBottom: 16, textAlign: 'center' }}>
                  <GuruHeuristicNote />
                </div>
              )}
              <div style={{ fontSize: 80, fontWeight: 900, fontFamily: 'monospace', color: avgScore === null ? 'var(--text-muted)' : scoreColor(avgScore), lineHeight: 1 }}>{avgScore === null ? '—' : avgScore}</div>
              <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 8 }}>
                {avgScore === null
                  ? (recordQuality === 'seed' || recordQuality === 'missing'
                      ? 'No Verdict — the indicator inputs are static reference data'
                      : 'No Verdict — no valid scorer results')
                  : avgCategory}
              </div>
              <div style={{ display: 'flex', justifyContent: 'center', gap: 24, marginTop: 24 }}>
                {rishiScores.map(r => (
                  <div key={r.name} style={{ textAlign: 'center' }}>
                    <div style={{ width: 48, height: 48, borderRadius: '50%', background: scoreBgN(r.result.score), border: `2px solid ${scoreColorN(r.result.score)}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700, color: scoreColorN(r.result.score), margin: '0 auto 6px' }}>{r.initials}</div>
                    <div style={{ fontSize: 16, fontWeight: 700, color: scoreColorN(r.result.score) }}>{scoreDisp(r.result.score)}</div>
                    <div style={{ fontSize: 9, color: 'var(--text-muted)' }}>{r.name}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Commodity Native Fundamentals */}
            <div className="card-sacred" style={{ padding: 24 }}>
              <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 20 }}>COMMODITY FUNDAMENTALS</div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }}>
                {commodity.contango !== undefined && commodity.contango !== null && (
                  <div style={{
                    padding: 18,
                    borderRadius: 10,
                    background: commodity.contango < -1 ? 'rgba(34,197,94,0.06)' : commodity.contango > 1 ? 'rgba(239,68,68,0.06)' : 'rgba(212,175,55,0.06)',
                    border: `1px solid ${commodity.contango < -1 ? 'rgba(34,197,94,0.3)' : commodity.contango > 1 ? 'rgba(239,68,68,0.3)' : 'rgba(212,175,55,0.3)'}`
                  }}>
                    <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 8 }}>CURVE STRUCTURE</div>
                    <div style={{ fontSize: 22, fontWeight: 700, fontFamily: 'monospace', color: commodity.contango < -1 ? '#22C55E' : commodity.contango > 1 ? '#EF4444' : '#D4AF37', marginBottom: 4 }}>
                      {commodity.contango < 0 ? '' : '+'}{commodity.contango.toFixed(2)}%
                    </div>
                    <div style={{ fontSize: 11, fontWeight: 700, marginBottom: 6, color: commodity.contango < -1 ? '#22C55E' : commodity.contango > 1 ? '#EF4444' : '#D4AF37' }}>
                      {commodity.contango < -1 ? 'BACKWARDATION' : commodity.contango > 1 ? 'CONTANGO' : 'FLAT CURVE'}
                    </div>
                    <div style={{ fontSize: 10, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                      {commodity.contango < -1 ? 'Tight spot supply — strong immediate demand signal' : commodity.contango > 1 ? 'Oversupply — carry cost erodes forward returns' : 'Balanced supply/demand in futures market'}
                    </div>
                  </div>
                )}

                {commodity.inventoryVs5YAvg !== undefined && commodity.inventoryVs5YAvg !== null && (
                  <div style={{
                    padding: 18,
                    borderRadius: 10,
                    background: commodity.inventoryVs5YAvg < -10 ? 'rgba(34,197,94,0.06)' : commodity.inventoryVs5YAvg > 10 ? 'rgba(239,68,68,0.06)' : 'rgba(212,175,55,0.06)',
                    border: `1px solid ${commodity.inventoryVs5YAvg < -10 ? 'rgba(34,197,94,0.3)' : commodity.inventoryVs5YAvg > 10 ? 'rgba(239,68,68,0.3)' : 'rgba(212,175,55,0.3)'}`
                  }}>
                    <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 8 }}>INVENTORY TIGHTNESS</div>
                    <div style={{ fontSize: 22, fontWeight: 700, fontFamily: 'monospace', color: commodity.inventoryVs5YAvg < -10 ? '#22C55E' : commodity.inventoryVs5YAvg > 10 ? '#EF4444' : '#D4AF37', marginBottom: 4 }}>
                      {commodity.inventoryVs5YAvg >= 0 ? '+' : ''}{commodity.inventoryVs5YAvg}% vs 5Y
                    </div>
                    <div style={{ fontSize: 11, fontWeight: 700, marginBottom: 6, color: commodity.inventoryVs5YAvg < -10 ? '#22C55E' : commodity.inventoryVs5YAvg > 10 ? '#EF4444' : '#D4AF37' }}>
                      {commodity.inventoryVs5YAvg < -10 ? 'TIGHT SUPPLY' : commodity.inventoryVs5YAvg > 10 ? 'OVERSUPPLY' : 'NORMAL'}
                    </div>
                    <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                      {commodity.inventoryDays ?? 'n/a'} days supply on hand
                    </div>
                  </div>
                )}

                {commodity.productionCost !== undefined && commodity.productionCost !== null && (
                  <div style={{
                    padding: 18,
                    borderRadius: 10,
                    background: 'rgba(212,175,55,0.06)',
                    border: '1px solid rgba(212,175,55,0.3)'
                  }}>
                    <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 8 }}>PRODUCTION COST</div>
                    <div style={{ fontSize: 22, fontWeight: 700, fontFamily: 'monospace', color: '#D4AF37', marginBottom: 4 }}>
                      {commodity.productionCost.toLocaleString()} {commodity.unit}
                    </div>
                    {/* S0G audit: an unavailable margin says so — never a
                        fabricated "0% above breakeven". */}
                    <div style={{ fontSize: 11, fontWeight: 700, marginBottom: 6, color: costMargin === undefined || costMargin === null ? 'var(--text-muted)' : costMargin > 30 ? '#22C55E' : costMargin < 5 ? '#EF4444' : '#D4AF37' }}>
                      {costMargin === undefined || costMargin === null ? 'MARGIN UNAVAILABLE' : `${costMargin.toFixed(0)}% ABOVE BREAKEVEN`}
                    </div>
                    <div style={{ fontSize: 10, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                      {costMargin === undefined || costMargin === null
                        ? 'No live price or reference margin for this row — unavailable, never estimated.'
                        : costMargin > 30 ? 'Producers highly profitable — watch for supply response' : costMargin < 5 ? 'Near breakeven — supply cuts likely' : 'Marginal profitability zone'}
                    </div>
                  </div>
                )}

                {commodity.seasonalityIndex !== undefined && commodity.seasonalityIndex !== null && (
                  <div style={{
                    padding: 18,
                    borderRadius: 10,
                    background: commodity.seasonalityIndex > 70 ? 'rgba(34,197,94,0.06)' : commodity.seasonalityIndex < 40 ? 'rgba(239,68,68,0.06)' : 'rgba(212,175,55,0.06)',
                    border: `1px solid ${commodity.seasonalityIndex > 70 ? 'rgba(34,197,94,0.3)' : commodity.seasonalityIndex < 40 ? 'rgba(239,68,68,0.3)' : 'rgba(212,175,55,0.3)'}`
                  }}>
                    <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 8 }}>SEASONALITY</div>
                    <div style={{ fontSize: 22, fontWeight: 700, fontFamily: 'monospace', color: commodity.seasonalityIndex > 70 ? '#22C55E' : commodity.seasonalityIndex < 40 ? '#EF4444' : '#D4AF37', marginBottom: 4 }}>
                      {commodity.seasonalityIndex}/100
                    </div>
                    <div style={{ height: 6, background: 'rgba(51,65,85,0.5)', borderRadius: 3, marginBottom: 6, overflow: 'hidden' }}>
                      <div style={{
                        height: '100%',
                        width: `${commodity.seasonalityIndex}%`,
                        background: commodity.seasonalityIndex > 70 ? '#22C55E' : commodity.seasonalityIndex < 40 ? '#EF4444' : '#D4AF37',
                        borderRadius: 3
                      }} />
                    </div>
                    <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                      {commodity.seasonalityIndex > 70 ? 'Peak demand season — historically bullish window' : commodity.seasonalityIndex < 40 ? 'Off-season — subdued demand expected' : 'Normal seasonal conditions'}
                    </div>
                  </div>
                )}

                {commodity.supercycleScore !== undefined && commodity.supercycleScore !== null && (
                  <div style={{
                    padding: 18,
                    borderRadius: 10,
                    background: commodity.supercycleScore > 70 ? 'rgba(34,197,94,0.06)' : commodity.supercycleScore < 40 ? 'rgba(239,68,68,0.06)' : 'rgba(212,175,55,0.06)',
                    border: `1px solid ${commodity.supercycleScore > 70 ? 'rgba(34,197,94,0.3)' : commodity.supercycleScore < 40 ? 'rgba(239,68,68,0.3)' : 'rgba(212,175,55,0.3)'}`
                  }}>
                    <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 8 }}>SUPERCYCLE (JIM ROGERS)</div>
                    <div style={{ fontSize: 22, fontWeight: 700, fontFamily: 'monospace', color: commodity.supercycleScore > 70 ? '#22C55E' : commodity.supercycleScore < 40 ? '#EF4444' : '#D4AF37', marginBottom: 4 }}>
                      {commodity.supercycleScore}/100
                    </div>
                    <div style={{ fontSize: 11, fontWeight: 700, marginBottom: 6, textTransform: 'uppercase', color: commodity.supercycleScore > 70 ? '#22C55E' : commodity.supercycleScore < 40 ? '#EF4444' : '#D4AF37' }}>
                      {commodity.supercyclePhase ?? 'Unknown'} phase
                    </div>
                    <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                      {commodity.supercyclePhase === 'early' ? 'Best accumulation zone — lowest risk entry' : commodity.supercyclePhase === 'mid' ? 'Momentum phase — ride the trend' : commodity.supercyclePhase === 'late' ? 'Exhaustion risk — reduce exposure' : 'Wait for capitulation and supply cuts'}
                    </div>
                  </div>
                )}

                {commodity.usdCorrelation !== undefined && commodity.usdCorrelation !== null && (
                  <div style={{
                    padding: 18,
                    borderRadius: 10,
                    background: 'rgba(96,165,250,0.06)',
                    border: '1px solid rgba(96,165,250,0.3)'
                  }}>
                    <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 8 }}>USD / DXY SENSITIVITY</div>
                    <div style={{ fontSize: 22, fontWeight: 700, fontFamily: 'monospace', color: '#60a5fa', marginBottom: 4 }}>
                      {commodity.usdCorrelation.toFixed(2)}
                    </div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: '#60a5fa', marginBottom: 6 }}>
                      {Math.abs(commodity.usdCorrelation) > 0.6 ? 'HIGH USD SENSITIVITY' : Math.abs(commodity.usdCorrelation) > 0.3 ? 'MODERATE SENSITIVITY' : 'LOW SENSITIVITY'}
                    </div>
                    <div style={{ fontSize: 10, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                      {commodity.usdCorrelation < -0.6 ? 'USD weakness is a strong tailwind' : commodity.usdCorrelation < -0.3 ? 'Moderate inverse correlation — monitor DXY' : 'Weak USD linkage — other factors dominate'}
                    </div>
                  </div>
                )}
              </div>
            </div>
            {/* 52W Range — S0G audit: with no observed position there is NO
                marker at all (the old `pos52w ?? 0` drew a zero-position
                bar while the text said Unavailable — a visual zero the data
                never supported). The bar renders only when pos52w is real. */}
            <div className="card-sacred" style={{ padding: 24 }}>
              <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 16 }}>52-WEEK PRICE RANGE</div>
              <div style={{ position: 'relative', height: 48, background: 'var(--bg-secondary)', borderRadius: 8, overflow: 'hidden', marginBottom: 12 }}>
                {pos52w !== null ? (
                  <>
                    <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${pos52w}%`, background: scoreColor(pos52w), opacity: 0.15, borderRadius: '8px 0 0 8px' }} />
                    <div style={{ position: 'absolute', left: `calc(${pos52w}% - 2px)`, top: 0, bottom: 0, width: 4, background: scoreColor(pos52w) }} />
                  </>
                ) : null}
                <div style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', fontSize: 11, color: 'var(--text-muted)' }}>Low: {commodity.low52w === null ? 'Unavailable' : commodity.low52w.toLocaleString()}</div>
                <div style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', fontSize: 11, color: 'var(--text-muted)' }}>High: {commodity.high52w === null ? 'Unavailable' : commodity.high52w.toLocaleString()}</div>
              </div>
              <div style={{ textAlign: 'center', fontSize: 13, color: 'var(--text-secondary)' }}>
                {pos52w === null
                  ? <span>{pos52wReason}</span>
                  : <>At <strong style={{ color: scoreColor(pos52w) }}>{pos52w.toFixed(0)}%</strong> of 52-week range</>}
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

            {/* Price chart — C35: the heading states what the chart draws. */}
            <div className="card-sacred" style={{ padding: 24 }}>
              <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 16 }}>
                {observed === null
                  ? 'PRICE CHART — NO OBSERVATION'
                  : state === 'cached' ? 'LAST OBSERVED PRICE CHART' : 'LIVE PRICE CHART'}
              </div>
              {chartAsset === null ? (
                <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.6 }}>
                  Chart withheld for {commodity.symbol}: no observation is available for this
                  instrument, and a reference number is not a price series.
                </div>
              ) : (
                <>
                  {/* Universal asset header (Commit 4: adapters wired; the
                      AI-context disclosure shows the exact prompt block the
                      evidence pipeline assembles for this asset). */}
                  <AssetTerminal asset={chartAsset} />
                  {instrument.requires_cents_normalisation ? (
                    /* C34: /api/history serves this contract in US cents while this
                       page quotes dollars — a cents chart under a dollar unit is
                       never shown; the unit-coherent chart is the Chart section. */
                    <div data-cw-legacy-chart-withheld style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.6 }}>
                      Legacy chart withheld for {commodity.symbol}: the history endpoint serves
                      this contract in US cents while this page quotes {instrument.unit}. The
                      unit-coherent chart is the Chart section at the top of this page.
                    </div>
                  ) : (
                    <AssetPriceChart asset={chartAsset} />
                  )}
                </>
              )}
            </div>

                        {/* Commodity Fundamentals Signals */}
            <div className="card-sacred" style={{ padding: 24 }}>
              <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 16 }}>COMMODITY FUNDAMENTALS</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
                {[
                  ...(commodity.contango !== undefined && commodity.contango !== null ? [{
                    label: 'Curve',
                    value: `${commodity.contango >= 0 ? '+' : ''}${commodity.contango.toFixed(2)}%`,
                    signal: commodity.contango < -1 ? 'FAVORABLE' : commodity.contango > 1 ? 'UNFAVORABLE' : 'NEUTRAL'
                  }] : []),

                  ...(commodity.inventoryVs5YAvg !== undefined && commodity.inventoryVs5YAvg !== null ? [{
                    label: 'Inventory vs 5Y',
                    value: `${commodity.inventoryVs5YAvg >= 0 ? '+' : ''}${commodity.inventoryVs5YAvg.toFixed(0)}%`,
                    signal: commodity.inventoryVs5YAvg < -10 ? 'FAVORABLE' : commodity.inventoryVs5YAvg > 10 ? 'UNFAVORABLE' : 'NEUTRAL'
                  }] : []),

                  ...(costMargin !== undefined ? [{
                    label: 'Cost Margin',
                    value: `${costMargin.toFixed(0)}%`,
                    signal: costMargin < 10 ? 'FAVORABLE' : costMargin > 40 ? 'UNFAVORABLE' : 'NEUTRAL'
                  }] : []),

                  ...(commodity.seasonalityIndex !== undefined && commodity.seasonalityIndex !== null ? [{
                    label: 'Seasonality',
                    value: `${commodity.seasonalityIndex.toFixed(0)}/100`,
                    signal: commodity.seasonalityIndex > 70 ? 'FAVORABLE' : commodity.seasonalityIndex < 40 ? 'UNFAVORABLE' : 'NEUTRAL'
                  }] : []),

                  ...(commodity.supercycleScore !== undefined && commodity.supercycleScore !== null ? [{
                    label: 'Supercycle',
                    value: `${commodity.supercycleScore.toFixed(0)}/100`,
                    signal: commodity.supercycleScore > 70 ? 'FAVORABLE' : commodity.supercycleScore < 40 ? 'UNFAVORABLE' : 'NEUTRAL'
                  }] : []),

                  {
                    label: '52W Position',
                    value: pos52w !== null ? `${pos52w.toFixed(0)}%` : '—',
                    signal: pos52w !== null ? (pos52w > 70 ? 'FAVORABLE' : pos52w < 30 ? 'UNFAVORABLE' : 'NEUTRAL') : 'UNAVAILABLE'
                  },
                ].map(ind => (
                  <div key={ind.label} style={{ padding: 14, background: 'var(--bg-secondary)', borderRadius: 8, border: '1px solid var(--border-subtle)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                      <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{ind.label}</span>
                      <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 4, background: signalColor(ind.signal) + '20', color: signalColor(ind.signal) }}>{ind.signal}</span>
                    </div>
                    <div style={{ fontSize: 16, fontWeight: 700, fontFamily: 'monospace', color: 'var(--text-primary)' }}>{ind.value}</div>
                  </div>
                ))}
              </div>
            </div>
{/* Performance */}
            <div className="card-sacred" style={{ padding: 24 }}>
              <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 16 }}>PERFORMANCE</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 14 }}>
                {[
                  { label: '1D Change', value: displayChange === null ? '—' : `${displayChange >= 0 ? '+' : ''}${displayChange.toFixed(2)}%`, color: displayChange === null ? 'var(--text-muted)' : displayChange >= 0 ? '#22C55E' : '#EF4444' },
                  { label: 'From 52W Low', value: pos52w !== null && observed !== null && commodity.low52w !== null ? `+${((observed - commodity.low52w) / commodity.low52w * 100).toFixed(1)}%` : '—', color: '#22C55E' },
                  { label: 'From 52W High', value: pos52w !== null && observed !== null && commodity.high52w !== null ? `${((observed - commodity.high52w) / commodity.high52w * 100).toFixed(1)}%` : '—', color: '#EF4444' },
                  { label: '52W Avg', value: pos52w !== null && commodity.low52w !== null && commodity.high52w !== null ? `${((commodity.low52w + commodity.high52w) / 2).toFixed(2)} ${commodity.unit}` : '—', color: '#D4AF37' },
                ].map(p => (
                  <div key={p.label} style={{ padding: 14, background: 'var(--bg-secondary)', borderRadius: 8, border: '1px solid var(--border-subtle)' }}>
                    <div style={{ fontSize: 9, color: 'var(--text-muted)', marginBottom: 6, letterSpacing: 1 }}>{p.label.toUpperCase()}</div>
                    <div style={{ fontSize: 20, fontWeight: 700, fontFamily: 'monospace', color: p.color }}>{p.value}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Technical Edge Bars */}
            <div className="card-sacred" style={{ padding: 24 }}>
              <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 16 }}>COMMODITY FUNDAMENTALS ANALYSIS</div>
              {technicalEdge.map((te, i) => {
                // G6: null stockVal (unobserved) renders '—' — never compared as 0.
                const outperforming = te.stockVal === null ? null : (te.higherIsBetter ? te.stockVal > te.sectorAvg : te.stockVal < te.sectorAvg);
                const barWidth = te.stockVal === null ? 0 : Math.min(100, Math.max(0, Math.abs(te.stockVal)));
                return (
                  <div key={i} style={{ marginBottom: 16, padding: 14, background: 'var(--bg-secondary)', borderRadius: 8, border: `1px solid ${outperforming === null ? 'rgba(100,116,139,0.3)' : outperforming ? 'rgba(34,197,94,0.3)' : 'rgba(239,68,68,0.3)'}` }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                      <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)' }}>{te.metric}</span>
                      <span style={{ fontSize: 12, fontWeight: 700, color: outperforming === null ? 'var(--text-muted)' : outperforming ? '#22C55E' : '#EF4444' }}>{te.stockVal === null ? '—' : `${te.stockVal.toFixed(1)}${te.unit}`}</span>
                    </div>
                    <div style={{ height: 8, background: 'rgba(51,65,85,0.5)', borderRadius: 4, marginBottom: 8, overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: `${barWidth}%`, background: outperforming === null ? '#64748B' : outperforming ? '#22C55E' : '#EF4444', borderRadius: 4 }} />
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
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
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
                {anyHeuristic && <div style={{ marginBottom: 12 }}><GuruHeuristicNote compact /></div>}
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
                <div style={{ fontSize: 9, color: '#D4AF37', letterSpacing: 2, marginBottom: 16 }}>NEUTRAL POSITIONS ({neutrals.length})</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 12 }}>
                  {neutrals.map((r, i) => (
                    <div key={i} style={{ padding: 14, background: 'rgba(212,175,55,0.05)', border: '1px solid rgba(212,175,55,0.2)', borderRadius: 10 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                        <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>{r.name}</span>
                        <span style={{ fontSize: 16, fontWeight: 700, color: '#D4AF37' }}>{scoreDisp(r.result.score)}</span>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.6 }}>{insightLine(r)}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="card-sacred" style={{ padding: 24 }}>
              <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 16 }}>COMMODITY FUNDAMENTALS</div>
              {technicalEdge.map((te, i) => {
                // G6: null stockVal (unobserved) renders '—' with a neutral
                // POSITIVE/NEGATIVE chip — never compared as 0.
                const outperforming = te.stockVal === null ? null : (te.higherIsBetter ? te.stockVal > te.sectorAvg : te.stockVal < te.sectorAvg);
                return (
                  <div key={i} style={{ marginBottom: 14, padding: 16, background: 'rgba(17,24,39,0.8)', border: `1px solid ${outperforming === null ? 'rgba(100,116,139,0.4)' : outperforming ? 'rgba(34,197,94,0.4)' : 'rgba(239,68,68,0.4)'}`, borderRadius: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 700, color: '#F1F5F9' }}>{te.metric}</div>
                      </div>
                      <div style={{ padding: '4px 12px', background: outperforming === null ? 'rgba(148,163,184,0.15)' : outperforming ? 'rgba(34,197,94,0.15)' : 'rgba(239,68,68,0.15)', color: outperforming === null ? '#94A3B8' : outperforming ? '#22C55E' : '#EF4444', borderRadius: 6, fontSize: 11, fontWeight: 700, border: `1px solid ${outperforming === null ? '#94A3B8' : outperforming ? '#22C55E' : '#EF4444'}` }}>
                        {outperforming === null ? '—' : outperforming ? 'POSITIVE' : 'NEGATIVE'}
                      </div>
                    </div>
                    <div style={{ height: 8, background: 'rgba(51,65,85,0.5)', borderRadius: 4, marginBottom: 10, overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: te.stockVal === null ? '0%' : Math.min(100, Math.max(0, Math.abs(te.stockVal))) + '%', background: outperforming === null ? '#64748B' : outperforming ? '#22C55E' : '#EF4444', borderRadius: 4 }} />
                    </div>
                    <div style={{ padding: 10, background: outperforming === null ? 'rgba(148,163,184,0.08)' : outperforming ? 'rgba(34,197,94,0.08)' : 'rgba(239,68,68,0.08)', borderRadius: 6, fontSize: 11, color: '#E2E8F0' }}>
                      {te.insight}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

      </div>
      </section>

      {/* 4 · Evidence: the evidence index (direct entry points into the shared drawer) */}
      <CommodityEvidenceSection symbol={commodity.symbol} instrument={instrument} />

      {/* 5 · Research Chat: the shell's Ask Rishi sheet, prefilled with this instrument */}
      <CommodityChatSection symbol={commodity.symbol} name={commodity.name} note={t('commodityWorkspace.chatNote')} />
    </div>
  );
}
