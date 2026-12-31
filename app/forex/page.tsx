'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FOREX_PAIRS } from '../../data/forex';
import { ProvenanceChip, chipStateForPresentation } from '../../components/shared/ProvenanceChip';
import { presentationState, type PresentationState } from '../../lib/pricePresentation';
import { useLanguage } from '../../lib/language';
import { useLivePrices } from '../../hooks/useLivePrices';

function InfoTooltip({ text }: { text: string }) {
  const [show, setShow] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; below: boolean } | null>(null);

  const place = (el: HTMLElement) => {
    if (typeof window === 'undefined') return;
    const r = el.getBoundingClientRect();
    const pad = 10;
    const w = 280;

    let left = r.left + r.width / 2 - w / 2;
    left = Math.max(pad, Math.min(left, window.innerWidth - w - pad));

    const aboveTop = r.top - 12;
    const below = aboveTop < 70;
    const top = below ? (r.bottom + 10) : aboveTop;

    setPos({ top, left, below });
  };

  return (
    <span
      style={{ display: 'inline-block', marginLeft: 6, cursor: 'help' }}
      onMouseEnter={(e) => { place(e.currentTarget as HTMLElement); setShow(true); }}
      onMouseLeave={() => setShow(false)}
      onFocus={(e) => { place(e.currentTarget as HTMLElement); setShow(true); }}
      onBlur={() => setShow(false)}
      tabIndex={0}
      aria-label={text}
    >
      <span style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: 14,
        height: 14,
        borderRadius: '50%',
        border: '1px solid var(--accent-gold)',
        color: 'var(--accent-gold)',
        fontSize: 9,
        fontWeight: 800,
        lineHeight: 1,
        verticalAlign: 'middle'
      }}>ⓘ</span>

      {show && pos && (
        <div style={{
          position: 'fixed',
          top: pos.top,
          left: pos.left,
          transform: pos.below ? 'none' : 'translateY(-100%)',
          width: 280,
          maxWidth: 'calc(100vw - 20px)',
          padding: '8px 12px',
          background: 'var(--bg-card)',
          border: '1px solid var(--accent-gold)',
          borderRadius: 8,
          fontSize: 11,
          color: 'var(--text-primary)',
          whiteSpace: 'normal',
          zIndex: 99999,
          boxShadow: '0 8px 24px rgba(0,0,0,0.6)',
          pointerEvents: 'none'
        }}>
          {text}
        </div>
      )}
    </span>
  );
}
/** Round-5 audit (finding 14): decimal places must follow the magnitude —
 * a 0.55-yen or 0.88-franc rate rendered at 2dp becomes "0.01"/"0.89"
 * and destroys the value. Small rates get 4dp, sub-10 rates 3dp. */
export function fxDp(v: number | null | undefined): number {
  if (v == null || !Number.isFinite(v)) return 2;
  const a = Math.abs(v);
  if (a < 1) return 4;
  if (a < 10) return 3;
  return 2;
}

export default function ForexPage() {
  const { t } = useLanguage();
  const router = useRouter();
  const pairList = Object.values(FOREX_PAIRS);
  // nav-and-filters: the locked mockup's forex sub-view pill selection —
  // All pairs / INR crosses / G10 majors. UI state only, no clock in render.
  const [fxGroup, setFxGroup] = useState<'All' | 'INR' | 'G10'>('All');

  // Extract symbols for live price fetching
  const symbols = useMemo(() => pairList.map(p => p.pair), []);
  const { prices, loading, error, lastUpdated } = useLivePrices(symbols);

  // Merge the price overlay with static data. Audit 2026-10-02 (P1): a pair
  // without a live quote keeps its STATIC reference values but is labelled;
  // the change renders '—' (unavailable), never a fabricated 0% move.
  // volume24h stays reference-only unless the transport actually carries a
  // live volume (the forex rate API discloses none today).
  const enrichedPairs = useMemo(() => {
    return pairList.map(pair => {
      const liveData = prices[pair.pair];
      // G6: a live entry without a price observation is NOT a live spot —
      // the static reference rate/bid/ask stay and are labelled reference;
      // only a genuine price observation marks the pair spotIsLive.
      if (liveData && typeof liveData.price === 'number' && liveData.price > 0) {
        const liveSpot = liveData.price;
        // Auditor HOLD (2026-12-25, C36): bid/ask/spread are NEVER derived
        // from the live spot. The previous code fell back to a fabricated
        // ZERO spread around the spot (bid = ask = spot) whenever the
        // seed carried nulls — invented microstructure presented as a
        // quote. Bid/ask/spread now pass through verbatim from the pair:
        // supplied upstream → shown; null → '—' until a feed supplies them.
        const liveVol = typeof liveData.volume24h === 'number' && liveData.volume24h > 0
          ? liveData.volume24h : null;
        return {
          ...pair,
          spotRate: liveSpot,
          bid: pair.bid,
          ask: pair.ask,
          spread: pair.spread,
          // Auditor HOLD (2026-12-25, C1): the % figure reads ONLY the
          // percent field; the absolute `change` is never substituted
          // into a percent rendering. Absent percent → null ('—').
          change24h:
            typeof liveData.changePercent24h === 'number'
              ? liveData.changePercent24h
              : null,
          volume24h: liveVol ?? pair.volume24h,
          volumeIsLive: liveVol !== null,
          spotIsLive: true,
          // Auditor HOLD (2026-12-25, C35 presentation): the observation's
          // own state (LIVE/CACHED/DERIVED via presentationState) rides
          // along for labelling — spotIsLive only gates VALUE rendering;
          // a CACHED replay renders its value under a CACHED chip, never
          // a LIVE one.
          spotState: presentationState(liveData),
        };
      }
      return { ...pair, change24h: null, spotIsLive: false, volumeIsLive: false, spotState: 'static' as PresentationState };
    });
  }, [prices, pairList]);

  const liveSpotCount = enrichedPairs.filter(p => p.spotIsLive && p.spotState === 'live').length;
  const cachedSpotCount = enrichedPairs.filter(p => p.spotIsLive && p.spotState === 'cached').length;

  // P1: only genuinely live volumes count toward the total — the forex rate
  // API discloses none, so this renders the static total WITH a reference
  // chip instead of posing as a live aggregate next to the LIVE badge.
  const liveVolumes = enrichedPairs.filter(p => p.volumeIsLive).map(p => p.volume24h);
  // nav-and-filters: the mockup's forex sub-view pill groups. An INR cross
  // has INR on either leg; every other tracked pair is a G10 major. Counts
  // are computed from the rendered roster — count what you render, never a
  // stale constant — and an empty group renders an explicit empty state.
  const inrCrossPairs = enrichedPairs.filter(p => p.baseCurrency === 'INR' || p.quoteCurrency === 'INR');
  const g10MajorPairs = enrichedPairs.filter(p => p.baseCurrency !== 'INR' && p.quoteCurrency !== 'INR');
  const visiblePairs = fxGroup === 'INR' ? inrCrossPairs : fxGroup === 'G10' ? g10MajorPairs : enrichedPairs;
  // P1-9 (live audit 2026-12-28): a column whose every cell renders "—"
  // is collapsed entirely. bid/ask/spread visibility is data-driven
  // (they are NEVER derived — Auditor HOLD, C36 — so they appear only
  // when an upstream actually discloses them). forward/volatility/ppp
  // cells are never populated by the list enrichment, so those columns
  // stay collapsed until the enrichment carries real values.
  const fxColVisible = {
    bid: enrichedPairs.some(p => p.spotIsLive && p.bid !== null),
    ask: enrichedPairs.some(p => p.spotIsLive && p.ask !== null),
    spread: enrichedPairs.some(p => p.spotIsLive && p.ask !== null && p.bid !== null),
    forward: false,
    volatility: false,
    ppp: false,
  };
  const observedVolumes = (liveVolumes.length > 0 ? liveVolumes : enrichedPairs.map(p => p.volume24h))
    .filter((v): v is number => v !== null);
  const totalVolume: number | null = observedVolumes.length > 0 ? observedVolumes.reduce((sum, v) => sum + v, 0) : null;
  const volumeIsLive = liveVolumes.length > 0;

  const usdInrPair = enrichedPairs.find(p => p.symbol === 'USDINR');
  const eurInrPair = enrichedPairs.find(p => p.symbol === 'EURINR');
  const gbpInrPair = enrichedPairs.find(p => p.symbol === 'GBPINR');

  const volColor = (vol: number) =>
    vol < 5 ? 'var(--accent-green)' : vol < 7 ? 'var(--accent-gold)' : 'var(--accent-red)';

  const changeColor = (change: number) =>
    change > 0 ? 'var(--accent-green)' : change < 0 ? 'var(--accent-red)' : 'var(--text-muted)';

  return (
    <main className="page-bg">

      {/* Header */}
      <div className="page-header">
        <div className="content-wrapper">
          <div className="page-breadcrumb">
            <Link href="/" style={{ color: 'var(--accent-gold)', textDecoration: 'none' }}>RISHI TERMINAL</Link>
            {' > '}
            <span>{t('forex.breadcrumb')}</span>
          </div>

          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 24, marginBottom: 28 }}>
            <div>
              <h1 className="philosophy-heading" style={{ fontSize: 36, color: 'var(--accent-gold)', letterSpacing: 2, marginBottom: 8, lineHeight: 1.1 }}>
                {t('forex.title')}
              </h1>
              <p style={{ fontSize: 13, color: 'var(--text-secondary)', maxWidth: 480, lineHeight: 1.6 }}>
                {t('forex.subtitle')}
              </p>
              {liveSpotCount > 0 && lastUpdated ? (
                <div style={{ fontSize: 10, fontFamily: 'monospace', color: 'var(--text-muted)', marginTop: 8 }}>
                  ⚡ Live • Updated {lastUpdated.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour12: true }) + ' IST'}
                </div>
              ) : cachedSpotCount > 0 ? (
                <div style={{ fontSize: 10, fontFamily: 'monospace', color: 'var(--text-muted)', marginTop: 8 }}>
                  CACHED • last observed spot replay — not a fresh quote
                </div>
              ) : (
                <div style={{ fontSize: 10, fontFamily: 'monospace', color: 'var(--text-muted)', marginTop: 8 }}>
                  No live observations — spot cells show — until a quote is observed
                </div>
              )}
            </div>

            <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-primary)', borderRadius: 12, padding: '16px 24px', minWidth: 160 }}>
              <div style={{ fontSize: 9, fontFamily: 'monospace', color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 8 }}>
                {t('forex.pairs')}
              </div>
              <div style={{ fontSize: 48, fontFamily: 'monospace', fontWeight: 700, color: 'var(--accent-gold)', lineHeight: 1 }}>
                {enrichedPairs.length}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 6 }}>
                {/* P1-9: only INR pairs are INR crosses — count them, don't label all pairs as crosses. */}
                {inrCrossPairs.length} {t('forex.inrCrossRates')}
              </div>
            </div>
          </div>

          {/* Quick Stats */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 12 }}>
            {[
              { label: t('forex.avgVolatility'), value: '—', color: 'var(--accent-gold)', bg: 'rgba(255,215,0,0.08)', border: 'rgba(255,215,0,0.2)', chipState: 'reference' as const, chipTitle: 'Volatilities are static reference values — withheld (AUDIT P0)' },
              { label: t('forex.volume24h'), value: volumeIsLive && totalVolume !== null ? '$' + (totalVolume / 1e9).toFixed(1) + 'B' : '—', color: 'var(--accent-green)', bg: 'rgba(0,186,124,0.08)', border: 'rgba(0,186,124,0.2)', chipState: volumeIsLive ? ('live' as const) : ('reference' as const), chipTitle: volumeIsLive ? `Sum of live-transport 24h volumes (${liveVolumes.length} of ${enrichedPairs.length} pairs) — partial coverage when fewer than all pairs report` : 'FX is over-the-counter — no consolidated volume exists; the rate API discloses no live volume (static aggregate withheld, AUDIT P0)' },
              { // changePct24h, not `change`: the value is a PERCENT sourced
                // solely from changePercent24h upstream (Auditor HOLD C1) —
                // naming it `change` re-invites the absolute/percent alias.
                label: t('forex.usdInrSpot'),
                value: usdInrPair?.spotIsLive && usdInrPair.spotRate !== null ? usdInrPair.spotRate.toFixed(2) : '—',
                changePct24h: usdInrPair?.change24h ?? undefined,
                color: '#60a5fa', 
                bg: 'rgba(96,165,250,0.08)', 
                border: 'rgba(96,165,250,0.2)',
                chipState: usdInrPair ? chipStateForPresentation(usdInrPair.spotState) : ('reference' as const),
                chipTitle: usdInrPair?.spotState === 'live' ? 'Live spot observation' : usdInrPair?.spotState === 'cached' ? 'Cached spot observation — a replay, not a fresh quote' : 'Static reference rate — live quote unavailable',
              },
              { 
                label: t('forex.eurInrSpot'), 
                value: eurInrPair?.spotIsLive && eurInrPair.spotRate !== null ? eurInrPair.spotRate.toFixed(2) : '—',
                changePct24h: eurInrPair?.change24h ?? undefined,
                color: '#c084fc', 
                bg: 'rgba(192,132,252,0.08)', 
                border: 'rgba(192,132,252,0.2)',
                chipState: eurInrPair ? chipStateForPresentation(eurInrPair.spotState) : ('reference' as const),
                chipTitle: eurInrPair?.spotState === 'live' ? 'Live spot observation' : eurInrPair?.spotState === 'cached' ? 'Cached spot observation — a replay, not a fresh quote' : 'Static reference rate — live quote unavailable',
              },
              {
                label: 'GBP/INR spot',
                value: gbpInrPair?.spotIsLive && gbpInrPair.spotRate !== null ? gbpInrPair.spotRate.toFixed(2) : '—',
                changePct24h: gbpInrPair?.change24h ?? undefined,
                color: 'var(--text-primary)',
                bg: 'var(--bg-elevated)',
                border: 'var(--border-subtle)',
                chipState: gbpInrPair ? chipStateForPresentation(gbpInrPair.spotState) : ('reference' as const),
                chipTitle: gbpInrPair?.spotState === 'live' ? 'Live spot observation' : gbpInrPair?.spotState === 'cached' ? 'Cached spot observation — a replay, not a fresh quote' : 'Static reference rate — live quote unavailable',
              },
            ].map(stat => (
              <div
                key={stat.label}
                style={{
                  background: stat.bg,
                  border: '1px solid ' + stat.border,
                  borderRadius: 10,
                  padding: '12px 16px',
                }}
              >
                <div style={{ fontSize: 9, fontFamily: 'monospace', color: 'var(--text-muted)', marginBottom: 4, letterSpacing: 1, display: 'flex', alignItems: 'center' }}>
                  <span>{stat.label.toUpperCase()}</span>
                  <ProvenanceChip state={stat.chipState} title={stat.chipTitle} />
                </div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                  <div style={{ fontSize: 22, fontFamily: 'monospace', fontWeight: 700, color: stat.color }}>
                    {stat.value}
                  </div>
                  {stat.changePct24h !== undefined && (
                    <div style={{ fontSize: 11, fontFamily: 'monospace', color: changeColor(stat.changePct24h) }}>
                      {stat.changePct24h > 0 ? '+' : ''}{stat.changePct24h.toFixed(2)}%
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Loading State */}
      {loading && (
        <div className="content-wrapper" style={{ padding: '28px 24px', textAlign: 'center' }}>
          <div style={{ fontSize: 13, color: 'var(--text-muted)', fontFamily: 'monospace' }}>
            ⚡ Fetching live forex rates...
          </div>
        </div>
      )}

      {/* Error State */}
      {error && (
        <div className="content-wrapper" style={{ padding: '28px 24px' }}>
          <div style={{ 
            background: 'rgba(239,68,68,0.1)', 
            border: '1px solid rgba(239,68,68,0.3)', 
            borderRadius: 8, 
            padding: 16, 
            fontSize: 12, 
            color: 'var(--accent-red)' 
          }}>
            ⚠️ {error}
          </div>
        </div>
      )}

      {/* Forex Table */}
      <div className="content-wrapper" style={{ padding: '28px 24px' }}>
        <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 3, marginBottom: 16, fontFamily: 'monospace' }}>
          {t('forex.currencyPairs')}
        </div>

        {/* nav-and-filters: mockup forex sub-view pills (house pattern from
            app/crypto/page.tsx — aria-pressed, theme-aware surfaces). */}
        <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
          {([
            ['All', `All Pairs (${enrichedPairs.length})`],
            ['INR', `INR Crosses (${inrCrossPairs.length})`],
            ['G10', `G10 Majors (${g10MajorPairs.length})`],
          ] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setFxGroup(value)}
              aria-pressed={fxGroup === value}
              style={{
                padding: '8px 14px', borderRadius: 8, fontSize: 12, cursor: 'pointer',
                fontFamily: 'monospace', fontWeight: fxGroup === value ? 700 : 500,
                border: fxGroup === value ? '1px solid rgba(212,175,55,0.5)' : '1px solid var(--border-subtle)',
                background: fxGroup === value ? 'rgba(212,175,55,0.15)' : 'var(--bg-elevated)',
                color: fxGroup === value ? 'var(--accent-gold)' : 'var(--text-secondary)',
              }}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="card-sacred" style={{ overflow: 'hidden' }}>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-primary)', background: 'var(--bg-secondary)' }}>
                  {[
  { label: t('forex.pair') },
  { label: t('forex.spot') },
  { label: '24H CHANGE' },
  { label: t('forex.bid'), tip: 'Approx exit price (bid side)', show: fxColVisible.bid },
  { label: t('forex.ask'), tip: 'Approx entry price (ask side)', show: fxColVisible.ask },
  { label: t('forex.spread'), tip: 'Bid–Ask difference (transaction cost)', show: fxColVisible.spread },
  { label: t('forex.forward1m'), tip: '1M forward (interest-diff estimate)', show: fxColVisible.forward },
  { label: t('forex.volatility'), tip: 'Typical movement (risk proxy)', show: fxColVisible.volatility },
  { label: t('forex.ppp'), tip: 'PPP: fair value based on cost of goods', show: fxColVisible.ppp }
].filter((h: any) => h.show !== false).map((h: any, i) => (
  <th key={h.label} style={{
    textAlign: i === 0 ? 'left' : 'right',
    padding: '14px 24px',
    fontSize: 9,
    fontFamily: 'monospace',
    color: 'var(--text-muted)',
    letterSpacing: 1,
    fontWeight: 600,
    whiteSpace: 'nowrap',
  }}>
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap' }}>
      {h.label.toUpperCase()}{h.tip ? <InfoTooltip text={h.tip} /> : null}
    </span>
  </th>
))}
                </tr>
              </thead>
              <tbody>
                {visiblePairs.length === 0 ? (
                  <tr>
                    <td colSpan={3 + [fxColVisible.bid, fxColVisible.ask, fxColVisible.spread].filter(Boolean).length} style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)', fontSize: 12 }}>
                      No {fxGroup === 'INR' ? 'INR crosses' : 'G10 majors'} in the tracked pairs roster — an empty group, not a hidden one.
                    </td>
                  </tr>
                ) : visiblePairs.map(pair => (
                  <tr
                    key={pair.symbol}
                    style={{ borderBottom: '1px solid var(--border-subtle)', cursor: 'pointer', transition: 'background 0.15s' }}
                    onClick={() => router.push('/forex/' + pair.symbol)}
                    onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = 'rgba(255,215,0,0.03)'}
                    onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = 'transparent'}
                  >
                    <td style={{ padding: '16px 24px' }}>
                      <div style={{ fontWeight: 700, color: 'var(--text-primary)', fontSize: 16, marginBottom: 4, display: 'flex', alignItems: 'center' }}>
                        <span>{pair.baseCurrency}/{pair.quoteCurrency}</span>
                        <ProvenanceChip state={chipStateForPresentation(pair.spotState)} title={pair.spotState === 'live' ? 'Live spot observation (bid/ask/spread shown only when the upstream supplies them)' : pair.spotState === 'cached' ? 'Cached spot observation — a replay, not a fresh quote (bid/ask/spread shown only when the upstream supplies them)' : 'Static reference rate — live quote unavailable'} />
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{pair.name}</div>
                    </td>
                    <td style={{ textAlign: 'right', padding: '16px 24px', fontWeight: 700, fontSize: 18, color: 'var(--accent-gold)', fontFamily: 'monospace' }}>
                      {pair.spotIsLive && pair.spotRate !== null ? pair.spotRate.toFixed(fxDp(pair.spotRate)) : '—'}
                    </td>
                    <td style={{ textAlign: 'right', padding: '16px 24px', fontFamily: 'monospace' }}>
                      <span style={{ 
                        color: pair.change24h === null || pair.change24h === undefined ? 'var(--text-muted)' : changeColor(pair.change24h),
                        fontSize: 13, 
                        fontWeight: 600 
                      }}>
                        {pair.change24h === null || pair.change24h === undefined
                          ? '—'
                          : (pair.change24h > 0 ? '+' : '') + pair.change24h.toFixed(2) + '%'}
                      </span>
                    </td>
                    {fxColVisible.bid && (
                    <td style={{ textAlign: 'right', padding: '16px 24px', color: 'var(--accent-green)', fontFamily: 'monospace' }}>
                      {pair.spotIsLive && pair.bid !== null ? pair.bid.toFixed(fxDp(pair.bid)) : '—'}
                    </td>
                    )}
                    {fxColVisible.ask && (
                    <td style={{ textAlign: 'right', padding: '16px 24px', color: 'var(--accent-red)', fontFamily: 'monospace' }}>
                      {pair.spotIsLive && pair.ask !== null ? pair.ask.toFixed(fxDp(pair.ask)) : '—'}
                    </td>
                    )}
                    {fxColVisible.spread && (
                    <td style={{ textAlign: 'right', padding: '16px 24px', color: 'var(--text-secondary)', fontFamily: 'monospace', fontSize: 12 }}>
                      {pair.spotIsLive && pair.ask !== null && pair.bid !== null ? (pair.spread ?? (pair.ask - pair.bid)).toFixed(fxDp(pair.spread ?? (pair.ask - pair.bid))) : '—'}
                    </td>
                    )}
                    {fxColVisible.forward && (
                    <td style={{ textAlign: 'right', padding: '16px 24px', color: 'var(--text-secondary)', fontFamily: 'monospace' }}>
                      {'—'}
                    </td>
                    )}
                    {fxColVisible.volatility && (
                    <td style={{ textAlign: 'right', padding: '16px 24px' }}>
                      <span style={{
                        fontSize: 11,
                        fontWeight: 700,
                        padding: '4px 10px',
                        borderRadius: 6,
                        background: pair.volatility === null ? 'var(--text-secondary)20' : volColor(pair.volatility) + '20',
                        color: pair.volatility === null ? 'var(--text-secondary)' : volColor(pair.volatility),
                        fontFamily: 'monospace',
                      }}>
                        {'—'}
                      </span>
                    </td>
                    )}
                    {fxColVisible.ppp && (
                    <td style={{ textAlign: 'right', padding: '16px 24px', color: 'var(--text-secondary)', fontFamily: 'monospace' }}>
                      {'—'}
                    </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </main>
  );
}
