'use client';

export const dynamic = 'force-dynamic';

/**
 * MARKET PULSE — the locked 6-tab "WSJ meets Storybook" architecture
 * (founder TRACK A, 2027-01-01; supersedes the legacy 11/12-tab Economy
 * Plus shell):
 *
 *   overview | global | sectors | macro | deals | evidence
 *
 * - /pulse (no ?tab=) ALWAYS opens Overview — never Macro Regime.
 * - The tab pills carry aria-current and drive ?tab= via router.replace
 *   (the stuck-Evidence is-active bug dies with the single ?tab= source).
 * - ?tab= is the ONE tab source (PulseTabSync + popstate below); the
 *   shell strip (lib/shell/subtabs.ts) renders the SAME six.
 * - Global folds World Markets + Crypto + Forex; Sectors folds Breadth +
 *   Rotation; Macro & Brief folds the regime/currency/brief tabs; the
 *   legacy /pulse/markets route redirects to ?tab=global.
 *
 * The data layer is UNCHANGED from the v8.1 pulse: one fetch per surface,
 * the same honest-unavailable contracts (HYD-PINS currencies gate, the
 * /api/pulse/breadth face from #742, the mood selector shared with /,
 * the nine-field metric registry publisher). The redesign is the shell.
 */
import { Suspense, useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useLanguage } from '../../lib/language';
import { computePulseMood, breadthCountsFace } from '../../lib/pulse/mood';
import { selectMarketMood } from '../../lib/pulse/marketMood';
import {
  MACRO_REGIME as MACRO_REGIME_EN,
  MACRO_INDICATORS as MACRO_INDICATORS_EN,
  CURRENCY_SENSITIVITY as CURRENCY_SENSITIVITY_EN,
  getDailyBrief as getDailyBrief_EN,
} from '../../data/economyPlus/macroData';
import { applyMacroOverlay, EMPTY_LIVE_MACRO, type LiveMacro } from '../../lib/macro/liveMacro'; // PR-2 live overlay
import { applyMacroFreshness } from '../../lib/macro/freshness';
// The locked six-tab shell carries its own components; the percent change
// reads the ONE canonical extraction #745 landed (the same channel the
// shell ticker reads — B-41 aliasing fix, C14/C13 reconciliation).
import { lensTakeaway } from '../../lib/pulse/lens';
import { observedChangePct } from '../../lib/pulse/overviewChange';
import { LENS_LABEL, parseLensKey, type LensKey } from '../../lib/economistLens';
import { buildYieldCurve, type QuoteLike } from '../../lib/pulse/yieldCurve';
import { formatIstStamp } from '../../lib/pricePresentation';
import { buildRrgBoard } from '../../lib/pulse/rrg';
import { pulseRegistryEntries } from '../../lib/pulse/registry';
import { useMetricRegistryPublisher } from '../../components/v81/registryStore';
import type { SectorRow } from '../../components/pulse/SectorBars';

// The locked six tabs — one component each.
import { PulseOverview } from '../../components/pulse/sixTab/PulseOverview';
import { PulseGlobal } from '../../components/pulse/sixTab/PulseGlobal';
import { PulseSectors } from '../../components/pulse/sixTab/PulseSectors';
import { PulseMacro } from '../../components/pulse/sixTab/PulseMacro';
import { PulseDeals } from '../../components/pulse/sixTab/PulseDeals';
import { PulseEvidence } from '../../components/pulse/sixTab/PulseEvidence';

type PulseTab = 'overview' | 'global' | 'sectors' | 'macro' | 'deals' | 'evidence';

const PULSE_TABS: Array<{ id: PulseTab; labelKey: string }> = [
  { id: 'overview', labelKey: 'pulse.tabs.overview' },
  { id: 'global', labelKey: 'pulse.tabs.global' },
  { id: 'sectors', labelKey: 'pulse.tabs.sectors' },
  { id: 'macro', labelKey: 'pulse.tabs.macro' },
  { id: 'deals', labelKey: 'pulse.tabs.deals' },
  { id: 'evidence', labelKey: 'pulse.tabs.evidence' },
];

function isValidPulseTab(t: string | null): t is PulseTab {
  return t === 'overview' || t === 'global' || t === 'sectors' || t === 'macro' || t === 'deals' || t === 'evidence';
}

// HYD-PINS: the no-op subscription for the mounted-gate hydration
// detector — the snapshot never changes post-mount, so there is nothing
// to subscribe to.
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
  // The B-41 aliasing fix rides the ONE canonical extraction #745 landed
  // (lib/pulse/overviewChange.ts — changePercent24h first, never a
  // change/price division); this page adds no second formula (rule 14).
  return observedChangePct(x) ?? 0;
}

interface WbPanelIndicator { code: string; label: string; unit: string; value: number; year: number }
interface WbPanelData { country: string; source: string; feedId: string; attribution: string; fetchedAt: string; indicators: WbPanelIndicator[] }

/** Isolated so useSearchParams cannot deopt /pulse prerender (same pattern as StockTabSync). */
function PulseTabSync({ onTab }: { onTab: (tab: string) => void }) {
  const searchParams = useSearchParams();
  useEffect(() => {
    const t = searchParams.get('tab');
    // LOCKED DESIGN: no ?tab= (or an unknown legacy tab) lands on
    // OVERVIEW — never Macro Regime.
    onTab(isValidPulseTab(t) ? t : 'overview');
  }, [searchParams, onTab]);
  return null;
}

export default function MarketPulsePage() {
  const { t } = useLanguage();
  const router = useRouter();

  const [tab, setTab] = useState<PulseTab>('overview');
  const [activeLens, setActiveLens] = useState<LensKey>('none');

  const [prices, setPrices] = useState<Record<string, any> | null>(null);
  const [breadth, setBreadth] = useState<any | null>(null);
  // HYD-PINS (founder direction, 2026-10-10): currencies === null means
  // "not yet resolved"; the first byte carries the honest unavailable
  // state; every failure path resolves to [] (never a stranded loader).
  const [currencies, setCurrencies] = useState<any[] | null>(null);
  const [wbMacro, setWbMacro] = useState<WbPanelData | null>(null);
  const [wbDone, setWbDone] = useState(false);
  const [liveMacro, setLiveMacro] = useState<LiveMacro | null>(null);
  const [blocks, setBlocks] = useState<any | null>(null);
  const [yieldQuotes, setYieldQuotes] = useState<Record<string, QuoteLike> | null>(null);
  // One clock reading per mount for freshness badges (never re-rendered text).
  const [nowMs] = useState(() => Date.now());

  // The mounted gate — the canonical hydration detector.
  const fxStarted = useSyncExternalStore(noopSubscribe, () => true, () => false);

  const syncTab = useCallback((raw: string) => {
    if (isValidPulseTab(raw)) setTab(raw);
  }, []);

  // Deep-link tabs via ?tab= (the shell strip + the page pills share it).
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPop = () => {
      const t = new URLSearchParams(window.location.search).get('tab');
      if (isValidPulseTab(t)) setTab(t);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  /** The locked tab navigation: ?tab= is the ONE state — the pill click
   *  updates the URL (router.replace, no scroll jump) AND the state, so
   *  the shell strip and the page pills can never disagree (the
   *  stuck-Evidence bug). */
  const gotoTab = useCallback((next: PulseTab) => {
    setTab(next);
    router.replace(`/pulse?tab=${next}`, { scroll: false });
  }, [router]);

  // Persist lens
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('economyPlus.activeLens');
      setActiveLens(parseLensKey(saved));
    } catch {}
  }, []);
  useEffect(() => {
    try { window.localStorage.setItem('economyPlus.activeLens', activeLens); } catch {}
  }, [activeLens]);

  // ── The v8.1 data layer (unchanged contracts) ──────────────────────────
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
    const timer = setInterval(run, 60000);
    return () => { cancelled = true; clearInterval(timer); };
  }, []);

  // World indices for the Overview tape (S&P 500 rides the same snapshot
  // as the ticker — one fetch, merged into the same prices map).
  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        const res = await fetch('/api/prices?symbols=SPX,DJI,IXIC,DAX,FTSE,HSI', { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled && data && typeof data === 'object') setPrices((prev) => ({ ...(prev ?? {}), ...data }));
      } catch {}
    };
    run();
    return () => { cancelled = true; };
  }, []);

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
    const timer = setInterval(run, 120000);
    return () => { cancelled = true; clearInterval(timer); };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        const res = await fetch('/api/pulse/currency', { cache: 'no-store' });
        // HYD-PINS: a non-OK response resolves to the honest unavailable
        // state ([]), never a stranded "Fetching…".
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
    const timer = setInterval(run, 120000);
    return () => { cancelled = true; clearInterval(timer); };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        const res = await fetch('/api/macro/worldbank', { cache: 'no-store' });
        if (!res.ok) {
          if (!cancelled) setWbDone(true);
          return;
        }
        const data = await res.json();
        if (!cancelled) { setWbMacro(data); setWbDone(true); }
      } catch {
        if (!cancelled) setWbDone(true);
      }
    };
    run();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        const res = await fetch('/api/macro/live', { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled && data) setLiveMacro(data as LiveMacro);
      } catch {}
    };
    run();
    const timer = setInterval(run, 300000);
    return () => { cancelled = true; clearInterval(timer); };
  }, []);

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
    const timer = setInterval(run, 120000);
    return () => { cancelled = true; clearInterval(timer); };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        const res = await fetch('/api/prices?symbols=US3MTB,US2Y,US5Y,US10Y,US30Y,IN10YS', { cache: 'no-store' });
        if (!res.ok) {
          if (!cancelled) setYieldQuotes({});
          return;
        }
        const data = await res.json();
        if (!cancelled) setYieldQuotes(data ?? {});
      } catch {
        if (!cancelled) setYieldQuotes({});
      }
    };
    run();
    return () => { cancelled = true; };
  }, []);

  // ── Derived (the v8.1 semantics, unchanged) ───────────────────────────
  const MACRO_INDICATORS_LIVE = applyMacroFreshness(
    applyMacroOverlay(MACRO_INDICATORS_EN, MACRO_INDICATORS_EN, liveMacro ?? EMPTY_LIVE_MACRO),
    Date.now(),
  );

  const mood = useMemo(() => {
    // P0-PARITY: the SAME selector the home page's Market Mood card reads;
    // no observed constituent A/D ⇒ unavailable, never a default neutral.
    const computed = computePulseMood(selectMarketMood(breadth));
    return { mood: computed.label, score: computed.score, color: computed.color, description: computed.description };
  }, [breadth]);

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
    // The observed change comes from the ONE extraction #745 landed — the
    // same canonical changePercent24h channel the shell ticker reads, so
    // one wire prints one percent on both surfaces. A price with no
    // disclosed change is not a 0% day: the helper answers null and the
    // tile renders '—'.
    const p = observedChangePct(q);
    if (p === null || !Number.isFinite(p)) return '';
    const r = Math.round(p * 100) / 100;
    return (r > 0 ? '+' : r < 0 ? '−' : '') + Math.abs(r).toFixed(2) + '%';
  };
  const toneFor = (k: string, weakIsBad = false) => {
    const p = getPct(live(k));
    if (!Number.isFinite(p) || p === 0) return 'var(--mp-mute)';
    const up = p > 0;
    return (up !== weakIsBad) ? 'var(--mp-up)' : 'var(--mp-down)';
  };

  const sectorRows: SectorRow[] = Array.isArray(breadth?.sectors) ? breadth.sectors : [];
  const benchRow = sectorRows.find((s) => s.sector === 'NIFTY 50') ?? null;
  const sortedSectors = [...sectorRows.filter((s) => s.sector !== 'NIFTY 50')].sort(
    (a, b) => (safeNum(b.changePct) ?? -Infinity) - (safeNum(a.changePct) ?? -Infinity),
  );
  const face = breadthCountsFace(breadth?.breadth);
  // The advance-share denominator: the NIFTY-50 constituent count
  // (advances + declines + unchanged from the equity breadth payload).
  const equityTotal = (() => {
    const a = safeNum(breadth?.equityBreadth?.advances);
    const d = safeNum(breadth?.equityBreadth?.declines);
    const u = safeNum(breadth?.equityBreadth?.unchanged);
    if (a === null || d === null) return null;
    return a + d + (u ?? 0);
  })();
  const sectorAdvancing = sortedSectors.filter((s) => (safeNum(s.changePct) ?? 0) > 0).length;
  const sectorDeclining = sortedSectors.filter((s) => (safeNum(s.changePct) ?? 0) < 0).length;

  const lensContext = {
    us10yPct: safeNum(yieldQuotes?.['US10Y']?.price),
    us2yPct: safeNum(yieldQuotes?.['US2Y']?.price),
    usdinr: safeNum(live('USD/INR')?.price ?? live('USD/INR')?.last),
    usdinrChangePct: (() => { const p = getPct(live('USD/INR')); return Number.isFinite(p) ? p : null; })(),
    moodScore: mood.score,
    topSector: sortedSectors[0] && safeNum(sortedSectors[0].changePct) !== null ? { name: sortedSectors[0].sector, changePct: safeNum(sortedSectors[0].changePct) as number } : null,
    worstSector: sortedSectors[sortedSectors.length - 1] && safeNum(sortedSectors[sortedSectors.length - 1].changePct) !== null ? { name: sortedSectors[sortedSectors.length - 1].sector, changePct: safeNum(sortedSectors[sortedSectors.length - 1].changePct) as number } : null,
  };
  const lensCards = (['friedman', 'hayek', 'keynes'] as const).map((lensKey) => ({
    key: lensKey,
    label: LENS_LABEL[lensKey] ?? lensKey,
    // lensTakeaway answers that lens's reads (templated over the observed
    // values — no hand-written commentary); join the read lines.
    text: lensTakeaway(lensKey, lensContext as any).map((r) => r.text).join(' '),
  }));

  // Nine-field registry (PDF p.5): derived metrics from the SAME plotted
  // points and payloads — the shell's registry drawer cannot disagree.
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

  // The editorial lead: DERIVED from the same snapshot the tape reads —
  // no hand-written market commentary (rule 1).
  const headline = useMemo(() => {
    const nifty = pctStr('NIFTY50') || null;
    const top = sortedSectors[0] && safeNum(sortedSectors[0].changePct) !== null
      ? `${sortedSectors[0].sector} ${pctStr('NIFTY50') ? 'leads' : 'leads the tape'}`
      : null;
    const worst = sortedSectors[sortedSectors.length - 1] && safeNum(sortedSectors[sortedSectors.length - 1].changePct) !== null && sectorDeclining > 0
      ? `${sortedSectors[sortedSectors.length - 1].sector} trails`
      : null;
    const spx = pctStr('SPX') ? `US stocks ${Number(getPct(live('SPX'))) > 0 ? 'advance' : 'ease'}` : null;
    const parts = [
      nifty ? `Nifty 50 ${nifty} on the session` : 'The tape waits for its first observation',
      top,
      worst ? `while ${worst.toLowerCase()}` : null,
      spx,
    ].filter(Boolean);
    return parts.length > 1 ? parts.join(' — ') + '.' : 'Market Pulse — every figure carries its own observation state.';
  }, [prices, breadth]); // eslint-disable-line react-hooks/exhaustive-deps

  const deck = useMemo(() => {
    const b = face.advances !== '—' ? `${face.advances} Nifty-50 constituents advancing against ${face.declines} declining` : null;
    const m = mood.score !== null ? `Market Mood reads ${mood.score}/100 (${mood.mood.toLowerCase()})` : 'Market Mood is unavailable until NSE advances/declines are observed';
    const wb = wbMacro && wbMacro.indicators.length > 0 ? `World Bank annuals (statistical year ${wbMacro.indicators[0].year}) sit in Macro & Brief` : null;
    return [b, m, wb].filter(Boolean).join(' · ') + '.';
  }, [breadth, mood.score, wbMacro]); // eslint-disable-line react-hooks/exhaustive-deps

  const tape = useMemo(() => {
    const items: Array<{ sym: string; key: string; dp: number }> = [
      { sym: 'NIFTY 50', key: 'NIFTY50', dp: 2 },
      { sym: 'SENSEX', key: 'SENSEX', dp: 2 },
      { sym: 'S&P 500', key: 'SPX', dp: 2 },
      { sym: 'USD/INR', key: 'USD/INR', dp: 4 },
      { sym: 'GOLD', key: 'GOLD', dp: 2 },
      { sym: 'BTC', key: 'BTC', dp: 0 },
    ];
    return items.map((it) => {
      // Per-figure provenance (C35): each tape card stamps ITS OWN
      // observation time — the entry's server-disclosed lastUpdated via
      // formatIstStamp (the ONE IST formatter) — or — when the feed
      // disclosed none. Never the fetch time, never a shared stamp.
      const lu = live(it.key)?.lastUpdated;
      const asofMs = typeof lu === 'string' && lu && Number.isFinite(Date.parse(lu)) ? Date.parse(lu) : null;
      return {
        sym: it.sym,
        price: priceStr(it.key, it.dp),
        pct: pctStr(it.key) || '—',
        tone: toneFor(it.key),
        asof: asofMs !== null ? formatIstStamp(new Date(asofMs)) : null,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prices]);

  const withdrawn = (MACRO_INDICATORS_LIVE as any[])
    .filter((ind) => ind.value === '—' || ind.value === null)
    .map((ind) => ({ label: String(ind.label), asOf: typeof ind.asOf === 'string' ? ind.asOf : undefined }));

  const brief = (() => {
    try {
      const b = getDailyBrief_EN();
      return (b.sections ?? []).map((s: any) => ({ heading: `${s.icon ?? ''} ${s.title}`.trim(), body: String(s.content ?? '') }));
    } catch {
      return [];
    }
  })();

  // The snapshot dateline rides IST (locked design) — formatIstStamp is
  // arithmetic IST, so SSR and hydration agree byte-for-byte (Rule 18).
  // An unparsable stamp renders no clock at all — never a fabricated one.
  const stamp = (() => {
    if (!breadthStamp) return null;
    const ms = Date.parse(breadthStamp);
    return Number.isFinite(ms) ? formatIstStamp(new Date(ms)) : null;
  })();

  // ── Render: the locked broadsheet shell ───────────────────────────────
  return (
    <div className="mp-shell">
      <Suspense fallback={null}>
        <PulseTabSync onTab={syncTab} />
      </Suspense>

      <header className="mp-masthead">
        <div>
          <h1 className="mp-wordmark">Rishi <span>Market Pulse</span></h1>
          <p className="mp-small mp-mute" style={{ margin: '2px 0 0' }}>
            WSJ meets Storybook · unified 6-tab design · every figure carries its own observation state
          </p>
        </div>
        <div className="mp-masthead-right">
          <span className={`mp-tag ${breadthStatus === 'LIVE' ? 'mp-tag-live' : 'mp-tag-cached'}`}>{breadthStatus}{stamp ? ` · ${stamp}` : ''}</span>
        </div>
      </header>

      <nav className="mp-tabbar" role="tablist" aria-label="Market Pulse tabs">
        {PULSE_TABS.map(({ id, labelKey }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              id={`mp-tab-${id}`}
              aria-selected={active}
              aria-controls={`panel-${id === 'macro' ? 'macro' : id}`}
              aria-current={active ? 'page' : undefined}
              className={`mp-tab ${active ? 'active' : ''}`}
              onClick={() => gotoTab(id)}
            >
              {t(labelKey)}
            </button>
          );
        })}
        <span className="mp-tabbar-note">/pulse?tab={tab}</span>
      </nav>

      {tab === 'overview' ? (
        <PulseOverview
          t={t}
          tape={tape}
          headline={headline}
          deck={deck}
          face={face}
          equityTotal={equityTotal}
          sectorAdvancing={sectorAdvancing}
          sectorDeclining={sectorDeclining}
          sectorRows={sortedSectors}
          mood={{ label: mood.mood, score: mood.score, color: mood.color, description: mood.description }}
          statusWord={breadthStatus}
          stamp={stamp}
          lensCards={lensCards}
          currencies={currencies}
          fxStarted={fxStarted}
          jump={(next) => gotoTab(next as PulseTab)}
        />
      ) : null}

      {tab === 'global' ? (
        <PulseGlobal activeLens={activeLens === 'none' ? 'None' : (LENS_LABEL[activeLens] as any)} />
      ) : null}

      {tab === 'sectors' ? (
        <PulseSectors
          sectorRows={sectorRows}
          benchRow={benchRow}
          face={face}
          equityTotal={equityTotal}
          statusWord={breadthStatus}
          stamp={stamp}
        />
      ) : null}

      {tab === 'macro' ? (
        <PulseMacro
          wbMacro={wbMacro}
          wbDone={wbDone}
          withdrawn={withdrawn}
          yieldQuotes={yieldQuotes}
          nowMs={nowMs}
          fxBase={fxBase}
          sensitivity={CURRENCY_SENSITIVITY_EN as any}
          brief={brief}
          regimeLabel={String(MACRO_REGIME_EN?.label ?? 'not established')}
        />
      ) : null}

      {tab === 'deals' ? <PulseDeals blocks={blocks} /> : null}

      {tab === 'evidence' ? <PulseEvidence /> : null}
    </div>
  );
}
