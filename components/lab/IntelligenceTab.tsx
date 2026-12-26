'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';

// N1 (round 3) + Commit M3/N1 (free access): receives the server-generated
// slim index. The list rows carry a BOUNDED summary slice (payload budget,
// not an entitlement); EVERY caller — signed in or not — upgrades each
// holding's verdicts to the FULL set through GET /api/rishis/[symbol] —
// the engine never ships in the client bundle, and the full verdict set is
// free for everyone on the stock pages.
import type { SlimStockRow } from '@/lib/scoring/slimIndex';
import type { RishiScore } from '@/lib/types';
import { loadPortfolio, type PortfolioHolding } from '@/lib/portfolio/index';
import { useLivePrices } from '@/hooks/useLivePrices';
import { valuePosition } from '@/lib/portfolio/valuation';
import { useLanguage } from '../../lib/language';
import InfoTip from '@/components/lab/InfoTip';
import { computeMacroRegimeFit } from '@/components/lab/helpers';
import { meanObservedSpread } from '@/lib/lab/compareDisplay';
import { readSpread } from '@/lib/lab/spread';

function scoreColor(s: number): string {
  return s >= 75 ? '#22C55E' : s >= 55 ? '#D4AF37' : '#EF4444';
}

// W3.4: the local band table is DELETED. The spread label, its colour and
// the thresholds now come from lib/lab/spread, the same reading Overview
// renders — the two tabs used to disagree on identical numbers.
function spreadLabel(spread: number | null): string {
  return readSpread(spread).label;
}

function spreadColor(spread: number | null): string {
  return readSpread(spread).color;
}

interface Props {
  rows: SlimStockRow[];
}

export default function IntelligenceTab({ rows }: Props) {
  const { t } = useLanguage();
  const [holdings, setHoldings] = useState<PortfolioHolding[]>([]);
  const [verdictUpgrades, setVerdictUpgrades] = useState<Record<string, RishiScore[]>>({});

  useEffect(() => {
    setHoldings(loadPortfolio().holdings);
  }, []);

  // Commit N1 (founder decision 2026-10-02): every caller — signed in or
  // not — upgrades each holding's bounded summary slice to the FULL
  // verdict set via the server route (the route is per-IP rate-limited
  // for per-request compute/abuse control; the same data is public on
  // every stock page). Portfolio Lab needs no sign-in.
  useEffect(() => {
    if (holdings.length === 0) return;
    let cancelled = false;
    void (async () => {
      const next: Record<string, RishiScore[]> = {};
      await Promise.all(holdings.map(async h => {
        try {
          const res = await fetch(`/api/rishis/${encodeURIComponent(h.symbol)}`, { cache: 'no-store' });
          if (!res.ok) return;
          const data = await res.json();
          if (Array.isArray(data.verdicts)) {
            next[h.symbol] = data.verdicts;
          }
        } catch {
          // network failure: keep the bounded summary slice
        }
      }));
      if (!cancelled && Object.keys(next).length > 0) setVerdictUpgrades(next);
    })();
    return () => { cancelled = true; };
  }, [holdings]);

  const rowMap = useMemo(() => new Map(rows.map(r => [r.symbol, r])), [rows]);

  const symbols = useMemo(() => holdings.map(h => h.symbol), [holdings]);
  const { prices, loading } = useLivePrices(symbols);

  const enriched = useMemo(() => {
    return holdings.map(h => {
      const row = rowMap.get(h.symbol) ?? null;
      // T14/N1 + PR-O: a genuine quote or nothing. The old `?? h.avgPrice`
      // turned the buy price into a current value (0.00% return by construction).
      const v = valuePosition({ shares: h.shares, avgPrice: h.avgPrice, quotePrice: prices[h.symbol]?.price ?? null });
      const current = v.marketValue;
      return {
        ...h,
        row,
        current,
        // W3.2: a suppressed (seed) verdict has NO consensus and NO
        // observed spread — both stay null and render '—'. Coercing them to
        // 0 produced the live "0/100 Low Conviction" header over a
        // "Spread: 0 · Strong Consensus" council card.
        score: row?.consensus ?? null,
        scores: verdictUpgrades[h.symbol] ?? row?.summaryScores ?? [],
        topBull: row?.topBull ?? undefined,
        topBear: row?.topBear ?? undefined,
        tensionSpread: row?.tensionSpread ?? null,
        tension: row?.tension ?? '—',
        category: row?.category ?? '—',
      };
    });
  }, [holdings, prices, rowMap, verdictUpgrades]);

  // Per-Rishi average score across entire portfolio
  const rishiAverages = useMemo(() => {
    if (enriched.length === 0) return [];
    const map: Record<string, { total: number; count: number; full: string; origin: string }> = {};

    for (const h of enriched) {
      for (const rs of h.scores) {
        if (rs.score === null) continue; // T11: insufficient data — skip, don't skew averages
        if (!map[rs.name]) map[rs.name] = { total: 0, count: 0, full: rs.full, origin: rs.origin };
        map[rs.name].total += rs.score;
        map[rs.name].count++;
      }
    }

    return Object.entries(map)
      .map(([name, d]) => ({
        name,
        full: d.full,
        origin: d.origin,
        avg: Math.round(d.total / d.count),
      }))
      .sort((a, b) => b.avg - a.avg);
  }, [enriched]);

  const portfolioBull = rishiAverages[0];
  const portfolioBear = rishiAverages[rishiAverages.length - 1];

  // Philosophy grid cap (audit 2026-12): Top 5 bulls + Top 5 bears. For
  // a mid-size roster this is the whole list; for the full 21-Rishi
  // registry it keeps the grid at 10 decision-relevant rows instead of
  // every row. Deterministic merge: bulls first (avg desc), then bears
  // (avg asc) not already shown.
  const philosophyRishis = useMemo(() => {
    if (rishiAverages.length === 0) return [];
    const bulls = rishiAverages.slice(0, 5);
    const bears = [...rishiAverages]
      .sort((a, b) => a.avg - b.avg)
      .filter(r => !bulls.some(b => b.name === r.name))
      .slice(0, 5)
      .sort((a, b) => b.avg - a.avg);
    return [...bulls, ...bears];
  }, [rishiAverages]);

  // Portfolio-wide disagreement — mean of OBSERVED spreads, null when none
  // was observed (never 0, which reads as "the Council fully agrees").
  const avgSpread = useMemo(() => meanObservedSpread(enriched), [enriched]);
  const spreadReading = useMemo(() => readSpread(avgSpread), [avgSpread]);

  // True only when at least one holding carries a real consensus — the
  // gate for every "all clear" claim on this tab.
  const hasObservedVerdict = useMemo(
    () => enriched.some(h => h.score !== null && Number.isFinite(h.score)),
    [enriched],
  );

  // Knowledge gaps: holdings where ANY metric flags an issue
  const knowledgeGaps = useMemo(() => {
    // W3.2: only an OBSERVED score or spread can flag a knowledge gap —
    // `null < 55` is true in JS, so the old filter flagged every seed row.
    return enriched.filter(h =>
      (h.score !== null && h.score < 55) || (h.tensionSpread !== null && h.tensionSpread > 40),
    ).map(h => ({
      symbol: h.symbol,
      name: h.row?.name ?? h.symbol,
      score: h.score,
      spread: h.tensionSpread,
      issue: h.score !== null && h.score < 55 && h.tensionSpread !== null && h.tensionSpread > 40
        ? 'Low score + High conflict'
        : h.score !== null && h.score < 55
        ? 'Low Rishi conviction'
        : 'High philosophical conflict',
    }));
  }, [enriched]);

  // Conviction heatmap: top 6 Rishis vs all holdings
  const heatmapRishis = useMemo(() => rishiAverages.slice(0, 6).map(r => r.name), [rishiAverages]);
  // Top Conflict Pairs: holdings where Rishis disagree most
  const topConflicts = useMemo(() => {
    const conflicts: Array<{ symbol: string; name: string; bullRishi: string; bullScore: number; bearRishi: string; bearScore: number; spread: number }> = [];
    for (const h of enriched) {
      const validScores = h.scores.filter(sc => sc.score !== null);
      if (validScores.length < 2) continue;
      const sorted = [...validScores].sort((a, b) => (b.score as number) - (a.score as number));
      const bull = sorted[0];
      const bear = sorted[sorted.length - 1];
      const spread = (bull.score as number) - (bear.score as number);
      if (spread >= 25) {
        conflicts.push({
          symbol: h.symbol,
          name: h.row?.name ?? h.symbol,
          bullRishi: bull.full,
          bullScore: bull.score as number,
          bearRishi: bear.full,
          bearScore: bear.score as number,
          spread,
        });
      }
    }
    return conflicts.sort((a, b) => b.spread - a.spread).slice(0, 6);
  }, [enriched]);

  // Macro Regime Fit: cyclical vs defensive vs growth positioning (W3.4a:
  // IT is export-led growth, not defensive — the buckets live in
  // helpers.computeMacroRegimeFit; unpriced positions carry no weight).
  const macroRegimeFit = useMemo(
    () => computeMacroRegimeFit(enriched.map(h => ({ sector: h.row?.sector ?? 'Unknown', value: h.current }))),
    [enriched],
  );

  // Rishi Affinity: Portfolio's philosophical DNA
  const rishiAffinity = useMemo(() => {
    if (!portfolioBull) return null;
    const philosophies: Record<string, string> = {
      'Buffett': 'Moat-driven quality compounder',
      'Munger': 'Anti-fragile, rational allocation',
      'Graham': 'Deep value, margin of safety',
      'Lynch': 'Growth at reasonable price',
      'Fisher': 'Innovation & secular tailwinds',
      'Damani': 'Capital-light retail dominance',
      'Jhunjhunwala': 'High-conviction asymmetric bets',
      'Klarman': 'Absolute return, risk-first',
      'Marks': 'Second-level contrarian thinking',
      'Greenblatt': 'Quality cheap stocks (Magic Formula)',
    };
    const philosophy = philosophies[portfolioBull.name] ?? 'Eclectic multi-philosophy blend';
    return { rishi: portfolioBull.full, philosophy, score: portfolioBull.avg };
  }, [portfolioBull]);


  const card: React.CSSProperties = {
    padding: 20,
    background: 'rgba(15,23,42,0.6)',
    border: '1px solid rgba(30,41,59,0.8)',
    borderRadius: 10,
  };

  const sectionLabel: React.CSSProperties = {
    fontSize: 10,
    color: 'var(--text-muted)',
    letterSpacing: 1,
    marginBottom: 12,
    textTransform: 'uppercase' as const,
  };

  // Empty state
  if (!loading && holdings.length === 0) {
    return (
      <div style={{ padding: 64, textAlign: 'center' }}>
        <div style={{ fontSize: 48, marginBottom: 16 }}>◌</div>
        <h2 style={{ color: '#D4AF37', fontFamily: 'monospace', fontSize: 20, marginBottom: 12 }}>
          No Portfolio to Analyse
        </h2>
        <p style={{ color: 'var(--text-muted)', marginBottom: 24, lineHeight: 1.6 }}>
          Add holdings to get portfolio-level Rishi debate, disagreement index, and philosophy alignment.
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
          + Add Holdings
        </Link>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>

      {/* Row 1: Portfolio Debate Summary */}
      <div style={{ ...card, borderLeft: '3px solid #D4AF37' }}>
        <div style={sectionLabel}>{t("intel.portfolioDebate")}</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: 16 }}>
          <div style={{ padding: 16, background: 'rgba(34,197,94,0.06)', border: '1px solid rgba(34,197,94,0.2)', borderRadius: 8 }}>
            <div style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: 1, marginBottom: 8 }}>{t("intel.mostBullish")}</div>
            <div style={{ color: '#22C55E', fontWeight: 900, fontSize: 15 }}>{portfolioBull?.full ?? '—'}</div>
            <div style={{ fontFamily: 'monospace', color: '#22C55E', marginTop: 6 }}>Avg: {portfolioBull ? portfolioBull.avg : '\u2014'}</div>
            <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 4 }}>{portfolioBull?.origin ?? ''}</div>
          </div>

          <div style={{ padding: 16, background: 'rgba(212,175,55,0.05)', border: '1px solid rgba(212,175,55,0.2)', borderRadius: 8 }}>
            <div style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: 1, marginBottom: 8 }}><InfoTip term="Disagreement Index" icon={true}>{t("intel.disagreementIndex")}</InfoTip></div>
            <div style={{ fontFamily: 'monospace', fontWeight: 900, fontSize: 28, color: spreadReading.color }}>
              {spreadReading.value === null ? '\u2014' : spreadReading.value}
            </div>
            <div style={{ fontSize: 12, color: spreadReading.color, marginTop: 6 }}>{spreadReading.label}</div>
            <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 4 }}>
              {spreadReading.available
                ? `Observed spread across ${enriched.length} holding${enriched.length !== 1 ? 's' : ''}`
                : 'No scored holding yet — no spread observed'}
            </div>
          </div>

          <div style={{ padding: 16, background: 'rgba(239,68,68,0.06)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: 8 }}>
            <div style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: 1, marginBottom: 8 }}>{t("intel.mostBearish")}</div>
            <div style={{ color: '#EF4444', fontWeight: 900, fontSize: 15 }}>{portfolioBear?.full ?? '—'}</div>
            <div style={{ fontFamily: 'monospace', color: '#EF4444', marginTop: 6 }}>Avg: {portfolioBear ? portfolioBear.avg : '\u2014'}</div>
            <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 4 }}>{portfolioBear?.origin ?? ''}</div>
          </div>
        </div>
      </div>

      {/* Row 2: Philosophy Alignment — Top 5 Bulls + Top 5 Bears
          (audit 2026-12: the full 20-Rishi grid was too much data for a
          decision surface; the heatmap below still covers the top 6 × all
          holdings for anyone who wants the long view) */}
      <div style={card}>
        <div style={sectionLabel}>Philosophy Alignment — Top 5 Bulls / Top 5 Bears</div>
        {philosophyRishis.length === 0 && (
          /* W3.2: with no scored verdict the grid has nothing to rank, and
             the live audit read the empty panel as a rendering failure. */
          <div style={{ padding: 24, textAlign: 'center', fontSize: 12, color: 'var(--text-muted)', border: '1px dashed rgba(148,163,184,0.3)', borderRadius: 8 }}>
            No Rishi has scored a holding in this portfolio yet — the alignment grid appears once a
            holding carries a scored verdict.
          </div>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 10 }}>
          {philosophyRishis.map((r, idx) => (
            <div key={r.name} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 0', borderBottom: '1px solid rgba(30,41,59,0.4)' }}>
              <div style={{ width: 24, fontFamily: 'monospace', fontSize: 11, color: 'var(--text-muted)', textAlign: 'right' }}>
                #{idx + 1}
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 12, color: '#E2E8F0', fontWeight: 700 }}>{r.full}</div>
                <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>{r.origin}</div>
              </div>
              <div style={{ width: 100 }}>
                <div style={{ height: 4, background: 'rgba(30,41,59,0.8)', borderRadius: 2, marginBottom: 4 }}>
                  <div style={{ height: 4, width: r.avg + '%', background: scoreColor(r.avg), borderRadius: 2 }} />
                </div>
                <div style={{ fontFamily: 'monospace', fontSize: 12, fontWeight: 900, color: scoreColor(r.avg), textAlign: 'right' }}>{r.avg}</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Row 3: Conviction Heatmap */}
      {enriched.length > 0 && heatmapRishis.length > 0 && (
        <div style={card}>
          <div style={sectionLabel}>Conviction Heatmap — Top 6 Rishis × Holdings</div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr>
                  <th style={{ padding: '8px 10px', textAlign: 'left', fontSize: 10, color: 'var(--text-muted)', fontWeight: 600 }}>{t("intel.symbol")}</th>
                  {heatmapRishis.map(r => (
                    <th key={r} style={{ padding: '8px 6px', textAlign: 'center', fontSize: 9, color: 'var(--text-muted)', fontWeight: 600, whiteSpace: 'nowrap' }}>
                      {r.slice(0, 8)}
                    </th>
                  ))}
                  <th style={{ padding: '8px 10px', textAlign: 'center', fontSize: 10, color: 'var(--text-muted)', fontWeight: 600 }}>{t("intel.spread")}</th>
                </tr>
              </thead>
              <tbody>
                {enriched.map(h => {
                  const scoreByName: Record<string, number> = {};
                  for (const rs of h.scores) { if (rs.score !== null) scoreByName[rs.name] = rs.score; }
                  return (
                    <tr key={h.symbol} style={{ borderTop: '1px solid rgba(30,41,59,0.4)' }}>
                      <td style={{ padding: '8px 10px' }}>
                        <Link href={`/stock/${h.symbol}`} style={{ color: '#D4AF37', fontFamily: 'monospace', fontWeight: 800, textDecoration: 'none' }}>
                          {h.symbol}
                        </Link>
                      </td>
                      {heatmapRishis.map(rName => {
                        const s = scoreByName[rName] ?? 0;
                        return (
                          <td key={rName} style={{ padding: '8px 6px', textAlign: 'center' }}>
                            <div style={{
                              display: 'inline-block',
                              padding: '3px 8px',
                              borderRadius: 4,
                              background: s >= 75 ? 'rgba(34,197,94,0.15)' : s >= 55 ? 'rgba(212,175,55,0.15)' : 'rgba(239,68,68,0.1)',
                              fontFamily: 'monospace',
                              fontWeight: 800,
                              fontSize: 11,
                              color: scoreColor(s),
                            }}>
                              {s}
                            </div>
                          </td>
                        );
                      })}
                      <td style={{ padding: '8px 10px', textAlign: 'center', fontFamily: 'monospace', fontSize: 11, color: spreadColor(h.tensionSpread) }}>
                        {h.tensionSpread === null ? '\u2014' : h.tensionSpread}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Row 4: Knowledge Gaps */}
      <div style={card}>
        <div style={sectionLabel}>Knowledge Gaps & Blind Spots</div>
        {knowledgeGaps.length === 0 ? (
          /* W3.2: "all holdings have strong conviction" is a CLAIM, and it
             may only be made over observed verdicts. On an unscored book
             the honest state is that nothing has been assessed. */
          hasObservedVerdict ? (
            <div style={{ padding: 16, textAlign: 'center', color: '#22C55E', fontSize: 13 }}>
              ✅ Every scored holding carries strong Rishi conviction and low philosophical conflict
            </div>
          ) : (
            <div style={{ padding: 16, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
              No holding carries a scored verdict yet, so there is nothing to assess — no
              conviction or conflict claim is made.
            </div>
          )
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {knowledgeGaps.map(g => (
              <div key={g.symbol} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: 'rgba(239,68,68,0.06)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: 8 }}>
                <div>
                  <Link href={`/stock/${g.symbol}`} style={{ color: '#D4AF37', fontFamily: 'monospace', fontWeight: 800, textDecoration: 'none' }}>
                    {g.symbol}
                  </Link>
                  <span style={{ marginLeft: 10, fontSize: 12, color: '#94A3B8' }}>{g.name}</span>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: 11, color: '#EF4444' }}>{g.issue}</div>
                  <div style={{ fontFamily: 'monospace', fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                    Score: {g.score === null ? '\u2014' : g.score} | Spread: {g.spread === null ? '\u2014' : g.spread}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Top Conflict Pairs */}
      {topConflicts.length > 0 && (
        <div style={card}>
          <div style={sectionLabel}>Top Conflict Pairs — Sharpest Rishi Clashes</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {topConflicts.map(c => (
              <div key={c.symbol} style={{ padding: 14, background: 'rgba(239,68,68,0.05)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8 }}>
                  <Link href={`/stock/${c.symbol}`} style={{ color: '#D4AF37', fontFamily: 'monospace', fontWeight: 900, fontSize: 14, textDecoration: 'none' }}>
                    {c.symbol}
                  </Link>
                  <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{c.name}</span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', gap: 12, alignItems: 'center' }}>
                  <div style={{ textAlign: 'left' }}>
                    <div style={{ fontSize: 11, color: '#22C55E', fontWeight: 700 }}>{c.bullRishi}</div>
                    <div style={{ fontSize: 18, fontFamily: 'monospace', fontWeight: 900, color: '#22C55E' }}>{c.bullScore}</div>
                  </div>
                  <div style={{ fontSize: 20, color: '#EF4444', fontWeight: 900 }}>⚔</div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: 11, color: '#EF4444', fontWeight: 700 }}>{c.bearRishi}</div>
                    <div style={{ fontSize: 18, fontFamily: 'monospace', fontWeight: 900, color: '#EF4444' }}>{c.bearScore}</div>
                  </div>
                </div>
                <div style={{ marginTop: 8, fontSize: 10, color: '#F97316', textAlign: 'center' }}>
                  Spread: {c.spread} points — deep philosophical divide
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Macro Regime Fit */}
      <div style={card}>
        <div style={sectionLabel}>{t("intel.macroRegimeFit")}</div>
        <div style={{ padding: 16, background: 'rgba(56,189,248,0.05)', border: '1px solid rgba(56,189,248,0.2)', borderRadius: 8 }}>
          <div style={{ fontSize: 16, fontWeight: 700, color: macroRegimeFit.color, marginBottom: 12 }}>
            {macroRegimeFit.label}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 16 }}>
            <div>
              <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 6 }}>{t("intel.cyclicalExposure")}</div>
              <div style={{ fontSize: 24, fontFamily: 'monospace', fontWeight: 900, color: '#F97316' }}>
                {macroRegimeFit.cyclical}%
              </div>
              <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 4 }}>
                Energy, Banking, Infra, Metals, Auto, Realty
              </div>
            </div>
            <div>
              <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 6 }}>{t("intel.defensiveExposure")}</div>
              <div style={{ fontSize: 24, fontFamily: 'monospace', fontWeight: 900, color: '#22C55E' }}>
                {macroRegimeFit.defensive}%
              </div>
              <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 4 }}>
                Pharma, FMCG, Healthcare, Staples, Utilities
              </div>
            </div>
            <div>
              <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 6 }}>Growth Exposure</div>
              <div style={{ fontSize: 24, fontFamily: 'monospace', fontWeight: 900, color: '#38BDF8' }}>
                {macroRegimeFit.growth}%
              </div>
              <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 4 }}>
                IT (export-led growth)
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Rishi Affinity */}
      {rishiAffinity && (
        <div style={{ ...card, background: 'linear-gradient(135deg, rgba(212,175,55,0.1), rgba(15,23,42,0.6))' }}>
          <div style={sectionLabel}>◌ Your Portfolio&apos;s Rishi Affinity</div>
          <div style={{ padding: 16 }}>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 6 }}>THIS PORTFOLIO MATCHES:</div>
            <div style={{ fontSize: 22, fontWeight: 900, color: '#D4AF37', marginBottom: 10 }}>
              {rishiAffinity.rishi}
            </div>
            <div style={{ fontSize: 14, color: '#CBD5E1', lineHeight: 1.7, marginBottom: 12 }}>
              Philosophy: <span style={{ color: '#E2E8F0', fontWeight: 600 }}>{rishiAffinity.philosophy}</span>
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              Alignment Score: <span style={{ fontFamily: 'monospace', fontWeight: 900, color: scoreColor(rishiAffinity.score) }}>{rishiAffinity.score}/100</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
