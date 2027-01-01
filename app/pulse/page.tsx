'use client';

// NOTE (pulse-macro-deals-evidence): route segment config is not honored in
// a Client Component page — this file's former `export const dynamic =
// 'force-dynamic'` was silently ignored (the build served /pulse as a
// prerendered Overview shell for every ?tab=). The real export now lives in
// app/pulse/layout.tsx (the nearest server segment), which makes this route
// dynamically rendered so the URL-initialized tab above reaches the first
// byte.

import { Suspense, useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useSearchParams } from 'next/navigation';
import { WorldMarketsGrid } from '../../components/markets/WorldMarketsGrid';
import Link from 'next/link';
import { useLanguage } from '../../lib/language';
import { computePulseMood, breadthCountsFace } from '../../lib/pulse/mood';
import { selectMarketMood } from '../../lib/pulse/marketMood';
import { formatSignedPctSmart } from '../../lib/pulse/pctFormat';
import {
  MACRO_REGIME as MACRO_REGIME_EN,
  MACRO_INDICATORS as MACRO_INDICATORS_EN,
  CURRENCY_SENSITIVITY as CURRENCY_SENSITIVITY_EN,
  deriveDynamicAgreement,
} from '../../data/economyPlus/macroData';
import { applyMacroOverlay, EMPTY_LIVE_MACRO, type LiveMacro } from '../../lib/macro/liveMacro'; // PR-2 live overlay
import { applyMacroFreshness } from '../../lib/macro/freshness';
// v8.1 Master Storybook (§4.C): the shared .v81 layer (bento primitives, the
// shared Economist Lens selector) and the pulse chart layer — every chart
// reads the same observed payloads.
import { Badge, Hint, Kpi, SectionHead, Tile } from '../../components/v81/Bento';
import { EconomistLens } from '../../components/v81/EconomistLens';
import { LensReads } from '../../components/pulse/LensReads';
import { SectorBars, type SectorRow } from '../../components/pulse/SectorBars';
import { RRGChart } from '../../components/pulse/RRGChart';
import { BreadthDonut } from '../../components/pulse/BreadthDonut';
import { ScrollRegion } from '../../components/pulse/ScrollRegion';
import { lensTakeaway, type LensContext } from '../../lib/pulse/lens';
import { observedChangePct } from '../../lib/pulse/overviewChange';
import { LENS_LABEL, parseLensKey, type LensKey } from '../../lib/economistLens';
import { pctOrDash } from '../../lib/storybook/facts';
import { buildYieldCurve, type QuoteLike } from '../../lib/pulse/yieldCurve';
import { buildRrgBoard } from '../../lib/pulse/rrg';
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


// HYD-PINS: the no-op subscription for the mounted-gate hydration
// detector — the snapshot never changes post-mount (false exists only
// server-side / pre-hydration; true only client-side), so there is
// nothing to subscribe to.
const noopSubscribe = () => () => {};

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

function clamp(n: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, n));
}

interface WbPanelIndicator { code: string; label: string; unit: string; value: number; year: number }
interface WbPanelData { country: string; source: string; feedId: string; attribution: string; fetchedAt: string; indicators: WbPanelIndicator[] }

/** Isolated so useSearchParams cannot deopt /pulse prerender (same pattern as StockTabSync). */
function PulseTabSync({ onTab }: { onTab: (tab: string) => void }) {
  const searchParams = useSearchParams();
  useEffect(() => {
    const t = searchParams.get('tab');
    onTab(canonicalPulseTab(t));
  }, [searchParams, onTab]);
  return null;
}

export default function MarketPulsePage() {
  const { t, locale } = useLanguage();
  // HYD-PINS + the six-tab deep links: the REQUESTED pane rides the first
  // byte. The route is dynamically rendered (app/pulse/layout.tsx), and on
  // a dynamically rendered route useSearchParams is available on the server
  // during the initial render of a Client Component (Next 16 docs,
  // use-search-params) — so the tab initializes from the URL instead of
  // hardcoding the Overview shell, while no-param /pulse still lands on
  // Overview (canonicalPulseTab(null) === "overview"). PulseTabSync below
  // keeps client-side navigations in sync (effects never run during SSR).
  const urlSearchParams = useSearchParams();


  // Select data based on locale
  // Select data based on locale (all 6 languages)
  // AUDIT 2026-12-27: stance, sector-rotation and correlation commentary was
  // written before the Dec 2026 RBI hike and is withdrawn in every locale until
  // it is rewritten from current sourced data.
  // pulse-macro-deals-evidence: the rebuilt Macro & Brief / Evidence panes read
  // the EN reference data directly (the broadsheet tabs are English-first,
  // the OverviewTab precedent); the locale map keeps the regime banner's inputs.
  const WITHDRAWN_VIEW: any[] = [];
  const localeDataMap: Record<string, any> = {
    en: { MACRO_REGIME: MACRO_REGIME_EN, MACRO_INDICATORS: MACRO_INDICATORS_EN, PHILOSOPHER_STANCES: WITHDRAWN_VIEW, SECTOR_ROTATION: WITHDRAWN_VIEW },
    hi: { MACRO_REGIME: MACRO_REGIME_EN, MACRO_INDICATORS: MACRO_INDICATORS_EN, PHILOSOPHER_STANCES: WITHDRAWN_VIEW, SECTOR_ROTATION: WITHDRAWN_VIEW },
    bn: { MACRO_REGIME: MACRO_REGIME_EN, MACRO_INDICATORS: MACRO_INDICATORS_EN, PHILOSOPHER_STANCES: WITHDRAWN_VIEW, SECTOR_ROTATION: WITHDRAWN_VIEW },
    mr: { MACRO_REGIME: MACRO_REGIME_EN, MACRO_INDICATORS: MACRO_INDICATORS_EN, PHILOSOPHER_STANCES: WITHDRAWN_VIEW, SECTOR_ROTATION: WITHDRAWN_VIEW },
    te: { MACRO_REGIME: MACRO_REGIME_EN, MACRO_INDICATORS: MACRO_INDICATORS_EN, PHILOSOPHER_STANCES: WITHDRAWN_VIEW, SECTOR_ROTATION: WITHDRAWN_VIEW },
    ta: { MACRO_REGIME: MACRO_REGIME_EN, MACRO_INDICATORS: MACRO_INDICATORS_EN, PHILOSOPHER_STANCES: WITHDRAWN_VIEW, SECTOR_ROTATION: WITHDRAWN_VIEW },
  };
  const localeData = localeDataMap[locale] || localeDataMap.en;
  const MACRO_REGIME = localeData.MACRO_REGIME;
  const MACRO_INDICATORS = localeData.MACRO_INDICATORS;

  // Round-5 audit (finding 4): the header used to stamp the CURRENT
  // month/year onto a static macro dataset ("Data as of Oct 2026" while
  // showing figures captured months earlier — an impossible freshness
  // claim). The real per-indicator asOf dates ship with the data and render
  // per row; the header now labels the dataset as reference, honestly.
  // PR-2: MACRO_INDICATORS_LIVE is computed below from stored
  // World Bank/FRED observations (see liveMacro state) — the three
  // formerly-hardcoded cards (reserves/CAD/10Y) overlay live values,
  // "—" while unavailable, never the stale static number.
  const PHILOSOPHER_STANCES = localeData.PHILOSOPHER_STANCES;
  const SECTOR_ROTATION = localeData.SECTOR_ROTATION;
  const CURRENCY_SENSITIVITY = CURRENCY_SENSITIVITY_EN;

  const [tab, setTab] = useState<PulseTab>(() => canonicalPulseTab(urlSearchParams.get('tab')));
  const [activeLens, setActiveLens] = useState<LensKey>('none');

  const [prices, setPrices] = useState<Record<string, any> | null>(null);
  const [breadth, setBreadth] = useState<any | null>(null);
  // HYD-PINS (founder direction, 2026-10-10): currencies === null means
  // "not yet resolved". Two stranding modes are closed here: (1) the SSR
  // first byte used to render the transient "Fetching…" text — a no-JS
  // client could never resolve it (fxStarted gates the transient to the
  // POST-HYDRATION moment only; the first byte carries the honest
  // unavailable state, pinned by test/smoke/ssr-content.spec.ts);
  // (2) a failed fetch (non-OK / network) used to leave null forever —
  // every failure path now resolves to the empty array so the honest
  // unavailable state renders (pinned by the failure-injection leg in
  // test/smoke/hydration-pins.spec.ts). Never a fabricated rate.
  const [currencies, setCurrencies] = useState<any[] | null>(null);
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

  const [hist30d, setHist30d] = useState<number | null>(null);
  // The mounted gate — the canonical hydration detector
  // (useSyncExternalStore with distinct server/client snapshots): SSR and
  // the pre-hydration paint see false, the hydrated client sees true. No
  // setState-in-effect (the ratchet's react-hooks/set-state-in-effect
  // warning), no extra render.
  const fxStarted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const [liveContext, setLiveContext] = useState<{
    breadthBullish?: number;
    derivativesSignal?: number;
    historicalSpread30d?: number;
    evidenceRecencyHours?: number;
    pricedIn?: boolean;
  } | null>(null);

  const syncTab = useCallback((raw: string) => {
    setTab(canonicalPulseTab(raw));
  }, []);
  // Deep-link tabs via ?tab= (shell Row 2 owns the strip).

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPop = () => {
      const t = new URLSearchParams(window.location.search).get('tab');
      setTab(canonicalPulseTab(t));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Persist lens
  useEffect(() => {
    try {
      // Values saved before the vocabulary was unified were the capitalised labels; parseLensKey normalises them.
      const saved = window.localStorage.getItem('economyPlus.activeLens');
      setActiveLens(parseLensKey(saved));
    } catch {}
  }, []);

  useEffect(() => {
    try { window.localStorage.setItem('economyPlus.activeLens', activeLens); } catch {}
  }, [activeLens]);

  // Fetch live: prices
  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        const res = await fetch('/api/prices', { cache: 'no-store' });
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

  // Fetch live: currencies (Yahoo)
  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        const res = await fetch('/api/pulse/currency', { cache: 'no-store' });
        // HYD-PINS: a non-OK response resolves to the honest unavailable
        // state ([]), never a stranded "Fetching…" — the 120 s poll may
        // still recover it ("right now" stays true).
        if (!res.ok) {
          if (!cancelled) setCurrencies([]);
          return;
        }
        const data = await res.json();
        if (!cancelled) setCurrencies(data?.currencies || []);
      } catch {
        if (!cancelled) setCurrencies([]);
      }
    };
    run();
    const t = setInterval(run, 120000);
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

  // Fetch hist30d
  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        const res = await fetch('/api/history/breadth', { cache: 'no-store' });
        if (!res.ok) return;
        const d = await res.json();
        if (!cancelled && typeof d?.breadth30dAvg === 'number') setHist30d(d.breadth30dAvg);
      } catch {}
    };
    run();
    return () => { cancelled = true; };
  }, []);

  // Build live context
  useEffect(() => {
    const cancelled = false;

    const run = async () => {
      try {
        const ad = safeNum(breadth?.breadth?.advanceDeclineRatio);
        const niftyChg = getPct(prices?.['NIFTY50']);
        const goldChg = getPct(prices?.['GOLD']);

        const breadthBullish =
          ad !== null
            ? clamp(50 + ((ad - 1) * 40) + (niftyChg * 3), 0, 100)
            : undefined;

        const derivativesSignal =
          goldChg > 0.5 ? -1 :
          goldChg < -0.5 ? 1 : 0;

        const historicalSpread30d = hist30d ?? undefined;

        let evidenceRecencyHours = 6;
        try {
          const newsRes = await fetch('/api/news', { signal: AbortSignal.timeout(5000) });
          if (newsRes.ok) {
            const newsJson = await newsRes.json();
            if (newsJson?.generatedAt) {
              const diffMs = Date.now() - new Date(newsJson.generatedAt).getTime();
              evidenceRecencyHours = Math.max(0, diffMs / (1000 * 60 * 60));
            }
          }
        } catch {}

        const volComposite = Math.abs(niftyChg) * 0.6 + Math.abs(goldChg) * 0.4;
        const pricedIn = volComposite > 1.3;

        if (!cancelled) {
          setLiveContext({ breadthBullish, derivativesSignal, historicalSpread30d, evidenceRecencyHours, pricedIn });
        }
      } catch {}
    };

    run();
  }, [prices, breadth, hist30d]);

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

  const dynamicStances = useMemo(() => PHILOSOPHER_STANCES.map((ph: any) => ({
    ...ph,
    agreement: deriveDynamicAgreement(
      ph.philosopher,
      MACRO_REGIME.label,
      ph.indicators || [],
      mood.score ?? undefined,
      liveContext ?? undefined
    ),
  })), [mood.score, liveContext]);

  const consensus = useMemo(() => {
    const agreements = dynamicStances.map((s: any) => s.agreement);
    const avgAgreement = Math.round(agreements.reduce((a: any, b: any) => a + b, 0) / Math.max(1, agreements.length));
    const spread = Math.max(...agreements) - Math.min(...agreements);
    const label = avgAgreement >= 70 ? t('pulse.consensus.highConviction') : avgAgreement >= 55 ? t('pulse.consensus.moderateConviction') : t('pulse.consensus.lowConviction');
    const color = avgAgreement >= 70 ? 'var(--green)' : avgAgreement >= 55 ? 'var(--amber)' : 'var(--red)';
    return { avgAgreement, spread, label, color };
  }, [dynamicStances]);

  const regime = MACRO_REGIME;
  const regimeNotEstablished = /not established/i.test(regime.label || 'Not established');

  // PULSE-ADVICE (founder direction, 2026-10-10): a DESCRIPTIVE regime
  // readout — what the council's readings say, never what the user
  // should do. The investigation-not-advice contract; the prescriptive
  // positioning vocabulary of the old wording is pinned absent by
  // test/pulse.adviceVocabulary.test.ts.
  const regimeRead =
    consensus.spread >= 55
      ? 'High disagreement: the lenses read the current regime very differently across indicators.'
      : consensus.avgAgreement >= 65
      ? 'The readings converge on a constructive view of the current regime.'
      : "A mixed read: the lenses diverge across the current regime's indicators.";

  // The tab strip itself is shell-owned (lib/shell/subtabs.ts); ?tab= is the
  // single source of tab state (PulseTabSync + popstate above).

  const live = (k: string) => prices?.[k];
  const priceStr = (k: string, dp = 2) => {
    const p = safeNum(live(k)?.price ?? live(k)?.last ?? live(k)?.regularMarketPrice);
    if (p === null) return '—';
    return dp === 0 ? Math.round(p).toLocaleString() : p.toFixed(dp);
  };

  // v8.1 §4.C: the yield curve reads the ONE quote surface by its registry
  // tenor symbols (FRED US tenors + the IN 10Y proxy); the default tiles
  // payload does not carry them.
  const sectorRows: SectorRow[] = Array.isArray(breadth?.sectors) ? breadth.sectors : [];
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
  const lensAnchor = [
    safeNum(live('USD/INR')?.price) !== null ? `USD/INR ${priceStr('USD/INR', 4)}` : null,
    // the yield tenors come from the yield fetch, not the main symbol list — read the value from that quote
    safeNum(yieldQuotes?.['US10Y']?.price) !== null ? `US 10Y ${safeNum(yieldQuotes?.['US10Y']?.price)!.toFixed(2)}%` : null,
  ].filter(Boolean).join(' · ');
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
    if (!breadth) return 'CACHED';
    const generated = typeof breadth.generatedAt === 'string' ? Date.parse(breadth.generatedAt) : NaN;
    const stale = Number.isFinite(generated) && nowMs - generated > 90_000;
    return breadth.status === 'LIVE' && !stale ? 'LIVE' : 'CACHED';
  })();

  return (
    <div className="page-bg pulse-broadsheet">
      <Suspense fallback={null}>
        <PulseTabSync onTab={syncTab} />
      </Suspense>
      <div className="wrap">
        {/* HEADER */}
        <div className="stack">
          <div className="row" style={{ alignItems: 'flex-start' }}>
            <div style={{ minWidth: 0, flex: '1 1 360px' }}>
              <div className="row" style={{ gap: 7, justifyContent: 'flex-start' }}>
                <h1 className="serif" style={{ fontSize: 22, margin: 0, lineHeight: 1.2 }}>🌐 {t('pulse.title')}</h1>
                <Badge tone={mood.score === null ? 'nt' : 'sky'}>{mood.score === null ? 'MOOD UNAVAILABLE' : `CACHED · Mood ${mood.score}/100 ${mood.mood}`}</Badge>
              </div>
              <span className="page-title-note">· Macro indicators: editorial reference; reserves / current account / 10Y G-Sec overlay live World Bank + FRED stored observations (— until stored) — as-of shown per row</span>
              <p className="ks" style={{ margin: '4px 0 0' }}>{t('pulse.subtitle')}</p>
            </div>
            <Tile style={{ minWidth: 190, textAlign: 'right', flexShrink: 0 }}>
              <div className="lbl">{t('pulse.marketMood')}</div>
              <div className={`mono ${mood.score === null ? 'muted' : ''}`} style={{ fontSize: 26, fontWeight: 800, lineHeight: 1.1, color: mood.score === null ? undefined : mood.color }}>
                {mood.score === null ? '—' : mood.mood}
              </div>
              <div className="ks" style={{ marginTop: 4 }}>
                {mood.score === null ? '— UNAVAILABLE' : `${t('pulse.scoreLabel')}: ${mood.score}/100`}
              </div>
            </Tile>
          </div>

          <Tile variant="alt" style={{ borderLeft: `3px solid ${mood.color}`, padding: '10px 14px' }}>
            <div style={{ fontSize: 12.5, color: mood.color }}>⚡ {mood.description}</div>
          </Tile>

          {/* REGIME BANNER */}
          <Tile>
            <div className="row" style={{ alignItems: 'flex-start' }}>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div className="lbl">{t('pulse.currentMacroRegime')}</div>
                <div className="serif" style={{ fontSize: 18, color: 'var(--accent)', letterSpacing: 2, fontWeight: 700, marginTop: 4 }}>
                  {regime.label || 'Not established'}
                </div>
                <div style={{ marginTop: 6, fontSize: 12, color: 'var(--text-muted)' }}>Macro Regime: {regime.label || 'Not established'}</div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 6 }}>{regime.sublabel}</div>
                {/* P0-PARITY: the regime description and its historical analog
                    used to render ONLY in a second "CURRENT MACRO REGIME" card
                    under the lens bar — a duplicate of this banner. That card
                    is gone; both lines now live here, so no content was lost. */}
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.6, marginTop: 6 }}>{regime.description}</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                  {t('pulse.macro.historicalAnalog')}: {regime.historicalAnalog} ({regime.analogPeriod})
                </div>
              </div>

              <div style={{ textAlign: 'right', flexShrink: 0 }}>
                <div className="lbl">{t('pulse.consensusScore')}</div>
                <div className="mono" style={{ marginTop: 4, fontSize: 16, fontWeight: 800, color: 'var(--info-cyan)' }}>
                  {regimeNotEstablished
                    ? '— UNAVAILABLE'
                    : `${consensus.avgAgreement} / 100 · Disagreement Index: ${consensus.spread}`}
                </div>
                <div style={{ marginTop: 6, fontSize: 12, color: 'var(--text-secondary)' }}>
                  {regimeNotEstablished
                    ? 'Council Consensus withheld while the macro regime is not established'
                    : `Council Consensus · ${consensus.label}`}
                </div>
              </div>
            </div>

            {/* P1-7 (live audit 2026-12-28): when the consensus score is
                UNAVAILABLE the filled bar and the "mixed read" prose must
                not render either — a 25-30% green bar under "— UNAVAILABLE"
                read as a measurement. */}
            {!regimeNotEstablished && (
              <div style={{ marginTop: 14, height: 8, background: 'var(--surface-3)', borderRadius: 999, overflow: 'hidden' }}>
                <div style={{ width: Math.min(100, Math.max(0, consensus.spread)) + '%', height: '100%', background: consensus.spread >= 55 ? 'var(--neg-fg)' : consensus.spread >= 35 ? 'var(--warn-fg)' : 'var(--accent)', borderRadius: 999 }} />
              </div>
            )}

            <div style={{ marginTop: 14, fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.7 }}>
              {regimeNotEstablished ? (
                <>Council regime read withheld while the macro regime is not established — no consensus score is shown rather than a partial one.</>
              ) : (
                <><span className="pos" style={{ fontWeight: 700 }}>{t('pulse.councilRegimeRead')}</span> {regimeRead}</>
              )}
            </div>
          </Tile>

          {/* LENS — the shared Economist Lens; it reframes the takeaways on every analytical tab below. */}
          <div className="stack" style={{ gap: 8 }}>
            <EconomistLens value={activeLens} onChange={setActiveLens} />
            {lensAnchor ? <div className="ks mono" style={{ fontSize: 11 }}>{lensAnchor}</div> : null}
          </div>
        </div>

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
              activeLens={activeLens}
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
              fxMatrix={CURRENCY_SENSITIVITY}
              fxBase={fxBase}
              fxBaseObservedAt={typeof live('USD/INR')?.observedAt === 'string' ? (live('USD/INR')?.observedAt as string) : null}
              regimeEstablished={!regimeNotEstablished}
            />
          )}

          {/* CURRENCY (kept under Macro & Brief): the observed FX pair rates.
              This tile is the HYD-PINS first-byte contract (test/smoke/
              ssr-content.spec.ts + hydration-pins.spec.ts pin its honest
              unavailable state on /pulse?tab=macro) and the forex data's home
              until the sibling Global tab (which the locked design gives the
              forex sub-view to) lands; it rides the same /api/pulse/currency
              fetch the page has always made. */}
          {tab === 'macro' && (
            <Tile>
              <SectionHead title={t('pulse.macro.currencyImpact')} sub="daily reference rates and observed market quotes carry their own stamps" />
              {/* Round-5 audit (finding 17): this grid used to render as an
                  EMPTY section when the live currency fetch failed (state
                  stayed null and the map produced nothing). An explicit
                  unavailable state beats a silently blank section. */}
              {(currencies === null) ? (
                fxStarted ? (
                  <div className="ks mono">Fetching live currency rates…</div>
                ) : (
                  /* HYD-PINS: the pre-hydration (no-JS) first byte — live
                     FX needs the browser's fetch; the honest state, never
                     a stranding loading promise. */
                  <div className="ks mono">Live currency rates unavailable right now — nothing is shown rather than made-up numbers.</div>
                )
              ) : currencies.length === 0 || currencies.every((c: { error?: boolean }) => c.error) ? (
                <div className="ks mono">Live currency rates unavailable right now — nothing is shown rather than made-up numbers.</div>
              ) : (
              <div className="g4">
                {currencies.filter((c: { error?: boolean }) => !c.error).map((c: any) => {
                  // R9 §17: color only from a REAL change observation.
                  const cpct = safeNum(c.changePct);
                  const pos = cpct !== null ? cpct >= 0 : null;
                  const col = pos === null ? 'var(--text-muted)' : pos ? 'var(--neg-fg)' : 'var(--accent)';
                  const rate = safeNum(c.rate);
                  return (
                    <Kpi
                      key={c.pair}
                      label={c.pair}
                      value={rate !== null ? rate.toFixed(4) : null}
                      small
                      hint={
                        <>
                          <span className="mono" style={{ color: col, fontWeight: 700 }}>
                            {formatSignedPctSmart(cpct)}
                            {' '}
                            {(safeNum(c.change) !== null) ? '(' + (pos ? '+' : '') + Number(c.change).toFixed(4) + ')' : ''}
                          </span>
                          <div style={{ marginTop: 4 }}>{c.signal || ''}</div>
                          <div className="mono" style={{ fontSize: 10.5, marginTop: 4 }}>
                            {t('pulse.macro.trendLabel')}: {c.trend || '—'} · {t('pulse.macro.volLabel')}: {c.volatility || '—'}
                          </div>
                        </>
                      }
                    />
                  );
                })}
              </div>
              )}
            </Tile>
          )}

          {/* SECTORS — breadth + rotation, one tab (the legacy rotation pane;
              PR3 rebuilds it on the locked design). */}
          {tab === 'sectors' && (
            <div className="stack">
              <Tile variant="alt">
                <h2 className="serif" style={{ fontSize: 17 }}>🔄 {t('pulse.rotation.title')}</h2>
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.6, marginTop: 6 }}>{t('pulse.rotation.description')}</div>
              </Tile>

              {regimeNotEstablished ? (
                <Hint title="Sector rotation scores withheld">
                  Sector rotation scores are withheld while the macro regime is not established ({regime.sublabel}). No sector consensus, spread or bias is shown rather than unverified drivers.
                </Hint>
              ) : (
              <ScrollRegion label="Sector rotation table">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>{t('pulse.rotation.tableHeaders.sector')}</th>
                      <th className="r">🏛️ {t('pulse.rotation.tableHeaders.hayek')}</th>
                      <th className="r">📊 {t('pulse.rotation.tableHeaders.friedman')}</th>
                      <th className="r">⚙️ {t('pulse.rotation.tableHeaders.keynes')}</th>
                      <th className="r">{t('pulse.rotation.tableHeaders.consensus')}</th>
                      <th className="r">{t('pulse.rotation.tableHeaders.spread')}</th>
                      <th>{t('pulse.rotation.tableHeaders.bias')}</th>
                      <th>{t('pulse.rotation.tableHeaders.driver')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {SECTOR_ROTATION.map((s: any) => {
                      const spreadTone = s.spread >= 50 ? 'neg' : s.spread >= 30 ? 'warn' : 'pos';
                      const scoreTone = (score: number) => (score >= 70 ? 'pos' : score >= 55 ? 'warn' : 'neg');
                      return (
                        <tr key={s.sector}>
                          <td><strong>{s.icon} {s.sector}</strong></td>
                          <td className={`r ${scoreTone(s.hayek.score)}`}>{s.hayek.score}<div className="ks" style={{ fontSize: 10 }}>{s.hayek.stance}</div></td>
                          <td className={`r ${scoreTone(s.friedman.score)}`}>{s.friedman.score}<div className="ks" style={{ fontSize: 10 }}>{s.friedman.stance}</div></td>
                          <td className={`r ${scoreTone(s.keynes.score)}`}>{s.keynes.score}<div className="ks" style={{ fontSize: 10 }}>{s.keynes.stance}</div></td>
                          <td className={`r ${scoreTone(s.consensus)}`} style={{ fontSize: 15 }}>{s.consensus}</td>
                          <td className={`r ${spreadTone}`}>{s.spread}</td>
                          <td><Badge tone={s.forwardBias === 'Neutral' ? 'nt' : 'sky'}>{s.forwardBias}</Badge></td>
                          <td className="ks">{s.keyMacroDriver}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </ScrollRegion>
              )}

              <RRGChart input={{ sectors: sectorRows, benchmark: benchRow }} generatedAt={breadth?.generatedAt} />
              <SectorBars sectors={sectorRows} status={breadthStatus} generatedAt={breadth?.generatedAt} />
            </div>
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
              fxMatrix={CURRENCY_SENSITIVITY}
            />
          )}

          {/* BREADTH (legacy pane, kept mounted under Sectors). */}
          {tab === 'sectors' && (
            <div className="stack">
              <div className="g4">
                {/* P0-7: counts AND ratio derive from the ONE classified
                    set (breadth.breadth, incl. NIFTY 50) via the pure
                    face helper — never recount the 11 sector rows, which
                    printed 6/4 beside a 7/4 ratio. R9 §17: unknown indices
                    stay counted as unknown, never as "unchanged". */}
                {(() => {
                  const f = breadthCountsFace(breadth?.breadth);
                  return (
                    <>
                      <Kpi label={t('pulse.breadth.advancing')} value={f.advances} valueClass="pos" badge={<Badge tone="sky">{breadthStatus}</Badge>} />
                      <Kpi label={t('pulse.breadth.declining')} value={f.declines} valueClass="neg" />
                      <Kpi label={t('pulse.breadth.unchanged')} value={f.unchanged} />
                      {f.unknown > 0 && (
                        <Kpi label={t('pulse.breadth.unknown')} value={String(f.unknown)} valueClass="muted" />
                      )}
                      <Kpi label={t('pulse.breadth.adRatio')} value={breadthCountsFace(breadth?.breadth).adRatio} valueClass="warn" hint="sector indices · advances ÷ declines" />
                    </>
                  );
                })()}
              </div>
              <BreadthDonut equity={breadth?.equityBreadth} indexLevel={breadth?.breadth} status={breadthStatus} generatedAt={breadth?.generatedAt} />
              <Tile>
                <SectionHead title={`📊 ${t('pulse.breadth.sectorMovesTitle')}`} sub={`${breadthStatus}${Array.isArray(breadth?.sectors) ? ` · ${breadth.sectors.length} sector rows` : ''}`} />
                <ScrollRegion label="Sector moves table">
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>{t('pulse.breadth.tableHeaders.sector')}</th>
                        <th className="r">{t('pulse.breadth.tableHeaders.last')}</th>
                        <th className="r">{t('pulse.breadth.tableHeaders.change')}</th>
                        <th className="r">{t('pulse.breadth.tableHeaders.high')}</th>
                        <th className="r">{t('pulse.breadth.tableHeaders.low')}</th>
                        <th className="r">{t('pulse.breadth.tableHeaders.open')}</th>
                        <th className="r">{t('pulse.breadth.tableHeaders.prevClose')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(sectorRows as Array<SectorRow & Record<string, unknown>>).map((s) => {
                        // R9 §17: missing change → '—' with no color claim.
                        const pct = safeNum(s.changePct);
                        const col = pct === null ? 'muted' : pct >= 0 ? 'pos' : 'neg';
                        const f = (v: unknown) => (safeNum(v) !== null ? Number(v).toFixed(2) : '—');
                        return (
                          <tr key={s.sector}>
                            <td><strong>{s.sector}</strong></td>
                            <td className="r ks">{f(s.last)}</td>
                            <td className={`r ${col}`} style={{ fontWeight: 800 }}>{pctOrDash(pct)}</td>
                            <td className="r muted">{f(s.high)}</td>
                            <td className="r muted">{f(s.low)}</td>
                            <td className="r muted">{f(s.open)}</td>
                            <td className="r muted">{f(s.prevClose)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </ScrollRegion>
              </Tile>
              <LensReads reads={lensTakeaway(activeLens, lensContext)} lens={activeLens} />
            </div>
          )}

          {/* BLOCK DEALS — pulse-macro-deals-evidence (PR 3 of 3): the locked
              mockup's TAB 5 — one AS-OF stamp, KPIs that match the Overview's
              block-deals mention exactly (the same single-snapshot payload,
              never a second fetch), and the 7-column table. */}
          {tab === 'deals' && (
            <DealsTab blocks={blocks} />
          )}

          {/* GLOBAL — world markets is a distinct route (/pulse/markets), kept
              reachable here until PR2 rebuilds the Global tab (crypto and
              forex keep their own routes; their strip entries folded into
              the six). */}
          {tab === 'global' && (
            <Tile variant="hero" style={{ textAlign: 'center', padding: '26px 18px' }}>
              <h2 className="serif" style={{ fontSize: 18 }}>World Markets Command Center is a distinct route.</h2>
              <Link href="/pulse/markets" className="btn-ghost primary" style={{ marginTop: 12 }}>Open World Markets →</Link>
            </Tile>
          )}
        </div>

        {/* FOOTER */}
        <div className="ks mono" style={{ textAlign: 'center', fontSize: 10, letterSpacing: 1, marginTop: 40, paddingTop: 20, borderTop: '1px solid var(--border-subtle)' }}>
          NOT INVESTMENT ADVICE · EDUCATIONAL SIMULATION · RISHI TERMINAL
        </div>
      </div>
    </div>
  );
}
