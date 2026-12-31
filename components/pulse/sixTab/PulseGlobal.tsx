'use client';

/**
 * PulseGlobal — the locked design's second tab: the former standalone
 * World Markets, Crypto and Forex views merged as clean sub-tabs with
 * zero jarring layout switches and exact ticker parity (WorldMarketsGrid
 * self-fetches the same /api/prices surface the tape reads).
 *
 * Honesty contracts:
 * - Crypto 24H volume is DISAMBIGUATED: the KPI is the whole-market
 *   figure and says so, beside the listed-subset note (the register's
 *   "$560B vs $46B ambiguity").
 * - The legacy "Crypto Philosophers" dev block is gone (blank dashes +
 *   "compile-time reference inputs" text) — live commentary or nothing.
 * - Forex carries the non-simultaneous print disclosure: bid/ask
 *   render — (indicative spot only), never a fabricated spread.
 */
import { useEffect, useMemo, useState } from 'react';
import { WorldMarketsGrid } from '@/components/markets/WorldMarketsGrid';
import { ScrollRegion } from '@/components/pulse/ScrollRegion';
import { useLivePrices } from '@/hooks/useLivePrices';
import { CRYPTO_ASSETS } from '@/data/crypto';
import { FOREX_PAIRS } from '@/data/forex';

type GlobalSub = 'world' | 'crypto' | 'forex';

function pct(x: number | null | undefined): string {
  if (typeof x !== 'number' || !Number.isFinite(x)) return '—';
  const r = Math.round(x * 100) / 100;
  return (r > 0 ? '+' : r < 0 ? '−' : '') + Math.abs(r).toFixed(2) + '%';
}
function tone(x: number | null | undefined): string {
  if (typeof x !== 'number' || !Number.isFinite(x) || x === 0) return 'var(--mp-mute)';
  return x > 0 ? 'var(--mp-up)' : 'var(--mp-down)';
}

export function PulseGlobal({ activeLens = 'None' }: { activeLens?: 'None' | 'All' | 'Hayek' | 'Friedman' | 'Keynes' }) {
  const [sub, setSub] = useState<GlobalSub>('world');
  // The whole-market figures (CoinMarketCap global metrics via
  // /api/crypto/analytics) — the disambiguation basis for the 24H volume.
  const [analytics, setAnalytics] = useState<{ totalVolume24hUsd: number | null; totalMarketCapUsd: number | null; btcDominancePct: number | null } | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch('/api/crypto/analytics', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!cancelled && d?.global) setAnalytics({ totalVolume24hUsd: typeof d.global.totalVolume24hUsd === 'number' ? d.global.totalVolume24hUsd : null, totalMarketCapUsd: typeof d.global.totalMarketCapUsd === 'number' ? d.global.totalMarketCapUsd : null, btcDominancePct: typeof d.global.btcDominancePct === 'number' ? d.global.btcDominancePct : null }); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const cryptoSymbols = useMemo(() => CRYPTO_ASSETS.map((c) => c.symbol), []);
  const { prices: cryptoPrices } = useLivePrices(cryptoSymbols, 60000);
  // The LISTED-subset 24H volume: summed over the observed assets only —
  // the honest counterpart to the whole-market figure above.
  const listedVolume = useMemo(() => {
    let sum = 0, observed = 0;
    for (const a of CRYPTO_ASSETS) {
      const v = cryptoPrices[a.symbol]?.volume24h;
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) { sum += v; observed += 1; }
    }
    return observed > 0 ? { sum, observed } : null;
  }, [cryptoPrices]);

  const pairList = useMemo(() => Object.values(FOREX_PAIRS), []);
  const forexSymbols = useMemo(() => pairList.map((p) => p.symbol), []);
  const { prices: fxPrices } = useLivePrices(forexSymbols, 60000);

  return (
    <section className="mp-panel" id="panel-global" role="tabpanel" data-mp-tab="global">
      <div className="mp-dateline">
        <span className="mp-mono">Cross-Asset Global Desk</span>
        <span className="mp-tag mp-tag-cached">Unified Markets · Crypto · Forex</span>
      </div>
      <h1 className="mp-h1">The global desk — world indices, crypto and FX in one workspace.</h1>
      <p className="mp-deck">
        The former standalone World Markets, Crypto and Forex views as clean sub-tabs: exact
        ticker parity, zero jarring layout switches, one observation state per figure.
      </p>

      <nav className="mp-subnav" aria-label="Global sub-views">
        <button type="button" className={`mp-sub ${sub === 'world' ? 'active' : ''}`} onClick={() => setSub('world')}>World Markets (8)</button>
        <button type="button" className={`mp-sub ${sub === 'crypto' ? 'active' : ''}`} onClick={() => setSub('crypto')}>Crypto ({CRYPTO_ASSETS.length})</button>
        <button type="button" className={`mp-sub ${sub === 'forex' ? 'active' : ''}`} onClick={() => setSub('forex')}>Forex ({pairList.length})</button>
      </nav>

      {sub === 'world' ? <WorldMarketsGrid activeLens={activeLens} /> : null}

      {sub === 'crypto' ? (
        <div data-mp-crypto>
          <div className="mp-kpi-strip" data-mp-crypto-kpis>
            <div className="mp-kpi-cell">
              <p className="mp-kpi-label">Global 24H Vol</p>
              <p className="mp-kpi-val">{analytics?.totalVolume24hUsd != null ? `$${(analytics.totalVolume24hUsd / 1e9).toFixed(1)}B` : '—'}</p>
              <p className="mp-kpi-sub">Whole market (the listed {listedVolume?.observed ?? CRYPTO_ASSETS.length} ≈ {listedVolume ? `$${(listedVolume.sum / 1e9).toFixed(1)}B` : '—'})</p>
            </div>
            <div className="mp-kpi-cell">
              <p className="mp-kpi-label">Total Market Cap</p>
              <p className="mp-kpi-val">{analytics?.totalMarketCapUsd != null ? `$${(analytics.totalMarketCapUsd / 1e12).toFixed(2)}T` : '—'}</p>
              <p className="mp-kpi-sub">Whole market · CMC global metrics</p>
            </div>
            <div className="mp-kpi-cell">
              <p className="mp-kpi-label">BTC Dominance</p>
              <p className="mp-kpi-val">{analytics?.btcDominancePct != null ? `${analytics.btcDominancePct.toFixed(2)}%` : '—'}</p>
              <p className="mp-kpi-sub">CoinMarketCap</p>
            </div>
          </div>
          <p className="mp-small mp-mute" style={{ marginTop: 10 }}>
            Global 24H volume above is the whole market figure from the analytics feed; the
            listed subset ({CRYPTO_ASSETS.length} assets) accounts for only part of it — the two
            are different denominators, never summed or compared.
          </p>
          <ScrollRegion className="mp-table-wrap" label="Crypto desk table">
            <table className="mp-table">
              <thead>
                <tr>
                  <th>Asset</th>
                  <th>Category</th>
                  <th className="r">Price (USD)</th>
                  <th className="r">24H %</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {CRYPTO_ASSETS.map((a) => {
                  const q = cryptoPrices[a.symbol];
                  const price = typeof q?.price === 'number' ? q.price : null;
                  const chg = typeof q?.changePercent24h === 'number' ? q.changePercent24h : null;
                  const hasObs = price !== null && price > 0;
                  return (
                    <tr key={a.symbol}>
                      <td><strong>{a.symbol}</strong> <span className="mp-mute">· {a.name}</span></td>
                      <td>{a.sector ?? '—'}</td>
                      <td className="r mp-mono">{hasObs ? price!.toLocaleString('en-US', { maximumFractionDigits: 2 }) : '—'}</td>
                      <td className="r mp-mono" style={{ color: tone(chg) }}>{hasObs ? pct(chg) : '—'}</td>
                      <td><span className={`mp-tag ${hasObs ? 'mp-tag-cached' : 'mp-tag-mut'}`}>{hasObs ? 'CACHED' : 'UNAVAILABLE'}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </ScrollRegion>
          <p className="mp-caption">
            The legacy “Crypto Philosophers” block (blank dashes + compile-time reference text)
            is removed until live commentary is sourced — no simulated persona quotes here.
          </p>
        </div>
      ) : null}

      {sub === 'forex' ? (
        <div data-mp-forex>
          <ScrollRegion className="mp-table-wrap" label="Forex desk table">
            <table className="mp-table">
              <thead>
                <tr>
                  <th>Pair</th>
                  <th>Group</th>
                  <th className="r">Spot</th>
                  <th className="r">Day %</th>
                  <th>Bid / Ask</th>
                  <th>Feed State</th>
                </tr>
              </thead>
              <tbody>
                {pairList.map((p) => {
                  const q = fxPrices[p.symbol];
                  const spot = typeof q?.price === 'number' ? q.price : null;
                  const chg = typeof q?.changePercent24h === 'number' ? q.changePercent24h : null;
                  const hasObs = spot !== null && spot > 0;
                  const indicative = p.bid === null || p.ask === null;
                  return (
                    <tr key={p.symbol}>
                      <td><strong>{p.pair}</strong></td>
                      <td>{p.symbol.endsWith('INR') || p.quote === 'INR' ? 'INR Cross' : 'G10 Major'}</td>
                      <td className="r mp-mono">{hasObs ? spot!.toFixed(p.pair.includes('JPY') ? 2 : 4) : '—'}</td>
                      <td className="r mp-mono" style={{ color: tone(chg) }}>{hasObs ? pct(chg) : '—'}</td>
                      <td className="mp-mono">{indicative ? '—' : `${p.bid} / ${p.ask}`}</td>
                      <td><span className={`mp-tag ${hasObs ? (q?.status === 'LIVE' ? 'mp-tag-live' : 'mp-tag-cached') : 'mp-tag-mut'}`}>{hasObs ? (q?.status === 'LIVE' ? 'LIVE' : 'CACHED') : 'UNAVAILABLE'}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </ScrollRegion>
          <p className="mp-caption">
            Non-simultaneous print disclosure: bid/ask render — (and no spread is computed) when
            the underlying feed reports indicative spot only — the two sides of a spread are
            never observed at one instant on this feed.
          </p>
        </div>
      ) : null}
    </section>
  );
}
