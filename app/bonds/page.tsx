'use client';

import { useState, useMemo, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BONDS } from '../../data/bonds';
import { useLanguage } from '../../lib/language';
import { useLivePrices } from '../../hooks/useLivePrices';
import { bondMaturityState } from '../../lib/bonds/maturity';
import { ProvenanceChip, chipStateForPresentation } from '../../components/shared/ProvenanceChip';
import { observedPrice, presentationState } from '../../lib/pricePresentation';
import type { LiveMacro } from '../../lib/macro/liveMacro';
import { averageObservedYieldsByCurrency, describeYieldAverage } from '../../lib/bonds/yieldAggregate';

type BondType = 'All' | 'G-Sec' | 'SDL' | 'Corporate' | 'T-Bill' | 'US-Treasury';

function typeColor(type: string) {
  if (type === 'G-Sec')     return 'var(--accent-green)';
  if (type === 'SDL')       return '#60a5fa';
  if (type === 'Corporate') return 'var(--accent-gold)';
  return '#c084fc';
}

function ytmColor(ytm: number | null) {
  if (ytm === null) return 'var(--text-secondary)';
  if (ytm >= 8) return 'var(--accent-green)';
  if (ytm >= 7) return 'var(--accent-gold)';
  return '#60a5fa';
}

export default function BondsPage() {
  const { t } = useLanguage();
  const router = useRouter();
  const [typeFilter, setTypeFilter] = useState<BondType>('All');
  const [sortBy, setSortBy] = useState<'ytm' | 'duration' | 'maturity'>('ytm');

  const bondList = Object.values(BONDS);
  
  // Extract bond symbols for live YTM fetching
  const bondSymbols = useMemo(() => bondList.map(b => b.symbol), []);
  const { prices, loading, error, lastUpdated, observedAt } = useLivePrices(bondSymbols);
  const [macro, setMacro] = useState<LiveMacro | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch('/api/macro/live', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d) setMacro(d as LiveMacro);
      })
      .catch(() => {
        if (!cancelled) setMacro(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  const yieldCurve = (['US2Y', 'US5Y', 'US10Y', 'US30Y'] as const)
    .map((tenor) => {
      const row = macro?.usYields?.[tenor];
      if (row && typeof row.value === 'number') return { tenor: tenor.replace('US', ''), value: row.value };
      // Same FRED/stored observations the tenor rows already render.
      const observed = observedPrice(prices[tenor]);
      return observed !== null ? { tenor: tenor.replace('US', ''), value: observed } : null;
    })
    .filter((y): y is { tenor: string; value: number } => y !== null);

  // Merge live yields into bonds. Audit 2026-10-02 (P1): each row tracks
  // whether its YTM is live or the static reference value, and a matured
  // instrument is explicitly labelled (IN91DTB matured 2026-08-15 — the
  // date is derived, never re-hardcoded and never silently replaced).
  const enrichedBonds = useMemo(() => {
    return bondList.map(bond => {
      const liveData = prices[bond.symbol];
      // G6: a live entry without a price observation is NOT a live yield —
      // the static reference yield stays and is labelled reference below.
      // Full-tab audit 2026-12-27: liveness keyed on price-presence, so a
      // stored FRED yield (status CACHED) rendered as a LIVE chip and
      // entered the "LIVE" average. The state now derives from the entry
      // status via the ONE presentation owner; live and cached are
      // tracked separately (ytmIsLive / ytmIsCached).
      const ytmState = presentationState(liveData);
      if (ytmState === 'live' || ytmState === 'cached' || ytmState === 'stale' || ytmState === 'delayed' || ytmState === 'research') {
        return {
          ...bond,
          ytm: liveData!.price as number,
          change24h: liveData!.change,
          ytmIsLive: ytmState === 'live',
          ytmIsCached: ytmState === 'cached' || ytmState === 'delayed' || ytmState === 'research',
          // IN10YS (2027-01-01): a replay past the one-week cache window —
          // the value renders, the chip says STALE (the age is disclosed by
          // the presentation owner; a 5-month-old CACHED claim was the lie).
          ytmIsStale: ytmState === 'stale',
          maturity: bondMaturityState(bond.maturityDate),
        };
      }
      // P0-9: US-Treasury tenor rows fall back to the SAME FRED macro
      // observations the curve card renders — the pre-fix rows ignored
      // macro.usYields entirely, so the card showed "2Y 4.85" while the
      // table printed "— REFERENCE" for the identical tenor.
      if (bond.type === 'US-Treasury') {
        const tenorRow = macro?.usYields?.[bond.symbol as 'US2Y' | 'US5Y' | 'US10Y' | 'US30Y'];
        if (tenorRow && typeof tenorRow.value === 'number') {
          return {
            ...bond,
            ytm: tenorRow.value,
            change24h: null,
            ytmIsLive: false,
            ytmIsCached: true,
            ytmIsStale: false,
            maturity: bondMaturityState(bond.maturityDate),
          };
        }
      }
      return { ...bond, change24h: null, ytmIsLive: false, ytmIsCached: false, ytmIsStale: false, maturity: bondMaturityState(bond.maturityDate) };
    });
  }, [prices, bondList, macro]);

  const filtered = typeFilter === 'All'
    ? enrichedBonds
    : enrichedBonds.filter(b => b.type === typeFilter);

  const sorted = [...filtered].sort((a, b) => {
    // S0G-2: unobserved (null) values sort last, never as 0.
    if (sortBy === 'ytm')      return (b.ytm ?? -Infinity) - (a.ytm ?? -Infinity);
    if (sortBy === 'duration') return (b.duration ?? -Infinity) - (a.duration ?? -Infinity);
    return new Date(a.maturityDate).getTime() - new Date(b.maturityDate).getTime();
  });

  const gSecs     = enrichedBonds.filter(b => b.type === 'G-Sec');
  const sdls      = enrichedBonds.filter(b => b.type === 'SDL');
  const corporate = enrichedBonds.filter(b => b.type === 'Corporate');
  const tbills    = enrichedBonds.filter(b => b.type === 'T-Bill' && b.maturity !== 'matured');
  // Round-5 audit (finding 5): the four US-Treasury rows used to be
  // invisible in the type tiles (sum 13 vs "17 total"), because no tile
  // counted them and the filter tabs omitted the type entirely.
  const ustreas    = enrichedBonds.filter(b => b.type === 'US-Treasury');
  // P1 (live audit 2026-12-28, "TOTAL BONDS 15 vs 4+3+3+0+4 = 14"): the
  // headline counted the matured T-bill (IN182DTB, shown as historical
  // reference) while every type tile excluded it — the tiles could never
  // sum to the headline. The headline is the ACTIVE count now; the
  // matured row stays rendered, labelled MATURED, and is named in the
  // caption below the number.
  const maturedBonds = enrichedBonds.filter(b => b.maturity === 'matured');
  const activeBonds  = enrichedBonds.filter(b => b.maturity !== 'matured');

  // Audit 2026-10-02 (P1): the average is computed over OBSERVED yields
  // only — an average over mixed live/static rows presented a
  // current-looking figure derived from stale reference data. No observed
  // yields -> em dash. Full-tab audit 2026-12-27: the pool is live +
  // cached stored yields, and the chip names the weakest state in the
  // pool (any cached replay downgrades the aggregate label to CACHED).
  // Task bond-avg-ytm-currency (2026-12-31): the average is taken WITHIN
  // one currency. The live page averaged the India 10Y G-Sec yield with
  // four US Treasury yields into one "AVG YTM 5.42%" — a number with no
  // measurement definition (C34/C36). One tile per currency, each naming
  // its numerator and denominator; bonds of an unknown country are left
  // out of every average (fail closed).
  const yieldAverages = averageObservedYieldsByCurrency(enrichedBonds);
  const anyObservedYield = yieldAverages.groups.some((g) => g.observed > 0);
  const anyCachedYield = yieldAverages.groups.some((g) => g.cached > 0);
  // The LIVE stamp needs an observed pool with NO cached yield in any currency.
  const allObservedYieldsLive = anyObservedYield && !anyCachedYield;

  const types: BondType[] = ['All', 'G-Sec', 'SDL', 'Corporate', 'T-Bill', 'US-Treasury'];

  const stats: Array<{
    label: string; count: string | number; color: string; bg: string; border: string;
    chip?: string; chipState?: 'live' | 'cached' | 'reference'; title?: string;
  }> = [
    { label: t('bonds.gSecs'),        count: gSecs.length,             color: 'var(--accent-green)', bg: 'rgba(16,185,129,0.08)', border: 'rgba(16,185,129,0.2)' },
    { label: t('bonds.sdls'),          count: sdls.length,              color: '#60a5fa',             bg: 'rgba(96,165,250,0.08)', border: 'rgba(96,165,250,0.2)' },
    { label: t('bonds.corporate'),     count: corporate.length,         color: 'var(--accent-gold)',  bg: 'rgba(255,215,0,0.08)',  border: 'rgba(255,215,0,0.2)' },
    { label: t('bonds.tBills'),       count: tbills.length,            color: '#c084fc',             bg: 'rgba(192,132,252,0.08)', border: 'rgba(192,132,252,0.2)' },
    { label: t('bonds.usTreasuries'), count: ustreas.length,            color: '#34d399',             bg: 'rgba(52,211,153,0.08)',  border: 'rgba(52,211,153,0.2)' },
    ...yieldAverages.groups.map((group) => {
      const described = describeYieldAverage(group);
      return {
        label: `${t('bonds.avgYtm')} · ${group.currency}`,
        count: group.average === null ? '—' : group.average.toFixed(2) + '%',
        color: 'var(--accent-green)', bg: 'rgba(16,185,129,0.08)', border: 'rgba(16,185,129,0.2)',
        chip: described.chip,
        chipState: (group.weakest === null ? 'reference' : group.weakest) as 'live' | 'cached' | 'reference',
        title: described.tooltip,
      };
    }),
    {
      label: t('bonds.avgDuration'), count: '—',
      color: '#f472b6', bg: 'rgba(244,114,182,0.08)', border: 'rgba(244,114,182,0.2)',
      chip: 'UNAVAILABLE', chipState: 'reference',
      title: 'Durations are static reference values — withheld (AUDIT P0)',
    },
  ];

  return (
    <main className="page-bg">

      {/* Header */}
      <div className="page-header">
        <div className="content-wrapper">
          <div className="page-breadcrumb">
            <Link href="/" style={{ color: 'var(--accent-gold)', textDecoration: 'none' }}>RISHI TERMINAL</Link>
            {' > '}
            <span>{t('bonds.breadcrumb')}</span>
          </div>

          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 24, marginBottom: 28 }}>
            <div>
              <h1 className="page-title" style={{ fontSize: 36, color: 'var(--accent-gold)', marginBottom: 8 }}>
                {t('bonds.title')}
              </h1>
              <p style={{ fontSize: 13, color: 'var(--text-secondary)', maxWidth: 480, lineHeight: 1.6 }}>
                {t('bonds.subtitle')}
              </p>
              {anyObservedYield ? (
                <div style={{ fontSize: 10, fontFamily: 'monospace', color: 'var(--text-muted)', marginTop: 8 }}>
                  {allObservedYieldsLive
                    ? `Live yields — updated ${lastUpdated?.toLocaleTimeString('en-IN') ?? ''}`
                    : observedAt
                      ? `Stored yields as of ${new Date(observedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`
                      : `Cached stored yields — updated ${lastUpdated?.toLocaleTimeString('en-IN') ?? ''}`}
                </div>
              ) : (
                <div style={{ fontSize: 10, fontFamily: 'monospace', color: 'var(--text-muted)', marginTop: 8 }}>
                  No live observations — static reference yields withheld
                </div>
              )}
            </div>

            <div style={{
              background: 'var(--bg-card)', border: '1px solid var(--border-primary)',
              borderRadius: 12, padding: '16px 24px', minWidth: 160,
            }}>
              <div style={{ fontSize: 9, fontFamily: 'monospace', color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 8 }}>
                {t('bonds.totalBonds')}
              </div>
              {/* P1 (live audit 2026-12-28): the ACTIVE count — the matured
                  T-bill (labelled MATURED, historical reference) no longer
                  inflates the headline above the sum of the type tiles. */}
              <div style={{ fontSize: 48, fontFamily: 'monospace', fontWeight: 700, color: 'var(--accent-gold)', lineHeight: 1 }}>
                {activeBonds.length}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 6 }}>
                {t('bonds.sovereignCorporate')}
                {maturedBonds.length > 0 ? ` · ${maturedBonds.length} matured shown separately` : null}
              </div>
            </div>
          </div>

          {/* Quick Stats */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(148px, 1fr))', gap: 12 }}>
            {stats.map(stat => (
              <div
                key={stat.label}
                style={{
                  background: stat.bg,
                  border: '1px solid ' + stat.border,
                  borderRadius: 10,
                  padding: '12px 16px',
                  minWidth: 0,
                  overflow: 'hidden',
                }}
              >
                <div style={{ fontSize: 9, fontFamily: 'monospace', color: 'var(--text-muted)', marginBottom: 4, letterSpacing: 1, display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 4, minWidth: 0 }}>
                  <span style={{ whiteSpace: 'nowrap' }}>{stat.label.toUpperCase()}</span>
                  {stat.chip && stat.chipState && (
                    <ProvenanceChip state={stat.chipState} label={stat.chip} title={stat.title ?? (stat.chipState === 'live' ? 'Average over live yields only' : stat.chipState === 'cached' ? 'Average over cached stored yields only' : 'Static reference dataset — illustrative')} />
                  )}
                </div>
                <div style={{ fontSize: 24, fontFamily: 'monospace', fontWeight: 700, color: stat.color }}>
                  {stat.count}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Error Banner */}
      {error && (
        <div className="content-wrapper" style={{ padding: '12px 24px' }}>
          <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 8, padding: '10px 16px', fontSize: 12, color: 'var(--accent-red)' }}>
            Error: {error} — live bond yields unavailable (static reference yields withheld)
          </div>
        </div>
      )}

      <div className="content-wrapper" style={{ padding: '28px 24px' }}>
        <div className="yield-curve-placeholder" data-yield-curve-placeholder>
          {yieldCurve.length >= 2 ? (
            <div style={{ width: '100%', padding: '16px 20px' }}>
              <div style={{ fontSize: 11, fontFamily: 'monospace', color: 'var(--text-muted)', marginBottom: 8, letterSpacing: 1 }}>
                US TREASURY YIELD CURVE
                <ProvenanceChip state="cached" title="FRED stored yields — a replay, not a fresh observation" />
              </div>
              <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontFamily: 'monospace', fontSize: 18, fontWeight: 700 }}>
                {yieldCurve.map((y) => (
                  <span key={y.tenor}>{y.tenor} {y.value.toFixed(2)}</span>
                ))}
              </div>
              <p style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 8 }}>FRED stored yields · percent per annum</p>
            </div>
          ) : (
            <span>— UNAVAILABLE</span>
          )}
        </div>

        {/* Filters */}
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
          <div style={{ display: 'flex', gap: 8 }}>
            {types.map(t => (
              <button
                key={t}
                onClick={() => setTypeFilter(t)}
                style={{
                  padding: '6px 14px', borderRadius: 6, fontSize: 11, cursor: 'pointer',
                  fontWeight: typeFilter === t ? 700 : 400,
                  border: typeFilter === t ? 'none' : '1px solid var(--border-primary)',
                  background: typeFilter === t ? typeColor(t === 'All' ? 'G-Sec' : t) + '20' : 'var(--bg-card)',
                  color: typeFilter === t ? typeColor(t === 'All' ? 'G-Sec' : t) : 'var(--text-muted)',
                  fontFamily: 'monospace',
                }}
              >
                {t}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', gap: 6 }}>
            <span style={{ fontSize: 11, color: 'var(--text-muted)', alignSelf: 'center', fontFamily: 'monospace' }}>
              {t('bonds.sortBy')}
            </span>
            {['maturity'].map(sort => (
              <button
                key={sort}
                onClick={() => setSortBy(sort as any)}
                style={{
                  padding: '6px 12px', fontSize: 11, borderRadius: 4,
                  background: sortBy === sort ? 'var(--accent-gold)' : 'var(--bg-card)',
                  color: sortBy === sort ? '#000' : 'var(--text-muted)',
                  border: sortBy === sort ? 'none' : '1px solid var(--border-primary)',
                  cursor: 'pointer', fontFamily: 'monospace', fontWeight: 600,
                }}
              >
                {sort.charAt(0).toUpperCase() + sort.slice(1)}
              </button>
            ))}
          </div>
        </div>

        {/* Bonds Table */}
        <div className="card-sacred" style={{ overflow: 'hidden' }}>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-primary)', background: 'var(--bg-secondary)' }}>
                  {[t('bonds.name'), t('bonds.type'), 'YTM', 'MATURITY', t('bonds.duration'), 'RATING'].map((h, i) => (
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
                {sorted.map(bond => (
                  <tr
                    key={bond.symbol}
                    role="link"
                    tabIndex={0}
                    aria-label={`${bond.name} — open details`}
                    onKeyDown={e => { if (e.key === 'Enter') router.push(`/bonds/${bond.symbol}`); }}
                    style={{ borderBottom: '1px solid var(--border-subtle)', cursor: 'pointer', transition: 'background 0.15s', opacity: bond.maturity === 'matured' ? 0.55 : 1 }}
                    onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = 'rgba(255,215,0,0.03)'}
                    onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = 'transparent'}
                      onClick={() => router.push(`/bonds/${bond.symbol}`)}
                  >
                    <td style={{ padding: '16px 24px' }}>
                      <div style={{ fontWeight: 700, color: 'var(--text-primary)', fontSize: 14 }}>
                        {bond.name}
                      </div>
                      <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>
                        {bond.symbol}
                      </div>
                    </td>
                    <td style={{ textAlign: 'right', padding: '16px 24px' }}>
                      <span style={{
                        fontSize: 11,
                        fontWeight: 700,
                        padding: '4px 10px',
                        borderRadius: 6,
                        background: typeColor(bond.type) + '20',
                        color: typeColor(bond.type),
                        fontFamily: 'monospace',
                      }}>
                        {bond.type}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right', padding: '16px 24px', fontWeight: 700, fontSize: 16, color: ytmColor(bond.ytm), fontFamily: 'monospace' }}>
                      {(bond.ytmIsLive || bond.ytmIsCached || bond.ytmIsStale) && bond.ytm !== null ? `${bond.ytm.toFixed(2)}%${bond.maturity === 'matured' ? ' (at maturity)' : ''}` : '—'}
                      {/* IN10YS + flash fix (2027-01-01): while the batch and
                          macro fetches are in flight the chip is LOADING —
                          never a REFERENCE claim over data not yet on the
                          client; once data lands the chip carries the row's
                          real state, STALE included (a replay older than the
                          one-week cache window). */}
                      <ProvenanceChip
                        state={
                          loading && !macro
                            ? chipStateForPresentation('loading')
                            : chipStateForPresentation(
                                bond.ytmIsStale ? 'stale'
                                : bond.ytmIsLive ? 'live'
                                : bond.ytmIsCached ? 'cached'
                                : 'static',
                              )
                        }
                        title={
                          loading && !macro ? 'Fetching observations — no claim yet'
                          : bond.ytmIsStale ? 'Stale stored yield — older than the one-week cache window; the age is disclosed, never badged CACHED'
                          : bond.ytmIsLive ? 'Live yield observation'
                          : bond.ytmIsCached ? 'Cached stored yield — a replay, not a fresh observation'
                          : 'Live yield unavailable — static reference yield withheld (AUDIT P0)'
                        }
                      />
                    </td>
                    <td style={{ textAlign: 'right', padding: '16px 24px', color: 'var(--text-secondary)', fontFamily: 'monospace' }}>
                      {new Date(bond.maturityDate).toLocaleDateString('en-IN', { year: 'numeric', month: 'short' })}
                      {bond.maturity === 'matured' && (
                        <span title="This instrument's recorded maturity date has passed — shown as historical reference. Replacement is a founder data decision (FD-9)." style={{ marginLeft: 8, fontSize: 9, fontWeight: 700, color: '#EF4444', background: 'rgba(239,68,68,0.10)', border: '1px solid rgba(239,68,68,0.35)', borderRadius: 4, padding: '2px 6px', letterSpacing: 1 }}>MATURED</span>
                      )}
                    </td>
                    <td style={{ textAlign: 'right', padding: '16px 24px', color: 'var(--text-secondary)', fontFamily: 'monospace' }}>
                      {'—'}
                    </td>
                    <td style={{ textAlign: 'right', padding: '16px 24px', fontWeight: 600, color: 'var(--accent-gold)' }}>
                      {bond.riskRating || 'AAA'}
                    </td>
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
