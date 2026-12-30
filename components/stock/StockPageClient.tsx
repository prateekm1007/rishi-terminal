'use client';

import { Suspense, useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { Stock, RishiScore } from '../../lib/types';
import type { StockDetail } from '../../data/stockDetails';
import type { SanitizedConsensus } from '../../lib/consensus/sanitize';
import type { ResolvedStockMetrics } from '@/lib/scoring';
import type { EliteKnowledgeGraph } from '../../lib/consensus/eliteGraph';
import { ConsensusHero }          from './ConsensusHero';
import { LivePriceWidget }        from './LivePriceWidget';
import { NoVerdictRecord }        from './NoVerdictRecord';
import { verdictsAllowed } from '@/lib/dataQuality';
// A1: content rides the first byte — static imports (see the contract
// note above the dynamic surfaces).
import RishiScoreDual            from '../score/RishiScoreDual';
import { MetricsPanel }           from './MetricsPanel';
import { PeerComparison }         from './PeerComparison';
import { AnchorNav, type WorkspaceQuote, type WorkspaceValuation, type WorkspaceVerdict } from './detail/StockWorkspace';

// v8.8 §05: the chart area and right rail load on demand (bundle ratchet E6-02 on
// /stock/[symbol]); the placeholder reserves its height so nothing shifts.
const StockChartArea = dynamic(
  () => import('./detail/StockWorkspace').then((m) => m.StockChartArea),
  { ssr: false, loading: () => <div className="sd-chart-area-loading" data-sd-chart-area-loading aria-hidden="true" /> },
);
import { requestAsk } from '@/components/v81/askStore';
import { WisdomSidebar }          from './WisdomSidebar';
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
}

/** v8.8 §05: the stock page has no tab workflow any more — legacy `?tab=` links
 *  (overview, fundamentals, technicals, price-action, wisdom, chat, evidence,
 *  peers) scroll to the matching section instead, so no inbound link breaks. */
const LEGACY_TAB_TO_SECTION: Record<string, string> = {
  overview: 'sd-sec-fundamentals',
  fundamentals: 'sd-sec-fundamentals',
  technicals: 'sd-sec-chart',
  technical: 'sd-sec-chart',
  'price-action': 'sd-sec-financials',
  wisdom: 'sd-sec-wisdom',
  chat: 'sd-sec-chat',
  evidence: 'sd-sec-evidence',
  peers: 'sd-sec-peers',
};

/** Isolated so useSearchParams cannot deopt the stock page's first-byte HTML. */
function LegacyTabScroll() {
  const searchParams = useSearchParams();
  const tab = searchParams.get('tab');
  useEffect(() => {
    const id = tab ? LEGACY_TAB_TO_SECTION[tab.toLowerCase()] : undefined;
    const el = id ? document.getElementById(id) : null;
    if (el) el.scrollIntoView({ block: 'start' });
  }, [tab]);
  return null;
}

export function StockPageClient({ stock, consensus, detail, resolved, qvpsDual, eliteGraph, initialQuote, initialPeerPrices, renderedAtMs, parallel, hasLedgerVerdict = false }: Props) {
  const [showGraph, setShowGraph] = useState(false);
  // v8.8: one quote face for the header widget AND the workspace (C36 — one
  // price per symbol, one basis), built from the props the page already passes.
  const quote: WorkspaceQuote = useMemo(() => {
    const r = initialPeerPrices[stock.symbol];
    if (r && typeof r.price === 'number' && r.price > 0) {
      return { price: r.price, changeAbs: r.changeAbs ?? null, changePct: r.changePercent24h ?? r.change ?? null, source: r.source ?? null, status: r.status ?? null, observedAt: r.lastUpdated ?? null };
    }
    return initialQuote
      ? { price: initialQuote.price, changeAbs: initialQuote.changeAbs ?? null, changePct: initialQuote.change ?? null, source: initialQuote.source, status: initialQuote.status, observedAt: initialQuote.observedAt }
      : { price: null, changeAbs: null, changePct: null, source: null, status: null, observedAt: null };
  }, [initialPeerPrices, stock.symbol, initialQuote]);
  const valuation: WorkspaceValuation = {
    pe: resolved?.metrics.pe ?? null,
    pb: resolved?.metrics.pb ?? null,
    roe: resolved?.metrics.roe ?? null,
    de: resolved?.metrics.debtToEquity ?? null,
  };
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
  const scored = verdicts.filter((v) => v.score !== null);
  const verdictFace: WorkspaceVerdict = {
    allowed,
    consensus: consensus.consensus,
    personaMean: scored.length ? scored.reduce((a, v) => a + (v.score ?? 0), 0) / scored.length : null,
    personaCount: scored.length,
    hasLedgerVerdict,
  };


  const scoreColor = (s: number) =>
    s >= 75 ? 'var(--accent)' : s >= 55 ? 'var(--accent)' : s >= 35 ? 'var(--warn-fg)' : 'var(--neg-fg)';

  const scoreBg = (s: number) =>
    s >= 75 ? 'rgba(0,186,124,0.1)' : s >= 55 ? 'rgba(255,215,0,0.1)' : s >= 35 ? 'rgba(245,158,11,0.1)' : 'rgba(244,33,46,0.1)';

  return (
    <div className="rishi-page" data-rendered-at={new Date(renderedAtMs).toISOString()}>
      <Suspense fallback={null}>
        <LegacyTabScroll />
      </Suspense>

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
            </div>
          </div>
        </div>
      </div>

      {/* v8.8 §05 — chart-first stock detail workspace. One scroll, distinct
          sections, anchor navigation; the former look-alike tabs are gone and
          legacy ?tab= links scroll to the matching section (LegacyTabScroll). */}
      <div className="content-wrapper" style={{ padding: '8px 24px 28px' }}>
        <StockChartArea stock={stock} quote={quote} valuation={valuation} verdict={verdictFace} />
        <AnchorNav />
        <div className="sd-sections">
          <section id="sd-sec-fundamentals" className="sd-section" aria-labelledby="sd-h-fundamentals">
            <div className="sd-sec-head">
              <div><span className="lbl">1 · Fundamentals</span><h2 id="sd-h-fundamentals">Profitability, leverage &amp; capital efficiency</h2></div>
            </div>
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
            </div>
          </section>

          <div className="sd-two-col">
            <section id="sd-sec-financials" className="sd-section" aria-labelledby="sd-h-financials">
              <div className="sd-sec-head"><div><span className="lbl">2 · Financials</span><h2 id="sd-h-financials">Quarterly performance</h2></div></div>
              <QuarterlyChart symbol={stock.symbol} />
            </section>
            <section id="sd-sec-shareholding" className="sd-section" aria-labelledby="sd-h-shareholding">
              <div className="sd-sec-head"><div><span className="lbl">3 · Shareholding</span><h2 id="sd-h-shareholding">Ownership structure</h2></div></div>
              <ShareholdingChart symbol={stock.symbol} />
            </section>
          </div>

          <section id="sd-sec-peers" className="sd-section" aria-labelledby="sd-h-peers">
            <div className="sd-sec-head"><div><span className="lbl">4 · Peers</span><h2 id="sd-h-peers">Peer comparison</h2></div></div>
            <PeerComparison stock={stock} peers={detail.peers} initialPrices={initialPeerPrices} />
          </section>

          <section id="sd-sec-wisdom" className="sd-section" aria-labelledby="sd-h-wisdom">
            <div className="sd-sec-head"><div><span className="lbl">5 · Rishi Wisdom</span><h2 id="sd-h-wisdom">Framework assessments &amp; disagreement</h2></div></div>
            <div className="wisdom-reveal">
              {allowed ? <ConsensusHero consensus={consensus} /> : <NoVerdictRecord />}
            </div>
            {allowed ? (
              <div className="wisdom-reveal-delay-1">
                <BullBearBar topBull={consensus.topBull ?? undefined} topBear={consensus.topBear ?? undefined} spread={consensus.tensionSpread} />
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
                      onClick={() => document.getElementById('sd-sec-wisdom')?.scrollIntoView({ block: 'start' })}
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
                <div className="wisdom-reveal-delay-1"><PhilosophyRadar scores={verdicts} /></div>
                <div className="wisdom-reveal-delay-2"><RishiGrid symbol={stock.symbol} verdicts={verdicts} totalRishis={consensus.scoresCount} /></div>
              </>
            ) : null}
            <div className="wisdom-reveal-delay-2"><WisdomSidebar stock={stock} scores={allowed ? verdicts : []} parallel={parallel} /></div>
          </section>

          <section id="sd-sec-evidence" className="sd-section" aria-labelledby="sd-h-evidence">
            <div className="sd-sec-head"><div><span className="lbl">6 · Evidence &amp; provenance</span><h2 id="sd-h-evidence">Where every number comes from</h2></div></div>
            <div className="tbl-wrap"><table className="tbl" data-sd-evidence-index>
              <thead><tr><th>Metric group</th><th>Source</th><th>State</th><th>Inspect</th></tr></thead>
              <tbody>
                <tr><td>Quote and market context</td><td className="mono">{quote.source ?? '—'}</td><td>{quote.status ?? 'Not disclosed'}</td><td><button type="button" className="ctrl-btn" data-evidence="quote">Inspect</button></td></tr>
                <tr><td>Chart / technical indicators</td><td>Selected timeframe&apos;s bars</td><td>Derived</td><td><button type="button" className="ctrl-btn" data-evidence="technicals">Inspect</button></td></tr>
                <tr><td>52-week range position</td><td>Chart snapshot</td><td>Derived</td><td><button type="button" className="ctrl-btn" data-evidence="range">Inspect</button></td></tr>
                <tr><td>Fundamentals</td><td>Per-metric provenance in section 1</td><td>Derived</td><td><button type="button" className="ctrl-btn" data-evidence="fundamentals">Inspect</button></td></tr>
                <tr><td>Rishi assessment</td><td>Framework scores</td><td>{allowed ? 'Derived' : 'Unavailable on seed data'}</td><td><button type="button" className="ctrl-btn" data-evidence="verdict">Inspect</button></td></tr>
                <tr><td>Corporate filings</td><td>Filings feed</td><td className="ks">Not connected on this page</td><td className="ks">—</td></tr>
              </tbody>
            </table></div>
            <p className="ks" style={{ marginTop: 10 }}>Source ID: {consensus.dataQuality} · Methodology: <Link href="/methodology">/methodology</Link> · Missing fields render as — and never as a fabricated quote.</p>
          </section>

          <section id="sd-sec-chat" className="sd-section" aria-labelledby="sd-h-chat">
            <div className="sd-sec-head"><div><span className="lbl">7 · Research chat</span><h2 id="sd-h-chat">Ask Rishi about {stock.symbol}</h2></div></div>
            <p style={{ fontSize: 13 }}>Chat uses the existing /api/chat path through the shell&apos;s Ask Rishi sheet, prefilled with this symbol.</p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="btn-primary" data-sd-ask onClick={() => requestAsk(`What should I look at first when researching ${stock.symbol} (${stock.name})?`)}>Ask Rishi about {stock.symbol}</button>
              <Link href="/rishis" className="btn-ghost">Open Rishi Chat</Link>
            </div>
          </section>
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
