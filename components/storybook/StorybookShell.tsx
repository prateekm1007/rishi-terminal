'use client';
// P2-STORYBOOK-DOCK: ONE shared Storybook v4 shell, parameterised by asset
// class and mounted by the five detail pages. Story Mode (default) layers the
// hero / verdict / chart+Story Strip / beats / poll ABOVE the page's existing
// modules; Pro Mode adds the KPI strip, comparative chart, feed and the
// asset modules. Everything numeric comes from existing feeds/hooks: the live
// prices batch (useLivePrices), the existing history path (usePriceHistory →
// /api/history), the fundamentals hook, /api/crypto/analytics, /api/macro/live,
// /api/gurus and /api/news. Missing inputs render honest states (— / not
// observed); no clock, no randomness, no fabricated number.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useLanguage } from '@/lib/language';
import { useLivePrices, type PriceData } from '@/hooks/useLivePrices';
import { usePriceHistory } from '@/hooks/usePriceHistory';
import { useBulkFundamentals, useFundamentals } from '@/hooks/useFundamentals';
import { fundamentalsLiveness } from '@/lib/liveFundamentals';
import { observedPrice, presentationState } from '@/lib/pricePresentation';
import { formatUsdCompact } from '@/lib/format';
import { CRYPTO_ONCHAIN } from '@/data/crypto';
import {
  ASSET_ACCENTS, DEFAULT_TIMEFRAME, DOCK_PERSONAS, LIVE_SYMBOLS,
  comparativeFor, defaultPersonaId, expandComparativeNote, isStorybookTimeframe,
  type StorybookAsset, type StorybookTimeframe,
} from '@/lib/storybook/assetConfig';
import { MAX_MESSAGE_CHARS } from '@/lib/storybook/askRishi';
import { buildBriefCards, type BriefFacts } from '@/lib/storybook/brief';
import { eventDate, gapPts, istStamp, pctOrDash, quoteText, windowFacts } from '@/lib/storybook/facts';
import { buildChapterBeats, buildHero, buildVerdictBadge, type AthFacts, type ChapterFacts, type HeroInput, type QuoteFacts, type Tr } from '@/lib/storybook/hero';
import { filterNewsForAsset, storyEventContext, type NewsItemLike } from '@/lib/storybook/storyEvents';
import type { Curve } from '@/lib/storybook/yieldShock';
import { AdvisorDock, type DockTab } from './AdvisorDock';
import { RISHI_ASK_EVENT } from '@/components/replay/BarReplayPanel';
import { StoryMode } from './StoryMode';
import { ProMode, type FeedItem, type Kpi } from './ProMode';
import {
  DominanceDonut, FearGreedTrend, FyDigest, GlobalYields, InrCrosses, MetalsMove, PeerRoeBar,
  QualityRadar, SpreadBars, SupplyDigest, UtcProvenance, YieldGapBars, YieldShockPanel, type RadarAxis,
} from './AssetModules';

export interface StockVerdictProp { score: number | null; allowed: boolean; scoresCount: number; hasLedgerVerdict: boolean }
export interface StorybookShellProps {
  asset: StorybookAsset;
  /** Canonical registry symbol (RELIANCE, BTC, EUR/USD, GOLD, US10Y). */
  symbol: string;
  name: string;
  sector?: string | null;
  /** Names that count as a mention of this asset in the news feed. */
  aliases?: readonly string[];
  /** Commodities: the instrument's quote unit (e.g. "USD/oz"). */
  unit?: string | null;
  /** Stocks only — the page's own server-computed verdict state. */
  verdict?: StockVerdictProp | null;
  /** Stocks only — the peer table's set (Peer ROE bar). */
  peerSymbols?: readonly string[];
  /** Stocks only — the five QVPS pillar scores (existing computed scores). */
  radarAxes?: readonly RadarAxis[];
  /** Stocks only — the page's SSR price peek, keyed by symbol. */
  initialPrices?: Record<string, PriceData> | null;
}

/** The ONE handoff every `Ask Rishi →` on the page routes through: switches
 *  the dock to the Ask Rishi tab, PRESERVES the selected persona, and
 *  prefills the query box with the EXACT verbatim context (never auto-sends —
 *  the Send button stays the user's spend decision). */
export const StorybookAskContext = createContext<{ askRishiWithContext: (message: string) => void } | null>(null);
const noop = () => {};
export function useAskRishi(): (message: string) => void {
  return useContext(StorybookAskContext)?.askRishiWithContext ?? noop;
}

function fmt(template: string, params?: Record<string, string>): string {
  return params ? template.replace(/\{(\w+)\}/g, (_m, k: string) => params[k] ?? '') : template;
}
const rec = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' ? (v as Record<string, unknown>) : null);
const n = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const s = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
function readPoll(key: string): number | null {
  if (typeof window === 'undefined') return null;
  try {
    const v = Number(window.localStorage.getItem(key));
    return Number.isFinite(v) && v >= 0 ? v : null;
  } catch { return null; }
}
interface GuruWire { score: number | null; outputType: string }

export function StorybookShell({ asset, symbol, name, sector = null, aliases = [], unit = null, verdict = null, peerSymbols = [], radarAxes = [], initialPrices = null }: StorybookShellProps) {
  const { t } = useLanguage();
  const tr = useCallback<Tr>((key, params) => fmt(t(`storybook.${key}`), params), [t]);
  const accent = ASSET_ACCENTS[asset].accent;

  const [mode, setMode] = useState<'story' | 'pro'>('story');
  const [tf, setTf] = useState<StorybookTimeframe>(DEFAULT_TIMEFRAME);
  const [dockTab, setDockTab] = useState<DockTab>('ask');
  const personas = DOCK_PERSONAS[asset];
  const [personaId, setPersonaId] = useState(() => defaultPersonaId(personas));
  const [question, setQuestion] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const pollKey = `storybook:poll:${asset}:${symbol}`;
  const [vote, setVote] = useState<number | null>(() => readPoll(pollKey));
  const [feedFilter, setFeedFilter] = useState('All');

  // ── existing feeds ─────────────────────────────────────────────────
  const liveSymbols = useMemo(() => [symbol, ...LIVE_SYMBOLS[asset]], [asset, symbol]);
  const live = useLivePrices(liveSymbols, 60_000, initialPrices ?? undefined);
  const chart = usePriceHistory(symbol, tf);
  const facts1y = usePriceHistory(symbol, '1Y');
  // C34 (bond-in10ys-stale-and-fields): the comparative derives from the
  // PAGE (the other 10Y sovereign), not the class table alone — /bonds/IN10YS
  // compares against the US 10Y Treasury yield, never against itself.
  const comparative = comparativeFor(asset, symbol);
  const compare = usePriceHistory(comparative.symbol, tf);
  const peerList = useMemo(() => (asset === 'stocks' ? [...peerSymbols] : []), [asset, peerSymbols]);
  const fund = useFundamentals(asset === 'stocks' ? symbol : '');
  const bulk = useBulkFundamentals(peerList);

  const [analytics, setAnalytics] = useState<{ coin: Record<string, unknown> | null; global: Record<string, unknown> | null; fearGreed: Record<string, unknown> | null } | null>(null);
  const [macro, setMacro] = useState<Record<string, unknown> | null>(null);
  const [gurus, setGurus] = useState<GuruWire[] | null>(null);
  const [news, setNews] = useState<NewsItemLike[] | null>(null);

  useEffect(() => {
    if (asset !== 'crypto') return;
    let cancelled = false;
    fetch('/api/crypto/analytics', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: unknown) => { if (cancelled) return; const o = rec(d); setAnalytics(o ? { coin: rec(rec(o.coins)?.[symbol]), global: rec(o.global), fearGreed: rec(o.fearGreed) } : null); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [asset, symbol]);
  useEffect(() => {
    if (asset !== 'forex' && asset !== 'bonds') return;
    let cancelled = false;
    fetch('/api/macro/live')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: unknown) => { if (!cancelled) setMacro(rec(d)); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [asset]);
  useEffect(() => {
    if (asset !== 'crypto' && asset !== 'commodities') return;
    let cancelled = false;
    fetch(`/api/gurus?kind=${asset === 'crypto' ? 'crypto' : 'commodity'}&symbol=${encodeURIComponent(symbol)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: unknown) => {
        if (cancelled) return;
        const list = rec(d)?.gurus;
        setGurus(Array.isArray(list) ? (list as unknown[]).map((g) => { const o = rec(g); return { score: n(o?.score), outputType: s(o?.outputType) ?? '' }; }).filter((g) => g !== null) as GuruWire[] : null);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [asset, symbol]);
  useEffect(() => {
    let cancelled = false;
    // The SAME /api/news aggregation the news page uses (filtering is client-side).
    fetch('/api/news')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: unknown) => { if (cancelled) return; const list = rec(d)?.news; setNews(Array.isArray(list) ? list as NewsItemLike[] : null); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  // ── live facts (null-safe end to end) ─────────────────────────────
  const entry: PriceData | null = live.prices[symbol] ?? null;
  const state = presentationState(entry);
  const quote: QuoteFacts = {
    price: observedPrice(entry), changePct: entry?.changePercent24h ?? null, changeAbs: entry?.changeAbs ?? null,
    observedAt: entry?.lastUpdated ?? null, source: entry?.source ?? null, state,
  };
  const range = useMemo(() => windowFacts(facts1y.points), [facts1y.points]);
  const px = (key: string): PriceData | null => live.prices[key] ?? null;
  const chg = (key: string): number | null => px(key)?.changePercent24h ?? null;
  const obs = (key: string): number | null => observedPrice(px(key));

  // crypto
  const coinPrice = n(analytics?.coin?.price), fromAth = n(analytics?.coin?.fromAthPct), ath = n(analytics?.coin?.ath), sma200 = n(analytics?.coin?.sma200);
  const domLive = symbol === 'BTC' ? n(analytics?.global?.btcDominancePct) : symbol === 'ETH' ? n(analytics?.global?.ethDominancePct) : null;
  const domRef = CRYPTO_ONCHAIN[symbol]?.dominance ?? null;
  const dominance = asset === 'crypto' && domLive !== null
    ? { value: domLive, live: true, source: s(analytics?.global?.source) ?? s(analytics?.global?.asOf), asOf: s(analytics?.global?.asOf) }
    : asset === 'crypto' && domRef !== null ? { value: domRef, live: false, source: null, asOf: null } : null;
  const athFacts: AthFacts | null = asset === 'crypto' && fromAth !== null ? { fromAthPct: fromAth, ath } : null;
  const ma200 = asset === 'crypto' && (coinPrice ?? quote.price) !== null && sma200 !== null ? { price: coinPrice ?? quote.price, ma: sma200 } : null;
  // bonds
  const macroYield = (key: string): { value: number; asOf: string | null } | null => { const m = rec(rec(macro?.usYields)?.[key]); const v = n(m?.value); return v === null ? null : { value: v, asOf: s(m?.asOf) }; };
  const tenorYears: Record<string, number | null> = { '2Y': 2, '5Y': 5, '10Y': 10, '30Y': 30 };
  const curve: Curve = asset === 'bonds'
    ? ['US2Y', 'US5Y', 'US10Y', 'US30Y'].map((key) => { const live = obs(key); const m = live === null ? macroYield(key) : null; return { tenor: key.slice(2), years: tenorYears[key.slice(2)] ?? null, yieldPct: live ?? m?.value ?? null }; })
    : [];
  // C36 (bond-in10ys-stale-and-fields): ONE observation for the IN 10Y
  // field. The number comes from the live batch entry, and the as-of
  // printed beside it is THAT SAME entry's disclosed observation period
  // (the wire's `lastUpdated` carries the FRED series period for cached
  // replays — corrective gate 3). The live defect printed the entry's
  // 6.84 (observed 2026-08-01) beside the macro row's 2026-11-01 date.
  // The macro fallback stays for the empty-entry case, value and date
  // together.
  const in10yEntry = asset === 'bonds' ? px('IN10YS') : null;
  const in10yObserved = in10yEntry !== null ? observedPrice(in10yEntry) : null;
  const in10y = asset === 'bonds' ? (in10yObserved ?? n(rec(macro?.india10yPct)?.value)) : null;
  const in10yAsOf = in10yObserved !== null
    ? (typeof in10yEntry?.lastUpdated === 'string' && in10yEntry.lastUpdated ? in10yEntry.lastUpdated.slice(0, 10) : null)
    : s(rec(macro?.india10yPct)?.asOf);
  const y10 = curve.find((p) => p.tenor === '10Y')?.yieldPct ?? null;
  const y2 = curve.find((p) => p.tenor === '2Y')?.yieldPct ?? null;
  const slope = asset === 'bonds' ? gapPts(y10, y2) : null;
  // forex
  const crosses = { usd: obs('USD/INR'), eur: obs('EUR/INR'), gbp: obs('GBP/INR') };
  const policy = asset === 'forex' && macro
    ? { usd: n(rec(macro.fedFundsPct)?.value), usdDate: s(rec(macro.fedFundsPct)?.asOf), inr: n(rec(macro.india10yPct)?.value), inrDate: s(rec(macro.india10yPct)?.asOf) }
    : null;
  // commodities
  const metals = { gold: chg('GOLD'), silver: chg('SILVER') };
  const spread = asset === 'commodities' ? gapPts(obs('BRENT'), obs('WTI')) : null;
  // stocks
  // The fundamentals endpoint serves a LABELLED STATIC fallback when upstreams
  // fail — those numbers are not observations, so every builder sees null until
  // the liveness gate says live (the KPI/beat then says "not observed").
  const ff = fund.fundamentals;
  const fundLive = ff !== null && fundamentalsLiveness(ff) === 'live';
  const de = fundLive && ff ? ff.debtToEquity : null;
  const roce = fundLive && ff ? ff.roce : null;
  const rev = fundLive && ff ? ff.revCagr3y : null;
  const fundamentalsStamp = fundLive && ff && (ff.lastUpdated || ff.source)
    ? { date: istStamp(ff.lastUpdated), source: ff.source ?? null } : null;

  // ── pure builders ──────────────────────────────────────────────────
  const heroInput: HeroInput = { name, symbol, quote, window: range, dominance, ath: athFacts, ma200, curve: asset === 'bonds' ? curve : null, crosses, spread, metals };
  const hero = buildHero(asset, heroInput, tr);
  const chapterFacts: ChapterFacts = { name, quote, window: range, dominance, ma200, debtToEquity: de, roce, revenueCagrPct: rev, ath: athFacts, changePct: quote.changePct, slope, spread, metals };
  const beats = buildChapterBeats(asset, chapterFacts, tr);
  const briefFacts: BriefFacts = {
    debtToEquity: de, roce, revenueCagrPct: rev, fundamentalsStamp, window: range, dominance, ath: athFacts, changePct: quote.changePct, policy,
    provenance: entry ? { state: state.toUpperCase(), source: entry.source, time: entry.lastUpdated } : null, crosses, spread, metals,
    curve: asset === 'bonds' ? curve : null, in10y,
  };
  const cards = buildBriefCards(asset, briefFacts, tr);

  const gurusValid = (gurus ?? []).filter((g) => g.score !== null);
  const guruAvg = gurusValid.length ? Math.round(gurusValid.reduce((a, g) => a + (g.score as number), 0) / gurusValid.length) : null;
  const verdictBadge = asset === 'stocks' && verdict
    ? buildVerdictBadge({ allowed: verdict.allowed && verdict.score !== null, score: verdict.score, scoresCount: verdict.scoresCount }, tr)
    : asset === 'crypto' || asset === 'commodities'
      ? buildVerdictBadge({ allowed: guruAvg !== null, score: guruAvg, scoresCount: gurusValid.length }, tr)
      : buildVerdictBadge({ allowed: false, score: null, scoresCount: 0 }, tr);
  const verdictNote = asset === 'stocks' && verdict && !verdict.allowed && verdict.hasLedgerVerdict
    ? tr('v.ledgerNote')
    : asset === 'forex' ? tr('v.forexReason')
      : asset === 'bonds' ? tr('v.bondsReason')
        : gurusValid.some((g) => g.outputType === 'heuristic-reference') ? tr('v.heuristicNote') : null;

  const events = useMemo(() => filterNewsForAsset(asset, news, symbol, aliases), [asset, news, symbol, aliases]);

  // ── Pro Mode inputs ────────────────────────────────────────────────
  const obsMs = quote.observedAt ? Date.parse(quote.observedAt) : null;
  const kpi = (label: string, value: string, unit: string | null, dateMs: number | null, observed: boolean): Kpi => ({ label, value, unit, dateMs, observed });
  const pos = range && range.positionPct !== null ? String(range.positionPct) : '—';
  const kpis: Kpi[] = (() => {
    switch (asset) {
      case 'stocks': return [
        kpi('Price', quoteText('stocks', quote.price), null, obsMs, quote.price !== null),
        kpi('Change', pctOrDash(quote.changePct), null, obsMs, quote.changePct !== null),
        kpi('52W position', pos, '%', range?.lastT ?? null, range !== null && range.positionPct !== null),
        kpi('D/E', de === null ? '—' : de.toFixed(2), null, fund.fundamentals?.lastUpdated ? Date.parse(fund.fundamentals.lastUpdated) : null, de !== null),
        kpi('ROCE', roce === null ? '—' : roce.toFixed(1), '%', fund.fundamentals?.lastUpdated ? Date.parse(fund.fundamentals.lastUpdated) : null, roce !== null),
        kpi('Rev CAGR 3Y', pctOrDash(rev), null, fund.fundamentals?.lastUpdated ? Date.parse(fund.fundamentals.lastUpdated) : null, rev !== null),
      ];
      case 'crypto': {
        const cap = n(analytics?.coin?.marketCap);
        return [
          kpi('Price', quoteText('crypto', coinPrice ?? quote.price), null, obsMs, (coinPrice ?? quote.price) !== null),
          kpi('24h', pctOrDash(n(analytics?.coin?.change24h) ?? quote.changePct), null, obsMs, (n(analytics?.coin?.change24h) ?? quote.changePct) !== null),
          kpi('Dominance', dominance ? String(dominance.value) : '—', '%', null, dominance !== null),
          kpi('From ATH', pctOrDash(fromAth), null, null, fromAth !== null),
          kpi('200-D MA', quoteText('crypto', sma200), null, null, sma200 !== null),
          kpi('Market cap', cap === null ? '—' : formatUsdCompact(cap), null, null, cap !== null),
        ];
      }
      case 'forex': return [
        kpi('Rate', quoteText('forex', quote.price), null, obsMs, quote.price !== null),
        kpi('24h', pctOrDash(quote.changePct), null, obsMs, quote.changePct !== null),
        kpi('52W position', pos, '%', range?.lastT ?? null, range !== null && range.positionPct !== null),
        kpi('USD/INR', quoteText('forex', crosses.usd), null, px('USD/INR')?.lastUpdated ? Date.parse(px('USD/INR')!.lastUpdated as string) : null, crosses.usd !== null),
        kpi('EUR/INR', quoteText('forex', crosses.eur), null, px('EUR/INR')?.lastUpdated ? Date.parse(px('EUR/INR')!.lastUpdated as string) : null, crosses.eur !== null),
        kpi('GBP/INR', quoteText('forex', crosses.gbp), null, px('GBP/INR')?.lastUpdated ? Date.parse(px('GBP/INR')!.lastUpdated as string) : null, crosses.gbp !== null),
      ];
      case 'commodities': {
        const unitText = typeof unit === 'string' ? unit : null;
        const face = (key: string) => (obs(key) === null ? '—' : quoteText('commodities', obs(key)));
        return [
          kpi('Price', face(symbol), unitText, obsMs, quote.price !== null),
          kpi('1D', pctOrDash(quote.changePct), null, obsMs, quote.changePct !== null),
          kpi('52W position', pos, '%', range?.lastT ?? null, range !== null && range.positionPct !== null),
          kpi('GOLD 1D', pctOrDash(metals.gold), null, px('GOLD')?.lastUpdated ? Date.parse(px('GOLD')!.lastUpdated as string) : null, metals.gold !== null),
          kpi('SILVER 1D', pctOrDash(metals.silver), null, px('SILVER')?.lastUpdated ? Date.parse(px('SILVER')!.lastUpdated as string) : null, metals.silver !== null),
          kpi('Brent−WTI', spread === null ? '—' : spread.toFixed(2), 'USD/bbl', null, spread !== null),
        ];
      }
      default: return [
        kpi(symbol, quoteText('bonds', quote.price), null, obsMs, quote.price !== null),
        kpi('US 2Y', y2 === null ? '—' : y2.toFixed(2), '%', null, y2 !== null),
        kpi('US 5Y', curve[1]?.yieldPct === null || curve[1] === undefined ? '—' : String(curve[1].yieldPct), '%', null, curve[1]?.yieldPct != null),
        kpi('US 10Y', y10 === null ? '—' : y10.toFixed(2), '%', null, y10 !== null),
        kpi('US 30Y', curve[3]?.yieldPct == null ? '—' : curve[3].yieldPct?.toFixed(2) ?? '—', '%', null, curve[3]?.yieldPct != null),
        kpi('IN 10Y', in10y === null ? '—' : in10y.toFixed(2), '%', in10yObserved !== null && in10yEntry?.lastUpdated ? Date.parse(in10yEntry.lastUpdated) : null, in10y !== null),
      ];
    }
  })();
  const feedItems: FeedItem[] = events.map((e) => ({ id: e.id, title: e.headline, source: e.source, date: eventDate(e.pubDate), category: e.category, url: e.url, handoff: storyEventContext(e, tr('story.feedItem')) }));
  const shownFeed = feedItems.filter((f) => feedFilter === 'All' || f.category === feedFilter);

  let extras: ReactNode = null;
  let evidenceNote: ReactNode = null;
  if (asset === 'stocks') {
    const rows = peerList.map((sym) => { const f = bulk.fundamentals[sym]; return { symbol: sym, name: sym, roe: f?.roe ?? null, observed: f ? fundamentalsLiveness(f) === 'live' : false }; });
    const fy = fund.fundamentals;
    extras = (
      <div className="sb-pro-modules">
        <PeerRoeBar rows={rows} self={symbol} tr={tr} />
        <QualityRadar axes={radarAxes} tr={tr} />
        <FyDigest kpis={[
          { label: 'ROCE', value: fy?.roce == null ? '' : fy.roce.toFixed(1), unit: '%', observed: fundLive && fy?.roe != null },
          { label: 'OPM', value: fy?.opm == null ? '' : fy.opm.toFixed(1), unit: '%', observed: fundLive && fy?.opm != null },
          { label: 'FCF', value: fy?.fcf == null ? '' : String(fy.fcf), unit: '₹ Cr', observed: fundLive && fy?.fcf != null },
          { label: 'D/E', value: fy?.debtToEquity == null ? '' : fy.debtToEquity.toFixed(2), unit: null, observed: fundLive && fy?.debtToEquity != null },
        ]} tr={tr} />
      </div>
    );
    evidenceNote = <p className="sb-muted">{tr('pro.evidence')}</p>;
  } else if (asset === 'crypto') {
    const fng = analytics?.fearGreed;
    extras = (
      <div className="sb-pro-modules">
        <DominanceDonut value={dominance?.value ?? null} live={dominance?.live ?? false} source={dominance?.source ?? null} asOf={dominance?.asOf ?? null} tr={tr} />
        <FearGreedTrend points={[
          { label: tr('fng.lastMonth'), value: n(fng?.lastMonth) }, { label: tr('fng.lastWeek'), value: n(fng?.lastWeek) },
          { label: tr('fng.yesterday'), value: n(fng?.yesterday) }, { label: tr('fng.today'), value: n(fng?.value) },
        ]} classification={s(fng?.classification)} tr={tr} />
        <SupplyDigest rows={[
          { label: tr('supply.sector'), value: sector, reference: true },
          { label: tr('supply.moving200d'), value: null, reference: true },
          { label: tr('supply.fromAth'), value: null, reference: true },
        ]} tr={tr} />
      </div>
    );
  } else if (asset === 'forex') {
    const macro10 = macroYield('US10Y');
    const inr = n(rec(macro?.india10yPct)?.value);
    extras = (
      <div className="sb-pro-modules">
        <InrCrosses tr={tr} rows={[{ pair: 'USD/INR', rate: crosses.usd }, { pair: 'EUR/INR', rate: crosses.eur }, { pair: 'GBP/INR', rate: crosses.gbp }]} />
        <YieldGapBars tr={tr} rows={[
          { label: 'US 10Y', value: macro10?.value ?? null, source: 'FRED', asOf: macro10?.asOf ?? null },
          { label: 'IN 10Y', value: inr, source: 'FRED', asOf: s(rec(macro?.india10yPct)?.asOf) },
          { label: 'UK 10Y', value: null, source: null, asOf: null }, { label: 'DE 10Y', value: null, source: null, asOf: null },
          { label: 'JP 10Y', value: null, source: null, asOf: null }, { label: 'CN 10Y', value: null, source: null, asOf: null },
        ]} />
        <UtcProvenance rows={[symbol, 'USD/INR', 'EUR/INR', 'GBP/INR'].map((key) => ({ symbol: key, observedAt: px(key)?.lastUpdated ?? null, source: px(key)?.source ?? null }))} />
      </div>
    );
  } else if (asset === 'commodities') {
    const face = (key: string, label: string) => ({ name: label, price: obs(key) === null ? '—' : quoteText('commodities', obs(key)), change: pctOrDash(chg(key)), unit: typeof unit === 'string' ? unit : '' });
    extras = (
      <div className="sb-pro-modules">
        <MetalsMove tr={tr} metals={[face('GOLD', 'GOLD'), face('SILVER', 'SILVER')]} />
        <SpreadBars tr={tr} brent={obs('BRENT')} wti={obs('WTI')} spread={spread} />
      </div>
    );
  } else {
    const macroRow = (label: string, key: string) => ({ label, value: macroYield(key)?.value ?? null, asOf: macroYield(key)?.asOf ?? null });
    extras = (
      <div className="sb-pro-modules">
        <GlobalYields tr={tr} rows={[
          { label: 'IN 10Y', value: in10y, asOf: in10yAsOf },
          macroRow('US 10Y', 'US10Y'), { label: 'UK 10Y', value: null, asOf: null }, { label: 'DE 10Y', value: null, asOf: null },
          { label: 'JP 10Y', value: null, asOf: null }, { label: 'CN 10Y', value: null, asOf: null },
        ]} />
        <YieldShockPanel curve={curve} tr={tr} />
      </div>
    );
  }

  const askRishiWithContext = useCallback((message: string) => {
    setDockTab('ask');
    setQuestion(message.slice(0, MAX_MESSAGE_CHARS));
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
      textareaRef.current?.scrollIntoView({ block: 'nearest' });
    });
  }, []);
  const ctx = useMemo(() => ({ askRishiWithContext }), [askRishiWithContext]);
  // P3-BARS-REPLAY: the Bar Replay panel's "Ask what changed →" broadcasts its
  // VERBATIM context on window ("rishi:ask"); the dock receives it on the Ask
  // tab with the selected persona preserved — the same one handoff every other
  // `Ask Rishi →` uses.
  useEffect(() => {
    const onAsk = (e: Event) => {
      const context = (e as CustomEvent<{ context?: unknown }>).detail?.context;
      if (typeof context === 'string' && context) askRishiWithContext(context);
    };
    window.addEventListener(RISHI_ASK_EVENT, onAsk);
    return () => window.removeEventListener(RISHI_ASK_EVENT, onAsk);
  }, [askRishiWithContext]);
  const onVote = (i: number) => { setVote(i); try { window.localStorage.setItem(pollKey, String(i)); } catch { /* storage unavailable — UI state only */ } };
  const chips = [0, 1, 2].map((i) => tr(`chips.${asset}.${i}`));

  return (
    <section
      className="sb-shell"
      data-storybook-root
      data-asset={asset}
      data-symbol={symbol}
      data-mode={mode}
      data-verdict={verdictBadge.tone}
      style={{ '--sb-accent': accent, '--sb-accent-ink-light': ASSET_ACCENTS[asset].inkLight } as CSSProperties}
      role="region"
      aria-label={`${tr('shell.label')} — ${ASSET_ACCENTS[asset].badge}`}
    >
      <header className="sb-top">
        <span className="sb-badge">{ASSET_ACCENTS[asset].badge}</span>
        <span className="sb-title">{name} · {symbol}{sector ? ` · ${sector}` : ''}</span>
        <div className="sb-mode" role="group" aria-label={tr('mode.label')}>
          <button type="button" aria-pressed={mode === 'story'} data-mode-toggle="story" onClick={() => setMode('story')}>{tr('mode.story')}</button>
          <button type="button" aria-pressed={mode === 'pro'} data-mode-toggle="pro" onClick={() => setMode('pro')}>{tr('mode.pro')}</button>
        </div>
      </header>
      <StorybookAskContext.Provider value={ctx}>
        <div className="sb-grid">
          <div className="sb-main">
            {mode === 'story' ? (
              <StoryMode
                asset={asset} symbol={symbol} name={name} tr={tr} accent={accent} tf={tf}
                onTf={(next) => { if (isStorybookTimeframe(next)) setTf(next); }}
                chart={{ points: chart.points, loading: chart.loading, error: chart.error, source: chart.source }}
                hero={hero} verdict={verdictBadge} verdictNote={verdictNote} events={events} beats={beats}
                poll={{ question: tr('poll.q'), options: [0, 1, 2].map((i) => tr(`poll.${asset}.${i}`)), vote, onVote }}
                onHandoff={askRishiWithContext}
              />
            ) : (
              <ProMode
                asset={asset} symbol={symbol} name={name} tr={tr} accent={accent} kpis={kpis}
                compare={{ label: comparative.label, note: expandComparativeNote(comparative.note, symbol), points: compare.points, loading: compare.loading, error: compare.error !== null }}
                selfPoints={chart.points} feed={{ items: shownFeed, filter: feedFilter, onFilter: setFeedFilter }}
                extras={extras} evidenceNote={evidenceNote} onHandoff={askRishiWithContext}
              />
            )}
          </div>
          <aside className="sb-dock-col" aria-label={tr('dock.label')}>
            <div className="sb-dock-sticky">
              <AdvisorDock
                asset={asset} symbol={symbol} tab={dockTab} onTab={setDockTab}
                personas={personas} personaId={personaId} onPersona={setPersonaId}
                chips={chips} question={question} onQuestion={setQuestion}
                textareaRef={textareaRef} cards={cards} tr={tr}
              />
            </div>
          </aside>
        </div>
      </StorybookAskContext.Provider>
      <a className="sb-pro-link" href="#storybook-pro-details">{tr('pro.jump')}</a>
    </section>
  );
}
