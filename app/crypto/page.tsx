'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CRYPTO_ASSETS } from '../../data/crypto';
import { formatUsdCompact } from '../../lib/format';
import { CRYPTO_GURUS } from '../../lib/gurus/crypto'; // R3: metadata only — verdicts come from /api/gurus
import { useLanguage } from '../../lib/language';
import { useLivePrices } from '../../hooks/useLivePrices';
import { ProvenanceChip, chipStateForPresentation } from '../../components/shared/ProvenanceChip';
import { presentationState } from '../../lib/pricePresentation';
import GuruHeuristicNote from '../../components/shared/GuruHeuristicNote';
import SimulatedPersonaChip from '../../components/shared/SimulatedPersonaChip';
import type { GuruOutputType } from '../../lib/gurus/gate';

// AUDIT 2026-12-27 (H4): the /api/crypto/analytics wire shape. Kept as a
// structural local type — the server route is the single owner; this only
// types the client consumption (all fields nullable by contract).
interface CryptoAnalyticsPayload {
  global: {
    totalMarketCapUsd: number | null;
    totalVolume24hUsd: number | null;
    btcDominancePct: number | null;
    ethDominancePct: number | null;
    asOf: string | null;
    source: string | null;
  };
  fearGreed: {
    value: number | null;
    classification: string | null;
    asOf: string | null;
    yesterday: number | null;
    lastWeek: number | null;
    lastMonth: number | null;
    source: string;
  };
  coins: Record<string, {
    rsi14: number | null;
    marketCap: number | null;
    volume24h: number | null;
    [k: string]: unknown;
  }>;
  servedAt: string;
}


function scoreColor(score: number): string {
  if (score >= 75) return 'var(--accent-green)';
  if (score >= 55) return 'var(--accent-gold)';
  return 'var(--accent-red)';
}

export default function CryptoPage() {
  const { t } = useLanguage();
  const router = useRouter();
  const [sector, setSector] = useState('All');
  const [expandedCard, setExpandedCard] = useState<string | null>(null);

  // R3 (round 2) + Commit M3 (free access): guru verdicts are computed
  // SERVER-SIDE (/api/gurus) and served in full to every caller. This page
  // renders only what it is served. FD-23 (11 Oct 2026): on reference data
  // the wire serves the heuristic-reference output — score + P0-6 category
  // + the founder's label; the verdict content stays withheld.
  const [guruVerdicts, setGuruVerdicts] = useState<Array<{
    id: string; name: string; outputType: GuruOutputType;
    score: number | null; category: string | null; label: string;
    insight?: string; comps?: Array<{ label: string; v: number; wt: number; detail: string }>;
  }> | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch('/api/gurus?kind=crypto', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!cancelled && Array.isArray(d?.gurus)) setGuruVerdicts(d.gurus); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  // Extract all crypto symbols
  const cryptoSymbols = useMemo(() => CRYPTO_ASSETS.map(c => c.symbol), []);

  // Fetch the LIVE-where-labelled price overlay. G4 (founder round 23): observedAt is the
  // server-disclosed OBSERVATION clock — the header below keys off it,
  // never off a fetch/arrival time, and the LIVE word is earned by
  // actual observations (a fetch is not a freshness claim).
  const { prices, loading, observedAt } = useLivePrices(cryptoSymbols, 60000);

  // AUDIT 2026-12-27 (H4): the aggregates strip previously rendered
  // hardcoded UNAVAILABLE slots. The analytics wire now carries REAL
  // global aggregates (CoinMarketCap), Fear & Greed (alternative.me) and
  // per-coin indicators computed from real provider history. Every field
  // rides its own null — absent means the strip falls back to the honest
  // '—' states below, never a fabricated number.
  const [analytics, setAnalytics] = useState<CryptoAnalyticsPayload | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch('/api/crypto/analytics', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!cancelled && d && typeof d === 'object') setAnalytics(d as CryptoAnalyticsPayload); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);
  const globalMetrics = analytics?.global ?? null;
  const fearGreed = analytics?.fearGreed ?? null;
  const coinAnalytics = analytics?.coins ?? null;
  const avgRsi = useMemo(() => {
    const rsis = CRYPTO_ASSETS
      .map((a) => coinAnalytics?.[a.symbol]?.rsi14 ?? null)
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    return rsis.length > 0 ? Math.round((rsis.reduce((s, v) => s + v, 0) / rsis.length) * 10) / 10 : null;
  }, [coinAnalytics]);
  // Auditor HOLD (2026-12-25, C35 presentation): the header word comes
  // from the entry STATUSES via presentationState — a CACHED replay
  // (positive price, stale observation) must never light the LIVE
  // header. Counts are exposed per state; LIVE is claimed only for
  // genuinely live entries.
  const stateCounts = useMemo(() => {
    const counts = { live: 0, cached: 0 };
    for (const p of Object.values(prices)) {
      const s = presentationState(p);
      if (s === 'live') counts.live += 1;
      else if (s === 'cached') counts.cached += 1;
    }
    return counts;
  }, [prices]);

  const categoryOf = (raw: string): string => {
    if (raw === 'Smart Contract Platform' || raw === 'Store of Value' || raw === 'Interoperability') return 'Layer 1';
    if (raw === 'DeFi') return 'DeFi';
    if (/stable/i.test(raw)) return 'Stablecoins';
    return raw;
  };
  // P2-7/P1 (live audit 2026-12-28): pills exist only for categories the
  // served list actually contains — the old static list always rendered
  // "Stablecoins" even with zero stablecoins in the list.
  const presentCategories = Array.from(new Set(CRYPTO_ASSETS.map(c => categoryOf(c.sector))));
  const preferredCategories = ['Layer 1', 'DeFi', 'Stablecoins'];
  const sectors = ['All', ...preferredCategories.filter(c => presentCategories.includes(c)), ...presentCategories.filter(c => !preferredCategories.includes(c))];
  const filtered = sector === 'All' ? CRYPTO_ASSETS : CRYPTO_ASSETS.filter(c => categoryOf(c.sector) === sector);
  const rowsAreCached = stateCounts.cached > 0 && stateCounts.live === 0;
  const kpiState = (hasValue: boolean): 'live' | 'cached' | 'unavailable' =>
    !hasValue ? 'unavailable' : rowsAreCached ? 'cached' : 'live';

  // Audit 2026-10-02 (P1): Volume 24h sums the actual per-asset 24h
  // VOLUMES from the live transport (it previously summed PRICES divided
  // by 1e9 — the wrong metric). No live volume anywhere -> UNAVAILABLE.
  const liveVolumes = useMemo(() =>
    CRYPTO_ASSETS.map(a => prices[a.symbol]?.volume24h).filter(
      (v): v is number => typeof v === 'number' && v > 0,
    ), [prices]);
  const totalVolume24h = liveVolumes.length > 0 ? liveVolumes.reduce((s, v) => s + v, 0) : null;

  // cross-asset-evidence-and-copy (C36 partial-aggregate disclosure): the
  // 24H VOLUME card prints the CoinMarketCap GLOBAL total (all crypto)
  // while the visible asset list is this page's tracked universe — two
  // different figures. The disclosure distinguishes them, with counts:
  // the global total vs the tracked-universe subtotal, and the subtotal
  // only sums the assets with an OBSERVED volume (a partial aggregate is
  // never presented as the market total). Null when neither figure can be
  // stated — an all-dashes card needs no disambiguation.
  const volumeDisclosure =
    globalMetrics?.totalVolume24hUsd != null
      ? totalVolume24h === null
        ? `Global total — all crypto. No tracked-universe volume observed (0 of ${CRYPTO_ASSETS.length} assets).`
        : `Global total — all crypto. The ${CRYPTO_ASSETS.length} tracked assets on this page sum to ${formatUsdCompact(totalVolume24h)} (${liveVolumes.length} with observed volume).`
      : totalVolume24h !== null
        ? `Tracked-universe subtotal — ${liveVolumes.length} of ${CRYPTO_ASSETS.length} assets with observed volume; not the global market total.`
        : null;

  const fgColor = 'var(--text-muted)';

  // Calculate metrics with the fetched prices
  const totalMarketCap = useMemo(() => {
    let sum = 0;
    CRYPTO_ASSETS.forEach(asset => {
      const livePrice = prices[asset.symbol];
      // G6: an unobserved price is skipped in the derivation — never read as 0.
      // S0G-2: seed caps/prices are null until a feed observes them.
      if (livePrice && typeof livePrice.price === 'number' && asset.marketCap !== null && asset.price !== null) {
        sum += livePrice.price * (asset.marketCap / asset.price);
      }
    });
    // AUDIT P0: no live price inputs -> no total (never the typed sum).
    return sum > 0 ? sum : null;
  }, [prices]);

  return (
    <main className="page-bg">

      {/* Header */}
      <div className="page-header">
        <div className="content-wrapper">
          <div className="page-breadcrumb">
            <Link href="/" style={{ color: 'var(--accent-gold)', textDecoration: 'none' }}>RISHI TERMINAL</Link>
            {' > '}
            <span>{t('crypto.breadcrumb')}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 24 }}>
            <div>
              <h1 className="philosophy-heading" style={{ fontSize: 32, color: 'var(--accent-gold)', marginBottom: 8 }}>
                {t('crypto.title')}
              </h1>
              <p style={{ fontSize: 13, color: 'var(--text-secondary)', maxWidth: 520, lineHeight: 1.6 }}>
                {t('crypto.subtitle')}
              </p>
            </div>
            {(stateCounts.live + stateCounts.cached) > 0 && (
              <div style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'monospace', textAlign: 'right' }}>
                {stateCounts.live > 0 && (
                  <div style={{ color: '#00BA7C', fontWeight: 700 }}>● {stateCounts.live === CRYPTO_ASSETS.length ? 'LIVE' : `LIVE ${stateCounts.live}/${CRYPTO_ASSETS.length}`}</div>
                )}
                {stateCounts.cached > 0 && (
                  <div style={{ color: '#FB923C', fontWeight: 700 }}>● CACHED {stateCounts.cached}/{CRYPTO_ASSETS.length}</div>
                )}
                {observedAt ? <div>Observed {observedAt.toLocaleTimeString('en-IN')}</div> : <div>Observation time not disclosed</div>}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="content-wrapper" style={{ padding: '28px 24px' }}>

        {/* Market Overview — every card carries its data-state chip (P1) */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 12, marginBottom: 28 }}>
          {[
            // AUDIT 2026-12-27 (H4): TOTAL MARKET CAP and VOLUME now come
            // from CoinMarketCap global-metrics (real totals). The derived
            // seed-ratio path remains ONLY as fallback when CMC is not
            // configured, and is labelled 'derived' where it is used.
            {
              label: t('crypto.totalMarketCap'),
              value: globalMetrics?.totalMarketCapUsd != null
                ? '$' + (globalMetrics.totalMarketCapUsd / 1e12).toFixed(2) + 'T'
                : totalMarketCap === null ? '—' : '$' + (totalMarketCap / 1e12).toFixed(2) + 'T',
              color: 'var(--accent-gold)',
              state: (globalMetrics?.totalMarketCapUsd != null ? kpiState(true)
                : totalMarketCap === null ? 'unavailable' : 'derived') as 'live' | 'cached' | 'derived' | 'unavailable',
              title: globalMetrics?.totalMarketCapUsd != null
                ? `Live total crypto market cap — CoinMarketCap global-metrics, observed ${globalMetrics.asOf ?? 'time not disclosed'}`
                : totalMarketCap === null
                  ? 'No live market-cap source configured — unavailable'
                  : `Derived from LIVE price inputs x reference market caps (${CRYPTO_ASSETS.filter(a => prices[a.symbol] && typeof prices[a.symbol]?.price === 'number' && a.marketCap !== null && a.price !== null).length} of ${CRYPTO_ASSETS.length} assets priced)`,
            },
            {
              label: t('crypto.volume24h'),
              value: globalMetrics?.totalVolume24hUsd != null
                ? formatUsdCompact(globalMetrics.totalVolume24hUsd)
                : formatUsdCompact(totalVolume24h),
              color: 'var(--text-primary)',
              state: (globalMetrics?.totalVolume24hUsd != null ? kpiState(true)
                : totalVolume24h === null ? 'unavailable' : kpiState(true)) as 'unavailable' | 'live' | 'cached',
              title: globalMetrics?.totalVolume24hUsd != null
                ? `Live total 24h volume (all crypto) — CoinMarketCap global-metrics, observed ${globalMetrics.asOf ?? 'time not disclosed'}`
                : totalVolume24h === null
                  ? 'No live 24h volume disclosed by the upstream'
                  : `Sum of live 24h volumes (${liveVolumes.length} of ${CRYPTO_ASSETS.length} assets)`,
            },
            // AUDIT 2026-12-27 (H4): AVG RSI is the mean of per-coin RSI(14)
            // computed from real CoinGecko daily closes (365-day series).
            {
              label: t('crypto.avgRsi'),
              value: avgRsi === null ? '—' : String(avgRsi),
              color: 'var(--accent-gold)',
              state: (avgRsi === null ? 'unavailable' : kpiState(true)) as 'unavailable' | 'live' | 'cached',
              title: avgRsi === null
                ? 'RSI is not computed from live data — unavailable (CoinGecko history lane not configured)'
                : `Mean RSI(14) across ${CRYPTO_ASSETS.filter(a => typeof coinAnalytics?.[a.symbol]?.rsi14 === 'number').length} priced assets — computed from live CoinGecko daily closes`,
            },
            {
              label: t('crypto.sentiment'),
              value: fearGreed?.classification ?? '—',
              color: 'var(--accent-green)',
              state: (fearGreed?.classification ? kpiState(true) : 'unavailable') as 'unavailable' | 'live' | 'cached',
              title: fearGreed?.classification
                ? `Live Fear & Greed classification (${fearGreed.value}/100) — alternative.me, observed ${fearGreed.asOf ?? 'time not disclosed'}`
                : 'No live sentiment source configured — unavailable',
            },
            {
              label: t('crypto.btcDominance'),
              value: globalMetrics?.btcDominancePct == null ? '—' : globalMetrics.btcDominancePct.toFixed(2) + '%',
              color: 'var(--accent-gold)',
              state: (globalMetrics?.btcDominancePct != null ? kpiState(true) : 'unavailable') as 'unavailable' | 'live' | 'cached',
              title: globalMetrics?.btcDominancePct != null
                ? `Live BTC dominance — CoinMarketCap global-metrics, observed ${globalMetrics.asOf ?? 'time not disclosed'}`
                : 'Dominance is not fetched live — unavailable (CMC global-metrics lane not configured)',
            },
            {
              label: t('crypto.fearGreed'),
              value: fearGreed?.value == null ? '—' : `${fearGreed.value}`,
              color: fgColor,
              state: (fearGreed?.value != null ? kpiState(true) : 'unavailable') as 'unavailable' | 'live' | 'cached',
              title: fearGreed?.value != null
                ? `Live Fear & Greed index — alternative.me, observed ${fearGreed.asOf ?? 'time not disclosed'}`
                : 'The Fear & Greed index is not fetched live — unavailable',
            },
          ].map(stat => (
            <div key={stat.label} className="card-sacred" style={{ padding: 16 }}>
              <div style={{ fontSize: 9, color: 'var(--text-muted)', marginBottom: 8, letterSpacing: 1, display: 'flex', alignItems: 'center' }}>
                <span>{stat.label.toUpperCase()}</span>
                <ProvenanceChip state={stat.state} title={stat.title} />
              </div>
              <div style={{ fontSize: 16, fontWeight: 700, fontFamily: 'monospace', color: stat.color }}>{stat.value}</div>
              {stat.label === t('crypto.volume24h') && volumeDisclosure !== null && (
                <div style={{ fontSize: 9, color: 'var(--text-muted)', marginTop: 6, lineHeight: 1.5 }}>{volumeDisclosure}</div>
              )}
            </div>
          ))}
        </div>

        {/* Fear & Greed Gauge — LIVE from alternative.me (audit 2026-12-27 H4) */}
        <div className="card-sacred" style={{ padding: 24, marginBottom: 28 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
            <div>
              <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 6, display: 'flex', alignItems: 'center' }}>
                <span>{t('crypto.fearGreedIndex')}</span>
                <ProvenanceChip
                  state={fearGreed?.value != null ? kpiState(true) : 'unavailable'}
                  title={fearGreed?.value != null
                    ? `Live index — alternative.me, observed ${fearGreed.asOf ?? 'time not disclosed'}`
                    : 'The Fear & Greed index is not fetched live — unavailable'}
                />
              </div>
              <div style={{ fontSize: 24, fontWeight: 700, fontFamily: 'monospace', color: fearGreed?.value != null ? 'var(--text-primary)' : 'var(--text-muted)' }}>
                {fearGreed?.value != null ? `${fearGreed.value} ${fearGreed.classification ?? ''}` : '—'}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 24, fontSize: 12, color: 'var(--text-muted)', fontFamily: 'monospace' }}>
              <span>{t('crypto.yesterday')}: <strong style={{ color: 'var(--text-primary)' }}>{fearGreed?.yesterday ?? '—'}</strong></span>
              <span>{t('crypto.lastWeek')}: <strong style={{ color: 'var(--text-primary)' }}>{fearGreed?.lastWeek ?? '—'}</strong></span>
              <span>{t('crypto.lastMonth')}: <strong style={{ color: 'var(--text-primary)' }}>{fearGreed?.lastMonth ?? '—'}</strong></span>
            </div>
          </div>
          <div style={{ position: 'relative', height: 20, background: 'linear-gradient(90deg, #F4212E 0%, #FFD700 50%, #00BA7C 100%)', borderRadius: 10, opacity: 0.35 }}>
            {/* The needle claims position ONLY for a live observation —
                same rule the price chips follow (presence gates rendering). */}
            {fearGreed?.value != null && (
              <div style={{
                position: 'absolute', top: -4, bottom: -4,
                left: `calc(${Math.min(100, Math.max(0, fearGreed.value))}% - 2px)`,
                width: 4, background: 'var(--text-primary)', borderRadius: 2,
              }} />
            )}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8, fontSize: 11, color: 'var(--text-muted)' }}>
            <span>{t('crypto.extremeFear')} (0)</span>
            <span>{t('crypto.neutral')} (50)</span>
            <span>{t('crypto.extremeGreed')} (100)</span>
          </div>
        </div>

        {/* Crypto Assets Table */}
        <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 3, marginBottom: 16, fontFamily: 'monospace' }}>
          {t('crypto.allCryptoAssets')}
        </div>
        <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
          {sectors.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSector(s)}
              aria-pressed={sector === s}
              style={{
                padding: '8px 14px',
                borderRadius: 8,
                fontSize: 12,
                cursor: 'pointer',
                fontWeight: sector === s ? 700 : 500,
                // P1 (live audit 2026-12-28): the inactive pill kept a hard-coded
                // dark background in BOTH themes — in emerald-light the muted
                // text (#556478) landed on that dark slate at 2.94:1 (WCAG AA
                // fail). Theme-aware surface + text keeps ≥4.5:1 in both.
                border: sector === s ? '1px solid rgba(212,175,55,0.5)' : '1px solid var(--border-subtle)',
                background: sector === s ? 'rgba(212,175,55,0.15)' : 'var(--bg-elevated)',
                color: sector === s ? 'var(--accent-gold)' : 'var(--text-secondary)',
                fontFamily: 'monospace',
              }}
            >
              {s}
            </button>
          ))}
        </div>

        <div className="card-sacred" style={{ overflow: 'hidden' }}>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-primary)', background: 'var(--bg-secondary)' }}>
                  {['Asset', 'Price', 'Change 24h', 'Market Cap', 'Volume 24h'].map((h, i) => (
                    <th key={h} style={{
                      textAlign: i === 0 ? 'left' : 'right',
                      padding: '14px 24px',
                      fontSize: 9,
                      fontFamily: 'monospace',
                      color: 'var(--text-muted)',
                      letterSpacing: 1,
                      fontWeight: 600,
                    }}>{h.toUpperCase()}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map(asset => {
                  const liveData = prices[asset.symbol];
                  // G6: an entry whose price/change is null renders '—' —
                  // never a fabricated $0.00 or 0.00% move.
                  // Full-tab audit 2026-12-27: an absent entry (symbol the
                  // batch did not return) rendered literal "$..." / "..."
                  // placeholders in production. Absent-after-load is an
                  // honest '—' with an UNAVAILABLE chip; '…' is reserved
                  // for the in-flight first fetch.
                  const rowState = presentationState(liveData);
                  const displayPrice = liveData
                    ? (typeof liveData.price === 'number'
                      ? `$${liveData.price.toLocaleString('en-US', { maximumFractionDigits: 2 })}`
                      : '—')
                    : '—';
                  // Auditor HOLD (2026-12-25, C1): the % column reads ONLY
                  // the percent field. The previous code rendered the
                  // ABSOLUTE `change` with a % suffix — a unit-confused
                  // figure whenever the two diverge. Absent percent
                  // renders '—', never the absolute value in disguise.
                  const displayChange = liveData
                    ? (typeof liveData.changePercent24h === 'number'
                      ? `${liveData.changePercent24h > 0 ? '+' : ''}${liveData.changePercent24h.toFixed(2)}%`
                      : '—')
                    : '—';
                  
                  return (
                    <tr
                      key={asset.symbol}
                      role="link"
                      tabIndex={0}
                      aria-label={`${asset.name} (${asset.symbol}) — open details`}
                      onKeyDown={e => { if (e.key === 'Enter') router.push(`/crypto/${asset.symbol}`); }}
                      style={{ borderBottom: '1px solid var(--border-subtle)', cursor: 'pointer' }}
                      onClick={() => router.push(`/crypto/${asset.symbol}`)}
                      onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = 'rgba(255,215,0,0.03)'}
                      onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = 'transparent'}
                    >
                      <td style={{ padding: '16px 24px', textAlign: 'left' }}>
                        <div style={{ fontWeight: 700, color: 'var(--text-primary)', fontSize: 14, marginBottom: 4 }}>
                          {asset.emoji} {asset.symbol}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{asset.name}</div>
                      </td>
                      <td style={{ textAlign: 'right', padding: '16px 24px', fontWeight: 700, fontSize: 16, color: 'var(--accent-gold)', fontFamily: 'monospace' }}>
                        {displayPrice}
                        {(liveData || !loading) && <> <ProvenanceChip state={chipStateForPresentation(rowState)} /></>}
                        {!liveData && !loading ? <> <ProvenanceChip state="unavailable" /></> : null}
                      </td>
                      <td style={{ textAlign: 'right', padding: '16px 24px', fontSize: 14, fontFamily: 'monospace', fontWeight: 700, color: !liveData || typeof liveData.changePercent24h !== 'number' ? 'var(--text-muted)' : liveData.changePercent24h > 0 ? 'var(--accent-green)' : 'var(--accent-red)' }}>
                        {displayChange}
                      </td>
                      <td style={{ textAlign: 'right', padding: '16px 24px', color: 'var(--text-secondary)', fontFamily: 'monospace' }}>
                        {/* Round-5 audit (finding 15): T-tier + separators —
                            "$1950.0B" for a $1.95T asset hid the magnitude
                            and glued into the chip text on copy. */}
                        {(() => {
                          const cap = coinAnalytics?.[asset.symbol]?.marketCap;
                          return typeof cap === 'number' && cap > 0 ? formatUsdCompact(cap) : '—';
                        })()}
                      </td>
                      <td style={{ textAlign: 'right', padding: '16px 24px', color: 'var(--text-secondary)', fontFamily: 'monospace' }}>
                        {(() => {
                          const vol = (liveData && typeof liveData.volume24h === 'number' && liveData.volume24h > 0)
                            ? liveData.volume24h
                            : coinAnalytics?.[asset.symbol]?.volume24h;
                          return typeof vol === 'number' && vol > 0
                            ? <>{formatUsdCompact(vol)} <ProvenanceChip state={chipStateForPresentation(liveData ? presentationState(liveData) : 'cached')} /></>
                            : <>{'—'}</>;
                        })()}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Crypto Rishis */}
        <div style={{ marginTop: 40, marginBottom: 8 }}>
          <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 3, marginBottom: 16, fontFamily: 'monospace' }}>
            {t('crypto.cryptoPhilosophers')}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {/* FD-23 (P1 dedupe, live audit 2026-12-28): every heuristic card
              repeated the identical "Heuristic reference — static reference
              inputs, not a verdict" note, so the same disclosure printed
              six times across three cards. ONE section-level note now
              covers the whole roster (rendered when ANY card is a
              heuristic reference); the per-card copy is gone. The wording
              stays the ONE source: lib/gurus/heuristic.ts via
              GuruHeuristicNote. */}
          {(guruVerdicts ?? []).some(v => v.outputType === 'heuristic-reference') && (
            <div style={{ marginBottom: 4 }}>
              <GuruHeuristicNote />
            </div>
          )}
          {(guruVerdicts ?? []).map(verdict => {
            const guru = CRYPTO_GURUS.find(g => g.id === verdict.id);
            if (!guru) return null;
            const isExpanded = expandedCard === guru.id;

            const result = {
              outputType: verdict.outputType,
              score: verdict.score,
              category: verdict.category,
              label: verdict.label,
              insight: verdict.insight ?? '',
              comps: verdict.comps ?? [],
            };

            return (
              <div
                key={guru.id}
                className="card-sacred"
                style={{ padding: 0, overflow: 'hidden', cursor: 'pointer' }}
                onClick={() => setExpandedCard(isExpanded ? null : guru.id)}
              >
                <div style={{ height: 3, background: 'linear-gradient(90deg, var(--accent-gold), #A78BFA)' }} />
                <div style={{ padding: '20px 24px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                      <div style={{
                        width: 48, height: 48, borderRadius: '50%',
                        background: 'rgba(255,215,0,0.1)',
                        border: '1px solid rgba(255,215,0,0.3)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontSize: 11, fontWeight: 700, fontFamily: 'monospace',
                        color: 'var(--accent-gold)',
                      }}>
                        {guru.tag}
                      </div>
                      <div>
                        <div className="philosophy-heading" style={{ fontSize: 18, color: 'var(--text-primary)', marginBottom: 4, display: 'flex', alignItems: 'center' }}>
                          {guru.name}
                          <SimulatedPersonaChip />
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          {guru.bio}
                        </div>
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: 48, fontWeight: 900, fontFamily: 'monospace', color: result.score === null ? 'var(--text-muted)' : scoreColor(result.score), lineHeight: 1 }}>
                        {result.score === null ? '\u2014' : result.score}
                      </div>
                      <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 4 }}>
                        {/* FD-23: the category under the score — the P0-6
                            vocabulary on heuristic-reference output, the
                            scorer's own label on a live verdict. */}
                        {result.category ?? result.label}
                      </div>
                    </div>
                  </div>
                  {/* FD-23: the heuristic-reference disclosure moved to the
                      ONE section-level note above (per-card repetition
                      deduped — P1, live audit 2026-12-28). */}
                  {isExpanded && (
                    <div style={{ paddingTop: 16, borderTop: '1px solid var(--border-subtle)' }}>
                      {result.insight && (
                        <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.8, marginBottom: 16 }}>
                          {result.insight}
                        </div>
                      )}
                      {result.comps.length > 0 && (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 8 }}>
                          {result.comps.map((c, i) => (
                          <div key={i} style={{
                            background: 'var(--bg-secondary)',
                            padding: 12,
                            borderRadius: 6,
                            textAlign: 'center',
                          }}>
                            <div style={{ fontSize: 9, color: 'var(--text-muted)', marginBottom: 4 }}>
                              {c.label}
                            </div>
                            <div style={{ fontSize: 16, fontWeight: 700, color: scoreColor(c.v) }}>
                              {c.v}
                            </div>
                            <div style={{ fontSize: 9, color: 'var(--text-muted)', marginTop: 2 }}>
                              {c.wt}% weight
                            </div>
                          </div>
                        ))}
                      </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

      </div>
    </main>
  );
}
