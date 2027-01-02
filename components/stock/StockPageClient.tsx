'use client';

import { useState, useEffect, type ReactNode } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { Stock, RishiScore } from '../../lib/types';
import type { StockDetail } from '../../data/stockDetails';
import type { SanitizedConsensus } from '../../lib/consensus/sanitize';
import type { ResolvedStockMetrics } from '@/lib/scoring';
import type { EliteKnowledgeGraph } from '../../lib/consensus/eliteGraph';
import { ConsensusHero }          from './ConsensusHero';
import { LivePriceWidget }        from './LivePriceWidget';
import { verdictsAllowed } from '@/lib/dataQuality';
// stocks-unified-v2 (founder order 2027-01-02): the research sections are the
// dossier's panels 2–8. SuVisitGate mounts each client-only chart island the
// first time its tab is opened (§5.4); the sections' server-rendered bodies
// stay in the first byte.
import { SuVisitGate } from '@/components/stocksUnified/SuDossierShell';
import { SuIslandLazy } from '@/components/stocksUnified/SuDossierLazy';
// A1: content rides the first byte — static imports (see the contract
// note above the dynamic surfaces).
import RishiScoreDual            from '../score/RishiScoreDual';
import { MetricsPanel }           from './MetricsPanel';
import { PeerComparison }         from './PeerComparison';
// Below the fold (end of the Rishi Wisdom section): loads on demand so the page's first-load bundle carries none of it.
const WisdomSidebar = dynamic(() => import('./WisdomSidebar').then((m) => m.WisdomSidebar), { ssr: false });
import { stockDetailSection } from './detail/stockDetailSections';
// v8.8 §08: the page-level evidence drawer loads on demand (bundle ratchet); its
// document-level [data-evidence] listener ships with it.
const ResearchEvidence = dynamic(() => import('./detail/ResearchEvidence').then((m) => m.ResearchEvidence), { ssr: false });
import { SectionHead } from './detail/SectionHead';
import SeedDataBanner             from '../shared/SeedDataBanner';
import LicencePendingNote         from '../shared/LicencePendingNote'; // FD-26: the licence-pending label on the withheld QVPS
import { priceScoresPublic }      from '@/lib/licensing';
import { useLanguage } from '../../lib/language';
import { useActivationEvents } from '@/hooks/useActivationEvents'; // DEMO-5: the stock_viewed activation event (consent-gated)
// A1: server-resolved historical parallel for the wisdom rail (the
// dataset/detector live in lib/wisdom/historicalParallels, server-side).
import type { HistoricalParallel } from '../../lib/wisdom/historicalParallels';
import type { ServedQuote } from '../../lib/quotePath'; // X3: type-only — erased at compile time, no runtime reachability into the server-only price path
import type { InitialPriceEntry } from '../../lib/dashboardSnapshot'; // Y2: type-only — same erasure rule

// A1 (Round 14) contract, after measuring Next 16 behavior:
//   - CONTENT components are STATIC imports. Measured on this build:
//     next/dynamic WITHOUT ssr:false still renders only its `loading`
//     fallback into a STATIC prerender (the 430/600/280px skeletons were
//     baked into the HTML while the content stayed out) — so a lazy
//     boundary can never put content in the first byte. The content
//     therefore pays its bundle bytes and rides the first byte again
//     (MetricsPanel, PeerComparison, RishiScoreDual, WisdomSidebar).
//   - ssr:false remains ONLY for genuinely client-only interactive
//     surfaces (charts that fetch their own data, the graph modal) and
//     tab-gated bodies that cannot appear in the first paint anyway.
//   - fail-honest placeholders keep the layout calm while a chunk
//     streams in on the client.
const chartTabFallback = () => (
  <div style={{ minHeight: 320, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: 12, fontFamily: 'monospace' }}>
    LOADING CHART…
  </div>
);
const QuarterlyChart      = dynamic(() => import('./QuarterlyChart').then(m => m.QuarterlyChart), { ssr: false, loading: chartTabFallback });
const ShareholdingChart   = dynamic(() => import('./ShareholdingChart').then(m => m.ShareholdingChart), { ssr: false, loading: chartTabFallback });
const BullBearBar         = dynamic(() => import('./BullBearBar').then(m => m.BullBearBar), { ssr: false });
const PhilosophyRadar     = dynamic(() => import('./PhilosophyRadar').then(m => m.PhilosophyRadar), { ssr: false });
// A1: RishiGrid and BullBearBar are wisdom-TAB bodies (client tab state
// starts on 'overview', so they can never appear in the first paint) —
// they stay lazy with ssr:false. The server-rendered "Top Rishi Scores"
// card below IS the RishiGrid summary in the first byte (top five
// verdicts with names and scores).
const RishiGrid           = dynamic(() => import('./RishiGrid').then(m => m.RishiGrid), { ssr: false });
// A1: the knowledge-graph modal is a genuinely client-only interactive
// surface (opens on click) — it stays lazy and client-only.
const KnowledgeGraphView  = dynamic(() => import('./KnowledgeGraphView').then(m => m.KnowledgeGraphView), { ssr: false });

interface Props {
  stock: Stock;
  /** Server-sanitized consensus — carries the FULL verdict set (free
   *  access: every visitor receives it whole in the RSC payload). */
  consensus: SanitizedConsensus;
  /** The page's detail record (data/stockDetails — peers, about, key
   *  events). ENG-6: typed — was `any`. */
  detail: StockDetail;
  /** N1: server-computed seed-baseline resolution (live overlay happens in
   *  MetricsPanel via overlaySourced — the engine itself never ships). */
  resolved: ResolvedStockMetrics | null;
  /** N1: both QVPS modes precomputed on the server. */
  qvpsDual: { long: import('../../lib/scoring/scorers/types').RishiScoreResult; short: import('../../lib/scoring/scorers/types').RishiScoreResult } | null;
  /** N1: knowledge graph for the full verdict set. */
  eliteGraph: EliteKnowledgeGraph;
  /** X3 (Round 11): the SSR price — a read-only peek at the shared quote
   *  cache taken on the server for THIS symbol. Null when nothing is
   *  cached (the tile then renders the honest "price unavailable" state
   *  and the client hook fills it on mount). */
  initialQuote: ServedQuote | null;
  /** Y2 (Round 12): the regen-time cache peek for the PEER table — the
   *  mapped entries (dashboardSnapshot.toPriceData) for every peer the
   *  shared quote cache held, keyed by symbol. Empty when nothing is
   *  cached: the peer prices render the honest "—" and the client hook
   *  fills them on mount. */
  initialPeerPrices: Record<string, InitialPriceEntry>;
  /** v8.8 §08: the server-rendered Evidence & Filings section (section 6), placed in spec order. */
  evidenceSection: ReactNode;
  /** v8.8 §05 D: the server-rendered Research Chat section (section 7). */
  chatSection: ReactNode;
  /** P0 (Round 52): the page's regeneration clock (epoch ms). The price
   *  widget's first paint computes the observation label from THIS value
   * (deterministic SSR + hydration, Rule 18); a post-hydration effect
   * recomputes with the viewer's clock so the label is true at display
   * time (founder order 12 Oct 2026). */
  renderedAtMs: number;
  /** A1 (Round 14): the server-resolved historical parallel for the
   *  wisdom rail (null = honest "no parallels detected"). The dataset
   *  and detector live server-side — the client bundle carries neither. */
  parallel: HistoricalParallel | null;
  /** P0-3 (live audit 2026-12-28): the server page also renders the
   *  permanent-ledger verdict card below when this page's own verdicts
   *  are suppressed. The header must not contradict that card on the
   *  same page ("No verdict — seed data" beside "VERDICT IN THE
   *  RECORD: 70") — it names the record instead. */
  hasLedgerVerdict?: boolean;
  /** stocks-unified-v2: the canonical instrument_id this dossier is scoped to. */
  instrumentId: string;
  /** stocks-unified-v2: the 52-week range track (an on-demand island fed by the dossier bundle). */
  rangeBox: ReactNode;
  /** stocks-unified-v9 §4: the hero's canonical identity (ISIN + instrument_id), server-rendered. */
  heroMeta?: ReactNode;
}

export function StockPageClient({ stock, consensus, detail, resolved, qvpsDual, eliteGraph, initialQuote, initialPeerPrices, evidenceSection, chatSection, renderedAtMs, parallel, hasLedgerVerdict = false, instrumentId, rangeBox, heroMeta }: Props) {
  const [showGraph, setShowGraph] = useState(false);
  const { t } = useLanguage();
  const { track } = useActivationEvents(); // DEMO-5: the stock_viewed activation event (consent-gated, fail-closed)

  // DEMO-5: one stock_viewed event per mounted symbol — the effect keys on
  // the symbol, so a client-side navigation to another record re-fires
  // exactly once for the new symbol. Consent-gated in the hook (fail-closed).
  useEffect(() => {
    track("stock_viewed", { symbol: stock.symbol });
  }, [track, stock.symbol]);

  // Commit M3 (free access): the server embeds the FULL verdict set and the
  // full-set knowledge graph for every visitor — there is no client-side
  // upgrade path and no tier left to key one on. What is rendered here is
  // exactly what the server sent.
  const verdicts: RishiScore[] = consensus.verdicts;
  const graph: EliteKnowledgeGraph | null = eliteGraph;
  // Round-46 P0-1 (founder audit 2026-10-11: "Seed rows show no verdict"):
  // each verdict surface on this page — consensus hero, QVPS tile, top
  // scores, wisdom tab, knowledge graph, sidebar scores — renders ONLY
  // when the record's dataQuality allows verdicts (live | delayed). On
  // seed data the page shows the honest no-verdict record instead; the
  // price/metrics/peers surfaces keep rendering (they carry their own
  // provenance labels).
  const allowed = verdictsAllowed(consensus.dataQuality);


  const scoreColor = (s: number) =>
    s >= 75 ? 'var(--accent)' : s >= 55 ? 'var(--accent)' : s >= 35 ? 'var(--warn-fg)' : 'var(--neg-fg)';

  const scoreBg = (s: number) =>
    s >= 75 ? 'rgba(0,186,124,0.1)' : s >= 55 ? 'rgba(255,215,0,0.1)' : s >= 35 ? 'rgba(245,158,11,0.1)' : 'rgba(244,33,46,0.1)';

  return (
    <div className="rishi-page" data-rendered-at={new Date(renderedAtMs).toISOString()}>
      {/* N3 (round 3): every number on this page (consensus, QVPS, metrics,
          verdicts, graph) is seed-derived while SEED_STATUS === 'placeholder'. */}
      <div className="content-wrapper" style={{ paddingTop: 16 }}>
        <SeedDataBanner suffix="consensus, QVPS, metrics and verdicts on this page are illustrative placeholders" />
      </div>

      {/* Knowledge Graph Floating Button — verdict content (P0-1: suppressed
          on seed data; the graph is built from per-Rishi verdicts). */}
      {allowed && (
      <button
        onClick={() => setShowGraph(true)}
        style={{
          position: 'fixed',
          bottom: 32,
          right: 32,
          width: 64,
          height: 64,
          borderRadius: '50%',
          background: 'linear-gradient(135deg, var(--accent), #FFA500)',
          border: 'none',
          boxShadow: '0 8px 24px rgba(255,215,0,0.4)',
          cursor: 'pointer',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 100,
          transition: 'all 0.3s ease',
        }}
        onMouseEnter={e => {
          (e.currentTarget as HTMLElement).style.transform = 'scale(1.1)';
          (e.currentTarget as HTMLElement).style.boxShadow = '0 12px 32px rgba(255,215,0,0.6)';
        }}
        onMouseLeave={e => {
          (e.currentTarget as HTMLElement).style.transform = 'scale(1)';
          (e.currentTarget as HTMLElement).style.boxShadow = '0 8px 24px rgba(255,215,0,0.4)';
        }}
      >
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#000" strokeWidth="2">
          <circle cx="12" cy="12" r="3" />
          <circle cx="6" cy="6" r="2" />
          <circle cx="18" cy="6" r="2" />
          <circle cx="6" cy="18" r="2" />
          <circle cx="18" cy="18" r="2" />
          <line x1="9" y1="7" x2="9.5" y2="10" />
          <line x1="15" y1="7" x2="14.5" y2="10" />
          <line x1="9" y1="17" x2="9.5" y2="14" />
          <line x1="15" y1="17" x2="14.5" y2="14" />
        </svg>
        <span style={{ fontSize: 8, fontWeight: 700, color: '#000', marginTop: 2, letterSpacing: 0.5 }}>
          {t('stock.graph')}
        </span>
      </button>
      )}

      {/* Knowledge Graph Modal */}
      {showGraph && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(0,0,0,0.9)',
          zIndex: 1000,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 24,
        }}>
          <div style={{
            width: '100%',
            maxWidth: 1400,
            maxHeight: '90vh',
            background: 'var(--bg-surface)',
            borderRadius: 16,
            overflow: 'hidden',
            boxShadow: '0 24px 64px rgba(0,0,0,0.8)',
          }}>
            {/* Modal Header */}
            <div style={{
              padding: '20px 28px',
              borderBottom: '1px solid rgba(30,41,59,0.8)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              background: 'var(--bg-secondary)',
            }}>
              <div>
                <h2 className="philosophy-heading" style={{ fontSize: 20, color: 'var(--accent)', marginBottom: 4 }}>
                  {t('stock.knowledgeGraph')}
                </h2>
                <p style={{ fontSize: 11, color: 'var(--text-muted)', letterSpacing: 1 }}>
                  {stock.name}  —  {t('stock.graphSubtitle')}
                </p>
              </div>
              <button
                onClick={() => setShowGraph(false)}
                style={{
                  background: 'transparent',
                  border: '1px solid rgba(30,41,59,0.8)',
                  color: 'var(--text-primary)',
                  width: 36,
                  height: 36,
                  borderRadius: 8,
                  cursor: 'pointer',
                  fontSize: 20,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transition: 'all 0.2s',
                }}
                onMouseEnter={e => {
                  (e.currentTarget as HTMLElement).style.background = 'var(--neg-fg)';
                  (e.currentTarget as HTMLElement).style.borderColor = 'var(--neg-fg)';
                }}
                onMouseLeave={e => {
                  (e.currentTarget as HTMLElement).style.background = 'transparent';
                  (e.currentTarget as HTMLElement).style.borderColor = 'rgba(30,41,59,0.8)';
                }}
              >
                x
              </button>
            </div>

            {/* Modal Body */}
            <div style={{ padding: 28, overflowY: 'auto', maxHeight: 'calc(90vh - 80px)' }}>
              {/* D1 (Round 61): topBull/topBear are null on suppressed
                  verdicts — the modal is only reachable when `allowed`
                  (verdict-allowed data), so the summaries exist there;
                  null maps to the component's own "—"/placeholder path. */}
              <KnowledgeGraphView stock={stock} graph={graph ?? eliteGraph} verdicts={verdicts} topBull={consensus.topBull ?? undefined} topBear={consensus.topBear ?? undefined} />
            </div>
          </div>
        </div>
      )}

      {/* Page Header */}
      <div className="page-header">
        <div className="content-wrapper">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 24 }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 6 }}>
                <h1 className="philosophy-heading" style={{ fontSize: 28, color: 'var(--accent)', letterSpacing: 2 }}>
                  {stock.name}
                </h1>
                <span style={{
                  fontFamily: 'monospace', fontSize: 11,
                  padding: '3px 8px',
                  background: 'rgba(255,215,0,0.1)',
                  border: '1px solid rgba(255,215,0,0.3)',
                  borderRadius: 4,
                  color: 'var(--accent)',
                  letterSpacing: 1,
                }}>
                  {stock.symbol}
                </span>
              </div>
              <div style={{ display: 'flex', gap: 16, fontSize: 12, color: 'var(--text-muted)', letterSpacing: 1, fontFamily: 'monospace' }}>
                <span>{stock.sector}</span>
                <span style={{ color: 'rgba(30,41,59,0.8)' }}>|</span>
                <span>{stock.exchange}</span>
                {heroMeta}
                <span style={{ color: 'rgba(30,41,59,0.8)' }}>|</span>
                <span style={{ color: consensus.consensus === null ? 'var(--text-muted)' : scoreColor(consensus.consensus), fontWeight: 600 }}>
                  {allowed
                    ? <>Consensus: {consensus.consensus === null ? '\u2014' : consensus.consensus + '/100'}</>
                    : hasLedgerVerdict
                      ? 'No verdict on this page — seed data · ledger record below'
                      : 'No verdict — seed data'}
                </span>
              </div>
            </div>
            {/* Z5 CLS reservation: a fixed 380px right-aligned footprint so
                the widget's own text changes (the mount refetch rewriting the
                Y3 observation line) can never re-flow or re-wrap the header
                row — the pre-fix reflow measured +0.08 CLS on throttled CI. */}
            <div style={{ width: 380, flexShrink: 0, display: 'flex', justifyContent: 'flex-end' }}>
            <LivePriceWidget stock={stock} renderedAtMs={renderedAtMs} initialEntry={(() => {
              const resolved = initialPeerPrices[stock.symbol];
              if (resolved && typeof resolved.price === 'number' && resolved.price > 0) {
                return {
                  price: resolved.price,
                  change: resolved.change ?? undefined,
                  changePercent24h: resolved.changePercent24h ?? resolved.change ?? undefined,
                  changeAbs: resolved.changeAbs ?? undefined,
                  source: resolved.source ?? undefined,
                  status: resolved.status ?? undefined,
                  observedAt: resolved.lastUpdated,
                  lastUpdated: resolved.lastUpdated,
                };
              }
              return initialQuote ? {
                price: initialQuote.price,
                change: initialQuote.change ?? undefined,
                changePercent24h: initialQuote.change ?? undefined,
                changeAbs: initialQuote.changeAbs ?? undefined,
                source: initialQuote.source,
                status: initialQuote.status,
                observedAt: initialQuote.observedAt,
                lastUpdated: initialQuote.lastUpdated,
              } : null;
            })()} />
              {rangeBox}
            </div>
          </div>
        </div>
      </div>

      {/* stocks-unified-v2: the research sections that follow the chart
          workspace are the dossier's panels 2–8, shown one tab at a time
          (CSS on .su-dossier[data-su-active]); their bodies are unchanged. */}
      <div className="content-wrapper" style={{ padding: '8px 24px 28px' }}>
        <ResearchEvidence resolved={resolved} consensus={consensus} />
        <div className="sd-sections">
          <section id="sd-sec-fundamentals" className="sd-section su-panel" data-su-panel="fundamentals" aria-labelledby="sd-h-fundamentals">
            <SectionHead s={stockDetailSection('sd-sec-fundamentals')} evidence="fundamentals" />
            {!allowed && (
              <div className="bento-card" style={{ borderColor: 'var(--warn-border)' }}>
                Suppressed: No Consensus Score · No per-Rishi Verdicts · No Council · No QVPS (illustrative seed inputs only).
              </div>
            )}
            <div className="wisdom-reveal-delay-1">
              {allowed && qvpsDual ? <RishiScoreDual dual={qvpsDual} sector={stock.sector} dataQuality={consensus.dataQuality} /> : null}
              {/* FD-26 (founder default, 11 Oct 2026): the QVPS is a
                  price-based score — while the licence is pending it is
                  not produced, and the absent state CARRIES the label. */}
              {allowed && resolved && !priceScoresPublic() ? <LicencePendingNote /> : null}
            </div>
            {/* Default Overview is the first-byte surface: Key Metrics
                (P/B Ratio, bank "hidden for banks") must SSR here. */}
            <div className="wisdom-reveal-delay-1">
              {resolved ? <MetricsPanel resolved={resolved} /> : null}
              {/* stocks-unified-v2 §8: the explorable valuation sliders — an on-demand island fed by the dossier bundle;
                  it shows a disabled notice whenever the price or P/E is unobserved. */}
              <SuIslandLazy kind="valuation" instrumentId={instrumentId} />
              {/* v9 tab 2: the rule-based X-ray — served only from observed ratios, an explicit notice on seed data. */}
              <SuIslandLazy kind="xray" instrumentId={instrumentId} />
            </div>
          </section>

          <div className="sd-two-col">
            <section id="sd-sec-financials" className="sd-section su-panel" data-su-panel="financials" aria-labelledby="sd-h-financials">
              <SectionHead s={stockDetailSection('sd-sec-financials')} evidence="financials" />
              <SuVisitGate tab="financials"><QuarterlyChart symbol={stock.symbol} /></SuVisitGate>
            </section>
            <section id="sd-sec-shareholding" className="sd-section su-panel" data-su-panel="shareholding" aria-labelledby="sd-h-shareholding">
              <SectionHead s={stockDetailSection('sd-sec-shareholding')} evidence="shareholding" />
              <SuVisitGate tab="shareholding"><ShareholdingChart symbol={stock.symbol} /></SuVisitGate>
            </section>
          </div>

          <section id="sd-sec-peers" className="sd-section su-panel" data-su-panel="peers" aria-labelledby="sd-h-peers">
            <SectionHead s={stockDetailSection('sd-sec-peers')} evidence="peers" />
            {/* v9 tab 5: P/E-vs-ROE quadrant and peer median; suppressed under the singleton gate. */}
            <SuIslandLazy kind="peers" instrumentId={instrumentId} />
            <PeerComparison stock={stock} peers={detail.peers} initialPrices={initialPeerPrices} />
          </section>

          <section id="sd-sec-wisdom" className="sd-section su-panel" data-su-panel="wisdom" aria-labelledby="sd-h-wisdom">
            <SectionHead s={stockDetailSection('sd-sec-wisdom')} evidence="verdict" />
            <div className="wisdom-reveal">
              {allowed ? <ConsensusHero consensus={consensus} /> : null}
            </div>
            {/* v9 tab 6: the Rishi Wisdom Council — the same renderer as /stocks/wisdom/[symbol]. */}
            <SuVisitGate tab="wisdom"><SuIslandLazy kind="wisdom" instrumentId={instrumentId} symbol={stock.symbol} /></SuVisitGate>
            {allowed ? (
              <div className="wisdom-reveal-delay-1">
                <SuVisitGate tab="wisdom"><BullBearBar topBull={consensus.topBull ?? undefined} topBear={consensus.topBear ?? undefined} spread={consensus.tensionSpread} /></SuVisitGate>
              </div>
            ) : null}
                <div className="wisdom-reveal-delay-2 card-sacred" style={{ padding: 24, position: 'relative' }}>
                  {allowed ? (
                  <>
                  <div style={{
                    position: 'absolute', top: 0, left: 0, right: 0, height: 2,
                    background: 'linear-gradient(90deg, transparent, var(--accent), transparent)',
                    borderRadius: '12px 12px 0 0',
                  }} />

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                    <div>
                      <div className="philosophy-heading" style={{ fontSize: 13, color: 'var(--text-muted)', letterSpacing: 2 }}>
                        {t('stock.topRishiScores')}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 4, opacity: 1 }}>
                        {t('stock.topRishiSubtitle')}
                      </div>
                    </div>
                    <button
                      onClick={() => document.getElementById('sd-rishi-grid')?.scrollIntoView({ block: 'start' })}
                      style={{
                        background: 'rgba(255,215,0,0.08)',
                        border: '1px solid rgba(255,215,0,0.25)',
                        color: 'var(--accent)',
                        cursor: 'pointer',
                        fontSize: 11,
                        fontFamily: 'monospace',
                        letterSpacing: 1,
                        padding: '6px 14px',
                        borderRadius: 6,
                      }}
                    >
                      {t('stock.viewAllRishis')}
                    </button>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {verdicts.slice(0, 5).map((r, i) => (
                      <div key={r.name} style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 14,
                        padding: '14px 16px',
                        background: r.score === null ? 'rgba(100,116,139,0.08)' : scoreBg(r.score),
                        border: '1px solid ' + (r.score === null ? 'var(--text-muted)' : scoreColor(r.score)) + '22',
                        borderRadius: 10,
                        transition: 'all 0.2s ease',
                      }}>
                        <div style={{
                          fontSize: 11,
                          color: 'var(--text-muted)',
                          fontFamily: 'monospace',
                          width: 20,
                          flexShrink: 0,
                        }}>
                          #{i + 1}
                        </div>

                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>
                            {r.full}
                          </div>
                          <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>
                            {r.label}
                          </div>
                        </div>

                        <div style={{ width: 100, flexShrink: 0 }}>
                          <div style={{ height: 4, background: 'rgba(30,41,59,0.8)', borderRadius: 3, overflow: 'hidden' }}>
                            <div style={{
                              width: (r.score === null ? 0 : r.score) + '%',
                              height: '100%',
                              background: r.score === null ? 'var(--text-muted)' : scoreColor(r.score),
                              borderRadius: 3,
                              transition: 'width 0.8s ease',
                            }} />
                          </div>
                        </div>

                        <div style={{
                          fontSize: 22,
                          fontWeight: 700,
                          fontFamily: 'monospace',
                          color: r.score === null ? 'var(--text-muted)' : scoreColor(r.score),
                          width: 40,
                          textAlign: 'right',
                          flexShrink: 0,
                        }}>
                          {r.score === null ? '\u2014' : r.score}
                        </div>
                      </div>
                    ))}
                  </div>
                  </>
                  ) : null}
                </div>
            {allowed ? (
              <>
                <div className="wisdom-reveal-delay-1"><SuVisitGate tab="wisdom"><PhilosophyRadar scores={verdicts} /></SuVisitGate></div>
                <div className="wisdom-reveal-delay-2" id="sd-rishi-grid"><SuVisitGate tab="wisdom"><RishiGrid symbol={stock.symbol} verdicts={verdicts} totalRishis={consensus.scoresCount} /></SuVisitGate></div>
              </>
            ) : null}
            <div className="wisdom-reveal-delay-2"><SuVisitGate tab="wisdom"><WisdomSidebar stock={stock} scores={allowed ? verdicts : []} parallel={parallel} /></SuVisitGate></div>
          </section>

          {evidenceSection}

          {chatSection}
          {/* §3F mirror: the server refuses chat without verified history; this island hides the
              ask affordance and says why once the bundle has resolved. The section itself stays
              server-rendered in the first byte. */}
          <SuIslandLazy kind="chat" instrumentId={instrumentId} />
        </div>
      </div>

      {/* A5 (Round 14): the methodology page was unreachable from the
          product (FD-15) — every stock page carries a footer link so the
          scoring methods behind the numbers above are one click away. */}
      <div className="content-wrapper" style={{ paddingBottom: 40 }}>
        <div style={{
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          flexWrap: 'wrap', gap: 12, paddingTop: 16,
          borderTop: '1px solid rgba(30,41,59,0.8)',
        }}>
          <span style={{ fontSize: 11, color: 'var(--text-muted)', letterSpacing: 0.5 }}>
            {stock.name} · {stock.symbol} · {allowed ? `${t('stock.topRishiScores')}: ${consensus.scoresCount} Rishis` : 'no verdict produced (seed data)'}
          </span>
          <Link
            href="/methodology"
            style={{
              fontSize: 11, fontFamily: 'monospace', letterSpacing: 1,
              color: 'var(--accent)', textDecoration: 'none',
              border: '1px solid rgba(255,215,0,0.25)', borderRadius: 6,
              padding: '5px 12px', background: 'rgba(255,215,0,0.06)',
            }}
          >
            {t('nav.methodology')} →
          </Link>
        </div>
      </div>
    </div>
  );
}
