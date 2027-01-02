'use client';

import { useState, useMemo, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { COMMODITIES } from '../../data/markets';
import { useLanguage } from '../../lib/language';
import { useLivePrices, type PriceData } from '../../hooks/useLivePrices';
import { ProvenanceChip, chipStateForPresentation } from '../../components/shared/ProvenanceChip';
import { observedPrice, presentationState } from '../../lib/pricePresentation';
import GuruHeuristicNote from '../../components/shared/GuruHeuristicNote';
import SimulatedPersonaChip from '../../components/shared/SimulatedPersonaChip';
import { useCommoditiesInitialPrices } from '../../components/commodities/CommoditiesSnapshot';
import { useCommodityUniverse } from '../../components/commodities/UniverseProvider';

const KEY_COMMODITY_SYMS = ['GOLD', 'SILVER', 'WTI', 'BRENT'];


function scoreColor(score: number): string {
  if (score >= 75) return 'var(--accent-green)';
  if (score >= 55) return 'var(--accent-gold)';
  return 'var(--accent-red)';
}

function changeColor(change: number): string {
  if (change > 0) return 'var(--accent-green)';
  if (change < 0) return 'var(--accent-red)';
  return 'var(--text-muted)';
}

/** Slide 12: exact display units. Seed units stay the identity source. */
/** Founder order 2026-12-29 (carried from the parallel lane's #637): the
 *  value prefix must match the unit's currency — the MCX India rows are
 *  INR (₹), never a hard-coded `$`. */
function currencyPrefix(unit: string): string {
  return unit.startsWith('/') ? '₹' : '$';
}

function displayUnit(unit: string): string {
  switch (unit) {
    case '$/oz': return 'USD / troy oz';
    case '$/bbl': return 'USD / bbl';
    case '$/MMBtu': return 'USD / MMBtu';
    case '$/ton': return 'USD / ton';
    case '$/bu': return 'USD / bu';
    case '$/lb': return 'USD / lb';
    case '/10g': return 'INR / 10g';
    case '/kg': return 'INR / kg';
    case '/bbl': return 'INR / bbl';
    case '/MMBtu': return 'INR / MMBtu';
    default: return unit;
  }
}

export default function CommoditiesPage() {
  const initialPrices = useCommoditiesInitialPrices();
  const { t } = useLanguage();
  const router = useRouter();
  const [category, setCategory] = useState('All');
  const [expandedCard, setExpandedCard] = useState<string | null>(null);

  // R3 (round 2) + Commit M3 (free access): the average on each card is
  // computed SERVER-SIDE (/api/gurus?kind=commodity); every detail page
  // serves the full per-guru verdicts to every caller.
  const [guruTeasers, setGuruTeasers] = useState<Record<string, { avg: number | null; avgCategory: string | null; gurus: Array<{ id: string; initials: string; score: number | null; category: string | null }> }>>({});
  useEffect(() => {
    let cancelled = false;
    fetch('/api/gurus?kind=commodity', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled || !Array.isArray(d?.commodities)) return;
        const map: typeof guruTeasers = {};
        for (const c of d.commodities) map[c.symbol] = { avg: c.avg, avgCategory: c.avgCategory ?? null, gurus: c.gurus ?? [] };
        setGuruTeasers(map);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  // Pull symbols for live price fetching. The 17-symbol batch waits on the
  // slowest commodity (~11 s live); GOLD/SILVER/WTI/BRENT ride a 4-symbol
  // batch so the key cards paint as soon as the ticker-class quotes land.
  // useLivePrices also subscribes to the shared cache the Row 2 ticker writes.
  const commoditySymbols = useMemo(() => COMMODITIES.map(c => c.symbol), []);
  const keySymbols = useMemo(() => KEY_COMMODITY_SYMS, []);
  const keyInitial = useMemo(() => {
    if (!initialPrices) return null;
    const slice: Record<string, PriceData> = {};
    for (const sym of keySymbols) {
      if (initialPrices[sym]) slice[sym] = initialPrices[sym];
    }
    return Object.keys(slice).length > 0 ? slice : null;
  }, [initialPrices, keySymbols]);
  const { prices: keyPrices, loading: keyLoading, settled: keySettled } = useLivePrices(keySymbols, 60000, keyInitial);
  const { prices: allPrices, loading: allLoading, error, observedAt, settled: allSettled } = useLivePrices(commoditySymbols, 60000, initialPrices);
  // Key GOLD/SILVER/WTI/BRENT rows win over the slower 17-symbol map so a
  // late empty/partial all-batch cannot blank cards the ticker already filled.
  // Commodities unified v4 (2027-01-02): the canonical universe rows are the
  // LAST overlay, so an overview card prints the same price / % / stamp /
  // status as the screener, ribbon, drawer and dossier hero (one snapshot
  // per instrument — the dual-print defect). An UNAVAILABLE row is an
  // explicit null entry (never a fallback to a sibling's value).
  const universe = useCommodityUniverse();
  const universePrices = useMemo(() => {
    const out: Record<string, PriceData> = {};
    for (const row of universe.rows) {
      out[row.id] = {
        price: row.price,
        change: row.change_pct_1d,
        changePercent24h: row.change_pct_1d,
        changeAbs: row.change_abs_1d,
        volume24h: null,
        lastUpdated: row.as_of_ist,
        status: row.status,
        source: row.source,
      };
    }
    return out;
  }, [universe.rows]);
  const prices = useMemo(() => ({ ...allPrices, ...keyPrices, ...universePrices }), [allPrices, keyPrices, universePrices]);
  const loading = allLoading || keyLoading;
  // Header waits for BOTH first fetches to finish. `loading` can start
  // false when the ticker already wrote a shared-cache row, which used to
  // paint LIVE 1/17 and then flip to LIVE 3/17 as the batches landed.
  const headerSettled = allSettled && keySettled;
  // G4 (founder round 23): the header clock is the server-disclosed
  // OBSERVATION time — never the fetch clock (a fetch is not a freshness
  // claim; the same defect Round 9 fixed on the dashboard). The state
  // word comes from the shared aggregate contract, and the count below
  // counts genuine observations, not price-map keys.
  // Auditor HOLD (2026-12-25, C35 presentation): counts come from the
  // entry STATUSES via presentationState. The previous price>0 count
  // labelled CACHED replays as LIVE observations. LIVE is claimed only
  // for live entries; cached coverage is exposed as its own count.
  const stateCounts = useMemo(() => {
    const counts = { live: 0, cached: 0, delayed: 0, research: 0 };
    for (const p of Object.values(prices)) {
      const s = presentationState(p);
      if (s === 'live') counts.live += 1;
      else if (s === 'cached') counts.cached += 1;
      else if (s === 'delayed') counts.delayed += 1;
      else if (s === 'research') counts.research += 1;
    }
    return counts;
  }, [prices]);
  const observedCount = stateCounts.live + stateCounts.cached + stateCounts.delayed + stateCounts.research;
  const headerState: 'live' | 'cached' | 'derived' | 'reference' =
    stateCounts.live >= COMMODITIES.length && stateCounts.live > 0 ? 'live'
    : stateCounts.live > 0 ? 'derived'
    : observedCount > 0 ? 'cached'
    : headerSettled ? 'reference'
    : 'cached';

  // Merge the price overlay into commodities. Audit 2026-10-02 (P1): a
  // no-live fallback keeps the STATIC reference price but is explicitly
  // labelled — and the change renders '—' (unavailable), not a fabricated
  // 0% move on a reference price.
  const enrichedCommodities = useMemo(() => {
    return COMMODITIES.map(c => {
      const live = prices[c.symbol];
      // G6: a live entry without a price observation is NOT a live quote —
      // the static reference price stays and is labelled reference below.
      const observed = observedPrice(live);
      // Founder order 2026-12-29 (carried from the parallel lane's #637,
      // paired with this PR's MCX derivation): a DERIVED observation — the
      // MCX India rows, built from the live international future × USD/INR
      // — RENDERS its value with the DERIVED chip. It is not a live quote
      // and never enters the live/cached counts; the 52W-range bar stays
      // gated on a genuine observation (observedPrice), never on a derived
      // figure.
      const derivedValue =
        presentationState(live) === 'derived' &&
        typeof live?.price === 'number' && Number.isFinite(live.price) && live.price > 0
          ? live.price
          : null;
      const renderable = observed ?? derivedValue;
      if (renderable !== null) {
        return {
          ...c,
          price:           renderable,
          changePercent:   observed !== null ? live.changePercent24h : null,
          change24h:       observed !== null ? live.changePercent24h : null,
        };
      }
      return { ...c, changePercent: null, change24h: null };
    });
  }, [prices]);

  const categories = ['All', ...Array.from(new Set(enrichedCommodities.map(c => c.category)))];
  const filtered = category === 'All'
    ? enrichedCommodities
    : enrichedCommodities.filter(c => c.category === category);

  // Key stats from live data
  const goldData   = enrichedCommodities.find(c => c.symbol === 'GOLD');
  const silverData = enrichedCommodities.find(c => c.symbol === 'SILVER');
  const wtiData    = enrichedCommodities.find(c => c.symbol === 'WTI');
  const brentData  = enrichedCommodities.find(c => c.symbol === 'BRENT');

  return (
    <main className="page-bg">

      {/* Header */}
      <div className="page-header">
        <div className="content-wrapper">
          <div className="page-breadcrumb">
            <Link href="/" style={{ color: 'var(--accent-gold)', textDecoration: 'none' }}>RISHI TERMINAL</Link>
            {' > '}
            <span>{t('commodities.breadcrumb')}</span>
          </div>

          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 24 }}>
            <div>
              <h1 className="page-title" style={{ fontSize: 32, color: 'var(--accent-gold)' }}>
                {t('commodities.title')}
              </h1>
              <p style={{ fontSize: 13, color: 'var(--text-secondary)', maxWidth: 600, lineHeight: 1.6 }}>
                {t('commodities.subtitle')}
              </p>
              {/* G4: the observation clock + the shared aggregate word.
                  No observation time disclosed → no time is shown (never
                  the fetch time, never an unconditional "Live"). */}
              {observedCount > 0 && (
                <div style={{ fontSize: 10, fontFamily: 'monospace', color: 'var(--text-muted)', marginTop: 8 }}>
                  {headerState === 'live' ? '⚡ Live' : headerState === 'derived' ? 'Partially live' : 'Last observed'}
                  {observedAt ? <> • Observed {observedAt.toLocaleTimeString('en-IN')}</> : null}
                </div>
              )}
            </div>

            <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-primary)', borderRadius: 12, padding: '16px 24px', minWidth: 160 }}>
              <div style={{ fontSize: 9, fontFamily: 'monospace', color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 8 }}>
                COMMODITIES
              </div>
              <div style={{ fontSize: 48, fontFamily: 'monospace', fontWeight: 700, color: 'var(--accent-gold)', lineHeight: 1 }}>
                {enrichedCommodities.length}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 6, display: 'flex', alignItems: 'center' }}>
                <span>Global Markets</span>
                {headerSettled && (
                <ProvenanceChip
                  state={headerState}
                  title={stateCounts.live > 0
                    ? `${stateCounts.live} of ${COMMODITIES.length} quotes are live observations${stateCounts.cached > 0 ? `; ${stateCounts.cached} are cached replays` : ''}${observedCount < COMMODITIES.length ? ' — the rest show static reference prices' : ''}`
                    : stateCounts.cached > 0
                      ? `${stateCounts.cached} of ${COMMODITIES.length} quotes are cached replays of earlier observations — not fresh quotes`
                      : 'No live quotes — reference data shown'}
                  label={stateCounts.live > 0
                    ? `LIVE ${stateCounts.live}/${COMMODITIES.length}`
                    : stateCounts.cached > 0
                      ? `CACHED ${stateCounts.cached}/${COMMODITIES.length}`
                      : 'REFERENCE'}
                />
                )}
              </div>
            </div>
          </div>

          {/* Live Key Stats */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 12, marginTop: 24 }}>
            {[
              { label: 'GOLD (XAU/USD)',   data: goldData,   color: '#FFD700', bg: 'rgba(255,215,0,0.08)',   border: 'rgba(255,215,0,0.2)',   prefix: '$' },
              { label: 'SILVER (XAG/USD)', data: silverData, color: '#C0C0C0', bg: 'rgba(192,192,192,0.08)', border: 'rgba(192,192,192,0.2)', prefix: '$' },
              { label: 'WTI CRUDE',        data: wtiData,    color: '#f97316', bg: 'rgba(249,115,22,0.08)',  border: 'rgba(249,115,22,0.2)',  prefix: '$' },
              { label: 'BRENT CRUDE',      data: brentData,  color: '#60a5fa', bg: 'rgba(96,165,250,0.08)',  border: 'rgba(96,165,250,0.2)',  prefix: '$' },
            ].map(stat => {
              // G4: every stat tile labels its own value — a tile without a
              // live observation shows the static reference price WITH the
              // reference chip, never an unlabeled number that reads as a
              // current price.
              // Auditor HOLD (2026-12-25, C35 presentation): the tile's
              // state comes from the entry STATUS via presentationState —
              // a cached replay tiles as CACHED, never LIVE.
              const statEntry = stat.data ? prices[stat.data.symbol] : undefined;
              const statState = presentationState(statEntry);
              const statObserved = observedPrice(statEntry);
              return (
              <div key={stat.label} style={{
                background: stat.bg,
                border: '1px solid ' + stat.border,
                borderRadius: 10,
                padding: '12px 16px',
              }}>
                <div style={{ fontSize: 9, fontFamily: 'monospace', color: 'var(--text-muted)', marginBottom: 4, letterSpacing: 1, display: 'flex', alignItems: 'center' }}>
                  <span>{stat.label}</span>
                  <ProvenanceChip state={statObserved === null ? 'unavailable' : chipStateForPresentation(statState)} title={statState === 'live' ? 'Live quote' : statState === 'cached' ? 'Cached observation — a replay, not a fresh quote' : statState === 'research' ? 'Research-only observation' : statState === 'delayed' ? 'Delayed observation' : 'No observation for this symbol'} />
                </div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                  <div style={{ fontSize: 20, fontFamily: 'monospace', fontWeight: 700, color: stat.color }}>
                    {statObserved === null ? '—' : stat.prefix + statObserved.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </div>
                  {!loading && stat.data && (
                    <div style={{ fontSize: 11, fontFamily: 'monospace', color: stat.data.change24h === null || stat.data.change24h === undefined ? 'var(--text-muted)' : changeColor(stat.data.change24h) }}>
                      {stat.data.change24h === null || stat.data.change24h === undefined
                        ? '—'
                        : (stat.data.change24h > 0 ? '+' : '') + stat.data.change24h.toFixed(2) + '%'}
                    </div>
                  )}
                </div>
              </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Error Banner */}
      {error && (
        <div className="content-wrapper" style={{ padding: '12px 24px' }}>
          <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 8, padding: '10px 16px', fontSize: 12, color: 'var(--accent-red)' }}>
            ⚠ {error} — showing last known prices
          </div>
        </div>
      )}

      {/* Category Filter */}
      <div className="content-wrapper" style={{ padding: '20px 24px 0' }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {categories.map(cat => (
            <button
              key={cat}
              onClick={() => setCategory(cat)}
              style={{
                padding: '6px 16px',
                borderRadius: 20,
                border: '1px solid ' + (category === cat ? 'var(--accent-gold)' : 'var(--border-primary)'),
                background: category === cat ? 'rgba(255,215,0,0.1)' : 'transparent',
                color: category === cat ? 'var(--accent-gold)' : 'var(--text-muted)',
                fontSize: 11,
                fontFamily: 'monospace',
                cursor: 'pointer',
                letterSpacing: 1,
              }}
            >
              {cat.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      {/* Commodities Grid */}
      <div className="content-wrapper" style={{ padding: '24px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 16 }}>
          {filtered.map(commodity => {
            const isExpanded  = expandedCard === commodity.symbol;
            // R3: server-computed average (null = insufficient data, T11;
            // P1 audit 2026-10-02: null renders '—', never a fabricated 0)
            const teaser = guruTeasers[commodity.symbol];
            const avgScore: number | null = teaser?.avg ?? null;
            const avgCategory: string | null = teaser?.avgCategory ?? null;
            const rishiScores = (teaser?.gurus ?? []).map(g => ({ id: g.id, tag: g.initials, result: { score: g.score } }));
            // G6: LIVE is only claimed for a genuine price observation —
            // an entry whose price is null keeps the reference chip.
            // Full-tab audit 2026-12-27: the card badge keyed on
            // price-presence, so a CACHED stored replay wore a LIVE badge.
            // The state now derives from the entry status via the ONE
            // presentation owner; presence only gates VALUE rendering.
            const liveEntry = prices[commodity.symbol];
            const cardState = presentationState(liveEntry);
            const observed = observedPrice(liveEntry);
            const hasObservation = observed !== null;
            // Founder order 2026-12-29 (carried from #637, paired with this
            // PR's MCX derivation): a DERIVED value renders with the DERIVED
            // chip and the row's own currency prefix (MCX rows are ₹); the
            // 52W bar below stays gated on hasObservation (a genuine
            // observation), never on a derived figure.
            const derivedCardValue =
              cardState === 'derived' &&
              typeof liveEntry?.price === 'number' && Number.isFinite(liveEntry.price) && liveEntry.price > 0
                ? liveEntry.price
                : null;
            const renderableCard = observed ?? derivedCardValue;
            // S0G audit sweep: an unobserved change is null (muted '—'),
            // never coerced to a fabricated 0 for colour or text.
            // Auditor HOLD (2026-12-25, C1): percent comes ONLY from
            // changePercent24h — the previous fallback substituted the
            // absolute `change` into a % rendering. Absent percent is
            // null ('—'), never the absolute value in disguise.
            const liveChange: number | null = typeof liveEntry?.changePercent24h === 'number'
              ? liveEntry.changePercent24h
              : null;

            return (
              <div
                key={commodity.symbol}
                className="card-sacred"
                role="link"
                tabIndex={0}
                aria-label={`${commodity.name} — open details`}
                onKeyDown={e => {
                  if (e.key !== 'Enter' && e.key !== ' ') return;
                  e.preventDefault();
                  router.push('/commodities/' + commodity.symbol);
                }}
                style={{ cursor: 'pointer', transition: 'all 0.2s' }}
                onClick={() => {
                  router.push('/commodities/' + commodity.symbol);
                }}
              >
                {/* Card Header */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <span style={{ fontSize: 32 }}>{commodity.emoji}</span>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 16, color: 'var(--text-primary)' }}>
                        {commodity.name}
                      </div>
                      <div style={{ fontSize: 10, color: 'var(--text-muted)', fontFamily: 'monospace', letterSpacing: 1 }}>
                        {commodity.symbol} • {commodity.category} • {displayUnit(commodity.unit)}
                        {/* P2-7 (live audit 2026-12-28): the price row's
                            ProvenanceChip is the ONE state badge on the
                            card — the duplicate header LIVE/CACHED span
                            rendered the LIVE badge twice on live cards. */}
                      </div>
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{
                      fontSize: 11, fontWeight: 700,
                      padding: '4px 10px', borderRadius: 6,
                      background: (avgScore === null ? '#64748B' : scoreColor(avgScore)) + '20',
                      color: avgScore === null ? 'var(--text-muted)' : scoreColor(avgScore),
                      fontFamily: 'monospace',
                    }}>
                      {avgScore === null ? '—' : avgScore}
                    </div>
                    {/* FD-23: the P0-6 category of the heuristic average. */}
                    <div style={{ fontSize: 9, color: 'var(--text-muted)', marginTop: 3 }}>
                      {avgScore === null ? 'No Verdict' : avgCategory}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 12 }}>
                  <div style={{ fontSize: 28, fontFamily: 'monospace', fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'baseline', gap: 6 }}>
                    {loading && !prices[commodity.symbol]
                      ? '—'
                        : renderableCard !== null
                        ? <>{currencyPrefix(commodity.unit) + renderableCard.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}<ProvenanceChip state={chipStateForPresentation(cardState)} title={cardState === 'derived' ? 'Derived from the international future × USD/INR — not a direct MCX quote' : cardState === 'research' ? 'Research-only observation' : cardState === 'delayed' ? 'Delayed observation' : cardState === 'cached' ? 'Cached observation — a replay, not a fresh quote' : 'Live quote'} /></>
                        : <>{'—'}<ProvenanceChip state="unavailable" title="No observation for this symbol" /></>}
                  </div>
                  <div style={{ fontSize: 13, fontFamily: 'monospace', color: liveChange === null ? 'var(--text-muted)' : changeColor(liveChange), fontWeight: 700 }}>
                    {liveChange === null
                      ? '—'
                      : (liveChange > 0 ? '+' : '') + liveChange.toFixed(2) + '%'}
                  </div>
                </div>

                {/* 52W Range Bar — static reference range withheld without a live quote (AUDIT P0) */}
                {hasObservation && commodity.high52w && commodity.low52w && (
                  <div style={{ marginBottom: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9, color: 'var(--text-muted)', fontFamily: 'monospace', marginBottom: 4 }}>
                      <span>${commodity.low52w.toLocaleString()}</span>
                      <span>52W RANGE</span>
                      <span>${commodity.high52w.toLocaleString()}</span>
                    </div>
                    <div style={{ height: 3, background: 'var(--bg-secondary)', borderRadius: 2 }}>
                      <div style={{
                        height: '100%', borderRadius: 2,
                        width: Math.min(100, Math.max(0,
                          ((observed! - commodity.low52w) / (commodity.high52w - commodity.low52w)) * 100
                        )) + '%',
                        background: 'linear-gradient(90deg, var(--accent-gold), var(--accent-green))',
                      }} />
                    </div>
                  </div>
                )}

                {/* FD-23: every card that shows heuristic-reference guru
                    scores carries the founder's label + provenance. */}
                {avgScore !== null && (
                  <div style={{ marginBottom: 10 }}>
                    <GuruHeuristicNote compact />
                  </div>
                )}

                {/* Rishi Score Bar — the bars carry persona attributions
                    (initials), so the simulated-persona disclosure rides
                    with them (FD-25). */}
                <div style={{ display: 'flex', alignItems: 'center', marginBottom: 4 }}>
                  <span style={{ fontSize: 8, color: 'var(--text-muted)', letterSpacing: 2, fontFamily: 'monospace' }}>RISHI SCORES</span>
                  <SimulatedPersonaChip />
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  {rishiScores.map(r => (
                    <div key={r.id} style={{ flex: 1, textAlign: 'center' }}>
                      <div style={{ fontSize: 8, color: 'var(--text-muted)', fontFamily: 'monospace', marginBottom: 3 }}>{r.tag}</div>
                      <div style={{ height: 3, borderRadius: 2, background: (r.result.score === null ? '#64748B' : scoreColor(r.result.score)) + '40' }}>
                        <div style={{ height: '100%', borderRadius: 2, width: (r.result.score === null ? 0 : r.result.score) + '%', background: r.result.score === null ? '#64748B' : scoreColor(r.result.score) }} />
                      </div>
                      <div style={{ fontSize: 9, fontFamily: 'monospace', color: r.result.score === null ? 'var(--text-muted)' : scoreColor(r.result.score), marginTop: 2 }}>
                        {r.result.score === null ? '\u2014' : r.result.score}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </main>
  );
}