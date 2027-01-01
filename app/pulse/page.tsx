'use client';

// NOTE (pulse-macro-deals-evidence): route segment config is not honored in
// a Client Component page — this file's former `export const dynamic =
// 'force-dynamic'` was silently ignored (the build served /pulse as a
// prerendered Overview shell for every ?tab=). The real export now lives in
// app/pulse/layout.tsx (the nearest server segment), which makes this route
// dynamically rendered so the URL-initialized tab above reaches the first
// byte.

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useLanguage } from '../../lib/language';
// pulse-v7-desk-chrome: the v7 desk shell's styles (depth toggle, masthead
// utilities, drawers, modals, inspector, toast), scoped to the pulse root.
import './pulse-v7-desk.css';
import { computePulseMood } from '../../lib/pulse/mood';
import { selectMarketMood } from '../../lib/pulse/marketMood';
import {
  MACRO_REGIME as MACRO_REGIME_EN,
  MACRO_INDICATORS as MACRO_INDICATORS_EN,
  CURRENCY_SENSITIVITY as CURRENCY_SENSITIVITY_EN,
} from '../../data/economyPlus/macroData';
import { applyMacroOverlay, EMPTY_LIVE_MACRO, type LiveMacro } from '../../lib/macro/liveMacro'; // PR-2 live overlay
import { applyMacroFreshness } from '../../lib/macro/freshness';
// v8.1 Master Storybook (§4.C): the pulse chart layer — every chart reads the
// same observed payloads. (pulse-remove-legacy-board: the page no longer
// renders bento boxes — the tabs own the broadsheet surface.)
import { type LensContext } from '../../lib/pulse/lens';
import { observedChangePct } from '../../lib/pulse/overviewChange';
import { buildYieldCurve, type QuoteLike } from '../../lib/pulse/yieldCurve';
import { buildRrgBoard, type RrgInput } from '../../lib/pulse/rrg';
import { pulseRegistryEntries } from '../../lib/pulse/registry';
import { useMetricRegistryPublisher } from '../../components/v81/registryStore';

import { canonicalPulseTab, type PulseTab } from '../../lib/pulse/pulseTabs';
import { OverviewTab } from '../../components/pulse/OverviewTab';
// pulse-macro-deals-evidence (PR 3 of 3): the rebuilt Macro & Brief, Block
// Deals and Evidence panes — the locked mockup's TAB 4/5/6 on the
// broadsheet theme, riding the same observed payloads the page fetches.
import { MacroBriefTab } from '../../components/pulse/MacroBriefTab';
import { DealsTab } from '../../components/pulse/DealsTab';
import { EvidenceTab } from '../../components/pulse/EvidenceTab';
import { GlobalTab } from '../../components/pulse/GlobalTab';
import { SectorsTab } from '../../components/pulse/SectorsTab';
import { pulseSnapshotSymbols, type PulseQuoteEntry } from '../../lib/pulse/globalView';
// pulse-v7-desk-chrome: the v7 desk shell — Skim/Deep, the masthead
// utilities, the command palette, the 60-Sec Brief, the My Brief drawer, the
// signal inspector, the global handlers and the next-tab row. Every figure
// is computed from the payloads this page already fetches.
import { useDeskChrome } from '../../components/pulse/desk/useDeskChrome';
import { DeskMastheadUtilities } from '../../components/pulse/desk/DeskMastheadUtilities';
import { DeskDrawer } from '../../components/pulse/desk/DeskDrawer';
import { DeskBar } from '../../components/pulse/desk/DeskBar';
import { DeskOverlays } from '../../components/pulse/desk/DeskOverlays';
import { NextTabRow } from '../../components/pulse/desk/NextTabRow';
import { evidenceExamples } from '../../lib/pulse/evidenceStates';


function safeNum(x: any): number | null {
  const n = typeof x === 'number' ? x : (typeof x === 'string' ? Number(x) : NaN);
  return Number.isFinite(n) ? n : null;
}

// P0 (live audit 2027-01-01, token pulse-overview-changes): ONE extraction
// for every %-change read on this page — the wire's percent channels
// (canonical changePercent24h first; `change` IS a percent on this wire
// per lib/quotePath.ts). The old local body divided that percent by the
// price level — NIFTY's 0.92% on 25,309.9 printed as "0.00%" while the
// shell ticker showed the move (the B-41 absolute/percent aliasing
// class). Arithmetic consumers keep the 0-for-missing semantics; display
// consumers read observedChangePct's null directly (see pctStr).
function getPct(x: any): number {
  return observedChangePct(x) ?? 0;
}


interface WbPanelIndicator { code: string; label: string; unit: string; value: number; year: number }
interface WbPanelData { country: string; source: string; feedId: string; attribution: string; fetchedAt: string; indicators: WbPanelIndicator[] }

function PulsePageBody() {
  const { t } = useLanguage();
  // HYD-PINS + the six-tab deep links: the REQUESTED pane rides the first
  // byte — the tab is derived from the live router search state below.
  // AUDIT 2026-12-27: stance, sector-rotation and correlation commentary was
  // withdrawn in every locale until it is rewritten from current sourced data.
  // The broadsheet tabs read the EN reference matrices directly (the
  // OverviewTab precedent); the former per-locale map carried the same EN
  // data for every locale (pulse-remove-legacy-board).
  const MACRO_REGIME = MACRO_REGIME_EN;
  const MACRO_INDICATORS = MACRO_INDICATORS_EN;
  const CURRENCY_SENSITIVITY = CURRENCY_SENSITIVITY_EN;
  // Track A FX simulator roster (token: pulse-ticker-parity-usdinr): the
  // shock table spans exactly the five spec sectors in fixed order —
  // IT, Pharma, Auto, FMCG, Banking — never re-sorted by impact.
  const FX_SIM_SECTORS = ['IT', 'Pharma', 'Auto', 'FMCG', 'Banking'] as const;
  const fxMatrix5 = FX_SIM_SECTORS
    .map((name) => CURRENCY_SENSITIVITY.find((s) => s.sector === name))
    .filter((s): s is (typeof CURRENCY_SENSITIVITY)[number] => Boolean(s));


  // pulse-shell-6tab verification fix (follow-up to #756): the tab is
  // DERIVED from the live router search state — the route is
  // force-dynamic, so useSearchParams answers the real ?tab= during SSR
  // too and the FIRST BYTE carries the pane the URL names (the HYD-PINS
  // first-byte contract: /pulse?tab=macro's raw HTML includes the honest
  // FX-unavailable state, not a default-tab first byte that swaps after
  // hydration). One source of tab state (rule 14): no sync effect, no
  // popstate listener — the router owns navigation.
  const searchParams = useSearchParams();
  const tab: PulseTab = canonicalPulseTab(searchParams.get('tab'));

  const [prices, setPrices] = useState<Record<string, any> | null>(null);
  const [breadth, setBreadth] = useState<any | null>(null);
  // World Bank annual macro reference via /api/macro/worldbank (#527
  // canonical fetcher; reconciled #528): wbMacro null + wbDone false =
  // not yet resolved (SSR renders no panel); wbDone && !wbMacro = the
  // honest unavailable line in the macro tab.
  const [wbMacro, setWbMacro] = useState<WbPanelData | null>(null);
  const [wbDone, setWbDone] = useState(false);
  // PR-2: stored licence-safe macro observations (/api/macro/live).
  // null = not yet resolved → EMPTY overlay (honest "—", no stale flash
  // of editing as current); fetch failure resolves to EMPTY too.
  const [liveMacro, setLiveMacro] = useState<LiveMacro | null>(null);
  // AUDIT 2026-12-27: a figure older than its release cycle is hidden, never shown as current.
  const MACRO_INDICATORS_LIVE = applyMacroFreshness(
    applyMacroOverlay(
      MACRO_INDICATORS,
      MACRO_INDICATORS_EN,
      liveMacro ?? EMPTY_LIVE_MACRO,
    ),
    Date.now(),
  );
  const [blocks, setBlocks] = useState<any | null>(null);
  // v8.1 §4.C yield curve: the registry tenor symbols the default tile set
  // does not carry. null = not yet resolved (the chart shows its honest
  // empty state); a failed fetch resolves to {} so nothing is stranded.
  const [yieldQuotes, setYieldQuotes] = useState<Record<string, QuoteLike> | null>(null);
  // One clock reading per mount for freshness badges (never re-rendered text).
  const [nowMs] = useState(() => Date.now());

  // The mounted gate — the canonical hydration detector
  // (useSyncExternalStore with distinct server/client snapshots): SSR and
  // the pre-hydration paint see false, the hydrated client sees true. No
  // setState-in-effect (the ratchet's react-hooks/set-state-in-effect
  // warning), no extra render.

  // Fetch live: prices — the pulse's ONE quote snapshot. The symbol list
  // is pulseSnapshotSymbols(): the shell-ticker parity set (owner
  // directive, 2027-01-01) plus the Global desks' crypto/forex rosters, so
  // the Global tab reads this snapshot as a prop and never issues a
  // second quote fetch (the shell TickerStrip rides the same canonical
  // fetcher underneath — one observation per symbol across surfaces).
  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        const res = await fetch('/api/prices?symbols=' + encodeURIComponent(pulseSnapshotSymbols().join(',')), { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled) setPrices(data);
      } catch {}
    };
    run();
    const t = setInterval(run, 60000);
    return () => { cancelled = true; clearInterval(t); };
  }, []);

  // Fetch live: breadth (NSE)
  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        const res = await fetch('/api/pulse/breadth', { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled) setBreadth(data);
      } catch {}
    };
    run();
    const t = setInterval(run, 60000);
    return () => { cancelled = true; clearInterval(t); };
  }, []);

  // Fetch: World Bank annual macro reference (annual cadence — one
  // fetch per mount; the route edge-caches for an hour).
  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        const res = await fetch('/api/macro/worldbank', { cache: 'no-store' });
        if (!res.ok) { if (!cancelled) setWbDone(true); return; }
        const data = await res.json();
        if (!cancelled) { setWbMacro(data); setWbDone(true); }
      } catch {
        if (!cancelled) setWbDone(true);
      }
    };
    run();
    return () => { cancelled = true; };
  }, []);

  // PR-2: stored live macro overlay (reserves/CAD/IN-10Y from
  // licence_safe_observations via /api/macro/live; fail-closed EMPTY).
  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        const res = await fetch('/api/macro/live', { cache: 'no-store' });
        if (!res.ok) { if (!cancelled) setLiveMacro(EMPTY_LIVE_MACRO); return; }
        const data = await res.json();
        if (!cancelled) setLiveMacro(data as LiveMacro);
      } catch {
        if (!cancelled) setLiveMacro(EMPTY_LIVE_MACRO);
      }
    };
    run();
    return () => { cancelled = true; };
  }, []);

  // Fetch live: block deals (NSE)
  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        const res = await fetch('/api/pulse/blocks', { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled) setBlocks(data);
      } catch {}
    };
    run();
    const t = setInterval(run, 120000);
    return () => { cancelled = true; clearInterval(t); };
  }, []);

  // Fetch: sovereign yield tenors (FRED daily series; a slow cadence is honest here)
  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        const res = await fetch('/api/prices?symbols=US3MTB,US2Y,US5Y,US10Y,US30Y,IN10YS', { cache: 'no-store' });
        if (!res.ok) { if (!cancelled) setYieldQuotes({}); return; }
        const data = await res.json();
        if (!cancelled) setYieldQuotes(data && typeof data === 'object' ? data : {});
      } catch {
        if (!cancelled) setYieldQuotes({});
      }
    };
    run();
    const t = setInterval(run, 300000);
    return () => { cancelled = true; clearInterval(t); };
  }, []);

  const mood = useMemo(() => {
    // P0-PARITY: the SAME selector the home page's Market Mood card reads
    // (lib/pulse/marketMood.ts — NSE constituent advances/declines), so
    // /pulse and / print one score for one breadth payload. AUDIT P0 holds:
    // with no observed constituent A/D the mood is unavailable (score null)
    // — never a default NEUTRAL 50. The descriptive readout strings live in
    // lib/pulse/mood.ts.
    const computed = computePulseMood(selectMarketMood(breadth));
    return { mood: computed.label, score: computed.score, color: computed.color, description: computed.description };
  }, [breadth]);

  const regime = MACRO_REGIME;
  const regimeNotEstablished = /not established/i.test(regime.label || 'Not established');

  // The tab strip itself is shell-owned (lib/shell/subtabs.ts); ?tab= is the
  // single source of tab state (derived from useSearchParams above).

  const live = (k: string) => prices?.[k];

  // v8.1 §4.C: the yield curve reads the ONE quote surface by its registry
  // tenor symbols (FRED US tenors + the IN 10Y proxy); the default tiles
  // payload does not carry them.
  const sectorRows: RrgInput['sectors'][number][] = Array.isArray(breadth?.sectors) ? breadth.sectors : [];
  const benchRow = sectorRows.find((s) => s.sector === 'NIFTY 50') ?? null;
  const sortedSectors = [...sectorRows.filter((s) => s.sector !== 'NIFTY 50')].sort(
    (a, b) => (safeNum(b.changePct) ?? -Infinity) - (safeNum(a.changePct) ?? -Infinity),
  );
  const lensContext: LensContext = {
    us10yPct: safeNum(yieldQuotes?.['US10Y']?.price),
    us2yPct: safeNum(yieldQuotes?.['US2Y']?.price),
    usdinr: safeNum(live('USD/INR')?.price ?? live('USD/INR')?.last),
    usdinrChangePct: (() => { const p = getPct(live('USD/INR')); return Number.isFinite(p) ? p : null; })(),
    moodScore: mood.score,
    topSector: sortedSectors[0] && safeNum(sortedSectors[0].changePct) !== null ? { name: sortedSectors[0].sector, changePct: safeNum(sortedSectors[0].changePct) as number } : null,
    worstSector: sortedSectors[sortedSectors.length - 1] && safeNum(sortedSectors[sortedSectors.length - 1].changePct) !== null ? { name: sortedSectors[sortedSectors.length - 1].sector, changePct: safeNum(sortedSectors[sortedSectors.length - 1].changePct) as number } : null,
  };
  // Nine-field registry (PDF p.5): the derived metrics this page renders, built from the SAME
  // plotted points and payloads so the shell's registry drawer cannot disagree with the page.
  const breadthStamp = typeof breadth?.generatedAt === 'string' ? breadth.generatedAt : null;
  const registryEntries = useMemo(
    () =>
      pulseRegistryEntries({
        curve: buildYieldCurve(yieldQuotes, nowMs),
        rotation: {
          placed: buildRrgBoard({ sectors: sectorRows, benchmark: benchRow })?.points.length ?? 0,
          benchmark: benchRow ? 'NIFTY 50' : null,
          observedAt: breadthStamp,
        },
        lensStamps: [yieldQuotes?.['US10Y']?.observedAt, yieldQuotes?.['US2Y']?.observedAt, live('USD/INR')?.observedAt, breadthStamp],
      }),
    // sectorRows derives from breadth; live() reads prices — both are covered by these deps
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [yieldQuotes, nowMs, sectorRows, benchRow, breadthStamp, prices],
  );
  useMetricRegistryPublisher(registryEntries);
  const fxBase = safeNum(live('USD/INR')?.price ?? live('USD/INR')?.last);
  const breadthStatus = (() => {
    // No payload is no freshness claim (C35): the badge withholds rather than
    // borrowing a cache label it cannot evidence.
    if (!breadth) return null;
    const generated = typeof breadth.generatedAt === 'string' ? Date.parse(breadth.generatedAt) : NaN;
    const stale = Number.isFinite(generated) && nowMs - generated > 90_000;
    return breadth.status === 'LIVE' && !stale ? 'LIVE' : 'CACHED';
  })();

  // ── pulse-v7-desk-chrome: the v7 desk shell ──────────────────────────────
  // The brief's withheld beat reads the SAME derivations the Evidence tab
  // uses (one vocabulary): the monthly indicators with no datable source,
  // and the curve's own STALE verdict. Nothing here is fetched twice.
  const withdrawnLabels = useMemo(
    () => MACRO_INDICATORS_LIVE.filter((i) => typeof i.value === 'string' && i.value.trim() === '—').map((i) => i.label),
    [MACRO_INDICATORS_LIVE],
  );
  const staleNote = useMemo(() => {
    const curve = buildYieldCurve(yieldQuotes, nowMs);
    const anyStale = curve.in10y?.state === 'STALE' || curve.us.some((p) => p.state === 'STALE');
    return anyStale ? evidenceExamples({ yieldCurve: curve, withdrawnIndicatorLabels: withdrawnLabels }).STALE : null;
  }, [yieldQuotes, nowMs, withdrawnLabels]);
  const router = useRouter();
  const navigate = useCallback((href: string) => { router.push(href); }, [router]);
  // The pulse root — the desk's delegated handlers and pin refresher observe it.
  const deskRootRef = useRef<HTMLDivElement | null>(null);
  const desk = useDeskChrome({
    rootRef: deskRootRef,
    prices: prices as Record<string, PulseQuoteEntry> | null,
    breadth: breadth as { sectors?: Array<{ sector: string; last?: number | null; open?: number | null; high?: number | null; low?: number | null; changePct?: number | null }> | null } | null,
    breadthStatus,
    blocks: blocks as Parameters<typeof useDeskChrome>[0]['blocks'],
    us10yPct: safeNum(yieldQuotes?.['US10Y']?.price),
    withdrawnLabels,
    staleNote,
    tab,
    sub: searchParams.get('sub'),
    navigate,
  });

  return (
    <div className="page-bg pulse-broadsheet" data-depth={desk.depth} ref={deskRootRef} onClick={desk.onRootClick}>
      <div className="wrap">
        {/* MASTHEAD — pulse-remove-legacy-board: the locked design's flat
            hairline masthead. No boxed header cards sit above the tabs: the
            Market Mood reads in the Overview's breadth aside, the macro
            regime statement lives in Macro & Brief, the three lenses live in
            the Overview's collapsed drawer. The wordmark is NOT a heading —
            each tab owns the page's single h1 (class pb-headline). The one
            badge is the breadth payload's own freshness (C35: no payload is
            no freshness claim, so it withholds as UNAVAILABLE). The v7 desk
            utilities sit beside the badge (the theme toggle stays the
            shell's). */}
        <div className="pb-masthead">
          <p className="pb-wordmark">
            Rishi <span>{t('pulse.title')}</span>
          </p>
          <span className="pvd-masthead-right">
            <span
              className={`pb-tag ${
                breadthStatus === 'LIVE' ? 'pb-tag-live' : breadthStatus === 'CACHED' ? 'pb-tag-cached' : 'pb-tag-muted'
              }`}
            >
              {breadthStatus ?? 'UNAVAILABLE'}
            </span>
            <DeskMastheadUtilities
              pinCount={desk.pins.length}
              drawerOpen={desk.drawerOpen}
              onOpenPalette={desk.openPalette}
              onOpenBrief={desk.openBrief}
              onToggleDrawer={desk.toggleDrawer}
            />
          </span>
        </div>

        {/* v7 desk drawer — the pinned signals and the desk note (in-flow, not a modal) */}
        <DeskDrawer
          open={desk.drawerOpen}
          pins={desk.pins}
          note={desk.note}
          onNote={desk.setNote}
          onClear={desk.clearPins}
          onCopyBrief={desk.copyBrief}
          onCopyMemo={desk.copyMemo}
        />
        {/* v7 desk bar — the route hint and the Skim | Deep control, then the skim banner */}
        <DeskBar depth={desk.depth} tab={tab} sub={searchParams.get('sub')} onDepth={desk.setDepth} />

        {/* TAB CONTENT */}
        <div className="stack" style={{ marginTop: 14 }}>

          {/* OVERVIEW — the owner-locked editorial tab: computed headline/deck,
              the 6-item single-snapshot tape, the breadth block (A/D ratio and
              advance share as separate truths), the 10-sector chart and the
              collapsible SIMULATED-persona lenses drawer (PR1 of 3). */}
          {tab === 'overview' && (
            <OverviewTab
              prices={prices}
              breadth={breadth}
              blocks={blocks}
              mood={{ label: mood.mood, score: mood.score }}
              breadthStatus={breadthStatus}
              lensContext={lensContext}
            />
          )}

          {/* MACRO & BRIEF — pulse-macro-deals-evidence (PR 3 of 3): the locked
              mockup's TAB 4 — the annual-structural / high-frequency split,
              the broadsheet yield curve, the FX shock simulator and the
              archival brief — riding the payloads the page already observes. */}
          {tab === 'macro' && (
            <MacroBriefTab
              indicators={MACRO_INDICATORS_LIVE}
              wbMacro={wbMacro}
              wbDone={wbDone}
              yieldQuotes={yieldQuotes}
              nowMs={nowMs}
              fxMatrix={fxMatrix5}
              fxBase={fxBase}
              fxBaseObservedAt={typeof live('USD/INR')?.observedAt === 'string' ? (live('USD/INR')?.observedAt as string) : null}
              regimeEstablished={!regimeNotEstablished}
              breadth={breadth}
              blocks={blocks}
              prices={prices as Record<string, { changePercent24h?: number | null } | undefined>}
            />
          )}

          {/* SECTORS — the merged Breadth + Rotation tab (token:
              pulse-global-sectors, PR 2 of 3): the KPI strip (the two
              breadth truths with the benchmark excluded), the SIMULATED
              rotation map and the one sortable sector table. The former
              rotation pane's withdrawn philosopher table and the breadth
              pane's duplicate sector table are gone by the locked design. */}
          {tab === 'sectors' && (
            <SectorsTab breadth={breadth} breadthStatus={breadthStatus} />
          )}

          {/* EVIDENCE — pulse-macro-deals-evidence (PR 3 of 3): the locked
              mockup's TAB 6 — the integrity manifesto (withheld statistics
              as —, never zero) and the 6-state freshness table with examples
              computed from this snapshot. Replaces the empty correlation
              card wall and its internal "ledger outcomes" jargon. */}
          {tab === 'evidence' && (
            <EvidenceTab
              prices={prices}
              wbMacro={wbMacro}
              yieldQuotes={yieldQuotes}
              nowMs={nowMs}
              indicators={MACRO_INDICATORS_LIVE}
              fxMatrix={fxMatrix5}
            />
          )}


          {/* BLOCK DEALS — pulse-macro-deals-evidence (PR 3 of 3): the locked
              mockup's TAB 5 — one AS-OF stamp, KPIs that match the Overview's
              block-deals mention exactly (the same single-snapshot payload,
              never a second fetch), and the 7-column table. */}
          {tab === 'deals' && (
            <DealsTab blocks={blocks} />
          )}

          {/* GLOBAL — the Cross-Asset Global Desk (token: pulse-global-sectors,
              PR 2 of 3): World Markets / Crypto / Forex behind the mockup's
              sub-nav, riding the standalone surfaces' data layers
              (useLivePrices + /api/crypto/analytics) and the ONE regime
              classifier. /pulse/markets stays reachable for deep links. */}
          {tab === 'global' && (
            <GlobalTab prices={prices as Readonly<Record<string, PulseQuoteEntry>> | null} />
          )}
        </div>

        {/* v7 next-tab row — the quiet advance above the semantic footer (never a second footer) */}
        <NextTabRow tab={tab} />

        {/* FOOTER */}
        <div className="ks mono" style={{ textAlign: 'center', fontSize: 10, letterSpacing: 1, marginTop: 40, paddingTop: 20, borderTop: '1px solid var(--border-subtle)' }}>
          NOT INVESTMENT ADVICE · EDUCATIONAL SIMULATION · RISHI TERMINAL
        </div>
      </div>

      {/* v7 desk overlays — the palette, the brief, the inspector (mounted only while open) and the toast */}
      <DeskOverlays desk={desk} />
    </div>
  );
}

/**
 * The default export wraps the page body in the Suspense boundary the
 * framework requires for a useSearchParams() read at render time: during
 * prerendering (the build's export phase) the suspended tree falls back
 * to null and the build succeeds (the old PulseTabSync carried the same
 * boundary one level down); on every dynamic request the params resolve
 * server-side and the FIRST RESPONSE carries the pane the URL names
 * (the HYD-PINS first-byte contract — /pulse?tab=macro's raw HTML
 * includes the honest FX-unavailable state).
 */
export default function MarketPulsePage() {
  return (
    <Suspense fallback={null}>
      <PulsePageBody />
    </Suspense>
  );
}
