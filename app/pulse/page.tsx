'use client';

export const dynamic = 'force-dynamic';

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { WorldMarketsGrid } from '../../components/markets/WorldMarketsGrid';
import Link from 'next/link';
import { useLanguage } from '../../lib/language';
import { computePulseMood } from '../../lib/pulse/mood';
import { sectorBiasOf } from '@/lib/pulse/sectorBias';
import { evaluateRegimeCondition } from '@/lib/pulse/regimeCondition';
import {
  MACRO_REGIME as MACRO_REGIME_EN,
  MACRO_INDICATORS as MACRO_INDICATORS_EN,
  PHILOSOPHER_STANCES as PHILOSOPHER_STANCES_EN,
  SECTOR_ROTATION as SECTOR_ROTATION_EN,
  HISTORICAL_CORRELATIONS as HISTORICAL_CORRELATIONS_EN,
  CURRENCY_SENSITIVITY as CURRENCY_SENSITIVITY_EN,
  getDailyBrief as getDailyBrief_EN,
  deriveDynamicAgreement,
} from '../../data/economyPlus/macroData';

import {
  MACRO_REGIME as MACRO_REGIME_HI,
  MACRO_INDICATORS as MACRO_INDICATORS_HI,
  PHILOSOPHER_STANCES as PHILOSOPHER_STANCES_HI,
  SECTOR_ROTATION as SECTOR_ROTATION_HI,
  HISTORICAL_CORRELATIONS as HISTORICAL_CORRELATIONS_HI,
  CURRENCY_SENSITIVITY as CURRENCY_SENSITIVITY_HI,
  getDailyBrief as getDailyBrief_HI,
} from '../../data/economyPlus/macroData.hi';

import {
  MACRO_REGIME as MACRO_REGIME_BN,
  MACRO_INDICATORS as MACRO_INDICATORS_BN,
  PHILOSOPHER_STANCES as PHILOSOPHER_STANCES_BN,
  SECTOR_ROTATION as SECTOR_ROTATION_BN,
  HISTORICAL_CORRELATIONS as HISTORICAL_CORRELATIONS_BN,
  CURRENCY_SENSITIVITY as CURRENCY_SENSITIVITY_BN,
  getDailyBrief as getDailyBrief_BN,
} from '../../data/economyPlus/macroData.bn';

import {
  MACRO_REGIME as MACRO_REGIME_MR,
  MACRO_INDICATORS as MACRO_INDICATORS_MR,
  PHILOSOPHER_STANCES as PHILOSOPHER_STANCES_MR,
  SECTOR_ROTATION as SECTOR_ROTATION_MR,
  HISTORICAL_CORRELATIONS as HISTORICAL_CORRELATIONS_MR,
  CURRENCY_SENSITIVITY as CURRENCY_SENSITIVITY_MR,
  getDailyBrief as getDailyBrief_MR,
} from '../../data/economyPlus/macroData.mr';

import {
  MACRO_REGIME as MACRO_REGIME_TE,
  MACRO_INDICATORS as MACRO_INDICATORS_TE,
  PHILOSOPHER_STANCES as PHILOSOPHER_STANCES_TE,
  SECTOR_ROTATION as SECTOR_ROTATION_TE,
  HISTORICAL_CORRELATIONS as HISTORICAL_CORRELATIONS_TE,
  CURRENCY_SENSITIVITY as CURRENCY_SENSITIVITY_TE,
  getDailyBrief as getDailyBrief_TE,
} from '../../data/economyPlus/macroData.te';

import {
  MACRO_REGIME as MACRO_REGIME_TA,
  MACRO_INDICATORS as MACRO_INDICATORS_TA,
  PHILOSOPHER_STANCES as PHILOSOPHER_STANCES_TA,
  SECTOR_ROTATION as SECTOR_ROTATION_TA,
  HISTORICAL_CORRELATIONS as HISTORICAL_CORRELATIONS_TA,
  CURRENCY_SENSITIVITY as CURRENCY_SENSITIVITY_TA,
  getDailyBrief as getDailyBrief_TA,
} from '../../data/economyPlus/macroData.ta';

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

function StatBox({ label, value, sub, color, onClick }: {
  label: string; value: string; sub?: string; color?: string; onClick?: () => void;
}) {
  return (
    <div
      onClick={onClick}
      className="stat-unified"
      style={{ cursor: onClick ? 'pointer' : 'default' }}
    >
      <div className="stat-label">{label}</div>
      <div className="stat-value" style={{ color: color || 'var(--text-primary)' }}>
        {value}
      </div>
      {sub && <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 6 }}>{sub}</div>}
    </div>
  );
}

// HYD-PINS: the no-op subscription for the mounted-gate hydration
// detector — the snapshot never changes post-mount (false exists only
// server-side / pre-hydration; true only client-side), so there is
// nothing to subscribe to.
const noopSubscribe = () => () => {};

function SectionTitle({ emoji, title, color = 'var(--accent-gold)' }: { emoji: string; title: string; color?: string }) {
  return (
    <div className="section-header">
      <h2 className="section-header-title" style={{ color }}>
        <span style={{ marginRight: 10 }}>{emoji}</span>
        {title}
      </h2>
    </div>
  );
}

function safeNum(x: any): number | null {
  const n = typeof x === 'number' ? x : (typeof x === 'string' ? Number(x) : NaN);
  return Number.isFinite(n) ? n : null;
}

function getPct(x: any): number {
  if (!x) return 0;
  if (typeof x.changePercent === 'number') return x.changePercent;
  if (typeof x.percentChange === 'number') return x.percentChange;
  if (typeof x.pChange === 'number') return x.pChange;
  if (typeof x.change === 'number' && typeof x.price === 'number' && x.price !== 0) return (x.change / x.price) * 100;
  return 0;
}

/** AUDIT P0: the mood's index leg must distinguish "unobserved" (null)
 *  from a real 0% move — getPct's 0 default is for the other consumers. */
function getPctObserved(x: any): number | null {
  if (!x) return null;
  if (typeof x.changePercent === 'number') return x.changePercent;
  if (typeof x.percentChange === 'number') return x.percentChange;
  if (typeof x.pChange === 'number') return x.pChange;
  if (typeof x.change === 'number' && typeof x.price === 'number' && x.price !== 0) return (x.change / x.price) * 100;
  return null;
}

function clamp(n: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, n));
}

export default function MarketPulsePage() {
  const { t, locale } = useLanguage();

  // Select data based on locale
  // Select data based on locale (all 6 languages)
  const localeDataMap: Record<string, any> = {
    en: { MACRO_REGIME: MACRO_REGIME_EN, MACRO_INDICATORS: MACRO_INDICATORS_EN, PHILOSOPHER_STANCES: PHILOSOPHER_STANCES_EN, SECTOR_ROTATION: SECTOR_ROTATION_EN, HISTORICAL_CORRELATIONS: HISTORICAL_CORRELATIONS_EN, CURRENCY_SENSITIVITY: CURRENCY_SENSITIVITY_EN, getDailyBrief: getDailyBrief_EN },
    hi: { MACRO_REGIME: MACRO_REGIME_HI, MACRO_INDICATORS: MACRO_INDICATORS_HI, PHILOSOPHER_STANCES: PHILOSOPHER_STANCES_HI, SECTOR_ROTATION: SECTOR_ROTATION_HI, HISTORICAL_CORRELATIONS: HISTORICAL_CORRELATIONS_HI, CURRENCY_SENSITIVITY: CURRENCY_SENSITIVITY_HI, getDailyBrief: getDailyBrief_HI },
    bn: { MACRO_REGIME: MACRO_REGIME_BN, MACRO_INDICATORS: MACRO_INDICATORS_BN, PHILOSOPHER_STANCES: PHILOSOPHER_STANCES_BN, SECTOR_ROTATION: SECTOR_ROTATION_BN, HISTORICAL_CORRELATIONS: HISTORICAL_CORRELATIONS_BN, CURRENCY_SENSITIVITY: CURRENCY_SENSITIVITY_BN, getDailyBrief: getDailyBrief_BN },
    mr: { MACRO_REGIME: MACRO_REGIME_MR, MACRO_INDICATORS: MACRO_INDICATORS_MR, PHILOSOPHER_STANCES: PHILOSOPHER_STANCES_MR, SECTOR_ROTATION: SECTOR_ROTATION_MR, HISTORICAL_CORRELATIONS: HISTORICAL_CORRELATIONS_MR, CURRENCY_SENSITIVITY: CURRENCY_SENSITIVITY_MR, getDailyBrief: getDailyBrief_MR },
    te: { MACRO_REGIME: MACRO_REGIME_TE, MACRO_INDICATORS: MACRO_INDICATORS_TE, PHILOSOPHER_STANCES: PHILOSOPHER_STANCES_TE, SECTOR_ROTATION: SECTOR_ROTATION_TE, HISTORICAL_CORRELATIONS: HISTORICAL_CORRELATIONS_TE, CURRENCY_SENSITIVITY: CURRENCY_SENSITIVITY_TE, getDailyBrief: getDailyBrief_TE },
    ta: { MACRO_REGIME: MACRO_REGIME_TA, MACRO_INDICATORS: MACRO_INDICATORS_TA, PHILOSOPHER_STANCES: PHILOSOPHER_STANCES_TA, SECTOR_ROTATION: SECTOR_ROTATION_TA, HISTORICAL_CORRELATIONS: HISTORICAL_CORRELATIONS_TA, CURRENCY_SENSITIVITY: CURRENCY_SENSITIVITY_TA, getDailyBrief: getDailyBrief_TA },
  };
  const localeData = localeDataMap[locale] || localeDataMap.en;
  const MACRO_REGIME = localeData.MACRO_REGIME;
  const MACRO_INDICATORS = localeData.MACRO_INDICATORS;

  // Round-5 audit (finding 4): the header used to stamp the CURRENT
  // month/year onto a static macro dataset ("Data as of Oct 2026" while
  // showing figures captured months earlier — an impossible freshness
  // claim). The real per-indicator asOf dates ship with the data and render
  // per row; the header now labels the dataset as reference, honestly.
  const MACRO_INDICATORS_LIVE = MACRO_INDICATORS;
  const PHILOSOPHER_STANCES = localeData.PHILOSOPHER_STANCES;
  const SECTOR_ROTATION = localeData.SECTOR_ROTATION;
  const HISTORICAL_CORRELATIONS = localeData.HISTORICAL_CORRELATIONS;
  const CURRENCY_SENSITIVITY = localeData.CURRENCY_SENSITIVITY;
  const getDailyBrief = localeData.getDailyBrief;

  const [tab, setTab] = useState<PulseTab>('macro');
  const [activeLens, setActiveLens] = useState<'None' | 'All' | 'Hayek' | 'Friedman' | 'Keynes'>('None');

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
  const [blocks, setBlocks] = useState<any | null>(null);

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

  // Deep-link tabs via ?tab=
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const t = new URLSearchParams(window.location.search).get('tab');
    if (isValidPulseTab(t)) setTab(t);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    url.searchParams.set('tab', tab);
    window.history.replaceState(null, '', url.toString());
  }, [tab]);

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
      const saved = window.localStorage.getItem('economyPlus.activeLens');
      if (saved === 'None' || saved === 'All' || saved === 'Hayek' || saved === 'Friedman' || saved === 'Keynes') setActiveLens(saved as any);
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

  /**
   * W2.1 (master brief PR-W2): "pending" is not "unavailable". Before the
   * first quotes/breadth fetch settles the mood card read UNAVAILABLE, then
   * flipped to BEARISH 25/100 and the disagreement index 10 -> 12 — three
   * different claims in a few hundred milliseconds. The SSR/first-byte state
   * stays honest ("unavailable", no data exists yet); once the browser has
   * hydrated and the fetches are still in flight the card reports that it is
   * reading, with no verdict. Same gate for the header consensus, so the
   * score cannot appear and then change.
   */
  const quotesPending = fxStarted && (prices === null || breadth === null);
  const consensusPending = fxStarted && (prices === null || breadth === null || liveContext === null);

  const mood = useMemo(() => {
    // AUDIT P0: with no current breadth ratio and no observed index move
    // the mood is unavailable (score null) — never a default NEUTRAL 50.
    // The descriptive readout strings live in lib/pulse/mood.ts.
    const computed = computePulseMood({
      adRatio: safeNum(breadth?.breadth?.advanceDeclineRatio),
      niftyChangePct: getPctObserved(prices?.['NIFTY50']),
    });
    return { mood: computed.label, score: computed.score, color: computed.color, description: computed.description };
  }, [breadth, prices]);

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
  const brief = getDailyBrief();
  // The distinct as-of stamps the macro snapshot carries, in data order.
  const macroAsOfRange = Array.from(
    new Set(MACRO_INDICATORS_LIVE.map((i: any) => String(i.asOf ?? '')).filter(Boolean)),
  ).join(' · ') || 'unstated';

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

  const tabs: { key: PulseTab; label: string; emoji: string }[] = [
    { key: 'overview', label: t('pulse.tabs.overview'), emoji: '📊' },
    { key: 'macro', label: t('pulse.tabs.macro'), emoji: '🧠' },
    { key: 'rotation', label: t('pulse.tabs.rotation'), emoji: '🔄' },
    { key: 'evidence', label: t('pulse.tabs.evidence'), emoji: '📚' },
    { key: 'currency', label: t('pulse.tabs.currency'), emoji: '💱' },
    { key: 'brief', label: t('pulse.tabs.brief'), emoji: '📰' },
    { key: 'breadth', label: t('pulse.tabs.breadth'), emoji: '📈' },
    { key: 'blocks', label: t('pulse.tabs.blocks'), emoji: '💎' },
    { key: 'markets', label: 'Markets', emoji: '🌍' },
  ];

  const live = (k: string) => prices?.[k];
  const priceStr = (k: string, dp = 2) => {
    const p = safeNum(live(k)?.price ?? live(k)?.last ?? live(k)?.regularMarketPrice);
    if (p === null) return '—';
    return dp === 0 ? Math.round(p).toLocaleString() : p.toFixed(dp);
  };
  /**
   * W2.2 (master brief PR-W2): the change string used the 0-defaulting
   * getPct, so an index with no disclosed change rendered "-0.00%" (a
   * fabricated flat move, tinted green/red by the same default) — the live
   * audit read "-0.00%" on NIFTY 50, SENSEX and BTC. Only an OBSERVED
   * change renders, an exact zero carries no minus sign, and the caller's
   * colour comes from `pctColor`.
   */
  const pctStr = (k: string) => {
    const p = getPctObserved(live(k));
    if (p === null) return '\u2014';
    if (Math.abs(p) < 0.005) return '0.00%';
    return (p >= 0 ? '+' : '') + p.toFixed(2) + '%';
  };
  const pctColor = (k: string, invert = false) => {
    const p = getPctObserved(live(k));
    if (p === null) return 'var(--text-muted)';
    const up = p >= 0;
    return (invert ? !up : up) ? 'var(--green)' : 'var(--red)';
  };

  return (
    <div className="page-bg">
      {/* HEADER */}
      <div className="page-content" style={{ paddingBottom: 0 }}>
        <Link href="/" className="back-link">← {t('pulse.backToDashboard')}</Link>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24, flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h1 className="page-title" style={{ color: 'var(--accent-gold)' }}>
              🌐 {t('pulse.title')}
              <span style={{ fontSize: 10, color: 'var(--text-muted)', marginLeft: 12, fontFamily: 'var(--font-mono)' }}>· Macro indicators: static reference — as-of shown per row</span>
            </h1>
            <p className="page-subtitle">
              {t('pulse.subtitle')}
            </p>
          </div>

          <div className="card-unified" style={{ padding: '16px 24px', minWidth: 160, textAlign: 'center' }}>
            <div className="stat-label">{t('pulse.marketMood')}</div>
            <div style={{ fontSize: 24, fontWeight: 900, color: quotesPending ? 'var(--text-muted)' : mood.color, fontFamily: 'var(--font-serif)', lineHeight: 1 }}>
              {quotesPending ? '—' : mood.mood}
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 6 }}>{t('pulse.scoreLabel')}: {quotesPending || mood.score === null ? '—' : `${mood.score}/100`}</div>
          </div>
        </div>

        <div className="card-unified" style={{ padding: '12px 18px', marginBottom: 24, borderLeft: `3px solid ${quotesPending ? 'var(--border)' : mood.color}` }}>
          <div style={{ fontSize: 13, color: quotesPending ? 'var(--text-muted)' : mood.color }}>
            {quotesPending ? '⚡ Reading live quotes and market breadth — no verdict until they settle.' : `⚡ ${mood.description}`}
          </div>
        </div>
      </div>

      {/* REGIME BANNER */}
      <div className="page-content" style={{ paddingTop: 0 }}>
        <div className="card-unified" style={{ borderColor: 'var(--border-gold)', marginBottom: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: 2, fontFamily: 'var(--font-mono)' }}>{t('pulse.currentMacroRegime')}</div>
              <div style={{ fontFamily: 'var(--font-serif)', fontSize: 18, color: 'var(--accent-gold)', letterSpacing: 2, fontWeight: 700, marginTop: 4 }}>
                {regime.label}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 6 }}>{regime.sublabel}</div>
            </div>

            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: 2, fontFamily: 'var(--font-mono)' }}>{t('pulse.consensusScore')}</div>
              <div style={{ marginTop: 4, fontSize: 16, fontWeight: 800, color: consensusPending ? 'var(--text-muted)' : consensus.color, fontFamily: 'var(--font-mono)' }}>
                {consensusPending ? '— reading live inputs' : `${consensus.avgAgreement}/100 · ${consensus.label}`}
              </div>
              <div style={{ marginTop: 6, fontSize: 11, color: 'var(--text-secondary)' }}>
                {t('pulse.disagreementIndex')}: <span style={{ color: consensusPending ? 'var(--text-muted)' : consensus.spread >= 55 ? 'var(--red)' : consensus.spread >= 35 ? 'var(--amber)' : 'var(--green)', fontWeight: 800 }}>{consensusPending ? '—' : consensus.spread}</span>
              </div>
            </div>
          </div>

          <div style={{ marginTop: 14, height: 8, background: 'rgba(51,65,85,0.3)', borderRadius: 999, overflow: 'hidden' }}>
            <div style={{ width: Math.min(100, Math.max(0, consensus.spread)) + '%', height: '100%', background: consensus.spread >= 55 ? 'var(--red)' : consensus.spread >= 35 ? 'var(--amber)' : 'var(--green)', borderRadius: 999 }} />
          </div>

          <div style={{ marginTop: 14, fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.7 }}>
            <span style={{ color: 'var(--accent-gold)', fontWeight: 700 }}>{t('pulse.councilRegimeRead')}</span> {regimeRead}
          </div>
        </div>

        {/* LENS */}
        <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{ fontSize: 11, color: 'var(--text-muted)', letterSpacing: 1, fontFamily: 'var(--font-mono)' }}>{t('pulse.lensLabel')}</span>
          {(['None', 'All', 'Hayek', 'Friedman', 'Keynes'] as const).map(lens => (
            <button
              key={lens}
              onClick={() => setActiveLens(lens)}
              className={activeLens === lens ? 'filter-pill active' : 'filter-pill'}
            >
              {lens === 'None' ? '⚪ None' : lens === 'All' ? ('🌐 ' + t('pulse.lensAll')) : lens === 'Hayek' ? ('🏛️ ' + t('pulse.lensHayek')) : lens === 'Friedman' ? ('📊 ' + t('pulse.lensFriedman')) : ('⚙️ ' + t('pulse.lensKeynes'))}
            </button>
          ))}
        </div>

        {/* TAB BAR */}
        <div style={{ display: 'flex', gap: 8, marginBottom: 28, flexWrap: 'wrap', overflowX: 'auto' }}>
          {tabs.map((t: any) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={tab === t.key ? 'tab-btn active' : 'tab-btn'}
            >
              {t.emoji} {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB CONTENT */}
      <div className="page-content" style={{ paddingTop: 0 }}>

        {/* OVERVIEW */}
        {tab === 'overview' && (
          <div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 14, marginBottom: 28 }}>
              <StatBox label="NIFTY 50" value={priceStr('NIFTY50', 2)} sub={pctStr('NIFTY50')} color={pctColor('NIFTY50')} />
              <StatBox label="SENSEX" value={priceStr('SENSEX', 2)} sub={pctStr('SENSEX')} color={pctColor('SENSEX')} />
              <StatBox label="BANK NIFTY" value={priceStr('BANK_NIFTY', 2)} sub={pctStr('BANK_NIFTY')} color={pctColor('BANK_NIFTY')} />
              <StatBox label="USD/INR" value={priceStr('USD/INR', 4)} sub={pctStr('USD/INR')} color={pctColor('USD/INR', true)} />
              <StatBox label="GOLD" value={priceStr('GOLD', 2)} sub={pctStr('GOLD')} color={pctColor('GOLD')} />
              <StatBox label="BTC" value={priceStr('BTC', 0)} sub={pctStr('BTC')} color={pctColor('BTC')} />
              <StatBox
                label={t('pulse.overview.breadthLabel')}
                value={breadth?.breadth?.advanceDeclineRatio ? String(breadth.breadth.advanceDeclineRatio) : '—'}
                sub={breadth?.breadth ? `  ·  ` : undefined}
                color="var(--amber)"
                onClick={() => setTab('breadth')}
              />
              <StatBox
                label={t('pulse.overview.blockDealsLabel')}
                value={blocks?.count ? String(blocks.count) : '—'}
                sub={blocks?.timestamp ? String(blocks.timestamp) : undefined}
                color="var(--accent-gold)"
                onClick={() => setTab('blocks')}
              />
            </div>

            <div className="card-unified">
              <SectionTitle emoji="📈" title={t('pulse.overview.sectorSnapshot')} />
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 12 }}>
                {(breadth?.sectors || []).slice(0, 12).map((s: any) => {
                  // R9 §17: a missing sector change renders '—' with no
                  // direction/color claim — never a fabricated '+0.00%'.
                  const pct = safeNum(s.changePct);
                  const col = pct === null ? 'var(--text-muted)' : pct >= 0 ? 'var(--green)' : 'var(--red)';
                  return (
                    <div key={s.sector} className="card-unified" style={{ padding: 14 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8 }}>
                        <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text-primary)', fontFamily: 'var(--font-sans)' }}>{s.sector}</div>
                        <div style={{ fontSize: 12, fontWeight: 800, color: col, fontFamily: 'var(--font-mono)' }}>{pct !== null ? ((pct >= 0 ? '+' : '') + pct.toFixed(2) + '%') : '—'}</div>
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)' }}>
                        {t('pulse.overview.lastLabel')}: {safeNum(s.last) !== null ? Number(s.last).toFixed(2) : '—'}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* MACRO */}
        {tab === 'macro' && (
          <div>
            <div className="card-unified" style={{ borderColor: 'var(--border-gold)', marginBottom: 24 }}>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 6, fontFamily: 'var(--font-mono)' }}>{t('pulse.currentMacroRegime')}</div>
              <div style={{ fontFamily: 'var(--font-serif)', fontSize: 20, color: 'var(--accent-gold)', letterSpacing: 2, fontWeight: 700 }}>
                {regime.label}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 6 }}>{regime.sublabel}</div>
              <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.7, marginTop: 14 }}>{regime.description}</div>
              <div style={{ marginTop: 14, fontSize: 11, color: 'var(--text-muted)' }}>
                {t('pulse.macro.historicalAnalog')}: {regime.historicalAnalog} ({regime.analogPeriod})
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12, marginBottom: 24 }}>
              {MACRO_INDICATORS_LIVE.map((ind: any) => (
                <div key={ind.label} className="card-unified" style={{ padding: 16 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginBottom: 10 }}>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', letterSpacing: 1, textTransform: 'uppercase', fontFamily: 'var(--font-mono)' }}>{ind.label}</div>
                    <div style={{
                      fontSize: 14,
                      fontWeight: 800,
                      fontFamily: 'var(--font-mono)',
                      color: ind.signal === 'bullish' ? 'var(--green)' : ind.signal === 'bearish' ? 'var(--red)' : 'var(--amber)'
                    }}>
                      {ind.value}{ind.unit}
                    </div>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-secondary)', lineHeight: 1.6 }}>{ind.description}</div>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 10, fontFamily: 'var(--font-mono)' }}>
                    {t('pulse.macro.asOfLabel')} {ind.asOf} · {ind.trendValue}
                  </div>
                </div>
              ))}
            </div>

            <div className="card-unified">
              <SectionTitle emoji="💱" title={t('pulse.macro.currencyImpact')} color="var(--accent-gold)" />
              {/* Round-5 audit (finding 17): this grid used to render as an
                  EMPTY section when the live currency fetch failed (state
                  stayed null and the map produced nothing). An explicit
                  unavailable state beats a silently blank section. */}
              {(currencies === null) ? (
                fxStarted ? (
                  <div style={{ padding: '20px 16px', fontSize: 12, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                    Fetching live currency rates…
                  </div>
                ) : (
                  /* HYD-PINS: the pre-hydration (no-JS) first byte — live
                     FX needs the browser's fetch; the honest state, never
                     a stranding loading promise. */
                  <div style={{ padding: '20px 16px', fontSize: 12, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                    Live currency rates unavailable right now — nothing is shown rather than made-up numbers.
                  </div>
                )
              ) : currencies.length === 0 || currencies.every((c: { error?: boolean }) => c.error) ? (
                <div style={{ padding: '20px 16px', fontSize: 12, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                  Live currency rates unavailable right now — nothing is shown rather than made-up numbers.
                </div>
              ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 14 }}>
                {currencies.filter((c: { error?: boolean }) => !c.error).map((c: any) => {
                  // R9 §17: color only from a REAL change observation.
                  const cpct = safeNum(c.changePct);
                  const pos = cpct !== null ? cpct >= 0 : null;
                  const col = pos === null ? 'var(--text-muted)' : pos ? 'var(--red)' : 'var(--green)';
                  const rate = safeNum(c.rate);
                  return (
                    <div key={c.pair} className="card-unified" style={{ padding: 16 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, marginBottom: 10 }}>
                        <div style={{ fontSize: 13, fontWeight: 900, color: 'var(--text-primary)', fontFamily: 'var(--font-mono)' }}>{c.pair}</div>
                        <div style={{ fontSize: 13, fontWeight: 900, color: 'var(--text-primary)', fontFamily: 'var(--font-mono)' }}>{rate !== null ? rate.toFixed(4) : '—'}</div>
                      </div>
                      <div style={{ fontSize: 11, color: col, fontWeight: 800, fontFamily: 'var(--font-mono)' }}>
                        {cpct !== null ? ((pos ? '+' : '') + cpct.toFixed(2) + '%') : '—'}
                        {' '}
                        {(safeNum(c.change) !== null) ? '(' + (pos ? '+' : '') + Number(c.change).toFixed(4) + ')' : ''}
                      </div>
                      <div style={{ marginTop: 10, fontSize: 11, color: 'var(--text-secondary)', lineHeight: 1.6 }}>{c.signal || ''}</div>
                      <div style={{ marginTop: 10, fontSize: 10, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                        {t('pulse.macro.trendLabel')}: {c.trend || '—'} · {t('pulse.macro.volLabel')}: {c.volatility || '—'}
                      </div>
                    </div>
                  );
                })}
              </div>
              )}
            </div>
          </div>
        )}

        {/* ROTATION */}
        {tab === 'rotation' && (
          <div>
            <div className="card-unified" style={{ padding: 18, marginBottom: 24 }}>
              <div style={{ fontFamily: 'var(--font-serif)', fontSize: 16, color: 'var(--accent-gold)', letterSpacing: 2, fontWeight: 700, marginBottom: 12 }}>
                🔄 {t('pulse.rotation.title')}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                {t('pulse.rotation.description')}
              </div>
            </div>

            <div className="card-unified" style={{ padding: 0, overflow: 'hidden' }}>
              <div style={{ overflowX: 'auto' }}>
                <table className="table-sacred" style={{ fontSize: 12 }}>
                  <thead>
                    <tr>
                      <th style={{ minWidth: 140 }}>{t('pulse.rotation.tableHeaders.sector')}</th>
                      <th style={{ textAlign: 'center' }}>🏛️ {t('pulse.rotation.tableHeaders.hayek')}</th>
                      <th style={{ textAlign: 'center' }}>📊 {t('pulse.rotation.tableHeaders.friedman')}</th>
                      <th style={{ textAlign: 'center' }}>⚙️ {t('pulse.rotation.tableHeaders.keynes')}</th>
                      <th style={{ textAlign: 'center' }}>{t('pulse.rotation.tableHeaders.consensus')}</th>
                      <th style={{ textAlign: 'center' }}>{t('pulse.rotation.tableHeaders.spread')}</th>
                      <th style={{ textAlign: 'center' }}>{t('pulse.rotation.tableHeaders.bias')}</th>
                      <th style={{ minWidth: 180 }}>{t('pulse.rotation.tableHeaders.driver')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {SECTOR_ROTATION.map((s: any, i: number) => {
                      const spreadCol = s.spread >= 50 ? 'var(--red)' : s.spread >= 30 ? 'var(--amber)' : 'var(--green)';
                      // W2.3: the bias is DERIVED from the consensus (monotone
                      // bands), not read from a hand-authored field that could
                      // contradict the number beside it.
                      const bias = sectorBiasOf(s.consensus);
                      const scoreCell = (score: number) => {
                        const bg = score >= 70 ? 'rgba(34,197,94,0.1)' : score >= 55 ? 'rgba(245,158,11,0.1)' : 'rgba(239,68,68,0.1)';
                        const fg = score >= 70 ? 'var(--green)' : score >= 55 ? 'var(--amber)' : 'var(--red)';
                        return { bg, fg };
                      };
                      const hc = scoreCell(s.hayek.score);
                      const fc = scoreCell(s.friedman.score);
                      const kc = scoreCell(s.keynes.score);
                      const cc = scoreCell(s.consensus);

                      return (
                        <tr key={s.sector}>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <span style={{ fontSize: 16 }}>{s.icon}</span>
                              <span style={{ fontWeight: 700 }}>{s.sector}</span>
                            </div>
                          </td>
                          <td style={{ textAlign: 'center', background: hc.bg }}>
                            <div style={{ fontWeight: 800, color: hc.fg, fontFamily: 'var(--font-mono)' }}>{s.hayek.score}</div>
                            <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>{s.hayek.stance}</div>
                          </td>
                          <td style={{ textAlign: 'center', background: fc.bg }}>
                            <div style={{ fontWeight: 800, color: fc.fg, fontFamily: 'var(--font-mono)' }}>{s.friedman.score}</div>
                            <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>{s.friedman.stance}</div>
                          </td>
                          <td style={{ textAlign: 'center', background: kc.bg }}>
                            <div style={{ fontWeight: 800, color: kc.fg, fontFamily: 'var(--font-mono)' }}>{s.keynes.score}</div>
                            <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>{s.keynes.stance}</div>
                          </td>
                          <td style={{ textAlign: 'center', background: cc.bg }}>
                            <div style={{ fontWeight: 800, color: cc.fg, fontSize: 16, fontFamily: 'var(--font-mono)' }}>{s.consensus}</div>
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            <span style={{ color: spreadCol, fontWeight: 700, fontFamily: 'var(--font-mono)' }}>{s.spread}</span>
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            <span className="badge" style={{
                              background: bias.color + '20',
                              borderColor: bias.color + '50',
                              color: bias.color,
                              fontSize: 10
                            }}>
                              {bias.bias}
                            </span>
                          </td>
                          <td style={{ fontSize: 11, color: 'var(--text-muted)' }}>{s.keyMacroDriver}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* EVIDENCE, CURRENCY, BRIEF, BREADTH, BLOCKS — Keep original inline styles but within new container */}
        {tab === 'evidence' && (
          <div>
            <div style={{ background: 'rgba(17,24,39,0.85)', border: '1px solid rgba(212,175,55,0.3)', borderRadius: 16, padding: 18, marginBottom: 24 }}>
              <div style={{ fontFamily: 'var(--font-serif)', fontSize: 16, color: 'var(--accent-gold)', letterSpacing: 2, fontWeight: 700, marginBottom: 10 }}>
                📚 {t('pulse.evidence.title')}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                {t('pulse.evidence.description')}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
              {HISTORICAL_CORRELATIONS
                .filter((c: any) => activeLens === 'None' ? true : activeLens === 'All' || c.philosopher === activeLens || c.philosopher === 'All')
                .map((c: any) => (
                  <div key={c.id} style={{ background: 'rgba(17,24,39,0.85)', border: '1px solid rgba(30,41,59,0.8)', borderRadius: 16, padding: 20, position: 'relative' }}>
                    {/* W2.4: the stored `regimeMatch` flag is IGNORED — the
                        badge is evaluated against the macro snapshot on this
                        page. A green "match" over a 4.85% CPI beside a
                        "CPI > 5%" condition was the live defect; an
                        unverifiable condition now says so in muted ink. */}
                    {(() => {
                      const evaluation = evaluateRegimeCondition(c.condition, MACRO_INDICATORS_LIVE);
                      if (evaluation.verdict === 'match') {
                        return (
                          <div
                            data-regime-badge="match"
                            title={evaluation.note}
                            style={{ position: 'absolute', top: 12, right: 12, fontSize: 9, color: 'var(--green)', background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.3)', padding: '4px 10px', borderRadius: 999, fontWeight: 700 }}
                          >
                            ✓ {t('pulse.evidence.regimeMatch')}
                          </div>
                        );
                      }
                      return (
                        <div
                          data-regime-badge={evaluation.verdict}
                          title={evaluation.note}
                          style={{ position: 'absolute', top: 12, right: 12, fontSize: 9, color: 'var(--text-muted)', background: 'rgba(148,163,184,0.1)', border: '1px solid rgba(148,163,184,0.3)', padding: '4px 10px', borderRadius: 999, fontWeight: 700, maxWidth: 150, textAlign: 'right' }}
                        >
                          {evaluation.verdict === 'mismatch' ? '✕ condition not met today' : '? condition unverified'}
                        </div>
                      );
                    })()}

                    <div style={{ fontSize: 13, color: 'var(--text-primary)', fontWeight: 700, lineHeight: 1.4, marginBottom: 14, paddingRight: 100 }}>
                      {c.title}
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, marginBottom: 14 }}>
                      <div style={{ background: 'rgba(31,41,59,0.6)', border: '1px solid rgba(51,65,85,0.5)', borderRadius: 10, padding: 12, textAlign: 'center' }}>
                        <div style={{ fontSize: 9, color: 'var(--text-muted)' }}>{t('pulse.evidence.winRate')}</div>
                        <div style={{ fontSize: 20, fontWeight: 900, color: c.winRate >= 75 ? 'var(--green)' : c.winRate >= 60 ? 'var(--amber)' : 'var(--red)' }}>
                          {c.winRate}%
                        </div>
                      </div>
                      <div style={{ background: 'rgba(31,41,59,0.6)', border: '1px solid rgba(51,65,85,0.5)', borderRadius: 10, padding: 12, textAlign: 'center' }}>
                        <div style={{ fontSize: 9, color: 'var(--text-muted)' }}>{t('pulse.evidence.avg')}</div>
                        <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--accent-gold)' }}>{c.avgReturn}</div>
                      </div>
                      <div style={{ background: 'rgba(31,41,59,0.6)', border: '1px solid rgba(51,65,85,0.5)', borderRadius: 10, padding: 12, textAlign: 'center' }}>
                        <div style={{ fontSize: 9, color: 'var(--text-muted)' }}>{t('pulse.evidence.instances')}</div>
                        <div style={{ fontSize: 20, fontWeight: 900, color: 'var(--text-primary)' }}>{c.instances}</div>
                      </div>
                    </div>

                    <div style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.6, marginBottom: 8 }}>
                      <span style={{ color: 'var(--text-secondary)', fontWeight: 700 }}>{t('pulse.evidence.conditionLabel')} </span>{c.condition}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.6, marginBottom: 12 }}>
                      <span style={{ color: 'var(--text-secondary)', fontWeight: 700 }}>{t('pulse.evidence.outcomeLabel')} </span>{c.outcome}
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: 9, color: c.confidenceColor, background: c.confidenceColor + '15', border: '1px solid ' + c.confidenceColor + '30', padding: '4px 10px', borderRadius: 999, fontWeight: 700 }}>
                        {c.confidence} {t('pulse.evidence.confidenceSuffix')}
                      </span>
                      <span style={{ fontSize: 9, color: c.philosopherColor }}>
                        {c.philosopher}
                      </span>
                    </div>
                    {/* W2.4: win rate / average alpha / instance count are
                        authored reference figures from the Economy Plus
                        dataset (no filing or backtest is cited anywhere in
                        it), so the card labels them as such. */}
                    <div style={{ fontSize: 9, color: 'var(--text-muted)', marginTop: 10, lineHeight: 1.5 }}>
                      Authored reference estimate from the Economy Plus dataset — not a backtest and not a sourced track record.
                    </div>
                  </div>
                ))}
            </div>
          </div>
        )}

        {tab === 'currency' && (
          <div>
            <div style={{ background: 'rgba(17,24,39,0.85)', border: '1px solid rgba(212,175,55,0.3)', borderRadius: 16, padding: 18, marginBottom: 24 }}>
              <div style={{ fontFamily: 'var(--font-serif)', fontSize: 16, color: 'var(--accent-gold)', letterSpacing: 2, fontWeight: 700, marginBottom: 10 }}>
                💱 {t('pulse.currency.title')}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                {t('pulse.currency.description')}
              </div>
            </div>

            <div style={{ background: 'rgba(17,24,39,0.85)', border: '1px solid rgba(30,41,59,0.8)', borderRadius: 16, overflow: 'hidden' }}>
              <div style={{ overflowX: 'auto' }}>
                <table className="table-sacred" style={{ fontSize: 12 }}>
                  <thead>
                    <tr>
                      <th>{t('pulse.currency.tableHeaders.sector')}</th>
                      <th style={{ textAlign: 'center' }}>{t('pulse.currency.tableHeaders.rev')}</th>
                      <th style={{ textAlign: 'center' }}>{t('pulse.currency.tableHeaders.cost')}</th>
                      <th style={{ textAlign: 'center', color: 'var(--green)' }}>{t('pulse.currency.tableHeaders.inrWeak')}</th>
                      <th style={{ textAlign: 'center', color: 'var(--red)' }}>{t('pulse.currency.tableHeaders.inrStrong')}</th>
                      <th style={{ textAlign: 'center' }}>{t('pulse.rotation.tableHeaders.bias')}</th>
                      <th>{t('pulse.currency.tableHeaders.examples')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {CURRENCY_SENSITIVITY.map((s: any) => {
                      // W2.6 (master brief PR-W2): the table claims a
                      // revenue/cost transmission model. A row with NO
                      // revenue and NO cost exposure (live audit: Banking,
                      // "REV: None / COST: None") cannot produce a modelled
                      // impact — the old code still printed -0.3% / +0.3%.
                      // Such a row shows '—' and names its actual channel.
                      const modelled =
                        !(String(s.revenueExposure).trim() === 'None' && String(s.costExposure).trim() === 'None');
                      const impact = (v: number) => (modelled ? (v >= 0 ? '+' : '') + v.toFixed(1) + '%' : '\u2014');
                      const impactColor = (v: number) => (modelled ? (v >= 0 ? 'var(--green)' : 'var(--red)') : 'var(--text-muted)');
                      return (
                      <tr key={s.sector}>
                        <td>
                          <span style={{ fontSize: 16 }}>{s.icon}</span>
                          <span style={{ fontWeight: 700, marginLeft: 8 }}>{s.sector}</span>
                          {!modelled && (
                            <div style={{ fontSize: 9, color: 'var(--text-muted)', marginTop: 2 }}>
                              FX channel: {s.keyExplanation}
                            </div>
                          )}
                        </td>
                        <td style={{ textAlign: 'center', color: 'var(--text-secondary)', fontSize: 11 }}>{s.revenueExposure}</td>
                        <td style={{ textAlign: 'center', color: 'var(--text-secondary)', fontSize: 11 }}>{s.costExposure}</td>
                        <td style={{ textAlign: 'center', fontWeight: 900, color: impactColor(s.inrDepreciation1pct) }}>
                          {impact(s.inrDepreciation1pct)}
                        </td>
                        <td style={{ textAlign: 'center', fontWeight: 900, color: impactColor(s.inrAppreciation1pct) }}>
                          {impact(s.inrAppreciation1pct)}
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          {modelled ? (
                            <span style={{ fontSize: 10, color: s.biasColor, background: s.biasColor + '18', border: '1px solid ' + s.biasColor + '40', padding: '5px 12px', borderRadius: 999, fontWeight: 700 }}>
                              {s.netBias}
                            </span>
                          ) : (
                            <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>not modelled</span>
                          )}
                        </td>
                        <td style={{ fontSize: 11, color: 'var(--text-muted)' }}>{s.examples.join(' · ')}</td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {tab === 'brief' && (
          <div>
            <div style={{ background: 'linear-gradient(135deg, rgba(17,24,39,0.9), rgba(10,15,28,0.95))', border: '1px solid rgba(212,175,55,0.3)', borderRadius: 16, padding: 26, marginBottom: 24 }}>
              {/* W2.7 (master brief PR-W2): the header stamped TODAY's date
                  (live audit: "Saturday, 26 December 2026") over undated
                  boilerplate that asserts a standing view ("RBI is paused").
                  The sections are a standing editorial readout built on the
                  macro snapshot — not a briefing written today — so the
                  header names the snapshot's own as-of range instead of the
                  current date. */}
              <div style={{ fontSize: 11, color: 'var(--text-muted)', letterSpacing: 2, marginBottom: 6 }}>
                STANDING READOUT · macro inputs as of {macroAsOfRange}
              </div>
              <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 10 }}>
                Not a dated news briefing — these sections do not change with today&apos;s tape.
              </div>
              <div style={{ fontFamily: 'var(--font-serif)', fontSize: 22, color: 'var(--accent-gold)', letterSpacing: 2, fontWeight: 700, marginBottom: 10 }}>
                📰 {brief.headline}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', letterSpacing: 1 }}>{brief.regimeLabel}</div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {brief.sections
                .filter((s: any) => activeLens === 'All' || !s.philosopher || s.philosopher === activeLens)
                .map((s: any, i: number) => (
                  <div key={i} style={{ background: 'rgba(17,24,39,0.85)', border: '1px solid ' + (s.philosopherColor ? s.philosopherColor + '30' : 'rgba(30,41,59,0.8)'), borderLeft: '3px solid ' + (s.philosopherColor || 'var(--accent-gold)'), borderRadius: 12, padding: 20 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                      <span style={{ fontSize: 20 }}>{s.icon}</span>
                      <div style={{ fontWeight: 700, color: s.philosopherColor || 'var(--accent-gold)', fontSize: 13 }}>{s.title}</div>
                      {s.philosopher && (
                        <span style={{ marginLeft: 'auto', fontSize: 9, color: s.philosopherColor, background: s.philosopherColor + '15', border: '1px solid ' + s.philosopherColor + '30', padding: '4px 10px', borderRadius: 999 }}>
                          {s.philosopher}
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.8 }}>{s.content}</div>
                  </div>
                ))}
            </div>
          </div>
        )}

        {tab === 'breadth' && (
          <div>
            <div className="card-unified" style={{ padding: 20, marginBottom: 24 }}>
              <SectionTitle emoji="📈" title={t('pulse.breadth.title')} />
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 14 }}>
                <StatBox label={t('pulse.breadth.advancing')} value={breadth?.breadth ? String(breadth.breadth.advances) : '—'} color="var(--green)" />
                <StatBox label={t('pulse.breadth.declining')} value={breadth?.breadth ? String(breadth.breadth.declines) : '—'} color="var(--red)" />
                <StatBox label={t('pulse.breadth.unchanged')} value={breadth?.breadth ? String(breadth.breadth.unchanged) : '—'} color="#818CF8" />
                {/* R9 §17: indices with no disclosed change — counted, not
                    silently relabelled "unchanged". Rendered only when > 0. */}
                {(breadth?.breadth?.unknown ?? 0) > 0 && (
                  <StatBox label={t('pulse.breadth.unknown')} value={String(breadth.breadth.unknown)} color="var(--text-muted)" />
                )}
                <StatBox label={t('pulse.breadth.adRatio')} value={breadth?.breadth?.advanceDeclineRatio ? String(breadth.breadth.advanceDeclineRatio) : '—'} color="var(--amber)" />
              </div>
            </div>

            <div className="card-unified" style={{ padding: 0, overflow: 'hidden' }}>
              <div style={{ padding: '14px 18px', borderBottom: '1px solid rgba(30,41,59,0.8)' }}>
                <SectionTitle emoji="📊" title={t('pulse.breadth.sectorMovesTitle')} />
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table className="table-sacred" style={{ fontSize: 12 }}>
                  <thead>
                    <tr>
                      {[
  { key: 'sector', label: t('pulse.breadth.tableHeaders.sector'), align: 'left' as const },
  { key: 'last', label: t('pulse.breadth.tableHeaders.last'), align: 'right' as const },
  { key: 'change', label: t('pulse.breadth.tableHeaders.change'), align: 'right' as const },
  { key: 'high', label: t('pulse.breadth.tableHeaders.high'), align: 'right' as const },
  { key: 'low', label: t('pulse.breadth.tableHeaders.low'), align: 'right' as const },
  { key: 'open', label: t('pulse.breadth.tableHeaders.open'), align: 'right' as const },
  { key: 'prevClose', label: t('pulse.breadth.tableHeaders.prevClose'), align: 'right' as const },
].map((h: any) => (
  <th key={h.key} style={{ textAlign: h.align }}>{h.label}</th>
))}
                    </tr>
                  </thead>
                  <tbody>
                    {(breadth?.sectors || []).map((s: any, i: number) => {
                      // R9 §17: missing change → '—' with no color claim.
                      const pct = safeNum(s.changePct);
                      const col = pct === null ? 'var(--text-muted)' : pct >= 0 ? 'var(--green)' : 'var(--red)';
                      return (
                        <tr key={s.sector}>
                          <td style={{ fontWeight: 600 }}>{s.sector}</td>
                          <td style={{ textAlign: 'right', color: 'var(--text-secondary)' }}>{safeNum(s.last) !== null ? Number(s.last).toFixed(2) : '—'}</td>
                          <td style={{ textAlign: 'right', fontWeight: 800, color: col }}>{pct !== null ? ((pct >= 0 ? '+' : '') + pct.toFixed(2) + '%') : '—'}</td>
                          <td style={{ textAlign: 'right', color: 'var(--text-muted)' }}>{safeNum(s.high) !== null ? Number(s.high).toFixed(2) : '—'}</td>
                          <td style={{ textAlign: 'right', color: 'var(--text-muted)' }}>{safeNum(s.low) !== null ? Number(s.low).toFixed(2) : '—'}</td>
                          <td style={{ textAlign: 'right', color: 'var(--text-muted)' }}>{safeNum(s.open) !== null ? Number(s.open).toFixed(2) : '—'}</td>
                          <td style={{ textAlign: 'right', color: 'var(--text-muted)' }}>{safeNum(s.prevClose) !== null ? Number(s.prevClose).toFixed(2) : '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {tab === 'blocks' && (
          <div>
            <div style={{ background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.3)', borderRadius: 10, padding: '12px 18px', marginBottom: 22, fontSize: 12, color: 'var(--amber)' }}>
              💎 {t('pulse.blocks.description')}
            </div>
            {/* W2.8: the disclosure date the provider reported. The tab used
                to read "Live" with no date, on a Saturday, over a feed that
                is a published end-of-day disclosure. */}
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 14, fontFamily: 'var(--font-mono)' }}>
              {blocks === null
                ? 'Reading the NSE block-deal disclosure…'
                : blocks.timestamp
                  ? `Provider disclosure stamp: ${String(blocks.timestamp)}`
                  : 'The provider disclosed no timestamp — the deals below are not dated by this page.'}
            </div>

            <div className="card-unified" style={{ padding: 0, overflow: 'hidden' }}>
              <div style={{ overflowX: 'auto' }}>
                <table className="table-sacred" style={{ fontSize: 12 }}>
                  <thead>
                    <tr>
                      {[
  { key: 'symbol', label: t('pulse.blocks.tableHeaders.symbol'), align: 'left' as const },
  { key: 'qty', label: t('pulse.blocks.tableHeaders.qty'), align: 'right' as const },
  { key: 'price', label: t('pulse.blocks.tableHeaders.price'), align: 'right' as const },
  { key: 'value', label: t('pulse.blocks.tableHeaders.value'), align: 'right' as const },
  { key: 'change', label: t('pulse.blocks.tableHeaders.change'), align: 'right' as const },
  { key: 'side', label: t('pulse.blocks.tableHeaders.side'), align: 'right' as const },
  { key: 'series', label: t('pulse.blocks.tableHeaders.series'), align: 'right' as const },
].map((h: any) => (
  <th key={h.key} style={{ textAlign: h.align }}>{h.label}</th>
))}
                    </tr>
                  </thead>
                  <tbody>
                    {(blocks?.deals || []).map((d: any, i: number) => {
                      // R9 §17: a missing pchange renders '—' with no color
                      // claim; a missing side renders a neutral chip — never
                      // a manufactured green BUY.
                      const pct = safeNum(d.changePct);
                      const col = pct === null ? 'var(--text-muted)' : pct >= 0 ? 'var(--green)' : 'var(--red)';
                      return (
                        <tr key={d.symbol + '-' + i}>
                          <td style={{ color: 'var(--amber)', fontWeight: 700 }}>{d.symbol}</td>
                          <td style={{ textAlign: 'right', color: 'var(--text-secondary)' }}>{safeNum(d.quantity) !== null ? Number(d.quantity).toLocaleString() : '—'}</td>
                          <td style={{ textAlign: 'right', color: 'var(--text-secondary)' }}>{safeNum(d.price) !== null ? Number(d.price).toFixed(2) : '—'}</td>
                          <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--accent-gold)' }}>{safeNum(d.value) !== null ? Number(d.value).toFixed(2) : '—'}</td>
                          <td style={{ textAlign: 'right', fontWeight: 800, color: col }}>{pct !== null ? ((pct >= 0 ? '+' : '') + pct.toFixed(2) + '%') : '—'}</td>
                          <td style={{ textAlign: 'right' }}>
                            {d.side ? (
                              <span style={{
                                background: d.side === 'ACCUMULATION' ? 'rgba(34,197,94,0.15)' : 'rgba(239,68,68,0.15)',
                                border: '1px solid ' + (d.side === 'ACCUMULATION' ? 'rgba(34,197,94,0.3)' : 'rgba(239,68,68,0.3)'),
                                color: d.side === 'ACCUMULATION' ? 'var(--green)' : 'var(--red)',
                                borderRadius: 6,
                                padding: '4px 12px',
                                fontSize: 10,
                                fontWeight: 700
                              }}>
                                {d.side === 'ACCUMULATION' ? 'ACCUMULATION' : 'DISTRIBUTION'}
                              </span>
                            ) : (
                              <span style={{ color: 'var(--text-muted)', fontSize: 10, fontWeight: 700 }}>—</span>
                            )}
                          </td>
                          <td style={{ textAlign: 'right', color: 'var(--text-muted)' }}>{d.series || ''}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
        {tab === 'markets' && (
          <div>
            <WorldMarketsGrid activeLens={activeLens} />
          </div>
        )}

      </div>

      {/* FOOTER */}
      <div style={{ textAlign: 'center', fontSize: 10, color: 'var(--text-muted)', letterSpacing: 1, marginTop: 40, paddingTop: 20, borderTop: '1px solid var(--border)', fontFamily: 'var(--font-mono)' }}>
        NOT INVESTMENT ADVICE · EDUCATIONAL SIMULATION · RISHI TERMINAL
      </div>
    </div>
  );
}
