'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';


// N1 (round 3): receives the server-generated slim index — no seed
// dataset, no engine in the bundle.
import type { SlimStockRow } from '@/lib/scoring/slimIndex';
import { loadPortfolio, type PortfolioHolding } from '@/lib/portfolio/index';
import { useLivePrices } from '@/hooks/useLivePrices';
import { valuePosition } from '@/lib/portfolio/valuation';
import { useLanguage } from '../../lib/language';
import {
  clamp, toISODateOnly, parseDateSafe, daysBetween,
  formatCurrency, fmtPct, plColor, scoreColor, scoreLabel,
  fetchHistoryPoints, buildCloseMap, closestClose,
  maxDrawdownPct, computeBeta, calcXIRR, pickBestWorst,
  type HistoryPoint
} from './helpers';
import InfoTip from '@/components/lab/InfoTip';
import { MACRO_REGIME } from '@/data/economyPlus/macroData';

// W3.4d: the count-up animation on CURRENT VALUE was removed — it
// rendered intermediate wrong totals (0 -> ... -> total over 650ms, so
// screenshots caught figures like 2,424 for a 24,537 book, and it ran
// from 0 before the stored portfolio had even loaded). Financial
// totals render their exact value, or '—' until loaded and priced.

function calcTWRRTotal(holdings: PortfolioHolding[], endDate: Date, historyBySymbol: Record<string, HistoryPoint[]>): number | null {
  if (holdings.length === 0) return null;

  const flowDates = Array.from(new Set(
    holdings
      .map(h => toISODateOnly(parseDateSafe(h.addedDate)))
      .filter(Boolean)
  )).sort();

  const dates = flowDates.map(d => parseDateSafe(d));
  dates.push(endDate);

  const valueAt = (d: Date, mode: 'le' | 'lt') => {
    const ds = toISODateOnly(d);
    let v = 0;
    for (const h of holdings) {
      const ad = toISODateOnly(parseDateSafe(h.addedDate));
      const include = mode === 'le' ? (ad <= ds) : (ad < ds);
      if (!include) continue;
      // PR-O: no close at this date means the position contributes nothing to
      // the series — the cost basis is not a market price, and drawing it would
      // make the curve flat wherever history is missing.
      const px = closestClose(historyBySymbol[h.symbol], d);
      if (px === null || !Number.isFinite(px) || px <= 0) continue;
      v += h.shares * px;
    }
    return v;
  };

  let tw = 1;

  for (let i = 0; i < dates.length - 1; i++) {
    const d0 = dates[i];
    const d1 = dates[i + 1];

    const v0 = valueAt(d0, 'le');
    if (v0 <= 0) continue;

    const v1 = (i + 1 < dates.length - 1) ? valueAt(d1, 'lt') : valueAt(d1, 'le');
    const r = (v1 - v0) / v0;
    if (Number.isFinite(r)) tw *= (1 + r);
  }

  return (tw - 1) * 100;
}



interface Props {
  rows: SlimStockRow[];
}

export default function OverviewTab({ rows }: Props) {
  const rowMap = useMemo(() => new Map(rows.map(r => [r.symbol, r])), [rows]);

  const { t } = useLanguage();
  const [holdings, setHoldings] = useState<PortfolioHolding[]>([]);
  const [portfolioLoaded, setPortfolioLoaded] = useState(false);
  const [benchmark, setBenchmark] = useState<'^NSEI' | '^BSESN'>('^NSEI');

  useEffect(() => {
    setHoldings(loadPortfolio().holdings);
    setPortfolioLoaded(true);
  }, []);

  const [whatIfSymbol, setWhatIfSymbol] = useState('');
  const [whatIfAmount, setWhatIfAmount] = useState<number>(50000);

  const [histLoading, setHistLoading] = useState(false);
  const [historyBySymbol, setHistoryBySymbol] = useState<Record<string, HistoryPoint[]>>({});
  const [benchHistory, setBenchHistory] = useState<HistoryPoint[]>([]);
  const [histError, setHistError] = useState<string | null>(null);

  const symbols = useMemo(() => holdings.map(h => h.symbol), [holdings]);
  const symbolsKey = symbols.join('|');
  const historyKey = Object.keys(historyBySymbol).length;
  const { prices, loading: liveLoading } = useLivePrices(symbols);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      if (symbols.length === 0) return;

      setHistLoading(true);
      setHistError(null);

      const minAdded = holdings.reduce((m, h) => {
        const d = parseDateSafe(h.addedDate).getTime();
        return Math.min(m, d);
      }, Date.now());

      const years = (Date.now() - minAdded) / (1000 * 60 * 60 * 24 * 365);
      const tf = years > 2.5 ? '5Y' : years > 2 ? '3Y' : '1Y';

      try {
        const map: Record<string, HistoryPoint[]> = {};
        for (const sym of symbols) {
          try {
            map[sym] = await fetchHistoryPoints(sym, tf);
          } catch {
            map[sym] = [];
          }
        }
        let bench: HistoryPoint[] = [];
        try { bench = await fetchHistoryPoints(benchmark, tf); } catch { bench = []; }

        if (!cancelled) {
          setHistoryBySymbol(map);
          setBenchHistory(bench);
          console.log('[OverviewTab] History loaded:', {
            symbols: Object.keys(map),
            dataPoints: Object.entries(map).map(([s, pts]) => s + ': ' + pts.length + ' points'),
            benchPoints: bench.length,
            tf
          });
        }
      } catch (e: any) {
        if (!cancelled) setHistError(String(e?.message || e));
      } finally {
        if (!cancelled) setHistLoading(false);
      }
    };

    run();
    return () => { cancelled = true; };
  }, [symbolsKey, benchmark, holdings]);

  const enriched = useMemo(() => {
    return holdings.map(h => {
      const sym = String(h.symbol ?? '').trim().toUpperCase();
      const row = rowMap.get(sym) ?? null;
      // T14/N1 + PR-O: the buy price is not a price. The old `?? h.avgPrice`
      // made market value the cost basis and the return identically 0.00%.
      const v = valuePosition({ shares: h.shares, avgPrice: h.avgPrice, quotePrice: prices[sym]?.price ?? null });
      const livePrice = v.currentPrice;
      const invested = v.costBasis;
      const current = v.marketValue;
      const pl = v.unrealizedPnL;
      const plPct = v.returnPct;

      // W3.1r: a null consensus (seed / no-verdict row) is UNKNOWN, not a 0
      // score — it must not drag the weighted average or render as "0".
      const score = row?.consensus ?? null;
      const sector = row?.sector ?? 'Unknown';

      const change = prices[sym]?.change;
      const changePct = prices[sym]?.changePercent24h;
      // PR-O: with no quote there is no previous price either — null, not the
      // cost basis (which made "today's P&L" identically zero).
      let prevPrice: number | null = livePrice;
      if (livePrice !== null && typeof change === 'number' && Number.isFinite(change) && change !== 0) prevPrice = livePrice - change;
      else if (livePrice !== null && typeof changePct === 'number' && Number.isFinite(changePct) && changePct !== 0) prevPrice = livePrice / (1 + changePct / 100);

      const prevValue = prevPrice === null ? null : h.shares * prevPrice;

      return {
        ...h,
        symbol: sym,
        row,
        livePrice,
        invested,
        current,
        pl,
        plPct,
        score,
        sector,
        tensionSpread: row?.tensionSpread ?? 0,
        topBull: row?.topBull?.full ?? '—',
        topBear: row?.topBear?.full ?? '—',
        prevValue,
        volume24h: prices[sym]?.volume24h ?? 0,
      };
    });
  }, [holdings, prices, rowMap]);

  const totals = useMemo(() => {
    // PR-O: every total below is null unless it is a real, fully-priced total.
    const totalInvested = enriched.reduce((s, h) => s + h.invested, 0);
    const priced = enriched.filter(h => h.current !== null);
    const totalCurrent = priced.length === enriched.length && priced.length > 0
      ? priced.reduce((s, h) => s + (h.current as number), 0)
      : null;
    const totalPL = totalCurrent === null ? null : totalCurrent - totalInvested;
    const totalPLPct = totalPL === null || totalInvested <= 0 ? null : (totalPL / totalInvested) * 100;

    // W3.1r: the value-weighted average runs over SCORED priced rows
    // only; null when none carry a verdict (renders '—', never 0/100).
    const scoredPriced = priced.filter(h => h.score !== null);
    const weightedScore = scoredPriced.length > 0
      ? scoredPriced.reduce((s, h) => s + (h.score as number) * (h.current as number), 0) / (scoredPriced.reduce((s, h) => s + (h.current as number), 0) || 1)
      : null;

    const prevKnown = enriched.filter(h => h.prevValue !== null);
    const todayPrev = prevKnown.length === enriched.length && prevKnown.length > 0
      ? prevKnown.reduce((s, h) => s + (h.prevValue as number), 0)
      : null;
    const todayPL = totalCurrent === null || todayPrev === null ? null : totalCurrent - todayPrev;
    const todayPLPct = todayPL === null || todayPrev === null || todayPrev <= 0 ? null : (todayPL / todayPrev) * 100;

    // W3.4b: one rankable holding is best only — never also "worst".
    const { best, worst } = pickBestWorst(enriched);

    return {
      totalInvested,
      totalCurrent,
      totalPL,
      totalPLPct,
      avgScore: weightedScore === null ? null : Math.round(weightedScore),
      todayPL,
      todayPLPct,
      best,
      worst,
    };
  }, [enriched]);

  const sectorAlloc = useMemo(() => {
    const map: Record<string, number> = {};
    for (const h of enriched) {
      const sec = (h.sector && typeof h.sector === 'string' && h.sector.trim()) ? h.sector.trim() : 'Other';
      const v = typeof h.current === 'number' && Number.isFinite(h.current) ? h.current : 0;
      map[sec] = (map[sec] ?? 0) + v;
    }
    const total = Object.values(map).reduce((a, b) => a + b, 0);
    return Object.entries(map)
      .filter(([, val]) => val > 0)
      .map(([sector, val]) => ({ sector, val, pct: total > 0 ? (val / total) * 100 : 0 }))
      .sort((a, b) => b.val - a.val);
  }, [enriched]);

  const topHoldings = useMemo(
    () => [...enriched]
      .filter(h => h.current !== null)
      .sort((a, b) => (b.current as number) - (a.current as number))
      .slice(0, 8),
    [enriched],
  );

  const topWeights = useMemo(() => {
    const total = totals.totalCurrent;
    if (total === null || total <= 0 || !Array.isArray(topHoldings) || topHoldings.length === 0) return [];
    return topHoldings
      .filter(h => h && typeof h.symbol === 'string' && typeof h.current === 'number' && Number.isFinite(h.current) && h.current > 0)
      .map(h => ({
        symbol: h.symbol,
        weightPct: ((h.current as number) / total) * 100,
        value: h.current as number,
        score: h.score,
      }));
  }, [topHoldings, totals.totalCurrent]);

  const concentration = useMemo(() => {
    const total = totals.totalCurrent;
    if (total === null || total <= 0) return { top5: null as number | null };
    const sorted = [...enriched]
      .filter(h => h.current !== null)
      .sort((a, b) => (b.current as number) - (a.current as number));
    const top5 = (sorted.slice(0, 5).reduce((s, h) => s + (h.current as number), 0) / total) * 100;
    return { top5 };
  }, [enriched, totals.totalCurrent]);
const avgHoldingPeriodDays = useMemo(() => {
    if (holdings.length === 0) return 0;
    const now = new Date();
    const ds = holdings.map(h => Math.max(0, daysBetween(parseDateSafe(h.addedDate), now)));
    return Math.round(ds.reduce((a, b) => a + b, 0) / ds.length);
  }, [holdings]);

  const rishiCouncil = useMemo(() => {
    if (enriched.length === 0) return null;
    const bullCount: Record<string, number> = {};
    const bearCount: Record<string, number> = {};
    let spreadSum = 0;
    let spreadObserved = 0;

    for (const h of enriched) {
      if (h.topBull && h.topBull !== '—') bullCount[h.topBull] = (bullCount[h.topBull] ?? 0) + 1;
      if (h.topBear && h.topBear !== '—') bearCount[h.topBear] = (bearCount[h.topBear] ?? 0) + 1;
      // PR-T: a null spread (verdict-less holding) is not 0 agreement —
      // only observed spreads enter the average.
      if (typeof h.tensionSpread === 'number') { spreadSum += h.tensionSpread; spreadObserved += 1; }
    }

    const portfolioBull = Object.entries(bullCount).sort((a, b) => b[1] - a[1])[0]?.[0] ?? '—';
    const portfolioBear = Object.entries(bearCount).sort((a, b) => b[1] - a[1])[0]?.[0] ?? '—';
    // PR-T: with no observed spread there is NO council reading — render
    // the honest no-verdict state, never "Strong Consensus … consistent
    // conviction" over holdings the council never scored.
    if (spreadObserved === 0) return null;
    const avgSpread = spreadSum / spreadObserved;

    const spreadLabel = avgSpread < 15 ? 'Strong Consensus'
      : avgSpread < 30 ? 'Moderate Divergence'
      : avgSpread < 50 ? 'Philosophical Tension'
      : 'Deep Conflict';

    const verdict =
      avgSpread < 15
        ? 'The Council largely agrees. Your portfolio has coherent philosophy and consistent conviction.'
        : avgSpread < 30
        ? 'The Council is mildly divided. Conviction exists, but a few holdings spark philosophical disagreement.'
        : avgSpread < 50
        ? 'The Council debates intensely. Expect mixed signals across holdings and higher uncertainty.'
        : 'Deep conflict detected. The Council is split sharply—revisit thesis, sizing, and risk limits.';

    return { portfolioBull, portfolioBear, avgSpread: Math.round(avgSpread), spreadLabel, verdict };
  }, [enriched]);

  const styleFit = useMemo(() => {
    const total = totals.totalCurrent;
    if (total === null || total <= 0) return { value: null, growth: null, blend: null };

    let value = 0, growth = 0, blend = 0;
    for (const h of enriched) {
      if (h.current === null) continue;
      const w = h.current / total;
      const pe = h.row?.pe ?? 0;
      const g = h.row?.revcagr ?? 0;

      if (pe > 0 && g > 0) {
        if (pe <= 20 && g <= 12) value += w;
        else if (g >= 15 && pe >= 25) growth += w;
        else blend += w;
      } else {
        blend += w;
      }
    }

    return { value: value * 100, growth: growth * 100, blend: blend * 100 };
  }, [enriched, totals.totalCurrent]);

  const fcfYieldPct = useMemo(() => {
    const total = totals.totalCurrent;
    if (total === null || total <= 0) return null;

    let y = 0;
    for (const h of enriched) {
      const fcf = h.row?.fcf;
      const mktcap = h.row?.mktcap;
      if (h.current === null) continue;
      if (typeof fcf !== 'number' || typeof mktcap !== 'number' || mktcap <= 0) continue;
      const w = h.current / total;
      y += w * (fcf / mktcap) * 100;
    }
    return y;
  }, [enriched, totals.totalCurrent]);

  const cyclicalRisk = useMemo(() => {
    const cyc = new Set(['Energy', 'Infra', 'Metals', 'Auto', 'Realty', 'Telecom', 'Banking', 'Capital Goods', 'Industrials']);
    const total = totals.totalCurrent;
    if (total === null || total <= 0) return null;
    const cycWeight = enriched.reduce((s, h) => s + (cyc.has(h.sector) ? (h.current ?? 0) : 0), 0) / total;
    return cycWeight * 100;
  }, [enriched, totals.totalCurrent]);

  const liquidityRisk = useMemo(() => {
    const total = totals.totalCurrent;
    if (total === null || total <= 0) return null;

    let risk = 0;
    for (const h of enriched) {
      if (h.current === null) continue;
      const tradedValue = Math.max(1, (h.volume24h || 0) * (h.livePrice || 0));
      const ratio = h.current / tradedValue;
      const perHoldingRisk = clamp(ratio * 120, 0, 100);
      const w = h.current / total;
      risk += w * perHoldingRisk;
    }
    return risk;
  }, [enriched, totals.totalCurrent]);
const [beta, setBeta] = useState<number | null>(null);
  const [maxDD, setMaxDD] = useState<number | null>(null);

  useEffect(() => {
    if (symbols.length === 0) return;
    if (!benchHistory || benchHistory.length < 40) { setBeta(null); setMaxDD(null); return; }

    const benchTail = benchHistory.slice(-260);
    const benchMap = buildCloseMap(benchTail);

    const symMaps: Record<string, Record<string, number>> = {};
    for (const s of symbols) symMaps[s] = buildCloseMap((historyBySymbol[s] || []).slice(-260));

    const dates = benchTail.map(p => p.date);
    const benchVals = dates.map(d => benchMap[d]).filter(v => Number.isFinite(v));

    const portVals: number[] = [];
    for (const d of dates) {
      let v = 0;
      for (const h of holdings) {
        const ad = toISODateOnly(parseDateSafe(h.addedDate));
        if (ad > d) continue;
        const px = symMaps[h.symbol]?.[d];
        const p2 = typeof px === 'number' && Number.isFinite(px) && px > 0 ? px : null;
        // PR-O: an absent close is skipped, never replaced by the cost basis
        // (which would draw the user's own buy price as if it were the market).
        if (p2 !== null) v += h.shares * p2;
      }
      portVals.push(v);
    }

    const n = Math.min(portVals.length, benchVals.length);
    const pv = portVals.slice(-n);
    const bv = benchVals.slice(-n);

    const b = computeBeta(pv, bv);
    setBeta(b);

    const dd = maxDrawdownPct(pv);
    setMaxDD(dd);
}, [symbolsKey, benchHistory.length, historyKey, holdings]);


  const xirrPct = useMemo(() => {
    if (holdings.length === 0 || totals.totalCurrent === null || totals.totalCurrent <= 0) return null;
    const cfs: Array<{ date: Date; amount: number }> = [];

    for (const h of holdings) {
      const d = parseDateSafe(h.addedDate);
      cfs.push({ date: d, amount: -(h.shares * h.avgPrice) });
    }
    cfs.push({ date: new Date(), amount: totals.totalCurrent });

    return calcXIRR(cfs);
  }, [holdings, totals.totalCurrent]);

  const twrrTotalPct = useMemo(() => {
    if (holdings.length === 0 || totals.totalCurrent === null || totals.totalCurrent <= 0) return null;
    return calcTWRRTotal(holdings, new Date(), historyBySymbol);
  }, [holdings, totals.totalCurrent, historyKey]);  const overallRiskScore = useMemo(() => {
    // PR-O: an unpriced portfolio has no risk score — null, not a 0-100 number
    // computed from three unknowns.
    if (concentration.top5 === null || cyclicalRisk === null || liquidityRisk === null) return null;
    const betaRisk = beta == null ? 50 : clamp(50 + (beta - 1) * 35, 0, 100);
    const concRisk = clamp((concentration.top5 / 80) * 100, 0, 100);
    const macroRisk = clamp(cyclicalRisk, 0, 100);
    const score = (0.30 * concRisk) + (0.30 * betaRisk) + (0.25 * liquidityRisk) + (0.15 * macroRisk);
    return clamp(score, 0, 100);
  }, [beta, concentration.top5, cyclicalRisk, liquidityRisk]);

  const macroFit = useMemo(() => {
    const aligned = sectorAlloc
      .filter(s => ['Banking','FMCG','Consumer','Insurance'].includes(s.sector))
      .sort((a, b) => b.pct - a.pct)
      .slice(0, 2);

    const misaligned = sectorAlloc
      .filter(s => ['Metals','Realty','Infra','Energy','Auto','NBFC'].includes(s.sector))
      .sort((a, b) => b.pct - a.pct)
      .slice(0, 2);

    const score = clamp(
      70 + aligned.reduce((sum, s) => sum + Math.min(10, s.pct * 0.35), 0)
         - misaligned.reduce((sum, s) => sum + Math.min(10, s.pct * 0.35), 0),
      0,
      100
    );

    return { score, regime: MACRO_REGIME.label, aligned, misaligned };
  }, [sectorAlloc]);

  const card: React.CSSProperties = {
    padding: 24,
    background: 'rgba(15,23,42,0.4)',
    backdropFilter: 'blur(12px)',
    border: '1px solid rgba(148,163,184,0.1)',
    borderRadius: 16,
    boxShadow: '0 4px 24px rgba(0,0,0,0.12)',
  };

  const label: React.CSSProperties = {
    fontSize: 11,
    color: '#94A3B8',
    letterSpacing: 1.2,
    marginBottom: 12,
    textTransform: 'uppercase' as const,
    fontWeight: 600,
  };

  // PR-O: a gauge with no observation renders "Unavailable", not a dial at 0 —
  // a needle at zero is a measurement, and there is none.
  const gauge = (v: number | null) => {
    if (v === null || !Number.isFinite(v)) {
      return (
        <div style={{ height: 96, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, color: 'var(--text-muted)' }}>
          Unavailable
        </div>
      );
    }
    const pct = clamp(v, 0, 100);
    const stroke = pct < 35 ? '#22C55E' : pct < 60 ? '#D4AF37' : pct < 80 ? '#F97316' : '#EF4444';
    const circ = 2 * Math.PI * 36;
    const dash = (pct / 100) * circ;
    return (
      <svg width="96" height="96" viewBox="0 0 96 96">
        <circle cx="48" cy="48" r="36" stroke="rgba(148,163,184,0.18)" strokeWidth="8" fill="none" />
        <circle cx="48" cy="48" r="36" stroke={stroke} strokeWidth="8" fill="none"
          strokeDasharray={dash + ' ' + (circ - dash)}
          strokeLinecap="round"
          transform="rotate(-90 48 48)"
        />
        <text x="48" y="52" textAnchor="middle" fontFamily="monospace" fontSize="16" fontWeight="800" fill="#E2E8F0">{Math.round(pct)}</text>
      </svg>
    );
  };

  if (!portfolioLoaded) return null;

  if (holdings.length === 0) {
    return (
      <div style={{ padding: 64, textAlign: 'center' }}>
        <div style={{ fontSize: 48, marginBottom: 16 }}>◉</div>
        <h2 style={{ color: '#D4AF37', fontFamily: 'monospace', fontSize: 20, marginBottom: 12 }}>
          Your Portfolio is Empty
        </h2>
        <p style={{ color: 'var(--text-muted)', marginBottom: 24, lineHeight: 1.6 }}>
          Add your first holding to unlock Overview metrics, risk, returns, and Council intelligence.
        </p>
        <Link
          href="/lab?tab=holdings"
          style={{
            padding: '10px 24px',
            background: 'rgba(212,175,55,0.15)',
            border: '1px solid rgba(212,175,55,0.4)',
            borderRadius: 6,
            color: '#D4AF37',
            textDecoration: 'none',
            fontFamily: 'monospace',
            fontSize: 13,
            letterSpacing: 1,
          }}
        >
          + Add First Holding
        </Link>
      </div>
    );
  }

  const whatIfRow = rowMap.get(whatIfSymbol.trim().toUpperCase()) ?? null;
  // T14: what-if uses the live quote only; seed prices are never presented as current
  const whatIfLtp = whatIfSymbol ? (prices[whatIfSymbol.trim().toUpperCase()]?.price ?? 0) : 0;
  const whatIfShares = (whatIfLtp > 0) ? (whatIfAmount / whatIfLtp) : 0;
  const whatIfScore = whatIfRow?.consensus ?? null;

  // PR-O: with no priced portfolio there is no new value to project.
  // W3.1r: with no SCORED portfolio (or an unscored candidate) there is
  // no projected score either — null renders '—', never a 0-blended dial.
  const whatIfNewValue = totals.totalCurrent === null ? null : totals.totalCurrent + whatIfAmount;
  const whatIfNewScore = (whatIfNewValue !== null && whatIfNewValue > 0 && totals.totalCurrent !== null && totals.avgScore !== null && whatIfScore !== null)
    ? Math.round(((totals.avgScore * totals.totalCurrent) + (whatIfScore * whatIfAmount)) / whatIfNewValue)
    : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 32 }}>
      {/* Hero Cards Row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16 }}>
        <div style={card}>
          <div style={label}>{t("overview.totalInvested")}</div>
          <div style={{ fontSize: 28, fontWeight: 800, color: '#E2E8F0', fontFamily: 'monospace' }}>
            {/* W3.4d: nothing renders until the stored portfolio has loaded. */}
            {formatCurrency(portfolioLoaded ? totals.totalInvested : null)}
          </div>
        </div>
        <div style={card}>
          <div style={label}>{t("overview.currentValue")}</div>
          <div style={{ fontSize: 28, fontWeight: 800, color: '#D4AF37', fontFamily: 'monospace' }}>
            {/* W3.4d: exact total or '—' — no count-up, no pre-load zero. */}
            {formatCurrency(portfolioLoaded ? totals.totalCurrent : null)}
          </div>
        </div>
        <div style={card}>
          <div style={label}>Total P&L</div>
          <div style={{ fontSize: 28, fontWeight: 800, color: plColor(totals.totalPL), fontFamily: 'monospace' }}>
            {formatCurrency(totals.totalPL)} ({fmtPct(totals.totalPLPct)})
          </div>
          <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 6, display: 'flex', gap: 12 }}>
            {totals.best && <span style={{ color: '#22C55E' }}>▲ {totals.best.symbol} {fmtPct(totals.best.plPct)}</span>}
            {totals.worst && <span style={{ color: '#EF4444' }}>▼ {totals.worst.symbol} {fmtPct(totals.worst.plPct)}</span>}
          </div>
        </div>
        <div style={card}>
          <div style={label}>{t("overview.portfolioRishiScore")}</div>
          <div style={{ fontSize: 28, fontWeight: 800, color: totals.avgScore === null ? 'var(--text-muted)' : scoreColor(totals.avgScore), fontFamily: 'monospace' }}>
            {totals.avgScore === null ? '—' : `${totals.avgScore}/100`}
          </div>
          <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 4 }}>
            {totals.avgScore === null ? 'No scored holdings yet' : scoreLabel(totals.avgScore)}
          </div>
        </div>
      </div>

      {/* Metrics Row 2 */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 16 }}>
        <div style={card}>
          <div style={label}>Today P&L</div>
          <div style={{ fontSize: 22, fontWeight: 700, color: plColor(totals.todayPL), fontFamily: 'monospace' }}>
            {formatCurrency(totals.todayPL)}
          </div>
          <div style={{ fontSize: 12, color: plColor(totals.todayPL), marginTop: 2 }}>
            {fmtPct(totals.todayPLPct)}
          </div>
        </div>
        <div style={card}>
          <div style={label}><InfoTip term="XIRR" icon={true} /></div>
          <div style={{ fontSize: 22, fontWeight: 700, color: '#D4AF37', fontFamily: 'monospace' }}>
            {xirrPct != null ? fmtPct(xirrPct) : '—'}
          </div>
        </div>
        <div style={card}>
          <div style={label}><InfoTip term="TWRR" icon={true}>{t("overview.twrrTotal")}</InfoTip></div>
          <div style={{ fontSize: 22, fontWeight: 700, color: '#38BDF8', fontFamily: 'monospace' }}>
            {twrrTotalPct != null ? fmtPct(twrrTotalPct) : '—'}
          </div>
        </div>
        <div style={card}>
          <div style={label}>{t("overview.holdings")}</div>
          <div style={{ fontSize: 22, fontWeight: 700, color: '#E2E8F0', fontFamily: 'monospace' }}>
            {holdings.length}
          </div>
        </div>
        <div style={card}>
          <div style={label}>{t("overview.avgHoldingPeriod")}</div>
          <div style={{ fontSize: 22, fontWeight: 700, color: '#94A3B8', fontFamily: 'monospace' }}>
            {avgHoldingPeriodDays}d
          </div>
        </div>
        <div style={card}>
          <div style={label}>Macro Regime Fit</div>
          <div style={{ fontSize: 22, fontWeight: 700, color: scoreColor(macroFit.score), fontFamily: 'monospace' }}>
            {macroFit.score}/100
          </div>
          <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>
            {macroFit.regime}
          </div>
        </div>
      </div>


      {/* Risk Summary */}
      <div style={card}>
        <div style={label}>{t("overview.riskSummary")}</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 16, marginTop: 12 }}>
          <div style={{ textAlign: 'center' }}>
            {gauge(concentration.top5)}
            <div style={{ fontSize: 11, color: '#94A3B8', marginTop: 6 }}>Top 5 Concentration</div>
          </div>
          <div style={{ textAlign: 'center' }}>
            {gauge(liquidityRisk)}
            <div style={{ fontSize: 11, color: '#94A3B8', marginTop: 6 }}>{t("overview.liquidityRisk")}</div>
          </div>
          <div style={{ textAlign: 'center' }}>
            {gauge(cyclicalRisk)}
            <div style={{ fontSize: 11, color: '#94A3B8', marginTop: 6 }}>{t("overview.cyclicalExposure")}</div>
          </div>
          <div style={{ textAlign: 'center' }}>
            {gauge(overallRiskScore)}
            <div style={{ fontSize: 11, color: '#94A3B8', marginTop: 6 }}>{t("overview.overallRisk")}</div>
          </div>
        </div>
        <div style={{ marginTop: 16, fontSize: 11, color: 'var(--text-muted)', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div><InfoTip term="Beta">Beta</InfoTip>: {beta != null ? beta.toFixed(2) : '—'}</div>
          <div><InfoTip term="Max Drawdown">{t("overview.maxDrawdown")}</InfoTip>: {maxDD != null ? fmtPct(maxDD) : '—'}</div>
          <div><InfoTip term="FCF Yield">{t("overview.fcfYield")}</InfoTip>: {fmtPct(fcfYieldPct)}</div>
        </div>
      </div>

      {/* Rishi Council Verdict */}
      {rishiCouncil && (
        <div style={{ ...card, background: 'linear-gradient(135deg, rgba(212,175,55,0.08), rgba(15,23,42,0.6))' }}>
          <div style={label}>◌ Rishi Council Verdict</div>
          <div style={{ fontSize: 18, fontWeight: 700, color: '#D4AF37', marginTop: 8, marginBottom: 8 }}>
            {rishiCouncil.spreadLabel}
          </div>
          <div style={{ fontSize: 13, color: '#CBD5E1', lineHeight: 1.7, marginBottom: 12 }}>
            {rishiCouncil.verdict}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, fontSize: 11 }}>
            <div>
              <div style={{ color: 'var(--text-muted)', marginBottom: 4 }}>{t("overview.portfolioBull")}</div>
              <div style={{ color: '#22C55E', fontWeight: 600 }}>{rishiCouncil.portfolioBull}</div>
            </div>
            <div>
              <div style={{ color: 'var(--text-muted)', marginBottom: 4 }}>{t("overview.portfolioBear")}</div>
              <div style={{ color: '#EF4444', fontWeight: 600 }}>{rishiCouncil.portfolioBear}</div>
            </div>
            <div>
              <div style={{ color: 'var(--text-muted)', marginBottom: 4 }}><InfoTip term="Disagreement Index" icon={false}>{t("overview.disagreementIndex")}</InfoTip></div>
              <div style={{ color: '#F97316', fontWeight: 700 }}>{rishiCouncil.avgSpread}/100</div>
            </div>
          </div>
        </div>
      )}

      {/* What-If Simulator */}
      <div style={{ ...card, background: 'linear-gradient(135deg, rgba(56,189,248,0.08), rgba(15,23,42,0.6))' }}>
        <div style={label}>🔮 What-If Simulator</div>
        <div style={{ marginTop: 12, display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12 }}>
          <div>
            <label style={{ fontSize: 11, color: 'var(--text-muted)', display: 'block', marginBottom: 6 }}>{t("overview.symbol")}</label>
            <input
              type="text"
              value={whatIfSymbol}
              onChange={e => setWhatIfSymbol(e.target.value)}
              placeholder="e.g. TCS"
              list="stocks-list"
              style={{ width: '100%', padding: 8, background: 'rgba(15,23,42,0.6)', border: '1px solid rgba(148,163,184,0.3)', borderRadius: 4, color: '#E2E8F0', fontSize: 12, fontFamily: 'monospace' }}
            />
            <datalist id="stocks-list">
              {rows.map(r => <option key={r.symbol} value={r.symbol} />)}
            </datalist>
          </div>
          <div>
            <label style={{ fontSize: 11, color: 'var(--text-muted)', display: 'block', marginBottom: 6 }}>Amount (₹)</label>
            <input
              type="number"
              value={whatIfAmount}
              onChange={e => setWhatIfAmount(Number(e.target.value))}
              style={{ width: '100%', padding: 8, background: 'rgba(15,23,42,0.6)', border: '1px solid rgba(148,163,184,0.3)', borderRadius: 4, color: '#E2E8F0', fontSize: 12, fontFamily: 'monospace' }}
            />
          </div>
        </div>
        {whatIfRow && (
          <div style={{ marginTop: 16, padding: 12, background: 'rgba(56,189,248,0.1)', borderRadius: 6 }}>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 8 }}>Impact if you add {whatIfShares.toFixed(2)} shares of {whatIfSymbol.toUpperCase()} @ {formatCurrency(whatIfLtp)}:</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, fontSize: 11 }}>
              <div>
                <div style={{ color: 'var(--text-muted)', marginBottom: 4 }}>{t("overview.newPortfolioValue")}</div>
                <div style={{ color: '#38BDF8', fontWeight: 700 }}>{formatCurrency(whatIfNewValue)}</div>
              </div>
              <div>
                <div style={{ color: 'var(--text-muted)', marginBottom: 4 }}>{t("overview.newRishiScore")}</div>
                <div style={{ color: whatIfNewScore === null ? 'var(--text-muted)' : scoreColor(whatIfNewScore), fontWeight: 700 }}>
                  {whatIfNewScore === null ? '—' : `${whatIfNewScore}/100`}
                </div>
              </div>
              <div>
                <div style={{ color: 'var(--text-muted)', marginBottom: 4 }}>{t("overview.scoreImpact")}</div>
                <div style={{ color: plColor(whatIfNewScore === null || totals.avgScore === null ? null : whatIfNewScore - totals.avgScore), fontWeight: 700 }}>
                  {whatIfNewScore === null || totals.avgScore === null
                    ? '—'
                    : `${whatIfNewScore - totals.avgScore >= 0 ? '+' : ''}${whatIfNewScore - totals.avgScore}`}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {histLoading && <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)', fontSize: 12 }}>Loading historical data...</div>}
      {histError && <div style={{ padding: 20, textAlign: 'center', color: '#EF4444', fontSize: 12 }}>Error: {histError}</div>}
    </div>
  );
}
