'use client';

export const dynamic = 'force-dynamic';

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
  getDailyBrief as getDailyBrief_EN,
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
import { YieldCurveChart } from '../../components/pulse/YieldCurveChart';
import { FxShockSlider } from '../../components/pulse/FxShockSlider';
import { lensTakeaway, type LensContext } from '../../lib/pulse/lens';
import { observedChangePct } from '../../lib/pulse/overviewChange';
import { LENS_LABEL, parseLensKey, type LensKey } from '../../lib/economistLens';
import { pctOrDash } from '../../lib/storybook/facts';
import { buildYieldCurve, type QuoteLike } from '../../lib/pulse/yieldCurve';
import { buildRrgBoard } from '../../lib/pulse/rrg';
import { pulseRegistryEntries } from '../../lib/pulse/registry';
import { useMetricRegistryPublisher } from '../../components/v81/registryStore';

import {
  CURRENCY_SENSITIVITY as CURRENCY_SENSITIVITY_HI,
  getDailyBrief as getDailyBrief_HI,
} from '../../data/economyPlus/macroData.hi';

import {
  CURRENCY_SENSITIVITY as CURRENCY_SENSITIVITY_BN,
  getDailyBrief as getDailyBrief_BN,
} from '../../data/economyPlus/macroData.bn';

import {
  CURRENCY_SENSITIVITY as CURRENCY_SENSITIVITY_MR,
  getDailyBrief as getDailyBrief_MR,
} from '../../data/economyPlus/macroData.mr';

import {
  CURRENCY_SENSITIVITY as CURRENCY_SENSITIVITY_TE,
  getDailyBrief as getDailyBrief_TE,
} from '../../data/economyPlus/macroData.te';

import {
  CURRENCY_SENSITIVITY as CURRENCY_SENSITIVITY_TA,
  getDailyBrief as getDailyBrief_TA,
} from '../../data/economyPlus/macroData.ta';
import { MARKETS_TABS } from '../../lib/shell/subtabs';

type PulseTab =
  | 'overview'
  | 'macro'
  | 'rotation'
  | 'evidence'
  | 'currency'
  | 'brief'
  | 'breadth'
  | 'blocks'
  | 'markets';

function isValidPulseTab(t: string | null): t is PulseTab {
  return (
    t === 'overview' ||
    t === 'macro' ||
    t === 'rotation' ||
    t === 'evidence' ||
    t === 'currency' ||
    t === 'brief' ||
    t === 'breadth' ||
    t === 'blocks' ||
    t === 'markets'
  );
}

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
    onTab(t && t.length > 0 ? t : 'macro');
  }, [searchParams, onTab]);
  return null;
}

export default function MarketPulsePage() {
  const { t, locale } = useLanguage();

  // Select data based on locale
  // Select data based on locale (all 6 languages)
  // AUDIT 2026-12-27: stance, sector-rotation and correlation commentary was
  // written before the Dec 2026 RBI hike and is withdrawn in every locale until
  // it is rewritten from current sourced data.
  const WITHDRAWN_VIEW: any[] = [];
  const localeDataMap: Record<string, any> = {
    en: { MACRO_REGIME: MACRO_REGIME_EN, MACRO_INDICATORS: MACRO_INDICATORS_EN, PHILOSOPHER_STANCES: WITHDRAWN_VIEW, SECTOR_ROTATION: WITHDRAWN_VIEW, HISTORICAL_CORRELATIONS: WITHDRAWN_VIEW, CURRENCY_SENSITIVITY: CURRENCY_SENSITIVITY_EN, getDailyBrief: getDailyBrief_EN },
    hi: { MACRO_REGIME: MACRO_REGIME_EN, MACRO_INDICATORS: MACRO_INDICATORS_EN, /* AUDIT 2026-12-27: stale macro figures withdrawn in every locale; English sourced values (C10) */ PHILOSOPHER_STANCES: WITHDRAWN_VIEW, SECTOR_ROTATION: WITHDRAWN_VIEW, HISTORICAL_CORRELATIONS: WITHDRAWN_VIEW, CURRENCY_SENSITIVITY: CURRENCY_SENSITIVITY_HI, getDailyBrief: getDailyBrief_HI },
    bn: { MACRO_REGIME: MACRO_REGIME_EN, MACRO_INDICATORS: MACRO_INDICATORS_EN, /* AUDIT 2026-12-27: stale macro figures withdrawn in every locale; English sourced values (C10) */ PHILOSOPHER_STANCES: WITHDRAWN_VIEW, SECTOR_ROTATION: WITHDRAWN_VIEW, HISTORICAL_CORRELATIONS: WITHDRAWN_VIEW, CURRENCY_SENSITIVITY: CURRENCY_SENSITIVITY_BN, getDailyBrief: getDailyBrief_BN },
    mr: { MACRO_REGIME: MACRO_REGIME_EN, MACRO_INDICATORS: MACRO_INDICATORS_EN, /* AUDIT 2026-12-27: stale macro figures withdrawn in every locale; English sourced values (C10) */ PHILOSOPHER_STANCES: WITHDRAWN_VIEW, SECTOR_ROTATION: WITHDRAWN_VIEW, HISTORICAL_CORRELATIONS: WITHDRAWN_VIEW, CURRENCY_SENSITIVITY: CURRENCY_SENSITIVITY_MR, getDailyBrief: getDailyBrief_MR },
    te: { MACRO_REGIME: MACRO_REGIME_EN, MACRO_INDICATORS: MACRO_INDICATORS_EN, /* AUDIT 2026-12-27: stale macro figures withdrawn in every locale; English sourced values (C10) */ PHILOSOPHER_STANCES: WITHDRAWN_VIEW, SECTOR_ROTATION: WITHDRAWN_VIEW, HISTORICAL_CORRELATIONS: WITHDRAWN_VIEW, CURRENCY_SENSITIVITY: CURRENCY_SENSITIVITY_TE, getDailyBrief: getDailyBrief_TE },
    ta: { MACRO_REGIME: MACRO_REGIME_EN, MACRO_INDICATORS: MACRO_INDICATORS_EN, /* AUDIT 2026-12-27: stale macro figures withdrawn in every locale; English sourced values (C10) */ PHILOSOPHER_STANCES: WITHDRAWN_VIEW, SECTOR_ROTATION: WITHDRAWN_VIEW, HISTORICAL_CORRELATIONS: WITHDRAWN_VIEW, CURRENCY_SENSITIVITY: CURRENCY_SENSITIVITY_TA, getDailyBrief: getDailyBrief_TA },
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
  const HISTORICAL_CORRELATIONS = localeData.HISTORICAL_CORRELATIONS;
  const CURRENCY_SENSITIVITY = localeData.CURRENCY_SENSITIVITY;
  const getDailyBrief = localeData.getDailyBrief;

  const [tab, setTab] = useState<PulseTab>('macro');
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
    if (isValidPulseTab(raw)) setTab(raw);
  }, []);
  // Deep-link tabs via ?tab= (shell Row 2 owns the strip).

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPop = () => {
      const t = new URLSearchParams(window.location.search).get('tab');
      if (isValidPulseTab(t)) setTab(t);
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
  const brief = getDailyBrief();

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
  const pctStr = (k: string) => {
    const q = live(k);
    // v8.1: no usable price observation → no change claim (rule 16: null is
    // not 0).
    if (safeNum(q?.price ?? q?.last ?? q?.regularMarketPrice) === null) return '';
    // P0 (2027-01-01): the observed change comes from the ONE extraction —
    // the same canonical changePercent24h channel the shell ticker reads,
    // so one wire prints one percent on both surfaces. A price with no
    // disclosed change is not a 0% day: the helper answers null and the
    // tile renders '—'.
    const p = observedChangePct(q);
    if (p === null || !Number.isFinite(p)) return '';
    const r = Math.round(p * 100) / 100;
    // never print "-0.00%" (the prototype's KPI mismatch defect)
    return (r > 0 ? '+' : r < 0 ? '−' : '') + Math.abs(r).toFixed(2) + '%';
  };
  const toneFor = (k: string, weakIsBad = false) => {
    const p = getPct(live(k));
    if (!Number.isFinite(p) || p === 0) return 'var(--text-muted)';
    const up = p > 0;
    return (up !== weakIsBad) ? 'var(--accent)' : 'var(--neg-fg)';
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
    <div className="page-bg">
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
                <Badge tone="em">All {MARKETS_TABS.length} tabs</Badge>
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

          {/* OVERVIEW */}
          {tab === 'overview' && (
            <div className="stack">
              <div className="g4">
                <Kpi label="NIFTY 50" value={priceStr('NIFTY50', 2)} hint={<span style={{ color: toneFor('NIFTY50') }}>{pctStr('NIFTY50') || '—'}</span>} />
                <Kpi label="SENSEX" value={priceStr('SENSEX', 2)} hint={<span style={{ color: toneFor('SENSEX') }}>{pctStr('SENSEX') || '—'}</span>} />
                <Kpi label="BANK NIFTY" value={priceStr('BANK_NIFTY', 2)} hint={<span style={{ color: toneFor('BANK_NIFTY') }}>{pctStr('BANK_NIFTY') || '—'}</span>} />
                <Kpi label="USD/INR" value={priceStr('USD/INR', 4)} hint={<span style={{ color: toneFor('USD/INR', true) }}>{pctStr('USD/INR') || '—'}</span>} />
                <Kpi label="GOLD" value={priceStr('GOLD', 2)} hint={<span style={{ color: toneFor('GOLD') }}>{pctStr('GOLD') || '—'}</span>} />
                <Kpi label="BTC" value={priceStr('BTC', 0)} hint={<span style={{ color: toneFor('BTC') }}>{pctStr('BTC') || '—'}</span>} />
                {/* P0-1 (live audit 2027-01-01): the Overview tile rides the
                    ONE face (breadthCountsFace) — the old raw truthy-checked
                    String( ) print showed "10" where the Breadth tab showed
                    "10.00", and a real observed 0.00 (all indices declining)
                    was truthy-filtered to "—". Same face, both tabs (rule 14). */}
                <Kpi
                  label={t('pulse.overview.breadthLabel')}
                  value={breadthCountsFace(breadth?.breadth).adRatio}
                  badge={<Badge tone="am">A/D</Badge>}
                  hint={<button type="button" className="btn-ghost" style={{ minHeight: 28, padding: '2px 8px', fontSize: 11 }} onClick={() => setTab('breadth')}>{t('pulse.tabs.breadth')} →</button>}
                />
                <Kpi
                  label={t('pulse.overview.blockDealsLabel')}
                  value={blocks?.count ? String(blocks.count) : null}
                  hint={blocks?.timestamp ? String(blocks.timestamp) : '—'}
                  badge={<button type="button" className="btn-ghost" style={{ minHeight: 28, padding: '2px 8px', fontSize: 11 }} onClick={() => setTab('blocks')}>{t('pulse.tabs.blocks')} →</button>}
                />
              </div>

              <div className="g2" style={{ alignItems: 'start' }}>
                <SectorBars sectors={sectorRows} status={breadthStatus} generatedAt={breadth?.generatedAt} />
                <BreadthDonut equity={breadth?.equityBreadth} indexLevel={breadth?.breadth} status={breadthStatus} generatedAt={breadth?.generatedAt} />
              </div>

              <YieldCurveChart quotes={yieldQuotes} nowMs={nowMs} />
              <LensReads reads={lensTakeaway(activeLens, lensContext)} lens={activeLens} />
            </div>
          )}

          {/* MACRO */}
          {tab === 'macro' && (
            <div className="stack">
              {/* P0-PARITY: the duplicate "CURRENT MACRO REGIME" card that stood
                  here (below the lens bar) is removed — the regime banner above
                  the lens bar now carries its label, sublabel, description and
                  historical analog. The indicator grid below is unchanged. */}
              {regimeNotEstablished && (
                <Hint title="Regime Not Established — Withdrawn Out-of-Cycle Indicators">
                  RBI Repo Rate, CPI, Core CPI, WPI, M3, Govt Debt/GDP &amp; 10Y G-Sec stay honestly blank until newer datable releases arrive — never estimated ({regime.sublabel}).
                </Hint>
              )}
              <div className="g4">
                {MACRO_INDICATORS_LIVE.map((ind: any) => (
                  <Kpi
                    key={ind.label}
                    label={ind.label}
                    value={ind.value === '—' ? null : `${ind.value} ${ind.unit}`.trim()}
                    valueClass={ind.signal === 'bullish' ? 'pos' : ind.signal === 'bearish' ? 'neg' : 'warn'}
                    hint={
                      <>
                        <div style={{ lineHeight: 1.5 }}>{ind.description}</div>
                        <div className="mono" style={{ marginTop: 6, fontSize: 10.5 }}>
                          {t('pulse.macro.asOfLabel')} {ind.asOf}{ind.trendValue ? ` \u00B7 ${ind.trendValue}` : ''}
                        </div>
                      </>
                    }
                  />
                ))}
              </div>

              {/* World Bank annual reference indicators (licence register:
                  world-bank-macro, publicSurface). Fed by #527's canonical
                  fetcher via /api/macro/worldbank; every value carries its
                  statistical year — annual observations, never current
                  prints. Distinct from the static reference grid above. */}
              <Tile>
                <SectionHead title="Annual indicators — World Bank" sub="annual observations · latest statistical year shown" />
                {wbMacro && wbMacro.indicators.length > 0 ? (
                  <>
                    <div className="g4">
                      {wbMacro.indicators.map((ind) => (
                        <Kpi
                          key={ind.code}
                          label={ind.label}
                          small
                          value={`${Number(ind.value).toFixed(ind.unit === 'USD Bn' ? 1 : 2)} ${ind.unit}`}
                          badge={<Badge tone="em">Annual Cycle OK</Badge>}
                          hint={`Statistical year ${ind.year}`}
                        />
                      ))}
                    </div>
                    <div className="ks mono" style={{ marginTop: 10, fontSize: 10.5 }}>
                      Source: {wbMacro.attribution} · annual observations, latest year shown
                    </div>
                  </>
                ) : wbDone ? (
                  <Hint>Annual World Bank indicators unavailable right now — nothing is shown rather than made-up numbers.</Hint>
                ) : null}
              </Tile>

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
              <LensReads reads={lensTakeaway(activeLens, lensContext)} lens={activeLens} />
            </div>
          )}

          {/* ROTATION — the four-quadrant board (SIMULATED proxy over observed sector values). */}
          {tab === 'rotation' && (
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
              <LensReads reads={lensTakeaway(activeLens, lensContext)} lens={activeLens} />
            </div>
          )}

          {/* EVIDENCE — honest empty state until verified ledger outcomes exist. */}
          {tab === 'evidence' && (
            <div className="stack">
              <Tile variant="alt">
                <h2 className="serif" style={{ fontSize: 17 }}>📚 {t('pulse.evidence.title')}</h2>
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.6, marginTop: 6 }}>{t('pulse.evidence.description')}</div>
              </Tile>

              {HISTORICAL_CORRELATIONS.filter((c: any) => activeLens === 'none' ? true : activeLens === 'all' || c.philosopher === LENS_LABEL[activeLens] || c.philosopher === 'All').every((c: any) => c.winRate === null && c.avgReturn === null && c.instances === null) && (
                <Hint title="Zero Fabricated Win Rates">
                  Statistics unavailable — no verified ledger outcomes are recorded yet, so win rate / average return / instances render as an em dash (missing data, never zero).
                </Hint>
              )}
              <div className="g2">
                {HISTORICAL_CORRELATIONS
                  .filter((c: any) => activeLens === 'none' ? true : activeLens === 'all' || c.philosopher === LENS_LABEL[activeLens] || c.philosopher === 'All')
                  .map((c: any) => (
                  <Tile key={c.id} tone="sky">
                    {c.regimeMatch && !/not established/i.test(regime.label || '') && (
                      <div className="row" style={{ marginBottom: 6 }}><Badge tone="em">✓ {t('pulse.evidence.regimeMatch')}</Badge></div>
                    )}
                    <div style={{ fontSize: 13.5, fontWeight: 700, lineHeight: 1.4, marginBottom: 10 }}>{c.title}</div>
                    <div className="g3" style={{ marginBottom: 10 }}>
                      <Kpi small label={t('pulse.evidence.winRate')} value={c.winRate === null ? null : c.winRate + '%'} />
                      <Kpi small label={t('pulse.evidence.avg')} value={c.avgReturn === null ? null : c.avgReturn} />
                      <Kpi small label={t('pulse.evidence.instances')} value={c.instances === null ? null : c.instances} />
                    </div>
                    <div className="ks" style={{ marginBottom: 6 }}><strong>{t('pulse.evidence.conditionLabel')} </strong>{c.condition}</div>
                    <div className="ks" style={{ marginBottom: 10 }}><strong>{t('pulse.evidence.outcomeLabel')} </strong>{c.outcome === '' ? 'Unavailable — no verified ledger outcomes yet.' : c.outcome}</div>
                    <div className="row">
                      <Badge tone="nt">{c.confidence === null ? 'Unavailable' : c.confidence + ' ' + t('pulse.evidence.confidenceSuffix')}</Badge>
                      <span className="ks">{c.philosopher}</span>
                    </div>
                  </Tile>
                ))}
              </div>
            </div>
          )}

          {/* CURRENCY — sensitivity matrix (heuristic) + the shock slider calculated from it. */}
          {tab === 'currency' && (
            <div className="stack">
              <Tile variant="alt">
                <h2 className="serif" style={{ fontSize: 17 }}>💱 {t('pulse.currency.title')}</h2>
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.6, marginTop: 6 }}>{t('pulse.currency.description')}</div>
              </Tile>

              <Tile>
                <div className="row" style={{ marginBottom: 8 }}>
                  <h2>Currency Sensitivity Matrix</h2>
                  <Badge tone="nt">Heuristic ±1% INR</Badge>
                </div>
                <ScrollRegion label="Currency sensitivity matrix">
                  <table className="tbl" style={{ minWidth: 560 }}>
                    <thead>
                      <tr>
                        <th>{t('pulse.currency.tableHeaders.sector')}</th>
                        <th className="r">{t('pulse.currency.tableHeaders.rev')}</th>
                        <th className="r">{t('pulse.currency.tableHeaders.cost')}</th>
                        <th className="r pos">{t('pulse.currency.tableHeaders.inrWeak')}</th>
                        <th className="r neg">{t('pulse.currency.tableHeaders.inrStrong')}</th>
                        <th>{t('pulse.rotation.tableHeaders.bias')}</th>
                        <th>{t('pulse.currency.tableHeaders.examples')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {CURRENCY_SENSITIVITY.map((s: any) => (
                        <tr key={s.sector}>
                          <td><strong>{s.icon} {s.sector}</strong></td>
                          <td className="r ks">{s.revenueExposure}</td>
                          <td className="r ks">{s.costExposure}</td>
                          <td className={`r ${s.inrDepreciation1pct >= 0 ? 'pos' : 'neg'}`}>{(s.inrDepreciation1pct >= 0 ? '+' : '') + s.inrDepreciation1pct.toFixed(1) + '%'}</td>
                          <td className={`r ${s.inrAppreciation1pct >= 0 ? 'pos' : 'neg'}`}>{(s.inrAppreciation1pct >= 0 ? '+' : '') + s.inrAppreciation1pct.toFixed(1) + '%'}</td>
                          <td><Badge tone={s.netBias === 'Neutral' ? 'nt' : 'sky'}>{s.netBias}</Badge></td>
                          <td className="ks">{s.examples.join(' · ')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </ScrollRegion>
              </Tile>

              <FxShockSlider matrix={CURRENCY_SENSITIVITY} baseUsdInr={fxBase} baseObservedAt={live('USD/INR')?.observedAt} />
              <LensReads reads={lensTakeaway(activeLens, lensContext)} lens={activeLens} />
            </div>
          )}

          {/* DAILY BRIEF — static reference, reframed by the lens. */}
          {tab === 'brief' && (
            <div className="stack">
              <Tile variant="hero">
                <div className="lbl">{brief.date}</div>
                <h2 className="serif" style={{ fontSize: 18, margin: '4px 0 8px' }}>📰 {brief.headline}</h2>
                <div className="ks">{brief.regimeLabel}</div>
              </Tile>
              <div className="g2">
                {brief.sections
                  .filter((s: any) => activeLens === 'all' || !s.philosopher || s.philosopher === LENS_LABEL[activeLens])
                  .map((s: any, i: number) => (
                  <Tile key={i} tone={s.philosopher === 'Hayek' ? 'pu' : s.philosopher === 'Friedman' ? 'em' : s.philosopher === 'Keynes' ? 'am' : 'sky'}>
                    <div className="row" style={{ marginBottom: 8 }}>
                      <h3 style={{ fontSize: 13.5 }}>{s.icon} {s.title}</h3>
                      {s.philosopher && <Badge tone="nt">{s.philosopher}</Badge>}
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.7 }}>{s.content}</div>
                  </Tile>
                ))}
              </div>
              <Tile variant="alt">
                <div className="lbl sky" style={{ marginBottom: 6 }}>Economist Note (Static Reference)</div>
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.7 }}>
                  Friedman lens: Money supply relative to nominal GDP matters; policy lags are long and variable. A stated principle, not a reading of today&apos;s data.
                </div>
              </Tile>
              <LensReads reads={lensTakeaway(activeLens, lensContext)} lens={activeLens} />
            </div>
          )}

          {/* BREADTH */}
          {tab === 'breadth' && (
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
                      <Kpi label={t('pulse.breadth.adRatio')} value={f.adRatio} valueClass="warn" hint="sector indices · advances ÷ declines — the same face as the Overview tile" />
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

          {/* BLOCK DEALS */}
          {tab === 'blocks' && (
            <div className="stack">
              <Tile variant="alt" style={{ borderColor: 'var(--warn-border)' }}>
                <div className="row">
                  <h2>💎 NSE Block Deals</h2>
                  <Badge tone="nt">As of {blocks?.timestamp ? blocks.timestamp : '—'}</Badge>
                </div>
                <div className="ks" style={{ marginTop: 4 }}>{t('pulse.blocks.description')}</div>
                {/* PR-W2 (2026-12-26): the tab carries the provider's own
                    as-of — never a "live feed" claim without a timestamp
                    (the audit caught a Saturday rendering the live wording
                    with no observation date). */}
                <div className="ks mono" style={{ marginTop: 6, fontSize: 11 }}>
                  {blocks?.timestamp
                    ? `As of ${blocks.timestamp}`
                    : 'As of: unavailable — no fresh provider observation; nothing is estimated.'}
                </div>
              </Tile>
              <Tile>
                <ScrollRegion label="Block and bulk deals table">
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>{t('pulse.blocks.tableHeaders.symbol')}</th>
                        <th className="r">{t('pulse.blocks.tableHeaders.qty')}</th>
                        <th className="r">{t('pulse.blocks.tableHeaders.price')}</th>
                        <th className="r">{t('pulse.blocks.tableHeaders.value')}</th>
                        <th className="r">{t('pulse.blocks.tableHeaders.change')}</th>
                        <th>{t('pulse.blocks.tableHeaders.side')}</th>
                        <th>{t('pulse.blocks.tableHeaders.series')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(blocks?.deals || []).length === 0 && (
                        <tr><td colSpan={7} className="ks" style={{ padding: '16px 12px' }}>No block deals in the latest provider observation — the table is empty rather than padded with stale rows.</td></tr>
                      )}
                      {(blocks?.deals || []).map((d: any, i: number) => {
                        // R9 §17: a missing pchange renders '—' with no color
                        // claim; a missing side renders a neutral chip — never
                        // a manufactured green BUY.
                        const pct = safeNum(d.changePct);
                        const col = pct === null ? 'muted' : pct >= 0 ? 'pos' : 'neg';
                        return (
                          <tr key={d.symbol + '-' + i}>
                            <td><strong>{d.symbol}</strong></td>
                            <td className="r ks">{safeNum(d.quantity) !== null ? Number(d.quantity).toLocaleString('en-IN') : '—'}</td>
                            <td className="r ks">{safeNum(d.price) !== null ? '₹' + Number(d.price).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—'}</td>
                            <td className="r" style={{ fontWeight: 700 }}>{safeNum(d.value) !== null ? '₹' + Number(d.value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' Cr' : '—'}</td>
                            <td className={`r ${col}`} style={{ fontWeight: 800 }}>{pctOrDash(pct)}</td>
                            <td>
                              {d.side ? (
                                <Badge tone={d.side === 'ACCUMULATION' ? 'em' : 'rd'}>{d.side === 'ACCUMULATION' ? 'ACCUMULATION' : 'DISTRIBUTION'}</Badge>
                              ) : (
                                <span className="muted ks">—</span>
                              )}
                            </td>
                            <td className="ks">{d.series || ''}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </ScrollRegion>
                {/* PR-W2: an empty payload is an honest empty state, never a
                    silently blank grid pretending to be a live feed. */}
                {(blocks?.deals || []).length === 0 && (
                  <div className="hint-box ks" style={{ marginTop: 10 }}>
                    No block-deal observation in the provider payload — nothing is estimated.
                  </div>
                )}
              </Tile>
            </div>
          )}

          {/* WORLD MARKETS — a distinct route (/pulse/markets), reached from the shell sub-tab strip. */}
          {tab === 'markets' && (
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
