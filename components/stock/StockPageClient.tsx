'use client';

// components/stock/StockPageClient.tsx — v8.8 CHART-FIRST STOCK DETAIL WORKSPACE
// (founder order). The page is ONE page: no pill row. Four zones, each with a
// distinct identity (components/stock/workspace/*):
//   A · QuoteHeader     — identity, breadcrumb, the bundle's quote (two change
//                         fields), the ONE 52-week range position, Back to Screener.
//   B · ChartWorkspace   — the dominant candlestick chart, nine timeframes,
//                         overlays, volume, RSI and MACD panes, HUD, data table.
//   C · TechnicalRail    — technical pulse, quick valuation, verdict (Evidence
//                         entry points), All Rishis / Ask Rishi.
//   D · ResearchArea     — single-scroll research under a scroll-aware anchor
//                         bar; every section opens the shared Evidence Drawer.
//
// Data: ONE symbol-scoped bundle — GET /api/stock-detail/<SYMBOL>?tf=<TIMEFRAME>
// (lib/stockDetail/bundle.ts) — held in a keyed store
// (lib/stockDetail/client/workspaceStore.ts) whose `fetched.key === key` guard
// never exposes another symbol's or timeframe's values while another loads.
// A 503 is an explicit not-populated state with NO numbers.
//
// Budget: this page's first load is ratcheted (scripts/bundleBudget.ts, 171.18 kB
// + 2 kB gzip). What ships first is the first byte's content and the store; the
// chart, the rail, the quote block, the Evidence drawer (and its record
// builders) and the screener-return storage code each load when they are used.
//
// Kept here because source pins read this file: the stock_viewed event, the
// page-level SeedDataBanner, the P0-3 ledger line, the licence-pending note,
// the PeerComparison SSR-peek forwarding, the knowledge-graph view.
// app/stock/[symbol]/page.tsx is untouched (it is pinned in a dozen places and
// still passes the same props).

import { Suspense, useCallback, useEffect, useMemo, useReducer, useState, type MouseEvent, type ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { Stock, RishiScore } from '../../lib/types';
import type { StockDetail } from '../../data/stockDetails';
import type { SanitizedConsensus } from '../../lib/consensus/sanitize';
import type { ResolvedStockMetrics } from '@/lib/scoring';
import type { EliteKnowledgeGraph } from '../../lib/consensus/eliteGraph';
import { MetricsPanelView, panelChipState, panelMetricsSourced } from './MetricsPanel';
import { ConsensusHero } from './ConsensusHero';
import { NoVerdictRecord } from './NoVerdictRecord';
import RishiScoreDual from '../score/RishiScoreDual';
import { verdictSummary } from '@/lib/stockDetail/client/verdict';
import type { EvidenceRequest } from '@/lib/stockDetail/client/evidence'; // type-only: the record builders ride the lazy drawer's chunk
import { verdictsAllowed } from '@/lib/dataQuality';
import { PeerComparison } from './PeerComparison';
import SeedDataBanner from '../shared/SeedDataBanner';
import LicencePendingNote from '../shared/LicencePendingNote';
import { priceScoresPublic } from '@/lib/licensing';
import { useLanguage } from '../../lib/language';
import { useActivationEvents } from '../../hooks/useActivationEvents'; // DEMO-5: the stock_viewed activation event (consent-gated)
import { useFundamentals } from '@/hooks/useFundamentals';
import type { HistoricalParallel } from '../../lib/wisdom/historicalParallels';
import type { ServedQuote } from '../../lib/quotePath'; // X3: type-only — erased at compile time, no runtime reachability into the server-only price path
import type { InitialPriceEntry } from '../../lib/dashboardSnapshot'; // Y2: type-only — same erasure rule
import type { StockDetailBundle } from '@/lib/stockDetail/bundle'; // type-only — the server-only bundle module is never reached at runtime
import { requestAsk } from '@/components/v81/askStore';
import { QuoteHeader } from './workspace/QuoteHeader';
import { ResearchArea } from './workspace/ResearchArea';
import { DEFAULT_CLIENT_TIMEFRAME, keyFor, parseTimeframeParam, stockDetailApiHref, type ClientTimeframe } from '@/lib/stockDetail/client/timeframe';
import { currentSnapshot, workspaceReducer, type WorkspaceStore } from '@/lib/stockDetail/client/workspaceStore';
import { anchorElementId, resolveLegacyTab } from '@/lib/stockDetail/client/anchors';
import { browserHoldWindow, holdAnchor } from '@/lib/stockDetail/client/anchorHold';
import { canonicalScreenerHref } from '@/lib/stockDetail/client/screenerHref';
import './workspace/workspace.css';

// ssr:false stays ONLY for genuinely client-only surfaces: the chart (it mounts
// lightweight-charts on the browser), the on-click overlays, and the two blocks
// whose every value is client-derived (the quote block, the rail). CONTENT rides
// the first byte statically (the SSR pins of test/smoke/ssr-content.spec.ts).
// Budget: /stock/[symbol] is ratcheted at 171.18 kB + 2 kB gzip
// (scripts/bundleBudget.ts); each lazy block is one that need not ship first.
const chartFallback = () => (
  <div className="sdw-chart-fallback" role="status">
    Quote and chart data load in the browser · source: Yahoo Finance (delayed transport)
  </div>
);
const ChartWorkspace = dynamic(() => import('./workspace/ChartWorkspace').then((m) => m.ChartWorkspace), { ssr: false, loading: chartFallback });
// Zone C renders lazily: every value is client-derived (the bundle) or already in
// the first byte of the Fundamentals panel and the verdict record below it. The
// frame is reserved (workspace.css) so the research area below does not move.
const railFallback = () => <div className="sdw-rail sdw-rail--reserved" data-zone="rail" aria-hidden="true" />;
const TechnicalRail = dynamic(() => import('./workspace/TechnicalRail').then((m) => m.TechnicalRail), { ssr: false, loading: railFallback });
const KnowledgeGraphView = dynamic(() => import('./KnowledgeGraphView').then((m) => m.KnowledgeGraphView), { ssr: false });
// The Evidence drawer opens on click only — its primitive and record view ride a lazy chunk.
const EvidenceDrawer = dynamic(() => import('./workspace/EvidenceDrawer').then((m) => m.EvidenceDrawer), { ssr: false });
const KnowledgeGraphModal = dynamic(() => import('./workspace/KnowledgeGraphModal').then((m) => m.KnowledgeGraphModal), { ssr: false });
// A1: the wisdom bodies open a verdict surface — they stay lazy with ssr:false
// (on seed data they never mount at all).
const RishiGrid = dynamic(() => import('./RishiGrid').then((m) => m.RishiGrid), { ssr: false });
const PhilosophyRadar = dynamic(() => import('./PhilosophyRadar').then((m) => m.PhilosophyRadar), { ssr: false });
const BullBearBar = dynamic(() => import('./BullBearBar').then((m) => m.BullBearBar), { ssr: false });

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
  /** X3 (Round 11): the SSR price peek. The page still forwards it; the peer
   *  table reads the same observation through initialPeerPrices, and the
   *  workspace's own quote (zone A) is the bundle's. Not read here. */
  initialQuote: ServedQuote | null;
  /** Y2 (Round 12): the regen-time cache peek for the PEER table — the
   *  mapped entries (dashboardSnapshot.toPriceData) for every peer the
   *  shared quote cache held, keyed by symbol. */
  initialPeerPrices: Record<string, InitialPriceEntry>;
  /** P0 (Round 52): the page's regeneration clock (epoch ms), disclosed on the
   *  root (data-rendered-at) for the post-deploy probe and the demo-path spec. */
  renderedAtMs: number;
  /** A1 (Round 14): the server-resolved historical parallel for the
   *  wisdom rail (null = honest "no parallels detected"). */
  parallel: HistoricalParallel | null;
  /** P0-3: the server page renders the permanent-ledger verdict card below
   *  when this page's own verdicts are suppressed. The header must not
   *  contradict that card on the same page — it names the record instead. */
  hasLedgerVerdict?: boolean;
}

interface UrlParams {
  tf: ClientTimeframe;
  tab: string | null;
  from: string | null;
}

/** Isolated so useSearchParams cannot deopt the stock page's first-byte HTML. */
function UrlSync({ onParams }: { onParams: (p: UrlParams) => void }) {
  const searchParams = useSearchParams();
  const tf = searchParams.get('tf');
  const tab = searchParams.get('tab');
  const from = searchParams.get('from');
  useEffect(() => {
    onParams({ tf: parseTimeframeParam(tf) ?? DEFAULT_CLIENT_TIMEFRAME, tab, from });
  }, [tf, tab, from, onParams]);
  return null;
}

export function StockPageClient({ stock, consensus, detail, resolved, qvpsDual, eliteGraph, initialPeerPrices, renderedAtMs, parallel, hasLedgerVerdict = false }: Props) {
  const { t } = useLanguage();
  const router = useRouter();
  const { track } = useActivationEvents(); // DEMO-5: the stock_viewed activation event (consent-gated, fail-closed)

  // DEMO-5: one stock_viewed event per mounted symbol — the effect keys on
  // the symbol, so a client-side navigation to another record re-fires
  // exactly once for the new symbol. Consent-gated in the hook (fail-closed).
  useEffect(() => {
    track("stock_viewed", { symbol: stock.symbol });
  }, [track, stock.symbol]);

  // Commit M3 (free access): the server embeds the FULL verdict set and the
  // full-set knowledge graph for every visitor. What is rendered here is
  // exactly what the server sent.
  const verdicts: RishiScore[] = consensus.verdicts;
  const graph: EliteKnowledgeGraph | null = eliteGraph;
  // Round-46 P0-1 (founder audit 2026-10-11: "Seed rows show no verdict"):
  // each verdict surface — hero, QVPS tile, wisdom bodies, rail verdict,
  // graph — renders ONLY when the record's dataQuality allows verdicts.
  const allowed = verdictsAllowed(consensus.dataQuality);

  // ── the URL's parameters (?tf=, legacy ?tab=, ?from=), read after mount ──
  const [url, setUrl] = useState<UrlParams | null>(null);
  const onParams = useCallback((p: UrlParams) => setUrl(p), [setUrl]);
  const urlReady = url !== null;

  // ── the bundle store, keyed by symbol AND timeframe ──
  const symbol = stock.symbol;
  // The URL is the single source of truth for the timeframe: the buttons rewrite
  // `?tf=` through the history API (selectTimeframe below) and useSearchParams
  // hands the value back here. Before the URL is read nothing is fetched, so a
  // deep link never pays a wasted request for the default timeframe.
  const tf = url?.tf ?? DEFAULT_CLIENT_TIMEFRAME;

  const [store, dispatch] = useReducer(workspaceReducer, null as WorkspaceStore);
  const key = keyFor(symbol, tf);
  /** The fetched snapshot for the CURRENT key — null while it loads (isolation guard). */
  const snapshot = currentSnapshot(store, key);

  useEffect(() => {
    if (!urlReady) return; // the URL's tf has been read — never a wasted default request
    dispatch({ type: 'REQUEST', key });
    const ctrl = new AbortController();
    let alive = true;
    fetch(stockDetailApiHref(symbol, tf), { signal: ctrl.signal })
      .then(async (res) => {
        const body: unknown = await res.json().catch(() => null);
        if (!alive) return;
        const bundle = isBundle(body) ? body : null;
        if (res.ok && bundle) dispatch({ type: 'LOADED', key, bundle });
        else if (res.status === 503 && bundle) dispatch({ type: 'UNAVAILABLE', key, bundle, httpStatus: 503 });
        else dispatch({ type: 'FAILED', key, reason: `HTTP ${res.status}` });
      })
      .catch(() => {
        if (alive) dispatch({ type: 'FAILED', key, reason: 'network' });
      });
    return () => {
      alive = false;
      ctrl.abort();
    };
  }, [symbol, tf, urlReady, key]);

  // `?tf=` stays in sync with the selected timeframe (the history API — the
  // router never scrolls and the static prerender is not de-optimised).
  const selectTimeframe = useCallback((next: ClientTimeframe) => {
    const loc = window.location;
    const params = new URLSearchParams(loc.search);
    params.set('tf', next);
    window.history.replaceState(null, '', `${loc.pathname}?${params.toString()}${loc.hash}`);
  }, []);

  // Legacy `?tab=` → anchor: an old shell link scrolls to the zone that now
  // owns its content (lib/stockDetail/client/anchors.ts). The scroll is
  // INSTANT (a deep link is a landing, not an animation) and its position is
  // HELD for a short window: the page above is still growing while lazy chunks
  // land, and an unheld landing drifted ~600px (lib/stockDetail/client/anchorHold).
  const tabParam = url?.tab ?? null;
  useEffect(() => {
    if (!urlReady) return;
    const target = resolveLegacyTab(tabParam);
    if (!target || target.anchor === 'top') return;
    const el = document.getElementById(anchorElementId(target.anchor));
    if (!el) return;
    el.scrollIntoView({ behavior: 'instant', block: 'start' });
    return holdAnchor(browserHoldWindow(el)); // unmount or a new ?tab stops it
  }, [urlReady, tabParam]);

  // ── Back to Screener: the link's own `from` (the producer's query string), else the bare screener ──
  // The page number and the prior scroll position are per-tab session state
  // (spec §05); the storage read AND the restore code are loaded AT CLICK TIME
  // (the lazy screenerReturn module) — none of it ships with the first load.
  const screenerHref = canonicalScreenerHref(url?.from) ?? '/stocks';
  const onBack = (e: MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    router.push(screenerHref, { scroll: false });
    void (async () => {
      try {
        const ret = await import('@/lib/stockDetail/client/screenerReturn');
        const remembered = ret.readScreenerReturn(window.sessionStorage);
        // only a remembered screener state this navigation really lands on is restored
        if (remembered && remembered.href === screenerHref) {
          ret.restoreScroll(ret.browserScrollWindow(), '/stocks', remembered.scrollY);
        }
        ret.clearScreenerReturn(window.sessionStorage); // consumed once
      } catch {
        /* storage or chunk unavailable — the navigation itself already happened */
      }
    })();
  };

  // ── fundamentals: ONE fetch for the panel and the rail (the MetricsPanel data path) ──
  const { fundamentals: liveFundamentals } = useFundamentals(symbol);
  const valuation = useMemo(() => {
    if (!resolved) return null;
    const m = panelMetricsSourced(resolved, liveFundamentals);
    const shown = [m.pe, m.pb, m.roe, m.de];
    return {
      pe: m.pe, pb: m.pb, roe: m.roe, de: m.de,
      chip: panelChipState(shown, liveFundamentals?.lastUpdated || null),
      pbPriceBasis: resolved.pbPriceBasis,
    };
  }, [resolved, liveFundamentals]);

  // ── the shared Evidence Drawer ──
  // A click stores the DESCRIPTOR; the lazy drawer builds the records from
  // the data below when it opens.
  const [evidence, setEvidence] = useState<EvidenceRequest | null>(null);
  const openEvidence = useCallback((request: EvidenceRequest) => setEvidence(request), [setEvidence]);
  const askRishi = useCallback((question: string) => requestAsk(question), []);

  const [showGraph, setShowGraph] = useState(false);
  const verdictLine = allowed
    ? `Consensus: ${consensus.consensus === null ? '\u2014' : consensus.consensus + '/100'}`
    : hasLedgerVerdict
      ? 'No verdict on this page — seed data · ledger record below'
      : 'No verdict — seed data';
  const licenceNote: ReactNode = allowed && resolved && !priceScoresPublic() ? <LicencePendingNote /> : null;

  // ── zone D's content, composed here (the research area is its layout) ──
  const verdict = verdictSummary(consensus, allowed);
  const fundamentals = (
    <>
      {allowed ? <ConsensusHero consensus={consensus} /> : <NoVerdictRecord />}
      {allowed && qvpsDual ? <RishiScoreDual dual={qvpsDual} sector={stock.sector} dataQuality={consensus.dataQuality} /> : null}
      {licenceNote}
      {resolved ? <MetricsPanelView resolved={resolved} fundamentals={liveFundamentals} /> : null}
    </>
  );
  const wisdom = allowed ? (
    <>
      <div className="sdw-2col">
        <BullBearBar topBull={consensus.topBull ?? undefined} topBear={consensus.topBear ?? undefined} spread={consensus.tensionSpread} />
        <PhilosophyRadar scores={verdicts} />
      </div>
      <RishiGrid symbol={symbol} verdicts={verdicts} totalRishis={consensus.scoresCount} />
    </>
  ) : (
    // The full NO-VERDICT record renders ONCE on this page (the Fundamentals
    // slot above — the pinned b1 / dossier controls). This section says the
    // same thing in its own words instead of repeating it.
    <p className="sdw-note sdw-note--warn" role="status">{t('stockWorkspace.rail.noVerdict')}</p>
  );

  return (
    <div className="rishi-page sdw" data-rendered-at={new Date(renderedAtMs).toISOString()} data-stock-workspace={symbol}>
      <Suspense fallback={null}>
        <UrlSync onParams={onParams} />
      </Suspense>
      <EvidenceDrawer request={evidence} snapshot={snapshot} valuation={valuation} verdict={verdict} onClose={() => setEvidence(null)} />

      {/* N3 (round 3): every number on this page (consensus, QVPS, metrics,
          verdicts, graph) is seed-derived while SEED_STATUS === 'placeholder'. */}
      <div className="content-wrapper" style={{ paddingTop: 16 }}>
        <SeedDataBanner suffix="consensus, QVPS, metrics and verdicts on this page are illustrative placeholders" />
      </div>

      <div className="content-wrapper">
        {/* Knowledge Graph — verdict content (P0-1: suppressed on seed data). */}
        {allowed && (
          <button type="button" className="sdw-kg-btn" onClick={() => setShowGraph(true)} aria-label={t('stock.knowledgeGraph')}>
            {t('stock.graph')}
          </button>
        )}

        {/* ── Zone A · identity & quote (the identity is the first byte; the
            quote block is lazy inside it) ── */}
        <QuoteHeader stock={stock} snapshot={snapshot} screenerHref={screenerHref} onBack={onBack} verdictLine={verdictLine} onEvidence={openEvidence} />

        {/* ── Zone B · chart workspace (dominant) + Zone C · compact right rail ── */}
        <div className="sdw-hero">
          {/* `#stock-chart` — the legacy Technicals / Price Action tabs land here
              (lib/stockDetail/client/anchors): the id is on THIS first-byte element,
              not on the lazy chart inside, so the legacy scroll always finds it */}
          <div className="sdw-chart-col" id="stock-chart" data-zone="chart" role="region" aria-labelledby="sdw-h-chart">
            <h2 id="sdw-h-chart" className="sdw-sr-only">{t('stockWorkspace.chart.title')}</h2>
            <ChartWorkspace snapshot={snapshot} tf={tf} onTimeframe={selectTimeframe} onEvidence={openEvidence} />
          </div>
          <TechnicalRail
            symbol={symbol}
            sector={stock.sector}
            snapshot={snapshot}
            valuation={valuation}
            verdict={verdict}
            onEvidence={openEvidence}
            onAsk={askRishi}
          />
        </div>

        {/* ── Zone D · single-scroll research ── */}
        <div data-zone="research" role="region" aria-label={t('stockWorkspace.sections.anchorNav')}>
        <ResearchArea
          stock={stock}
          scores={allowed ? verdicts : []}
          parallel={parallel}
          valuation={valuation}
          snapshot={snapshot}
          fundamentals={fundamentals}
          wisdom={wisdom}
          peers={<PeerComparison stock={stock} peers={detail.peers} initialPrices={initialPeerPrices} />}
          onEvidence={openEvidence}
        />
        </div>

        {/* A5 (Round 14): the methodology page was unreachable from the
            product (FD-15) — every stock page carries a footer link so the
            scoring methods behind the numbers above are one click away. */}
        <div className="sdw-page-foot">
          <span>{stock.name} · {stock.symbol} · {allowed ? `${t('stock.topRishiScores')}: ${consensus.scoresCount} Rishis` : 'no verdict produced (seed data)'}</span>
          <Link href="/methodology">{t('nav.methodology')} →</Link>
        </div>
      </div>

      {/* TradingView attribution — wherever a lightweight-charts chart renders. */}
      <div className="content-wrapper sdw-foot">
        <span>
          TradingView Lightweight Charts™ · Copyright (с) 2025 TradingView, Inc.{' '}
          <a href="https://www.tradingview.com/" target="_blank" rel="noopener noreferrer">https://www.tradingview.com/</a>
        </span>
        <span>Not investment advice</span>
      </div>

      {showGraph && (
        <KnowledgeGraphModal
          stock={stock}
          graph={graph ?? eliteGraph}
          verdicts={verdicts}
          topBull={consensus.topBull ?? null}
          topBear={consensus.topBear ?? null}
          View={KnowledgeGraphView}
          onClose={() => setShowGraph(false)}
        />
      )}
    </div>
  );
}

/** A wire body is a bundle only when it carries the registry symbol (the store re-checks it). */
function isBundle(body: unknown): body is StockDetailBundle {
  return !!body && typeof body === 'object' && typeof (body as { symbol?: unknown }).symbol === 'string';
}

export default StockPageClient;
