'use client';

import { useState } from 'react';
import { useLanguage } from '../../lib/language';
import { useFundamentals } from '@/hooks/useFundamentals';
import { Stock } from '../../lib/types';
import { RishiScore } from '../../lib/types';
import type { TrimmedVerdict } from '../../lib/consensus/sanitize';
// N1 (round 3): the graph arrives precomputed from the server (free-set
// graph via RSC props; tier-aware graph via /api/rishis/[symbol] for paid
// tiers). The engine builder is server-only.
import type { EliteKnowledgeGraph, DebateEntry, TechnicalEdgeEntry } from '../../lib/consensus/eliteGraph';
import { GLOBAL_RISHI_PLAYS, RishiPlay } from '../../data/rishi-portfolios/global-plays';

interface Props {
  stock: Stock;
  verdicts: RishiScore[];
  topBull?: TrimmedVerdict;
  topBear?: TrimmedVerdict;
  /** N1: server-computed knowledge graph. */
  graph?: EliteKnowledgeGraph | null;
}

/* -- Debate Card ----------------------------------------------- */
function DebateCard({
  side, rishi, argument, score, color,
}: {
  side: 'bull' | 'bear';
  rishi: string;
  argument: string;
  score: number;
  color: string;
}) {
  const icon = side === 'bull' ? '🐂' : '🐻';
  const label = side === 'bull' ? 'BULL CASE' : 'BEAR CASE';

  return (
    <div style={{
      background: side === 'bull'
        ? 'linear-gradient(135deg, rgba(34,197,94,0.06), rgba(17,24,39,0.8))'
        : 'linear-gradient(135deg, rgba(239,68,68,0.06), rgba(17,24,39,0.8))',
      border: `1px solid ${color}33`,
      borderRadius: 14,
      padding: '18px 20px',
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 20 }}>{icon}</span>
          <div>
            <div style={{ fontSize: 10, fontWeight: 700, color, letterSpacing: '0.1em' }}>{label}</div>
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', marginTop: 2 }}>{rishi}</div>
          </div>
        </div>
        <div style={{
          fontSize: 22, fontWeight: 900, color,
          fontFamily: 'JetBrains Mono, monospace',
        }}>{score}</div>
      </div>
      <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.7, fontStyle: 'italic' }}>
        &quot;{argument}&quot;
      </div>
    </div>
  );
}

/* -- Play Card ------------------------------------------------- */
function PlayCard({ play, relevanceNote }: {
  play: RishiPlay;
  relevanceNote: string;
}) {
  const up = (play.return?.includes?.('+') ?? false);
  return (
    <div style={{
      background: 'rgba(17,24,39,0.7)',
      border: '1px solid rgba(51,65,85,0.5)',
      borderRadius: 12,
      padding: '14px 16px',
      transition: 'border-color 0.2s',
    }}
      onMouseEnter={e => (e.currentTarget as HTMLDivElement).style.borderColor = 'rgba(212,175,55,0.4)'}
      onMouseLeave={e => (e.currentTarget as HTMLDivElement).style.borderColor = 'rgba(51,65,85,0.5)'}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
        <div>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>
            {play.rishi} → {play.stock}
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
            {play.yearBought} • {play.market}
          </div>
        </div>
        {play.return && (
          <div style={{
            fontSize: 15, fontWeight: 800,
            color: up ? 'var(--accent)' : 'var(--neg-fg)',
            fontFamily: 'JetBrains Mono, monospace',
          }}>
            {play.return}
          </div>
        )}
      </div>
      <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.6, marginBottom: 8 }}>
        {play.thesis}
      </div>
      <div style={{
        fontSize: 11, color: 'var(--accent)',
        padding: '6px 10px',
        background: 'rgba(212,175,55,0.06)',
        borderRadius: 6,
        borderLeft: '2px solid rgba(212,175,55,0.4)',
      }}>
        {relevanceNote}
      </div>
    </div>
  );
}

/* -- Technical Bar --------------------------------------------- */
function TechnicalBar({ comp, stockName }: { comp: TechnicalEdgeEntry; stockName: string }) {
  const stockVal = Number(comp.stockValue ?? 0);
  const sectorVal = Number(comp.sectorAvg ?? 0);
  const maxVal = Math.max(stockVal, sectorVal, 0.001);

  const delta = comp.higherIsBetter
    ? ((stockVal - sectorVal) / sectorVal) * 100
    : ((sectorVal - stockVal) / sectorVal) * 100;

  const outperforming = delta > 0;
  const percentile = comp.percentile ?? 65;

  let signal = "BALANCED";
  let color = "var(--accent)";

  const strength = Math.abs(delta) * (percentile / 100);

  if (outperforming && strength > 25) {
    signal = "STRONGLY FAVORABLE";
    color = "var(--accent)";
  } else if (outperforming && strength > 12) {
    signal = "FAVORABLE";
    color = "var(--accent)";
  } else if (!outperforming && strength > 20) {
    signal = "UNFAVORABLE";
    color = "var(--neg-fg)";
  }

  const impliedUpside = Math.round(Math.abs(delta) * 0.6);

  return (
    <div style={{
      background: "rgba(17,24,39,0.85)",
      border: "1px solid " + (outperforming ? "rgba(34,197,94,0.4)" : "rgba(239,68,68,0.4)"),
      borderRadius: 14,
      padding: 18,
      marginBottom: 16
    }}>
      
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 16 }}>
        <div>
          <div style={{ fontSize: 14, fontWeight: 700, color: "#F1F5F9" }}>
            {comp.metric}
          </div>
          <div style={{ fontSize: 11, color: "var(--text-secondary)", marginTop: 2 }}>
            {comp.description}
          </div>
        </div>
        <div style={{ textAlign: "right" }}>
          <div style={{
            padding: "6px 14px",
            background: color === "var(--accent)" ? "rgba(34,197,94,0.15)" : "rgba(239,68,68,0.15)",
            color: color,
            borderRadius: 6,
            fontSize: 11,
            fontWeight: 800,
            border: "1px solid " + color
          }}>
            {signal}
          </div>
          <div style={{ marginTop: 6, fontSize: 10, color: "var(--accent)" }}>
            {percentile}th percentile
          </div>
        </div>
      </div>

      {/* Metrics */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12, marginBottom: 16 }}>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 10, color: "var(--text-muted)" }}>STOCK</div>
          <div style={{ fontSize: 15, fontWeight: 700, color: outperforming ? "var(--accent)" : "var(--neg-fg)" }}>
            {stockVal.toFixed(2)}{comp.unit}
          </div>
        </div>

        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 10, color: "var(--text-muted)" }}>SECTOR</div>
          <div style={{ fontSize: 15, fontWeight: 700, color: "var(--text-secondary)" }}>
            {sectorVal.toFixed(2)}{comp.unit}
          </div>
        </div>

        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 10, color: "var(--text-muted)" }}>IMPLIED UPSIDE</div>
          <div style={{ fontSize: 15, fontWeight: 700, color: "var(--accent)" }}>
            +{impliedUpside}%
          </div>
        </div>
      </div>

      {/* Visual Bar */}
      <div style={{
        height: 10,
        background: "rgba(51,65,85,0.6)",
        borderRadius: 6,
        overflow: "hidden"
      }}>
        <div style={{
          height: "100%",
          width: Math.min(100, (stockVal / maxVal) * 100) + "%",
          background: outperforming ? "var(--accent)" : "var(--neg-fg)"
        }} />
      </div>

      {/* Insight */}
      <div style={{
        marginTop: 14,
        padding: 12,
        borderRadius: 8,
        fontSize: 11,
        lineHeight: 1.5,
        background: outperforming ? "rgba(34,197,94,0.1)" : "rgba(239,68,68,0.1)",
        border: "1px solid " + (outperforming ? "var(--accent)" : "var(--neg-fg)"),
        color: "var(--text-primary)"
      }}>
        {outperforming
          ? stockName + " demonstrates strong technical edge in " + comp.metric + "."
          : stockName + " is underperforming sector in " + comp.metric + ". Monitor closely."}
      </div>

    </div>
  );
}

// Smart matching algorithm for historical plays
function getRelevantPlays(stock: Stock): RishiPlay[] {
  const SECTOR_KEYWORDS: Record<string, string[]> = {
    IT: ['technology', 'software', 'tech', 'digital', 'cloud', 'apple', 'ibm'],
    Banking: ['bank', 'finance', 'financial', 'credit', 'amex', 'america'],
    Pharma: ['pharma', 'health', 'drug', 'medical', 'bio'],
    Auto: ['auto', 'motor', 'car', 'vehicle'],
    Energy: ['oil', 'gas', 'energy', 'power', 'coal'],
    FMCG: ['consumer', 'fmcg', 'coca', 'colgate', 'unilever', 'candies'],
    Retail: ['retail', 'ecommerce', 'store', 'supermart'],
    Cement: ['cement', 'construction', 'building'],
    Metals: ['steel', 'metal', 'alumin'],
  };

  const stockSectorLower = stock.sector.toLowerCase();
  const keywords = SECTOR_KEYWORDS[stock.sector] || [stockSectorLower];

  // Score each play by relevance
  const scored = GLOBAL_RISHI_PLAYS.map(play => {
    let score = 0;
    const playStockLower = play.stock.toLowerCase();
    const playThesisLower = play.thesis.toLowerCase();

    // Exact sector keyword match in stock name or thesis
    keywords.forEach(kw => {
      if (playStockLower.includes(kw)) score += 10;
      if (playThesisLower.includes(kw)) score += 5;
    });

    // Market preference (India plays get bonus for Indian stocks)
    if (play.market === 'India' && stock.exchange === 'NSE') score += 3;

    // Category match (quality stocks → quality plays)
    if (stock.roe !== null && stock.roe >= 20 && play.category === 'quality') score += 4;
    if (stock.pe !== null && stock.pe < 15 && play.category === 'value') score += 4;
    if (stock.revcagr >= 20 && play.category === 'growth') score += 4;

    // Famous plays get slight bonus
    if (['Warren Buffett', 'Rakesh Jhunjhunwala'].includes(play.rishi)) score += 2;

    return { play, score };
  });

  // Sort by score descending, take top 8
  const sorted = scored.sort((a, b) => b.score - a.score);

  // If top match has score >= 5, show top 8 with score >= 3
  // Otherwise show any top 8 plays (fallback to famous plays)
  const topScore = sorted[0]?.score ?? 0;
  const relevant = topScore >= 5
    ? sorted.filter(s => s.score >= 3).slice(0, 8)
    : sorted.slice(0, 8);

  return relevant.map(r => r.play);
}

function getRelevanceNote(play: RishiPlay, stock: Stock): string {
  const playLower = play.stock.toLowerCase();
  const sectorLower = stock.sector.toLowerCase();

  if (playLower.includes(sectorLower) || play.thesis.toLowerCase().includes(sectorLower)) {
    return `${stock.sector} sector parallel - study ${play.rishi}'s approach`;
  }

  if (play.market === 'India' && stock.exchange === 'NSE') {
    return `Indian market success story by ${play.rishi}`;
  }

  if (play.category === 'quality' && stock.roe !== null && stock.roe >= 20) {
    return `Quality business playbook - similar ROE profile to ${stock.symbol}`;
  }

  if (play.category === 'value' && stock.pe !== null && stock.pe < 15) {
    return `Value investing case study - similar valuation approach`;
  }

  if (play.category === 'growth' && stock.revcagr >= 20) {
    return `High-growth opportunity - similar to ${stock.symbol}'s trajectory`;
  }

  return `Legendary ${play.rishi} play - timeless investment wisdom`;
}

/* -- Main KnowledgeGraphView ------------------------------------ */
export function KnowledgeGraphView({ stock, topBull, topBear, graph }: Props) {
  const { fundamentals } = useFundamentals(stock.symbol);
  const liveStock: Stock = { ...stock, pe: fundamentals?.pe ?? stock.pe, roe: fundamentals?.roe ?? stock.roe };
  const { t } = useLanguage();
  const [activeView, setActiveView] = useState<'debate' | 'historical' | 'technical' | 'timeline'>('debate');
  // N1: server-computed graph (free set by default; paid tiers upgrade it
  // through /api/rishis/[symbol]).
  const graphData: EliteKnowledgeGraph | null = graph ?? null;

  if (!graphData) {
    return (
      <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
        {t("kg.unavailable")}
      </div>
    );
  }

  const relevantPlays = getRelevantPlays(liveStock);

  const VIEWS = [
    { id: 'debate',     label: 'Bulls vs Bears' },
    { id: 'historical', label: 'Historical Plays' },
    { id: 'technical',  label: 'Technical Edge' },
  ] as const;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>

      {/* Tab Bar */}
      <div style={{
        display: 'flex', gap: 6,
        padding: '12px 16px',
        borderBottom: '1px solid rgba(51,65,85,0.5)',
        flexShrink: 0,
      }}>
        {VIEWS.map(v => (
          <button
            key={v.id}
            onClick={() => setActiveView(v.id)}
            style={{
              padding: '7px 16px', borderRadius: 8,
              fontSize: 12, fontWeight: 600,
              border: 'none', cursor: 'pointer',
              transition: 'all 0.15s ease',
              background: activeView === v.id
                ? 'linear-gradient(135deg, rgba(212,175,55,0.15), rgba(139,92,246,0.1))'
                : 'transparent',
              color: activeView === v.id ? 'var(--accent)' : 'var(--text-muted)',
              borderBottom: activeView === v.id ? '2px solid #D4AF37' : '2px solid transparent',
            }}
          >
            {v.label}
          </button>
        ))}
      </div>

      {/* Content */}
      <div style={{
        flex: 1, overflowY: 'auto',
        padding: '20px 16px',
        display: 'flex', flexDirection: 'column', gap: 14,
      }}>

        {/* DEBATE TAB */}
        {activeView === 'debate' && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
              <DebateCard
                side="bull"
                rishi={topBull?.full ?? 'Buffett'}
                argument={'Strong fundamentals support long-term value.'}
                score={topBull?.score ?? 80}
                color="var(--accent)"
              />
              <DebateCard
                side="bear"
                rishi={topBear?.full ?? 'Chanos'}
                argument={'Elevated valuation creates downside risk.'}
                score={topBear?.score ?? 35}
                color="var(--neg-fg)"
              />
            </div>

            {graphData.debate && (graphData.debate.bulls.length + graphData.debate.bears.length + graphData.debate.neutrals.length) > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>

                {/* BULLS */}
                {graphData.debate.bulls.length > 0 && (
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: "var(--accent)", letterSpacing: "0.1em", marginBottom: 12 }}>
                      🐂 BULL ARGUMENTS ({graphData.debate.bulls.length})
                    </div>
                    {graphData.debate.bulls.map((debate: DebateEntry, i: number) => (
                      <div key={`bull-${i}`} style={{ background: "rgba(34,197,94,0.05)", border: "1px solid rgba(34,197,94,0.3)", borderRadius: 10, padding: "12px 14px", marginBottom: 10 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                          <span style={{ fontSize: 13, fontWeight: 700, color: "var(--text-primary)" }}>{debate.rishi}</span>
                          <span style={{ fontSize: 14, color: "var(--accent)", fontWeight: 700, fontFamily: "monospace" }}>{debate.score}</span>
                        </div>
                        <div style={{ fontSize: 12, color: "var(--text-secondary)", lineHeight: 1.65, marginBottom: 8 }}>{debate.reasoning}</div>
                        <div style={{ fontSize: 11, color: "var(--text-muted)", fontStyle: "italic", borderLeft: "2px solid #22C55E", paddingLeft: 10 }}>{debate.philosophy}</div>
                      </div>
                    ))}
                  </div>
                )}

                {/* BEARS */}
                {graphData.debate.bears.length > 0 && (
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: "var(--neg-fg)", letterSpacing: "0.1em", marginBottom: 12 }}>
                      🐻 BEAR ARGUMENTS ({graphData.debate.bears.length})
                    </div>
                    {graphData.debate.bears.map((debate: DebateEntry, i: number) => (
                      <div key={`bear-${i}`} style={{ background: "rgba(239,68,68,0.05)", border: "1px solid rgba(239,68,68,0.3)", borderRadius: 10, padding: "12px 14px", marginBottom: 10 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                          <span style={{ fontSize: 13, fontWeight: 700, color: "var(--text-primary)" }}>{debate.rishi}</span>
                          <span style={{ fontSize: 14, color: "var(--neg-fg)", fontWeight: 700, fontFamily: "monospace" }}>{debate.score}</span>
                        </div>
                        <div style={{ fontSize: 12, color: "var(--text-secondary)", lineHeight: 1.65, marginBottom: 8 }}>{debate.reasoning}</div>
                        <div style={{ fontSize: 11, color: "var(--text-muted)", fontStyle: "italic", borderLeft: "2px solid #EF4444", paddingLeft: 10 }}>{debate.philosophy}</div>
                      </div>
                    ))}
                  </div>
                )}

                {/* NEUTRALS */}
                {graphData.debate.neutrals.length > 0 && (
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: "var(--accent)", letterSpacing: "0.1em", marginBottom: 12 }}>
                      ⚖️ NEUTRAL POSITIONS ({graphData.debate.neutrals.length})
                    </div>
                    {graphData.debate.neutrals.map((debate: DebateEntry, i: number) => (
                      <div key={`neutral-${i}`} style={{ background: "rgba(212,175,55,0.05)", border: "1px solid rgba(212,175,55,0.3)", borderRadius: 10, padding: "12px 14px", marginBottom: 10 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                          <span style={{ fontSize: 13, fontWeight: 700, color: "var(--text-primary)" }}>{debate.rishi}</span>
                          <span style={{ fontSize: 14, color: "var(--accent)", fontWeight: 700, fontFamily: "monospace" }}>{debate.score}</span>
                        </div>
                        <div style={{ fontSize: 12, color: "var(--text-secondary)", lineHeight: 1.65, marginBottom: 8 }}>{debate.reasoning}</div>
                        <div style={{ fontSize: 11, color: "var(--text-muted)", fontStyle: "italic", borderLeft: "2px solid #D4AF37", paddingLeft: 10 }}>{debate.philosophy}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {/* HISTORICAL TAB */}
        {activeView === 'historical' && (
          <div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 16, lineHeight: 1.6 }}>
              Historical plays by legendary investors relevant to{' '}
              <strong style={{ color: 'var(--text-primary)' }}>{stock.name}</strong>.
              Study these to understand how the Rishis think.
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {relevantPlays.map((play, i) => (
                <PlayCard
                  key={i}
                  play={play}
                  relevanceNote={getRelevanceNote(play, liveStock)}
                />
              ))}
            </div>
          </div>
        )}

        {/* TECHNICAL TAB */}
        {activeView === 'technical' && (
          <div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 16, lineHeight: 1.6 }}>
              {stock.name} vs sector average on key Rishi metrics.
            </div>
            {graphData.technicalEdge && graphData.technicalEdge.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {graphData.technicalEdge.map((comp: TechnicalEdgeEntry, i: number) => (
                  <TechnicalBar key={i} comp={comp} stockName={stock.name} />
                ))}
              </div>
            ) : (
              <div style={{ color: 'var(--text-muted)', textAlign: 'center', padding: 40 }}>
                Technical comparison data unavailable for this stock.
              </div>
            )}
          </div>
        )}


      </div>
    </div>
  );
}
