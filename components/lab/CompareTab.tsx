'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
// N1 (round 3) + Commits M3/N1 (free access): receives the server-generated
// slim index. Per-Rishi verdict rows aggregate the bounded summary slice
// (a payload budget, never an entitlement); EVERY caller — signed in or
// not — upgrades each symbol's verdicts to the full set through
// GET /api/rishis/[symbol] — the engine never ships in the bundle.
import type { SlimStockRow } from '@/lib/scoring/slimIndex';
import type { RishiScore } from '@/lib/types';

import { useBulkFundamentals } from '@/hooks/useFundamentals';
import { useLivePrices } from '@/hooks/useLivePrices';
import { formatChangePct } from '@/lib/portfolio/valuation';
import { useLanguage } from '../../lib/language';
import { fetchHistoryPoints } from '@/components/lab/helpers';
import {
  tensionWord, rishiShortName, spreadLabel, compareMarketCapCr, compareFcfYieldPct, selectSectorPeers,
  positiveOrNull, explicitOrNull, winnerSymbol, heatmapCellObserved,
  philosophyScoreCell, isVerdictSuppressed, parseRishiUpgradeResponse, disagreementFigures,
  type RishiVerdictUpgrade,
} from '@/components/lab/compareMatrixFormat';
import type { HistoryPoint } from '@/components/lab/helpers';
import {
  RadarChart,
  Radar,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  ResponsiveContainer,
  Legend,
  Tooltip,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
} from 'recharts';

const STORAGE_KEY = 'rishi_compare_v2';
const RIVALRY_KEY = 'rishi_compare_rivalries_v1';
const MAX_STOCKS = 10;

type ViewMode = 'matrix' | 'philosophy' | 'heatmap' | 'radar' | 'historical';
type HistoricalTF = '1Y' | '3Y' | '5Y';

interface CompareState {
  symbols: string[];
  viewMode: ViewMode;
}

interface SavedRivalry {
  id: string;
  name: string;
  symbols: string[];
  savedAt: string;
}

// Pillar mapping: Rishi full name → pillar label
const PILLAR_MAP: Record<string, string> = {
  'Warren Buffett': 'Moat',
  'Benjamin Graham': 'Valuation',
  'Peter Lynch': 'Growth',
  'Charlie Munger': 'Governance',
  'George Soros': 'Sentiment',
  'Philip Fisher': 'Quality',
};

function scoreColor(s: number | null | undefined): string {
  // PR-S: no score is not a bad score — muted, never the 0-red bucket.
  if (typeof s !== 'number' || !Number.isFinite(s)) return 'var(--text-muted)';
  return s >= 75 ? 'var(--accent)' : s >= 55 ? 'var(--accent)' : 'var(--neg-fg)';
}

/** PR-S: an absent verdict/consensus renders "—", never null/NaN text. */
function displayScore(s: number | null | undefined): string {
  return typeof s === 'number' && Number.isFinite(s) ? String(s) : '—';
}

function changeColor(v: number): string {
  return v > 0 ? 'var(--accent)' : v < 0 ? 'var(--neg-fg)' : 'var(--text-muted)';
}

function metricColor(val: number, lo: number, hi: number): string {
  return val >= hi ? 'var(--accent)' : val >= lo ? 'var(--accent)' : 'var(--neg-fg)';
}

function heatBg(val: number, lo: number, hi: number): string {
  if (val <= 0) return 'rgba(100,116,139,0.08)';
  const ratio = Math.min(1, Math.max(0, (val - lo) / Math.max(hi - lo, 1)));
  const r = Math.round(239 - ratio * (239 - 34));
  const g = Math.round(68 + ratio * (197 - 68));
  const b = Math.round(68 + ratio * (94 - 68));
  return `rgba(${r},${g},${b},0.22)`;
}

function fmt(v: number | null, dec = 1, suffix = ''): string {
  if (v === null || !Number.isFinite(v)) return '—';
  return v.toFixed(dec) + suffix;
}

function fmtCr(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v) || v <= 0) return '—';
  if (v >= 100000) return (v / 100000).toFixed(1) + 'L Cr';
  return v.toLocaleString('en-IN', { maximumFractionDigits: 0 }) + ' Cr';
}

interface Props {
  rows: SlimStockRow[];
}

export default function CompareTab({ rows }: Props) {
  const { t } = useLanguage();
  const rowMap = useMemo(() => new Map(rows.map(r => [r.symbol, r])), [rows]);
  // Defects 1+2 (founder fix queue 2027-01-01): the upgrade is stored WHOLE —
  // verdicts together with the response's dataQuality, consensus, category,
  // tension and spread — so each verdict-derived field on this tab reads
  // ONE availability state per symbol (C20).
  const [verdictUpgrades, setVerdictUpgrades] = useState<Record<string, RishiVerdictUpgrade>>({});
  const [symbols, setSymbols] = useState<string[]>([]);
  const [viewMode, setViewMode] = useState<ViewMode>('matrix');
  const [addSymbol, setAddSymbol] = useState('');
  const [error, setError] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [rivalries, setRivalries] = useState<SavedRivalry[]>([]);
  const [rivalryName, setRivalryName] = useState('');
  const [showRivalry, setShowRivalry] = useState(false);
  const [toast, setToast] = useState('');
  const [histTF, setHistTF] = useState<HistoricalTF>('1Y');
  const [histLoading, setHistLoading] = useState(false);
  const [histData, setHistData] = useState<Record<string, HistoryPoint[]>>({});

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const p = JSON.parse(raw) as CompareState;
        if (p.symbols?.length) setSymbols(p.symbols.slice(0, MAX_STOCKS));
        if (p.viewMode) setViewMode(p.viewMode);
      }
      const rr = localStorage.getItem(RIVALRY_KEY);
      if (rr) setRivalries(JSON.parse(rr));
    } catch {}
  }, []);

  function persist(syms: string[], mode?: ViewMode) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ symbols: syms, viewMode: mode ?? viewMode }));
    } catch {}
  }

  
  const { fundamentals: bulkFund } = useBulkFundamentals(symbols);

  function handleInput(val: string) {
    setAddSymbol(val.toUpperCase());
    setError('');
    if (!val.trim()) {
      setSuggestions([]);
      return;
    }
    const q = val.toUpperCase();
    const matches = rows
      .filter(s => (s.symbol.includes(q) || s.name.toUpperCase().includes(q)) && !symbols.includes(s.symbol))
      .slice(0, 6)
      .map(s => s.symbol);
    setSuggestions(matches);
  }

  function addStock(sym?: string) {
    const s = (sym ?? addSymbol).trim().toUpperCase();
    setError('');
    setSuggestions([]);
    if (!s) {
      setError('Enter a symbol');
      return;
    }
    if (!rowMap.has(s)) {
      setError(`"${s}" not found`);
      return;
    }
    if (symbols.includes(s)) {
      setError('Already in arena');
      return;
    }
    if (symbols.length >= MAX_STOCKS) {
      setError(`Max ${MAX_STOCKS} stocks`);
      return;
    }
    const next = [...symbols, s];
    setSymbols(next);
    persist(next);
    setAddSymbol('');
  }

  function removeStock(sym: string) {
    const next = symbols.filter(s => s !== sym);
    setSymbols(next);
    persist(next);
  }

  function clearAll() {
    setSymbols([]);
    persist([]);
  }

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(''), 2800);
  }

  function saveRivalry() {
    if (!symbols.length) return;
    const name = rivalryName.trim() || symbols.join(' vs ');
    const entry: SavedRivalry = {
      id: Date.now().toString(),
      name,
      symbols: [...symbols],
      savedAt: new Date().toISOString(),
    };
    const next = [...rivalries, entry];
    setRivalries(next);
    try {
      localStorage.setItem(RIVALRY_KEY, JSON.stringify(next));
    } catch {}
    setRivalryName('');
    setShowRivalry(false);
    showToast(`⚔️ Rivalry "${name}" saved!`);
  }

  function loadRivalry(r: SavedRivalry) {
    setSymbols(r.symbols);
    persist(r.symbols);
    showToast(`Loaded: ${r.name}`);
  }

  function deleteRivalry(id: string) {
    const next = rivalries.filter(r => r.id !== id);
    setRivalries(next);
    try {
      localStorage.setItem(RIVALRY_KEY, JSON.stringify(next));
    } catch {}
  }

  // P2-5 (live audit 2026-12-28): same-sector peers by market cap, not
  // the first five registry rows (alphabetical junk: 5PAISA, ABSLAMC…).
  const peerSuggestions = useMemo(
    () => selectSectorPeers(rows, symbols, 5),
    [rows, symbols],
  );

  const { prices, loading } = useLivePrices(symbols);

  // Commit N1 (founder decision 2026-10-02): every caller — signed in or
  // not — upgrades each symbol's bounded summary slice to the FULL verdict
  // set via the server route (the route is per-IP rate-limited for
  // per-request compute/abuse control; the same data is public on every
  // stock page). Portfolio Lab needs no sign-in.
  // Defect 1 (2027-01-01): the response is parsed WHOLE — its dataQuality
  // decides whether the philosophy view renders numbers or the explicit
  // suppressed state; a malformed quality claim discards the upgrade and
  // the surface stays on the seed row (fail closed).
  useEffect(() => {
    if (symbols.length === 0) return;
    let cancelled = false;
    void (async () => {
      const next: Record<string, RishiVerdictUpgrade> = {};
      await Promise.all(symbols.map(async sym => {
        try {
          const res = await fetch(`/api/rishis/${encodeURIComponent(sym)}`, { cache: 'no-store' });
          if (!res.ok) return;
          const data = await res.json();
          const upgrade = parseRishiUpgradeResponse(data);
          if (upgrade) {
            next[sym] = upgrade;
          }
        } catch {
          // network failure: keep the free slice
        }
      }));
      if (!cancelled && Object.keys(next).length > 0) setVerdictUpgrades(next);
    })();
    return () => { cancelled = true; };
  }, [symbols]);

  const enriched = useMemo(() => {
    return symbols
      .map(sym => {
        const row = rowMap.get(sym);
        if (!row) return null;
        // N1: the bounded list summary, upgraded to the full set when fetched.
        // Defects 1+2 (2027-01-01): the upgrade's judgement fields switch
        // together — scores, dataQuality, consensus, category, tension and
        // spread — never piecemeal, so no surface on this tab can render an
        // overlay-aware verdict beside a seed-suppressed one (C20).
        const upgrade = verdictUpgrades[sym];
        const scores: RishiScore[] = upgrade?.verdicts ?? row.summaryScores;
        // Defect 1: the philosophy view's numeric rendering is gated on the
        // SAME dataQuality the server's verdict gate used — seed/missing
        // renders the explicit suppressed state, never numbers.
        const verdictSuppressed = isVerdictSuppressed(upgrade?.dataQuality, row.dataQuality);
        const live = prices[sym]?.price ?? null; // T14: no seed fallback
        // PR-O: no observation is null (rendered "—"), never 0.
        const chg = prices[sym]?.changePercent24h ?? null;
        // Rule 16: live marketCap may be null (unreported) — fall back to
        // the seed baseline, never divide a coerced 0.
        const fundMktcapRaw = bulkFund[row.symbol]?.marketCap;
        // Fundamentals marketCap is already ₹ Cr (hooks/useFundamentals) —
        // both sides are crore, so compareMarketCapCr never divides by 1e7 again
        // (that collapsed live caps to ~0 Cr and exploded FCF yield).
        const liveMktcap = compareMarketCapCr(fundMktcapRaw, row.mktcap);
        const fcfYield = compareFcfYieldPct(row.fcf, liveMktcap);
        // T14/N1: P/B from the live quote and book value only — the seed
        // price is never presented as current.
        const bookValue = bulkFund[row.symbol]?.bookValue;
        // P0-2: an unobserved P/B is null ("—"), never the fabricated 0.0
        // the live audit caught for TCS/360ONE in Compare.
        const pb = live && bookValue && bookValue > 0 ? live / bookValue : null;

        // Extract pillar scores by matching full names
        const pillarScores: Record<string, number | null> = {};
        Object.entries(PILLAR_MAP).forEach(([fullName, pillar]) => {
          const match = scores.find(r => r.full === fullName);
          pillarScores[pillar.toLowerCase() + 'Score'] = match?.score ?? null;
        });

        return {
          symbol: sym,
          name: row.name,
          sector: row.sector ?? '—',
          live,
          changePct: chg,
          // P0-2: live bulk fundamentals win, the row field is the
          // fallback, and a placeholder zero (seed pe/roe/roce = 0 rows)
          // is MISSING — null renders "—", never "0.0". ROCE previously
          // had NO row fallback at all, so TCS (seed ROCE 48) showed 0.0
          // whenever the bulk feed missed. D/E keeps an explicit 0:
          // zero debt is a real measurement.
          pe: positiveOrNull(bulkFund[row.symbol]?.pe) ?? positiveOrNull(row.pe),
          pb,
          roe: positiveOrNull(bulkFund[row.symbol]?.roe) ?? positiveOrNull(row.roe),
          roce: positiveOrNull(bulkFund[row.symbol]?.roce) ?? positiveOrNull(row.roce),
          de: explicitOrNull(row.de),
          fcfYield,
          mktcap: liveMktcap,
          consensus: upgrade?.consensus ?? row.consensus,
          category: upgrade?.category ?? row.category,
          tension: upgrade?.tension ?? row.tension,
          tensionSpread: upgrade?.tensionSpread ?? row.tensionSpread,
          // Task 2 (audit 2026-12-27): an unobserved top-bull/top-bear is
          // null (rendered "—"), never the literal placeholder string or a
          // thrown `.split` on null when the verdict gate suppresses it.
          topBull: upgrade?.topBullFull ?? row.topBull?.full ?? null,
          topBear: upgrade?.topBearFull ?? row.topBear?.full ?? null,
          verdictSuppressed,
          scores,
          moatScore: scores.find((r: any) => r.full === 'Warren Buffett')?.score ?? null,
          valuationScore: scores.find((r: any) => r.full === 'Benjamin Graham')?.score ?? null,
          growthScore: scores.find((r: any) => r.full === 'Peter Lynch')?.score ?? null,
          governanceScore: scores.find((r: any) => r.full === 'Charlie Munger')?.score ?? null,
          sentimentScore: scores.find((r: any) => r.full === 'George Soros')?.score ?? null,
          qualityScore: scores.find((r: any) => r.full === 'Philip Fisher')?.score ?? null,
          ...pillarScores,
        };
      })
      .filter(Boolean) as any[];
  }, [symbols, prices, rowMap, verdictUpgrades, bulkFund]);

  // v8.1 (PDF p.2 defect #4, p.8) + defect 2 (founder fix queue 2027-01-01):
  // the Disagreement Index is max − min over each stock's own per-framework
  // scores, and the legacy average tension is its own labelled figure —
  // but BOTH now derive from the SAME per-symbol availability state (the
  // upgrade's scores AND its own tensionSpread). The pre-fix average read
  // the slim row's seed-null spread while the spreads read the upgraded
  // scores, so the panel could print "75 pts · 20 frameworks" directly
  // beside "No observed verdict spread" (C20).
  const { figures: frameworkSpreads, avgTension: disagreementIndex } = useMemo(
    () => disagreementFigures(
      enriched.map((e: { symbol: string; scores: { score?: number | null }[]; tensionSpread: number | null }) => ({
        symbol: e.symbol,
        scores: e.scores,
        tensionSpread: e.tensionSpread,
      })),
    ),
    [enriched],
  );

  // Build dynamic Rishi list from actual scores
  const allRishis = useMemo(() => {
    if (!enriched.length) return [];
    const rishiSet = new Set<string>();
    enriched.forEach((e: any) => {
      e.scores.forEach((r: any) => rishiSet.add(r.full));
    });
    return Array.from(rishiSet).sort();
  }, [enriched]);

  const crowns = useMemo(() => {
    const map: Record<string, string> = {};
    allRishis.forEach(rishi => {
      let best = -1,
        bestSym = '';
      enriched.forEach((e: any) => {
        const sc = e.scores.find((r: any) => r.full === rishi)?.score ?? null;
        if (typeof sc === 'number' && sc > best) {
          best = sc;
          bestSym = e.symbol;
        }
      });
      if (best > 0) map[rishi] = bestSym;
    });
    return map;
  }, [enriched, allRishis]);

  function generateThesis(): string {
    if (!enriched.length) return '';
    const cons = (e: any) => (typeof e.consensus === 'number' ? e.consensus : -1);
    const winner = [...enriched].sort((a: any, b: any) => cons(b) - cons(a))[0];
    const loser = [...enriched].sort((a: any, b: any) => cons(a) - cons(b))[0];
    const lines: string[] = [
      `# ⚔️ Battle Thesis — ${enriched.map((e: any) => e.symbol).join(' vs ')}`,
      `Generated: ${new Date().toLocaleDateString('en-IN')}`,
      '',
      `## 🏆 Rishi Council Verdict`,
      `**${winner.symbol}** leads with a Rishi Score of **${displayScore(winner.consensus)}** (${winner.category ?? 'No verdict'}).`,
      `**${loser.symbol}** trails at **${displayScore(loser.consensus)}** (${loser.category ?? 'No verdict'}).`,
      '',
      `## 📊 Pillar Scores`,
      '| Stock | Moat | Valuation | Growth | Governance | Sentiment | Quality |',
      '|-------|------|-----------|--------|------------|-----------|---------|',
      ...enriched.map((e: any) => `| ${e.symbol} | ${displayScore(e.moatScore)} | ${displayScore(e.valuationScore)} | ${displayScore(e.growthScore)} | ${displayScore(e.governanceScore)} | ${displayScore(e.sentimentScore)} | ${displayScore(e.qualityScore)} |`),
      '',
      `## 🔑 Key Ratios`,
      '| Stock | P/E | P/B | ROE% | ROCE% | D/E | FCF Yield% |',
      '|-------|-----|-----|------|-------|-----|------------|',
      ...enriched.map((e: any) => `| ${e.symbol} | ${fmt(e.pe, 1)} | ${fmt(e.pb, 1)} | ${fmt(e.roe, 1)} | ${fmt(e.roce, 1)} | ${fmt(e.de, 2)} | ${fmt(e.fcfYield, 1)} |`),
      '',
      `## 🧠 Disagreement Index: ${disagreementIndex === null ? '— not observed' : disagreementIndex + '/100'}`,
      disagreementIndex === null ? 'No observed verdict spread across the compared stocks — the disagreement metric is unavailable.' : disagreementIndex < 20 ? 'Strong consensus across all stocks — high conviction comparison.' : disagreementIndex < 50 ? 'Moderate disagreement — some philosophical differences worth noting.' : 'High disagreement — requires deep due diligence before committing.',
      '',
      `## 👑 Philosophy Kings`,
      ...Object.entries(crowns).slice(0, 10).map(([rishi, sym]) => `- **${rishi}** prefers **${sym}**`),
    ];
    return lines.join('\n');
  }

  function copyThesis() {
    const t = generateThesis();
    navigator.clipboard
      .writeText(t)
      .then(() => showToast('📋 Battle Thesis copied!'))
      .catch(() => showToast('❌ Copy failed'));
  }

  // Fetch historical data — BOUNDED (defect 3, founder fix queue 2027-01-01,
  // the #746 pattern): each request carries the 12 s deadline inside
  // fetchHistoryPoints (above the route's 9 s upstream timeout), and the
  // effect's own cleanup aborts its controller so a view switch discards
  // stale results instead of landing them late.
  useEffect(() => {
    if (viewMode !== 'historical' || !symbols.length) return;
    let cancelled = false;
    const outer = new AbortController();
    setHistLoading(true);
    Promise.all(symbols.map(sym => fetchHistoryPoints(sym, histTF, outer.signal)))
      .then(results => {
        if (cancelled) return;
        const map: Record<string, HistoryPoint[]> = {};
        symbols.forEach((sym, i) => {
          map[sym] = results[i];
        });
        setHistData(map);
        setHistLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setHistLoading(false);
        showToast('❌ Failed to fetch history');
      });
    return () => { cancelled = true; outer.abort(); };
  }, [viewMode, symbols.join(','), histTF]);

  const normalizedHistData = useMemo(() => {
    if (!Object.keys(histData).length) return [];
    const dateMap: Record<string, Record<string, number>> = {};
    
    // Normalize each symbol to base 100
    Object.entries(histData).forEach(([sym, points]) => {
      if (!points.length) return;
      const base = points[0].close;
      points.forEach(pt => {
        const date = pt.date;
        if (!dateMap[date]) dateMap[date] = {};
        dateMap[date][sym] = (pt.close / base) * 100;
      });
    });

    return Object.entries(dateMap)
      .map(([date, values]) => ({ date, ...values }))
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  }, [histData]);

  const cardStyle: React.CSSProperties = {
    background: 'rgba(15,23,42,0.6)',
    border: '1px solid rgba(212,175,55,0.2)',
    borderRadius: 8,
    padding: '16px 20px',
  };

  const btnGold: React.CSSProperties = {
    padding: '8px 16px',
    background: 'rgba(212,175,55,0.15)',
    border: '1px solid rgba(212,175,55,0.4)',
    borderRadius: 6,
    color: 'var(--accent)',
    fontSize: 12,
    fontFamily: 'monospace',
    cursor: 'pointer',
    letterSpacing: 1,
    whiteSpace: 'nowrap',
  };

  const btnGhost: React.CSSProperties = {
    padding: '6px 12px',
    background: 'transparent',
    border: '1px solid rgba(100,116,139,0.3)',
    borderRadius: 6,
    color: 'var(--text-muted)',
    fontSize: 11,
    cursor: 'pointer',
  };

  const inputStyle: React.CSSProperties = {
    padding: '9px 12px',
    background: 'rgba(15,23,42,0.8)',
    border: '1px solid rgba(212,175,55,0.3)',
    borderRadius: 6,
    color: 'var(--text-primary)',
    fontSize: 13,
    fontFamily: 'monospace',
    width: '100%',
  };

  const thStyle: React.CSSProperties = {
    padding: '10px 8px',
    textAlign: 'right' as const,
    fontSize: 9,
    color: 'var(--text-muted)',
    letterSpacing: 0.8,
    fontWeight: 600,
    whiteSpace: 'nowrap',
  };

  const tdStyle: React.CSSProperties = {
    padding: '10px 8px',
    textAlign: 'right' as const,
    fontFamily: 'monospace',
    fontSize: 11,
  };

  const viewModes: Array<{ id: ViewMode; label: string; icon: string }> = [
    { id: 'matrix', label: 'Matrix', icon: '⊞' },
    { id: 'philosophy', label: 'Philosophy', icon: '⚔️' },
    { id: 'heatmap', label: 'Heatmap', icon: '🔥' },
    { id: 'radar', label: 'Radar', icon: '📡' },
    { id: 'historical', label: 'Historical', icon: '📈' },
  ];

  const STOCK_COLORS = ['var(--accent)', 'var(--accent)', 'var(--info-cyan)', '#F97316', '#A855F7', 'var(--neg-fg)', '#14B8A6', 'var(--warn-fg)', '#6366F1', '#EC4899'];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* TOAST */}
      {toast && (
        <div
          style={{
            position: 'fixed',
            top: 24,
            right: 24,
            zIndex: 9999,
            background: 'rgba(15,23,42,0.95)',
            border: '1px solid rgba(212,175,55,0.5)',
            borderRadius: 8,
            padding: '12px 20px',
            color: 'var(--accent)',
            fontSize: 13,
            fontFamily: 'monospace',
            boxShadow: '0 4px 20px rgba(0,0,0,0.5)',
          }}
        >
          {toast}
        </div>
      )}

      {/* ADD STOCK */}
      <div style={cardStyle}>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div style={{ flex: '1 1 280px', position: 'relative' }}>
            <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 6, letterSpacing: 1 }}>ADD STOCK (MAX {MAX_STOCKS})</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 8 }}>
              <div style={{ position: 'relative' }}>
                <input
                  value={addSymbol}
                  onChange={e => handleInput(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') addStock();
                    if (e.key === 'Escape') setSuggestions([]);
                  }}
                  placeholder="Symbol or name..."
                  style={inputStyle}
                />
                {suggestions.length > 0 && (
                  <div
                    style={{
                      position: 'absolute',
                      top: '100%',
                      left: 0,
                      right: 0,
                      zIndex: 100,
                      background: '#0B1221',
                      border: '1px solid rgba(212,175,55,0.3)',
                      borderRadius: '0 0 6px 6px',
                      overflow: 'hidden',
                    }}
                  >
                    {suggestions.map(sym => (
                      <div
                        key={sym}
                        onClick={() => {
                          addStock(sym);
                          setSuggestions([]);
                        }}
                        style={{
                          padding: '8px 12px',
                          cursor: 'pointer',
                          fontSize: 12,
                          fontFamily: 'monospace',
                          color: 'var(--text-primary)',
                          borderBottom: '1px solid rgba(30,41,59,0.5)',
                        }}
                        onMouseEnter={e => {
                          (e.currentTarget as HTMLDivElement).style.background = 'rgba(212,175,55,0.1)';
                        }}
                        onMouseLeave={e => {
                          (e.currentTarget as HTMLDivElement).style.background = 'transparent';
                        }}
                      >
                        <span style={{ color: 'var(--accent)', fontWeight: 700 }}>{sym}</span>
                        <span style={{ color: 'var(--text-muted)', marginLeft: 8 }}>{rowMap.get(sym)?.name}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <button onClick={() => addStock()} style={btnGold}>
                + Add
              </button>
            </div>
            {error && <div style={{ marginTop: 6, fontSize: 11, color: 'var(--neg-fg)' }}>{error}</div>}
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{loading ? '⟳ Loading...' : `${symbols.length}/${MAX_STOCKS}`}</span>
            {symbols.length > 0 && (
              <>
                <button onClick={() => setShowRivalry(v => !v)} style={btnGhost}>
                  ⚔️ Save
                </button>
                <button onClick={copyThesis} style={btnGhost}>
                  📋 Thesis
                </button>
                <button onClick={clearAll} style={{ ...btnGhost, color: 'var(--neg-fg)', borderColor: 'rgba(239,68,68,0.3)' }}>
                  Clear
                </button>
              </>
            )}
          </div>
        </div>

        {showRivalry && (
          <div style={{ marginTop: 12, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <input value={rivalryName} onChange={e => setRivalryName(e.target.value)} placeholder={`e.g. ${symbols.slice(0, 2).join(' vs ')}`} style={{ ...inputStyle, flex: '1 1 200px', padding: '7px 10px' }} />
            <button onClick={saveRivalry} style={btnGold}>
              Save
            </button>
            <button onClick={() => setShowRivalry(false)} style={btnGhost}>
              Cancel
            </button>
          </div>
        )}

        {peerSuggestions.length > 0 && symbols.length > 0 && symbols.length < MAX_STOCKS && (
          <div style={{ marginTop: 10, display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: 1 }}>PEERS:</span>
            {peerSuggestions.map(sym => (
              <button key={sym} onClick={() => addStock(sym)} style={{ ...btnGhost, fontSize: 10, padding: '4px 8px' }}>
                + {sym}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* RIVALRIES */}
      {rivalries.length > 0 && (
        <div style={cardStyle}>
          <div style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: 1, marginBottom: 10 }}>⚔️ SAVED RIVALRIES</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {rivalries.map(r => (
              <div
                key={r.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  background: 'rgba(212,175,55,0.08)',
                  border: '1px solid rgba(212,175,55,0.2)',
                  borderRadius: 6,
                  padding: '6px 10px',
                }}
              >
                <button onClick={() => loadRivalry(r)} style={{ background: 'none', border: 'none', color: 'var(--accent)', cursor: 'pointer', fontSize: 12, fontFamily: 'monospace', padding: 0 }}>
                  {r.name}
                </button>
                <button onClick={() => deleteRivalry(r.id)} style={{ background: 'none', border: 'none', color: 'var(--text-ghost)', cursor: 'pointer', fontSize: 11, padding: 0 }}>
                  ×
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* STOCK CHIPS */}
      {symbols.length > 0 && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {enriched.map((e: any, i: number) => (
            <div
              key={e.symbol}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                background: 'rgba(15,23,42,0.7)',
                border: `1px solid ${STOCK_COLORS[i % STOCK_COLORS.length]}44`,
                borderRadius: 20,
                padding: '6px 12px',
              }}
            >
              <div style={{ width: 8, height: 8, borderRadius: '50%', background: STOCK_COLORS[i % STOCK_COLORS.length] }} />
              <Link href={`/stock/${e.symbol}`} style={{ color: 'var(--text-primary)', textDecoration: 'none', fontSize: 13, fontWeight: 700, fontFamily: 'monospace' }}>
                {e.symbol}
              </Link>
              <span style={{ fontSize: 11, color: scoreColor(e.consensus), fontFamily: 'monospace' }}>{displayScore(e.consensus)}</span>
              {/* PR-O: a missing change renders "—", never a confident +0.0% */}
              <span style={{ fontSize: 11, color: e.changePct === null ? 'var(--text-muted)' : changeColor(e.changePct) }}>
                {formatChangePct(e.changePct, 1)}
              </span>
              <button onClick={() => removeStock(e.symbol)} style={{ background: 'none', border: 'none', color: 'var(--text-ghost)', cursor: 'pointer', fontSize: 13, padding: 0, lineHeight: 1 }}>
                ×
              </button>
            </div>
          ))}
        </div>
      )}

      {/* VIEW TABS */}
      {symbols.length > 0 && (
        <div style={{ display: 'flex', gap: 6, borderBottom: '1px solid rgba(30,41,59,0.8)', paddingBottom: 10, flexWrap: 'wrap' }}>
          {viewModes.map(vm => (
            <button
              key={vm.id}
              onClick={() => {
                setViewMode(vm.id);
                persist(symbols, vm.id);
              }}
              style={{
                padding: '8px 14px',
                borderRadius: 6,
                cursor: 'pointer',
                fontSize: 12,
                fontWeight: viewMode === vm.id ? 700 : 400,
                background: viewMode === vm.id ? 'rgba(212,175,55,0.15)' : 'transparent',
                border: viewMode === vm.id ? '1px solid rgba(212,175,55,0.4)' : '1px solid rgba(30,41,59,0.6)',
                color: viewMode === vm.id ? 'var(--accent)' : 'var(--text-muted)',
              }}
            >
              {vm.icon} {vm.label}
            </button>
          ))}
        </div>
      )}

      {/* EMPTY STATE */}
      {symbols.length === 0 && (
        <div style={{ ...cardStyle, padding: 64, textAlign: 'center' }}>
          <div style={{ fontSize: 48, marginBottom: 16 }}>⚔️</div>
          <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--accent)', marginBottom: 8 }}>{t("compare.arenaEmpty")}</div>
          <div style={{ color: 'var(--text-muted)', marginBottom: 20, fontSize: 14 }}>Add 2–10 stocks to begin the battle.</div>
        </div>
      )}

      {/* VIEW: MATRIX (SIMPLIFIED TO 15 COLUMNS) */}
      {symbols.length > 0 && viewMode === 'matrix' && (
        <div style={cardStyle}>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr style={{ borderBottom: '2px solid rgba(212,175,55,0.3)' }}>
                  <th style={{ ...thStyle, textAlign: 'left', position: 'sticky', left: 0, background: '#0B1221', zIndex: 10 }}>{t("compare.stock")}</th>
                  <th style={thStyle}>{t("compare.price")}</th>
                  <th style={thStyle}>24H%</th>
                  <th style={thStyle}>{t("compare.marketCap")}</th>
                  <th style={{ ...thStyle, textAlign: 'center' }}>{t("compare.score")}</th>
                  <th style={thStyle}>P/E</th>
                  <th style={thStyle}>P/B</th>
                  <th style={thStyle}>ROE%</th>
                  <th style={thStyle}>ROCE%</th>
                  <th style={thStyle}>D/E</th>
                  <th style={thStyle}>FCF YLD%</th>
                  <th style={{ ...thStyle, textAlign: 'center' }}>{t("compare.tension")}</th>
                  <th style={{ ...thStyle, textAlign: 'center' }}>BULL</th>
                  <th style={{ ...thStyle, textAlign: 'center' }}>BEAR</th>
                  <th style={{ ...thStyle, textAlign: 'center' }}>×</th>
                </tr>
              </thead>
              <tbody>
                {enriched.map((e: any, i: number) => (
                  <tr
                    key={e.symbol}
                    style={{ borderBottom: '1px solid rgba(30,41,59,0.4)' }}
                    onMouseEnter={ev => {
                      (ev.currentTarget as HTMLTableRowElement).style.background = 'rgba(212,175,55,0.04)';
                    }}
                    onMouseLeave={ev => {
                      (ev.currentTarget as HTMLTableRowElement).style.background = 'transparent';
                    }}
                  >
                    <td style={{ ...tdStyle, textAlign: 'left', position: 'sticky', left: 0, background: '#0B1221', zIndex: 9 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <div style={{ width: 6, height: 6, borderRadius: '50%', background: STOCK_COLORS[i % STOCK_COLORS.length], flexShrink: 0 }} />
                        <div>
                          <Link href={`/stock/${e.symbol}`} style={{ color: 'var(--accent)', textDecoration: 'none', fontWeight: 800, fontSize: 12 }}>
                            {e.symbol}
                          </Link>
                          <div style={{ fontSize: 9, color: 'var(--text-muted)', marginTop: 1 }}>{e.sector}</div>
                        </div>
                      </div>
                    </td>
                    <td style={{ ...tdStyle, color: 'var(--text-primary)' }}>{e.live !== null ? '\u20B9' + e.live.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '\u2014'}</td>
                    <td style={{ ...tdStyle, color: e.changePct === null ? 'var(--text-muted)' : changeColor(e.changePct), fontWeight: 700 }}>
                      {formatChangePct(e.changePct, 1)}
                    </td>
                    <td style={{ ...tdStyle, color: 'var(--text-secondary)', fontSize: 10 }}>{fmtCr(e.mktcap)}</td>
                    <td style={{ ...tdStyle, textAlign: 'center' }}>
                      <span style={{ fontWeight: 900, fontSize: 14, color: scoreColor(e.consensus) }}>{displayScore(e.consensus)}</span>
                    </td>
                    <td style={{ ...tdStyle, color: e.pe !== null ? metricColor(e.pe, 15, 30) : 'var(--text-muted)' }}>{fmt(e.pe, 1)}</td>
                    <td style={{ ...tdStyle, color: e.pb !== null ? metricColor(e.pb, 1.5, 4) : 'var(--text-muted)' }}>{fmt(e.pb, 1)}</td>
                    <td style={{ ...tdStyle, color: e.roe !== null ? metricColor(e.roe, 12, 20) : 'var(--text-muted)' }}>{fmt(e.roe, 1)}</td>
                    <td style={{ ...tdStyle, color: e.roce !== null ? metricColor(e.roce, 15, 25) : 'var(--text-muted)' }}>{fmt(e.roce, 1)}</td>
                    <td style={{ ...tdStyle, color: e.de === null ? 'var(--text-muted)' : e.de > 1 ? 'var(--neg-fg)' : 'var(--accent)' }}>{fmt(e.de, 2)}</td>
                    <td style={{ ...tdStyle, color: e.fcfYield !== null ? metricColor(e.fcfYield, 2, 5) : 'var(--text-muted)' }}>{fmt(e.fcfYield, 1)}</td>
                    <td style={{ ...tdStyle, textAlign: 'center', fontSize: 10, color: e.tensionSpread != null && e.tensionSpread > 40 ? 'var(--neg-fg)' : 'var(--text-muted)' }}>
                      {tensionWord(e.tension)} <span style={{ color: 'var(--text-ghost)' }}>({spreadLabel(e.tensionSpread)})</span>
                    </td>
                    <td style={{ ...tdStyle, textAlign: 'center', fontSize: 9, color: 'var(--accent)' }}>{rishiShortName(e.topBull)}</td>
                    <td style={{ ...tdStyle, textAlign: 'center', fontSize: 9, color: 'var(--neg-fg)' }}>{rishiShortName(e.topBear)}</td>
                    <td style={{ ...tdStyle, textAlign: 'center' }}>
                      <button onClick={() => removeStock(e.symbol)} style={{ background: 'none', border: 'none', color: 'var(--text-ghost)', cursor: 'pointer', fontSize: 14 }}>
                        ×
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ marginTop: 10, fontSize: 10, color: 'var(--text-ghost)' }}>{enriched.length} stocks × 15 cols · Disagreement: {disagreementIndex ?? '\u2014 not observed'}</div>
        </div>
      )}

      {/* VIEW: PHILOSOPHY SHOWDOWN */}
      {symbols.length > 0 && viewMode === 'philosophy' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* CROWNS */}
          <div style={cardStyle}>
            <div style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: 1, marginBottom: 12 }}>👑 PHILOSOPHY KINGS</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 10 }}>
              {Object.entries(crowns).slice(0, 12).map(([rishi, sym]) => (
                <div
                  key={rishi}
                  style={{
                    background: 'rgba(212,175,55,0.1)',
                    border: '1px solid rgba(212,175,55,0.25)',
                    borderRadius: 8,
                    padding: '8px 12px',
                  }}
                >
                  <div style={{ fontSize: 9, color: 'var(--text-muted)', marginBottom: 4 }}>{rishi.toUpperCase()}</div>
                  <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--accent)', fontFamily: 'monospace' }}>👑 {sym}</div>
                </div>
              ))}
            </div>
          </div>

          {/* RISHI × STOCK MATRIX */}
          <div style={cardStyle}>
            <div style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: 1, marginBottom: 12 }}>⚔️ RISHI × STOCK SCORE MATRIX ({allRishis.length} Rishis)</div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
                <thead>
                  <tr style={{ borderBottom: '2px solid rgba(212,175,55,0.3)' }}>
                    <th style={{ ...thStyle, textAlign: 'left', minWidth: 140, fontSize: 8 }}>{t("compare.rishi")}</th>
                    {enriched.map((e: any, i: number) => (
                      <th key={e.symbol} style={{ ...thStyle, textAlign: 'center', color: STOCK_COLORS[i % STOCK_COLORS.length], fontSize: 9 }}>
                        {e.symbol}
                      </th>
                    ))}
                    <th style={{ ...thStyle, textAlign: 'center', fontSize: 8 }}>{t("compare.winner")}</th>
                  </tr>
                </thead>
                <tbody>
                  {allRishis.map(rishi => {
                    const row = enriched.map((e: any) => ({
                      sym: e.symbol,
                      score: e.scores.find((r: any) => r.full === rishi)?.score ?? null,
                      // Defect 1 (2027-01-01): the cell's rendering gate — a
                      // seed/missing judgement renders the explicit
                      // suppressed state, never a number.
                      suppressed: e.verdictSuppressed,
                    }));
                    const observedScores = row.map(r => r.score).filter((sc: number | null): sc is number => typeof sc === 'number');
                    const maxScore = observedScores.length ? Math.max(...observedScores) : null;
                    // P0 (founder fix queue 2026-12-31): the winner comes from
                    // observed scores only — an all-suppressed row has NO
                    // winner, never the first symbol by accident.
                    const winner = winnerSymbol(row);
                    return (
                      <tr
                        key={rishi}
                        style={{ borderBottom: '1px solid rgba(30,41,59,0.4)' }}
                        onMouseEnter={ev => {
                          (ev.currentTarget as HTMLTableRowElement).style.background = 'rgba(212,175,55,0.04)';
                        }}
                        onMouseLeave={ev => {
                          (ev.currentTarget as HTMLTableRowElement).style.background = 'transparent';
                        }}
                      >
                        <td style={{ ...tdStyle, textAlign: 'left', color: 'var(--text-secondary)', fontSize: 10, fontFamily: 'sans-serif' }}>{rishi}</td>
                        {row.map((r, i) => (
                          <td key={r.sym} style={{ ...tdStyle, textAlign: 'center' }}>
                            <span
                              style={{
                                display: 'inline-block',
                                padding: '2px 6px',
                                borderRadius: 4,
                                background: r.score !== null && maxScore !== null && r.score === maxScore && maxScore > 0 ? 'rgba(212,175,55,0.15)' : 'transparent',
                                border: r.score !== null && maxScore !== null && r.score === maxScore && maxScore > 0 ? '1px solid rgba(212,175,55,0.3)' : '1px solid transparent',
                                fontWeight: r.score !== null && maxScore !== null && r.score === maxScore ? 800 : 400,
                                color: r.suppressed ? 'var(--text-muted)' : scoreColor(r.score),
                                fontFamily: 'monospace',
                                fontSize: 11,
                              }}
                            >
                              {r.score !== null && maxScore !== null && r.score === maxScore && maxScore > 0 ? '👑 ' : ''}
                              {philosophyScoreCell(r.score, r.suppressed)}
                            </span>
                          </td>
                        ))}
                        <td style={{ ...tdStyle, textAlign: 'center', color: 'var(--accent)', fontWeight: 700, fontFamily: 'monospace', fontSize: 11 }}>{winner ?? '—'}</td>
                      </tr>
                    );
                  })}

                  {/* CONSENSUS ROW */}
                  <tr style={{ borderTop: '2px solid rgba(212,175,55,0.3)', background: 'rgba(212,175,55,0.05)' }}>
                    <td style={{ ...tdStyle, textAlign: 'left', color: 'var(--accent)', fontWeight: 700, fontSize: 10 }}>{t("compare.rishiConsensus")}</td>
                    {enriched.map((e: any, i: number) => {
                      const observedC = enriched.map((x: any) => x.consensus).filter((c: number | null): c is number => typeof c === 'number');
                      const maxC = observedC.length ? Math.max(...observedC) : null;
                      return (
                        <td key={e.symbol} style={{ ...tdStyle, textAlign: 'center' }}>
                          <span style={{ fontWeight: 900, fontSize: 14, color: e.verdictSuppressed ? 'var(--text-muted)' : scoreColor(e.consensus), fontFamily: 'monospace' }}>
                            {typeof e.consensus === 'number' && e.consensus === maxC ? '🏆 ' : ''}
                            {philosophyScoreCell(e.consensus, e.verdictSuppressed)}
                          </span>
                        </td>
                      );
                    })}
                    <td style={{ ...tdStyle, textAlign: 'center', color: 'var(--accent)', fontWeight: 800, fontSize: 11 }}>
                      {winnerSymbol(enriched.map((e: any) => ({ sym: e.symbol as string, score: typeof e.consensus === 'number' ? (e.consensus as number) : null }))) ?? '—'}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* CONSENSUS VS OUTLIER */}
          <div style={cardStyle}>
            <div style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: 1, marginBottom: 12 }}>🧠 CONSENSUS vs OUTLIER</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {enriched.map((e: any) => (
                <div
                  key={e.symbol}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    flexWrap: 'wrap',
                    padding: '10px 14px',
                    background: 'rgba(15,23,42,0.4)',
                    borderRadius: 6,
                    border: `1px solid ${typeof e.tensionSpread !== 'number' ? 'rgba(100,116,139,0.2)' : e.tensionSpread < 20 ? 'rgba(34,197,94,0.2)' : e.tensionSpread > 60 ? 'rgba(239,68,68,0.2)' : 'rgba(212,175,55,0.15)'}`,
                  }}
                >
                  <span style={{ fontFamily: 'monospace', fontWeight: 800, color: 'var(--accent)', minWidth: 80 }}>{e.symbol}</span>
                  <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{e.tension ?? '— spread not observed'}</span>
                  <div style={{ flex: 1, height: 6, background: 'rgba(30,41,59,0.6)', borderRadius: 3, minWidth: 80 }}>
                    <div
                      style={{
                        width: `${typeof e.tensionSpread === 'number' ? Math.min(100, e.tensionSpread) : 0}%`,
                        height: '100%',
                        borderRadius: 3,
                        background: typeof e.tensionSpread !== 'number' ? 'rgba(100,116,139,0.4)' : e.tensionSpread < 20 ? 'var(--accent)' : e.tensionSpread < 50 ? 'var(--accent)' : 'var(--neg-fg)',
                      }}
                    />
                  </div>
                  <span style={{ fontSize: 11, color: e.tensionSpread > 60 ? 'var(--neg-fg)' : 'var(--text-muted)', fontFamily: 'monospace' }}>Spread: {typeof e.tensionSpread === 'number' ? e.tensionSpread : '—'}</span>
                  <span style={{ fontSize: 10, color: 'var(--text-ghost)' }}>
                    {typeof e.tensionSpread !== 'number' ? '— not observed' : e.tensionSpread < 20 ? '✅ Unanimous' : e.tensionSpread < 40 ? '🟡 Minor' : e.tensionSpread < 60 ? '🟠 Notable' : '🔴 Sharp'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* VIEW: HEATMAP (ONLY NON-ZERO METRICS) */}
      {symbols.length > 0 && viewMode === 'heatmap' && (
        <div style={cardStyle}>
          <div style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: 1, marginBottom: 12 }}>
            🔥 HEATMAP — color intensity = quality
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ borderCollapse: 'collapse', fontSize: 11, width: '100%' }}>
              <thead>
                <tr style={{ borderBottom: '2px solid rgba(212,175,55,0.3)' }}>
                  <th style={{ ...thStyle, textAlign: 'left', position: 'sticky', left: 0, background: '#0B1221' }}>{t("compare.stock")}</th>
                  {['SCORE', 'P/E', 'P/B', 'ROE%', 'ROCE%', 'D/E', 'FCF%'].map(col => (
                    <th key={col} style={thStyle}>
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {enriched.map((e: any, i: number) => {
                  const cells: Array<{ val: number; lo: number; hi: number; inv?: boolean; explicit?: boolean }> = [
                    { val: e.consensus, lo: 50, hi: 80 },
                    { val: e.pe, lo: 15, hi: 30, inv: true },
                    { val: e.pb, lo: 1.5, hi: 4, inv: true },
                    { val: e.roe, lo: 12, hi: 25 },
                    { val: e.roce, lo: 15, hi: 28 },
                    { val: e.de, lo: 0, hi: 1, inv: true, explicit: true },
                    { val: e.fcfYield, lo: 2, hi: 6 },
                  ];
                  return (
                    <tr key={e.symbol} style={{ borderBottom: '1px solid rgba(30,41,59,0.3)' }}>
                      <td
                        style={{
                          ...tdStyle,
                          textAlign: 'left',
                          position: 'sticky',
                          left: 0,
                          background: '#0B1221',
                          fontWeight: 800,
                          color: STOCK_COLORS[i % STOCK_COLORS.length],
                        }}
                      >
                        {e.symbol}
                      </td>
                      {cells.map((c, j) => {
                        const observed = heatmapCellObserved(c.val, { explicit: c.explicit });
                        return (
                          <td
                            key={j}
                            style={{
                              ...tdStyle,
                              background: observed ? heatBg(c.inv ? Math.max(0, c.hi - c.val + c.lo) : c.val, c.lo, c.hi) : 'transparent',
                              fontFamily: 'monospace',
                              fontWeight: 600,
                              color: 'var(--text-primary)',
                            }}
                          >
                            {observed ? c.val.toFixed(c.val > 10 ? 0 : 1) : '—'}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div style={{ marginTop: 10, display: 'flex', gap: 16, fontSize: 10, color: 'var(--text-ghost)' }}>
            <span>🟥 Low</span>
            <span>🟨 Medium</span>
            <span>🟩 High</span>
            <span style={{ marginLeft: 8 }}>* D/E, P/E, P/B: lower = better</span>
          </div>
        </div>
      )}

      {/* VIEW: RADAR CHART (6 PILLAR OVERLAY) */}
      {symbols.length > 0 && viewMode === 'radar' && (
        <div style={cardStyle}>
          <div style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: 1, marginBottom: 16 }}>
          <div style={{ fontSize: 10, color: "var(--text-muted)", letterSpacing: 1, marginBottom: 16 }}>📡 RADAR — 6 Pillar Score Table</div>
          </div>

          {/* Pillar table */}
          <div style={{ marginTop: 16, overflowX: 'auto' }}>
            <table style={{ borderCollapse: 'collapse', fontSize: 11, width: '100%' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid rgba(212,175,55,0.2)' }}>
                  <th style={{ ...thStyle, textAlign: 'left' }}>{t("compare.stock")}</th>
                  {['Moat', 'Valuation', 'Growth', 'Governance', 'Sentiment', 'Quality'].map(m => (
                    <th key={m} style={thStyle}>
                      {m.toUpperCase()}
                    </th>
                  ))}
                  <th style={thStyle}>AVG</th>
                </tr>
              </thead>
              <tbody>
                {[...enriched]
                  .sort((a: any, b: any) => (typeof b.consensus === 'number' ? b.consensus : -1) - (typeof a.consensus === 'number' ? a.consensus : -1))
                  .map((e: any, i: number) => {
                    const pillars: (number | null)[] = [e.moatScore, e.valuationScore, e.growthScore, e.governanceScore, e.sentimentScore, e.qualityScore];
                    const observed = pillars.filter((v): v is number => typeof v === 'number');
                    const avg = observed.length ? Math.round(observed.reduce((s, v) => s + v, 0) / observed.length) : null;
                    return (
                      <tr key={e.symbol} style={{ borderBottom: '1px solid rgba(30,41,59,0.3)' }}>
                        <td style={{ ...tdStyle, textAlign: 'left', color: STOCK_COLORS[enriched.indexOf(e) % STOCK_COLORS.length], fontWeight: 800 }}>{e.symbol}</td>
                        {pillars.map((v, j) => (
                          <td key={j} style={{ ...tdStyle, color: scoreColor(v), fontWeight: 700 }}>
                            {displayScore(v)}
                          </td>
                        ))}
                        <td style={{ ...tdStyle, color: scoreColor(avg), fontWeight: 900 }}>{displayScore(avg)}</td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* VIEW: HISTORICAL BATTLE — Scholarly Performance Analysis */}
      {symbols.length > 0 && viewMode === 'historical' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={cardStyle}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', letterSpacing: 1 }}>{t("compare.historicalPerformanceAnalysis")}</div>
                <div style={{ fontSize: 13, color: 'var(--accent)' }}>Normalized Total Return — {histTF} Period</div>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                {(['1Y','3Y','5Y'] as const).map(tf => (
                  <button
                    key={tf}
                    onClick={() => setHistTF(tf)}
                    style={{
                      padding: '6px 16px',
                      borderRadius: 6,
                      fontSize: 11,
                      fontWeight: histTF === tf ? 700 : 400,
                      background: histTF === tf ? 'rgba(212,175,55,0.15)' : 'transparent',
                      border: histTF === tf ? '1px solid rgba(212,175,55,0.4)' : '1px solid rgba(30,41,59,0.6)',
                      color: histTF === tf ? 'var(--accent)' : 'var(--text-muted)',
                      cursor: 'pointer'
                    }}
                  >{tf}</button>
                ))}
              </div>
            </div>
          </div>
          <div style={cardStyle}>
            {histLoading ? (
              <div style={{ textAlign: 'center', padding: 60, color: 'var(--text-muted)' }}>Analyzing historical price series...</div>
            ) : normalizedHistData.length === 0 ? (
              <div style={{ textAlign: 'center', padding: 60, color: 'var(--text-muted)' }}>
                Historical data not available for the selected symbols and timeframe.
              </div>
            ) : (
              <>
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                    <thead>
                      <tr style={{ borderBottom: '2px solid rgba(212,175,55,0.3)' }}>
                        <th style={{ ...thStyle, textAlign: 'left', width: 40 }}>#</th>
                        <th style={{ ...thStyle, textAlign: 'left' }}>{t("compare.stock")}</th>
                        <th style={thStyle}>{t("compare.sector")}</th>
                        <th style={{ ...thStyle, textAlign: 'right' }}>{histTF} RETURN</th>
                        <th style={{ ...thStyle, textAlign: 'right' }}>{t("compare.rishiScore")}</th>
                        <th style={{ ...thStyle, textAlign: 'center' }}>{t("compare.category")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...enriched]
                        .map((e: any) => {
                          const first = (normalizedHistData[0] as any)?.[e.symbol] ?? 100;
                          const last = (normalizedHistData[normalizedHistData.length - 1] as any)?.[e.symbol] ?? 100;
                          return { ...e, ret: ((last - first) / first) * 100 };
                        })
                        .sort((a: any, b: any) => b.ret - a.ret)
                        .map((e: any, idx: number) => (
                          <tr key={e.symbol} style={{ borderBottom: '1px solid rgba(30,41,59,0.4)' }}>
                            <td style={{ ...tdStyle, textAlign: 'center', fontWeight: 700, color: 'var(--accent)' }}>{idx + 1}</td>
                            <td style={{ ...tdStyle, textAlign: 'left', fontWeight: 700, color: STOCK_COLORS[enriched.indexOf(e) % STOCK_COLORS.length] }}>{e.symbol}</td>
                            <td style={{ ...tdStyle, textAlign: 'left', color: 'var(--text-muted)', fontSize: 11 }}>{e.sector}</td>
                            <td style={{ ...tdStyle, textAlign: 'right', fontWeight: 700, color: changeColor(e.ret) }}>{e.ret >= 0 ? '+' : ''}{e.ret.toFixed(1)}%</td>
                            <td style={{ ...tdStyle, textAlign: 'right', color: scoreColor(e.consensus) }}>{e.consensus}</td>
                            <td style={{ ...tdStyle, textAlign: 'center', fontSize: 10, color: 'var(--text-secondary)' }}>{e.category}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}
      {symbols.length > 1 && (
        <div style={{ ...cardStyle, display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center' }} data-compare-disagreement>
          <div>
            <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: 1 }}>{t("compare.disagreementIndex")} · max − min over framework scores</div>
            <div data-disagreement-maxmin style={{ fontSize: 22, fontWeight: 900, fontFamily: 'monospace', color: frameworkSpreads[0]?.spread == null ? 'var(--text-muted)' : frameworkSpreads[0].spread > 60 ? 'var(--neg-fg)' : 'var(--accent)' }}>
              {frameworkSpreads[0]?.spread ?? '—'}
              <span style={{ fontSize: 11, color: 'var(--text-muted)', marginLeft: 4 }}>{frameworkSpreads[0]?.spread == null ? 'not observed' : `pts · ${frameworkSpreads[0].frameworks} frameworks`}</span>
            </div>
            <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }} data-disagreement-breakdown>
              {frameworkSpreads.map((f) => `${f.symbol} ${f.spread ?? '—'}`).join(' · ')} · average tension {typeof disagreementIndex === 'number' ? disagreementIndex : '—'}
            </div>
          </div>
          <div style={{ flex: 1, minWidth: 200 }}>
            <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
              {typeof disagreementIndex !== 'number'
                ? 'No observed verdict spread — the disagreement metric is unavailable for this set.'
                : disagreementIndex < 20
                ? '✅ Strong consensus — high conviction group.'
                : disagreementIndex < 40
                ? '🟡 Mild disagreement — cross-check fundamentals.'
                : disagreementIndex < 60
                ? '🟠 Moderate disagreement — satellite positions only.'
                : '🔴 Sharp division — extreme caution.'}
            </div>
          </div>
          <button onClick={copyThesis} style={btnGold}>
            📋 Battle Thesis
          </button>
        </div>
      )}
    </div>
  );
}
