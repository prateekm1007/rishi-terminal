'use client';

import { useState, useMemo, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { COMMODITIES } from '../../data/markets';
import { commodityPresentation, range52wVisible } from '../../lib/commodities/presentation';
import { useLanguage } from '../../lib/language';
import { useLivePrices } from '../../hooks/useLivePrices';
import { ProvenanceChip } from '../../components/shared/ProvenanceChip';
import GuruHeuristicNote from '../../components/shared/GuruHeuristicNote';
import SimulatedPersonaChip from '../../components/shared/SimulatedPersonaChip';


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

export default function CommoditiesPage() {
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

  // Pull symbols for live price fetching
  const commoditySymbols = useMemo(() => COMMODITIES.map(c => c.symbol), []);
  const { prices, loading, error, observedAt } = useLivePrices(commoditySymbols);
  // G4 (founder round 23): the header clock is the server-disclosed
  // OBSERVATION time — never the fetch clock (a fetch is not a freshness
  // claim; the same defect Round 9 fixed on the dashboard). The state
  // word comes from the shared aggregate contract, and the count below
  // counts genuine observations, not price-map keys.
  const observedCount = useMemo(
    () => Object.values(prices).filter(p => typeof p.price === 'number' && p.price > 0).length,
    [prices],
  );
  const headerState: 'live' | 'derived' | 'reference' =
    observedCount === 0 ? 'reference' : observedCount >= COMMODITIES.length ? 'live' : 'derived';

  // Merge the price overlay into commodities. Audit 2026-10-02 (P1): a
  // no-live fallback keeps the STATIC reference price but is explicitly
  // labelled — and the change renders '—' (unavailable), not a fabricated
  // 0% move on a reference price.
  const enrichedCommodities = useMemo(() => {
    return COMMODITIES.map(c => {
      const live = prices[c.symbol];
      // G6: a live entry without a price observation is NOT a live quote —
      // the static reference price stays and is labelled reference below.
      if (live && typeof live.price === 'number' && live.price > 0) {
        return {
          ...c,
          price:           live.price,
          changePercent:   live.changePercent24h,
          change24h:       live.changePercent24h,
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
                <ProvenanceChip
                  state={headerState}
                  title={observedCount > 0
                    ? `${observedCount} of ${COMMODITIES.length} quotes are live observations${observedCount < COMMODITIES.length ? ' — the rest show static reference prices' : ''}`
                    : 'No live quotes — reference data shown'}
                  label={observedCount > 0
                    ? `LIVE ${observedCount}/${COMMODITIES.length}`
                    : 'REFERENCE'}
                />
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
              const statIsLive = typeof stat.data?.price === 'number' && stat.data.price > 0
                && typeof prices[stat.data.symbol]?.price === 'number' && (prices[stat.data.symbol]?.price ?? 0) > 0;
              return (
              <div key={stat.label} style={{
                background: stat.bg,
                border: '1px solid ' + stat.border,
                borderRadius: 10,
                padding: '12px 16px',
              }}>
                <div style={{ fontSize: 9, fontFamily: 'monospace', color: 'var(--text-muted)', marginBottom: 4, letterSpacing: 1, display: 'flex', alignItems: 'center' }}>
                  <span>{stat.label}</span>
                  <ProvenanceChip state={statIsLive ? 'live' : 'reference'} title={statIsLive ? 'Live quote' : 'Static reference price — live quote unavailable'} />
                </div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                  <div style={{ fontSize: 20, fontFamily: 'monospace', fontWeight: 700, color: stat.color }}>
                    {loading ? '...' : stat.data ? stat.prefix + stat.data.price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—'}
                  </div>
                  {!loading && stat.data && (
                    <div style={{ fontSize: 11, fontFamily: 'monospace', color: changeColor(stat.data.change24h ?? 0) }}>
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
            const liveCommodity = {
              ...commodity,
              price: commodity.price,
              changePct: commodity.change24h ?? commodity.changePct ?? 0,
              change: commodity.change ?? 0,
            };
            // R3: server-computed average (null = insufficient data, T11;
            // P1 audit 2026-10-02: null renders '—', never a fabricated 0)
            const teaser = guruTeasers[commodity.symbol];
            const avgScore: number | null = teaser?.avg ?? null;
            const avgCategory: string | null = teaser?.avgCategory ?? null;
            const rishiScores = (teaser?.gurus ?? []).map(g => ({ id: g.id, tag: g.initials, result: { score: g.score } }));
            // G6: LIVE is only claimed for a genuine price observation —
            // an entry whose price is null keeps the reference chip.
            const liveEntry = prices[commodity.symbol];
            const isLive = typeof liveEntry?.price === 'number' && liveEntry.price > 0;
            // PR-J: per-row currency + unit presentation (₹ for MCX).
            const presentation = commodityPresentation(commodity);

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
                        {commodity.symbol} • {commodity.category}
                        {isLive && (
                          <span style={{ color: 'var(--accent-green)', marginLeft: 6 }}>⚡ LIVE</span>
                        )}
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
                      ? '...'
                      : isLive
                        // PR-J + AUDIT P0 synthesis: the live quote renders
                        // with the row's own currency (₹ for MCX contracts,
                        // $ otherwise — never a hardcoded '$'); without a
                        // live observation the static reference is WITHHELD.
                        ? <>{presentation.currencySymbol + (liveEntry!.price as number).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}<ProvenanceChip state="live" title="Live quote" /></>
                        : <>{'—'}<ProvenanceChip state="reference" title="Live quote unavailable — static reference price withheld (AUDIT P0)" /></>}
                  </div>
                  <div style={{ fontSize: 13, fontFamily: 'monospace', color: changeColor((liveEntry?.changePercent24h ?? liveEntry?.change ?? 0) as number), fontWeight: 700 }}>
                    {typeof liveEntry?.changePercent24h === 'number'
                      ? (liveEntry.changePercent24h > 0 ? '+' : '') + liveEntry.changePercent24h.toFixed(2) + '%'
                      : typeof liveEntry?.change === 'number'
                        ? (liveEntry.change > 0 ? '+' : '') + liveEntry.change.toFixed(2) + '%'
                        : '—'}
                  </div>
                </div>

                {/* 52W Range Bar — AUDIT P0: withheld without a live quote;
                    PR-J: also hidden (never clamped) when the LIVE price sits
                    outside the static bounds; the currency derives from the row. */}
                {isLive && range52wVisible(liveEntry?.price ?? null, commodity.low52w, commodity.high52w) && (
                  <div style={{ marginBottom: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9, color: 'var(--text-muted)', fontFamily: 'monospace', marginBottom: 4 }}>
                      <span>{presentation.currencySymbol}{commodity.low52w.toLocaleString()}</span>
                      <span>52W RANGE</span>
                      <span>{presentation.currencySymbol}{commodity.high52w.toLocaleString()}</span>
                    </div>
                    <div style={{ height: 3, background: 'var(--bg-secondary)', borderRadius: 2 }}>
                      <div style={{
                        height: '100%', borderRadius: 2,
                        width: Math.min(100, Math.max(0,
                          (((liveEntry!.price as number) - commodity.low52w) / (commodity.high52w - commodity.low52w)) * 100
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