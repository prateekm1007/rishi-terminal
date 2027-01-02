// lib/stocksUnified/server.ts — the composer behind the stocks-unified API
// contracts (v2 spec §3 A–F, extended by the v9 blueprint of 2027-01-02:
// screener sliders + filtered medians, evaluated persona rows, the Wisdom
// reply). Server-only.
//
// Design rules that bind it (CONSTITUTION C1/C2/C18/C34/C36, FD-37):
//   - Every value is resolved for ONE canonical instrument_id and carries its
//     own freshness; a missing observation is null + UNAVAILABLE with a reason,
//     never a fixture, a peer's number or a plausible guess (no borrowing).
//   - Each sub-source fails INDEPENDENTLY: a Yahoo outage leaves the chart tab
//     Unavailable and the other sections intact; nothing is blank or NaN.
//   - Values used together belong to one snapshot: the hero quote and the
//     highlighted peer row are the same observation (§2 dual-price fix).
//   - The snippet and screener paths NEVER trigger a vendor fetch — they read
//     the shared quote cache and the NSE session snapshot only, so they stay
//     fast and an empty cache renders honestly instead of blocking.
//
// Every builder takes an optional `deps` object whose defaults are the real
// sources — the same seam lib/quotePath uses — so the ugly paths (upstream
// down, empty, coerced, too short) are unit-tested without a network.
import "server-only";
import { STOCKS } from "@/data/stocks";
import type { Stock } from "@/lib/types";
import { identityFieldsFor } from "@/lib/registry/equityIdentityTable";
import { yahooTickerFromSymbol, yahooIntradayTicker } from "@/lib/registry/yahooTicker";
import { serveCachedQuotes, QUOTE_FRESH_WINDOW_S } from "@/lib/quotePath";
import { readMoversSnapshot } from "@/lib/movers/store";
import { gateSnapshotToSession } from "@/lib/movers/sessionGate";
import { resolveSymbolQuote, sessionCandidateFor } from "@/lib/quoteResolution";
import { getFundamentalsOverlay } from "@/lib/screener/liveOverlay";
import { slimIndexWithFundamentals } from "@/lib/scoring/slimIndex";
import { toScreenerRows, type ScreenerPickerRow } from "@/lib/transport/slimWire";
import { applyStocksQuery, type StocksQuery } from "@/lib/screener/query";
import { overlayVerdict } from "@/lib/screener/overlayVerdict";
import { calculateQvpsDual } from "@/lib/scoring";
import { verdictsAllowed } from "@/lib/dataQuality";
import { priceScoresPublic } from "@/lib/licensing";
import { generateStockDetail } from "@/data/stockDetails";
import { fetchLiveQuarterly, fetchLiveShareholding, type FullFundamentals, type QuarterlyData, type ShareholdingData } from "@/lib/liveFundamentals";
import { buildStockDetailBundle } from "@/lib/stockDetail/bundle";
import { fetchOhlcvSeries, type PriceSeries } from "@/lib/stockDetail/ohlcv";
import { visibleBars, sliceAligned } from "@/lib/stockDetail/clientBundle";
import { vwapSeries } from "@/lib/stockDetail/vwap";
import { smaSeries, rsiSeries, macdSeries, adxSeries, type Series } from "@/lib/stockDetail/indicatorSeries";
import { fetchYahoo5mBars } from "@/lib/bars/yahooBars";
import { rollupLabelled } from "@/lib/bars/rollup";
import { defaultWindow, minuteBucket } from "@/lib/bars/window";
import type { Bar } from "@/lib/bars/types";
import { CANONICAL_PERSONAS } from "@/lib/chat/registry";
import {
  SU_TIMEFRAMES,
  SU_DEFAULT_TIMEFRAME,
  clampScore1dp,
  distinctPeerCount,
  peersComparable,
  syncSelfPrice,
  validateQuarterlyProfit,
  validateShareholding,
  chatGate,
  buildReplayRows,
  formatInr,
  parseInstrumentId,
  isBareSymbol,
} from "./contract";
import type { SuFreshness, SuPeer, SuTimeframe, SuValueType } from "./contract";
import type {
  SuInstrument,
  SuQuote,
  SuScreenerRow,
  SuScreenerResponse,
  SuPersonaRow,
  SuSnippet,
  SuDossierBundle,
  SuTimeframeTechnicals,
  SuBar,
  SuEvidenceRow,
  SuBarsResponse,
  SuReplayResponse,
} from "./types";
import { filteredMedians, personaGroup, buildWisdomAnswer, toCsv, type ScreenerMedians, type WisdomAnswer, type WisdomGroup } from "./v9";

// ---------------------------------------------------------------------------
// canonical identity index
// ---------------------------------------------------------------------------

export interface CanonicalInstrument extends SuInstrument {
  listed_on: string | null;
}

let indexCache: Map<string, CanonicalInstrument> | null = null;

/** instrument_id → canonical record, built once from the identity table (its ONE owner — FD-37 rule 2). */
export function canonicalInstrumentIndex(): ReadonlyMap<string, CanonicalInstrument> {
  if (indexCache) return indexCache;
  const index = new Map<string, CanonicalInstrument>();
  for (const symbol of Object.keys(STOCKS)) {
    const stock = STOCKS[symbol];
    const id = identityFieldsFor(symbol);
    const instrumentId = id?.instrumentId ?? `${stock.exchange}:${symbol}`;
    index.set(instrumentId, {
      instrument_id: instrumentId,
      symbol,
      name: stock.name,
      exchange: id?.exchange ?? stock.exchange,
      isin: id?.isin ?? null,
      sector: stock.sector,
      identity_status: id?.status ?? "UNRESOLVED",
      identity_source: id?.source ?? "seed:placeholder",
      listed_on: id?.listedOn ?? null,
    });
  }
  indexCache = index;
  return index;
}

export type ResolveInstrument =
  | { ok: true; instrument: CanonicalInstrument }
  | { ok: false; status: 400 | 404; error: string };

/**
 * Resolve a path segment to ONE canonical instrument. A bare ticker is
 * refused with 400 (the caller must canonicalise first — a ticker alone can
 * collide across exchanges, C34); a well-formed id that matches no registry
 * row is 404.
 */
export function resolveInstrument(raw: unknown): ResolveInstrument {
  const parsed = parseInstrumentId(raw);
  if (!parsed) {
    if (isBareSymbol(raw)) {
      return { ok: false, status: 400, error: "Canonical instrument_id required (EXCHANGE:SYMBOL:ISIN)" };
    }
    return { ok: false, status: 404, error: "Unknown instrument" };
  }
  const key = parsed.isin ? `${parsed.exchange}:${parsed.symbol}:${parsed.isin}` : `${parsed.exchange}:${parsed.symbol}`;
  const hit = canonicalInstrumentIndex().get(key);
  return hit ? { ok: true, instrument: hit } : { ok: false, status: 404, error: "Unknown instrument" };
}

function toInstrument(i: CanonicalInstrument): SuInstrument {
  return {
    instrument_id: i.instrument_id,
    symbol: i.symbol,
    name: i.name,
    exchange: i.exchange,
    isin: i.isin,
    sector: i.sector,
    identity_status: i.identity_status,
    identity_source: i.identity_source,
  };
}

// ---------------------------------------------------------------------------
// the ONE quote face — NSE session + shared cache (+ an optional extra
// timestamped observation), never a vendor fetch
// ---------------------------------------------------------------------------

export interface CachedQuoteCandidate {
  price: number;
  observedAt: string | null;
  source: string;
  changeAbs: number | null;
  changePct: number | null;
  volume: number | null;
}

type SessionSnapshot = Parameters<typeof sessionCandidateFor>[1];
type SessionCandidate = ReturnType<typeof sessionCandidateFor>;
type Peeked = Record<string, { price: number; change: number | null; changeAbs?: number | null; volume24h: number | null; source: string; observedAt: string | null }>;

export interface QuoteDeps {
  peekQuotes?: (symbols: string[]) => Promise<Peeked>;
  readSession?: () => Promise<SessionSnapshot>;
}

async function defaultPeek(symbols: string[]): Promise<Peeked> {
  return serveCachedQuotes(symbols);
}

async function defaultSession(nowMs: number): Promise<SessionSnapshot> {
  return gateSnapshotToSession(await readMoversSnapshot(), nowMs).snapshot;
}

function toCandidate(q: Peeked[string] | null | undefined): CachedQuoteCandidate | null {
  if (!q || !Number.isFinite(q.price)) return null;
  return { price: q.price, observedAt: q.observedAt ?? null, source: q.source, changeAbs: q.changeAbs ?? null, changePct: q.change ?? null, volume: q.volume24h ?? null };
}

function ageText(observedIso: string, nowMs: number): string {
  const ms = nowMs - Date.parse(observedIso);
  if (!Number.isFinite(ms) || ms < 0) return "—";
  const m = Math.round(ms / 60_000);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 48 ? `${h}h ${m % 60}m` : `${Math.floor(h / 24)}d ${h % 24}h`;
}

const UNAVAILABLE_QUOTE: SuQuote = Object.freeze({
  value: null, prevClose: null, chg: null, chgPct: null, low52: null, high52: null, pos52: null, volume: null,
  provider: null, freshness: "UNAVAILABLE", value_type: "Unavailable", observed_at: null, age: null, expiry: null,
}) as SuQuote;

/**
 * Resolve the quote for one instrument by the repo's ONE rule
 * (lib/quoteResolution: the newest timestamped observation wins; ties go to
 * the licensed NSE transport). Among cache-side candidates the newest
 * observation time is offered. A value nothing was observed for is UNAVAILABLE.
 */
export function resolveQuoteFace(session: SessionCandidate, cacheCandidates: readonly CachedQuoteCandidate[], nowMs: number): SuQuote {
  let chosen: CachedQuoteCandidate | null = null;
  for (const c of cacheCandidates) {
    if (!Number.isFinite(c.price) || c.price <= 0) continue;
    if (chosen === null || timeOf(c) > timeOf(chosen)) chosen = c;
  }
  const resolution = resolveSymbolQuote(
    {
      session,
      cache: chosen ? { value: chosen.price, asOf: chosen.observedAt, source: chosen.source, changeAbs: chosen.changeAbs, changePct: chosen.changePct } : null,
    },
    { nowMs, freshWindowS: QUOTE_FRESH_WINDOW_S },
  );
  if (resolution.value === null) return { ...UNAVAILABLE_QUOTE };
  const sessionWon = session !== null && session.value === resolution.value && (session.source === null || session.source === resolution.source);
  const chg = sessionWon ? (session.changeAbs ?? null) : (chosen?.changeAbs ?? null);
  const chgPct = sessionWon ? (session.changePct ?? null) : (chosen?.changePct ?? null);
  const fresh = resolution.status === "fresh";
  const freshness: SuFreshness = fresh ? (resolution.authority === "nse" ? "LIVE" : "DELAYED") : "STALE";
  const asOf = resolution.asOf;
  return {
    value: resolution.value,
    prevClose: chg !== null && Number.isFinite(chg) ? Math.round((resolution.value - chg) * 100) / 100 : null,
    chg,
    chgPct,
    low52: null,
    high52: null,
    pos52: null,
    volume: chosen?.volume ?? null,
    provider: resolution.source,
    freshness,
    value_type: "Observed",
    observed_at: asOf,
    age: asOf ? ageText(asOf, nowMs) : null,
    expiry: asOf ? new Date(Date.parse(asOf) + QUOTE_FRESH_WINDOW_S * 1000).toISOString() : null,
  };
}

function timeOf(c: CachedQuoteCandidate): number {
  const t = c.observedAt ? Date.parse(c.observedAt) : Number.NaN;
  return Number.isFinite(t) ? t : Number.NEGATIVE_INFINITY;
}

/** Snippet/dossier quote: one batched cache read for one symbol plus the session snapshot. Both failing = Unavailable, never a throw (C18). */
export async function quoteFace(symbol: string, nowMs: number, extra: CachedQuoteCandidate | null = null, deps: QuoteDeps = {}): Promise<SuQuote> {
  const peek = deps.peekQuotes ?? defaultPeek;
  const readSession = deps.readSession ?? (() => defaultSession(nowMs));
  const [peeked, snapshot] = await Promise.all([
    peek([symbol]).catch(() => ({}) as Peeked),
    readSession().catch(() => null),
  ]);
  const candidates = [toCandidate(peeked?.[symbol]), extra].filter((c): c is CachedQuoteCandidate => c !== null);
  return resolveQuoteFace(sessionCandidateFor(symbol, snapshot), candidates, nowMs);
}

// ---------------------------------------------------------------------------
// §3A screener list
// ---------------------------------------------------------------------------

export type SuSortKey = "mktCap" | "pe" | "roe" | "symbol" | "consensus";

export interface ScreenerParams {
  sector: string;
  q: string;
  sort: SuSortKey;
  order: "asc" | "desc";
  page: number;
  limit: number;
  /** v9 §3.2 sliders; null = no filter. A row the metric was never observed for cannot satisfy a bound. */
  maxPe: number | null;
  minRoe: number | null;
  max52: number | null;
}

export interface ScreenerDeps extends QuoteDeps {
  allRows?: () => Promise<ScreenerPickerRow[]>;
  nowMs?: number;
  /** Each symbol's observed 52-week range position, percent, or null. No batch source persists a
   *  52-week range today, so the default is "nothing observed" and `max52` then filters every row
   *  out — the honest answer, never a guess (the /stocks UI keeps that control disabled). */
  pos52Of?: (symbols: readonly string[]) => Promise<Record<string, number | null>>;
}

export const SU_SCREENER_MAX_LIMIT = 100;
const ALL_PAGES = Number.MAX_SAFE_INTEGER;

function sortValue(r: ScreenerPickerRow, sort: SuSortKey): number | string | null {
  switch (sort) {
    case "mktCap": return r.mktcap;
    case "pe": return r.pe;
    case "roe": return r.roe;
    case "consensus": return r.consensus;
    case "symbol": return r.symbol;
  }
}

/** Filter → sort (nulls always last) → slice, over the FULL universe before the page is cut (the /stocks contract). */
export function queryScreenerRows(all: readonly ScreenerPickerRow[], p: ScreenerParams, pos52: Readonly<Record<string, number | null>> = {}): ScreenerPickerRow[] {
  const needle = p.q.trim().toLowerCase();
  const meets = (v: number | null, bound: number | null, keep: (v: number, b: number) => boolean): boolean =>
    bound === null ? true : v !== null && Number.isFinite(v) && keep(v, bound);
  const filtered = all.filter((r) => {
    if (p.sector && p.sector !== "all" && r.sector !== p.sector) return false;
    if (needle && !`${r.symbol} ${r.name} ${r.sector}`.toLowerCase().includes(needle)) return false;
    if (!meets(r.pe, p.maxPe, (v, b) => v <= b)) return false;
    if (!meets(r.roe, p.minRoe, (v, b) => v >= b)) return false;
    if (!meets(pos52[r.symbol] ?? null, p.max52, (v, b) => v <= b)) return false;
    return true;
  });
  const dir = p.order === "asc" ? 1 : -1;
  const sorted = [...filtered].sort((a, b) => {
    const va = sortValue(a, p.sort);
    const vb = sortValue(b, p.sort);
    if (va === null && vb === null) return a.symbol.localeCompare(b.symbol);
    if (va === null) return 1;
    if (vb === null) return -1;
    if (typeof va === "string" || typeof vb === "string") return String(va).localeCompare(String(vb)) * dir;
    return (va - vb) * dir;
  });
  const start = (p.page - 1) * p.limit;
  return sorted.slice(start, start + p.limit);
}

export async function buildScreenerList(p: ScreenerParams, deps: ScreenerDeps = {}): Promise<SuScreenerResponse> {
  const nowMs = deps.nowMs ?? Date.now();
  const all = await (deps.allRows ?? (async () => toScreenerRows(slimIndexWithFundamentals(await getFundamentalsOverlay()))))();
  const pos52Of = deps.pos52Of ?? (async (): Promise<Record<string, number | null>> => ({}));
  const pos52 = await pos52Of(all.map((r) => r.symbol)).catch((): Record<string, number | null> => ({}));
  const filteredAll = queryScreenerRows(all, { ...p, page: 1, limit: ALL_PAGES }, pos52);
  const pageRows = filteredAll.slice((p.page - 1) * p.limit, p.page * p.limit);

  const sectorCounts = new Map<string, number>();
  for (const r of all) sectorCounts.set(r.sector, (sectorCounts.get(r.sector) ?? 0) + 1);
  const sectors = [...sectorCounts.entries()].map(([key, count]) => ({ key, count })).sort((a, b) => a.key.localeCompare(b.key));

  const index = canonicalInstrumentIndex();
  const bySymbol = new Map([...index.values()].map((i) => [i.symbol, i]));

  // One batched, read-only cache peek over the FILTERED symbols: it prices the page's rows and
  // the filtered-set price median from the same read. A failed read leaves every price Unavailable.
  const peek = deps.peekQuotes ?? defaultPeek;
  const readSession = deps.readSession ?? (() => defaultSession(nowMs));
  const [peeked, snapshot] = await Promise.all([
    peek(filteredAll.map((r) => r.symbol)).catch(() => ({}) as Peeked),
    readSession().catch(() => null),
  ]);
  const faceOf = (symbol: string): SuQuote =>
    resolveQuoteFace(sessionCandidateFor(symbol, snapshot), [toCandidate(peeked[symbol])].filter((c): c is CachedQuoteCandidate => c !== null), nowMs);
  const rows: SuScreenerRow[] = pageRows.map((r) => {
    const face = faceOf(r.symbol);
    const inst = bySymbol.get(r.symbol);
    return {
      instrument_id: inst?.instrument_id ?? `NSE:${r.symbol}`,
      symbol: r.symbol,
      name: r.name,
      exchange: inst?.exchange ?? "NSE",
      isin: inst?.isin ?? null,
      sector: r.sector,
      price: face.value,
      chgPct: face.chgPct,
      pe: r.pe,
      roe: r.roe,
      pos52: pos52[r.symbol] ?? null,
      mktCapCr: r.mktcap > 0 ? r.mktcap : null,
      hasFullCharts: yahooTickerFromSymbol(r.symbol) !== "",
      data_quality: r.dataQuality,
      freshness: face.freshness,
      value_type: face.value_type,
      observed_at: face.observed_at,
    };
  });

  // v9 §3.4: the filtered median covers the whole FILTERED set, with each column's coverage stated.
  const medians = filteredMedians(filteredAll.map((r) => ({ price: faceOf(r.symbol).value, pe: r.pe, roe: r.roe, pos52: pos52[r.symbol] ?? null })));
  return { total: filteredAll.length, page: p.page, limit: p.limit, sectors, rows, filtered_medians: medians, generated_at: new Date(nowMs).toISOString() };
}

/** The /stocks page's filtered-set medians: ONE cache read over the filtered symbols; the slice is the page's business. */
export async function buildScreenerMedians(filtered: readonly ScreenerPickerRow[], deps: ScreenerDeps = {}): Promise<ScreenerMedians> {
  const nowMs = deps.nowMs ?? Date.now();
  const peek = deps.peekQuotes ?? defaultPeek;
  const readSession = deps.readSession ?? (() => defaultSession(nowMs));
  const [peeked, snapshot] = await Promise.all([
    peek(filtered.map((r) => r.symbol)).catch(() => ({}) as Peeked),
    readSession().catch(() => null),
  ]);
  return filteredMedians(
    filtered.map((r) => ({
      price: resolveQuoteFace(sessionCandidateFor(r.symbol, snapshot), [toCandidate(peeked[r.symbol])].filter((c): c is CachedQuoteCandidate => c !== null), nowMs).value,
      pe: r.pe,
      roe: r.roe,
      pos52: null,
    })),
  );
}

// ---------------------------------------------------------------------------
// fundamentals + peers (shared by snippet and dossier)
// ---------------------------------------------------------------------------

interface FundamentalsFace {
  pe: number | null;
  pb: number | null;
  roe: number | null;
  roce: number | null;
  de: number | null;
  opm: number | null;
  fcfYield: number | null;
  mktCapCr: number | null;
  state: "live" | "seed" | "unavailable";
}

/** Live vendor fundamentals when the overlay covers the symbol; otherwise the registry's seed row, labelled as such; never a mix of the two. */
function fundamentalsFace(symbol: string, overlay: Map<string, FullFundamentals>, quoteValue: number | null): FundamentalsFace {
  const live = overlay.get(symbol) ?? null;
  if (live) {
    return {
      pe: live.pe,
      pb: live.bookValue !== null && live.bookValue > 0 && quoteValue !== null ? quoteValue / live.bookValue : null,
      roe: live.roe,
      roce: live.roce,
      de: live.debtToEquity,
      opm: live.opm,
      fcfYield: live.fcf !== null && live.marketCap !== null && live.marketCap > 0 ? (live.fcf / live.marketCap) * 100 : null,
      mktCapCr: live.marketCap,
      state: "live",
    };
  }
  const seed = STOCKS[symbol];
  if (!seed) return { pe: null, pb: null, roe: null, roce: null, de: null, opm: null, fcfYield: null, mktCapCr: null, state: "unavailable" };
  return {
    pe: seed.pe,
    pb: seed.bvps > 0 && quoteValue !== null ? quoteValue / seed.bvps : null,
    roe: seed.roe,
    roce: seed.roce,
    de: seed.de,
    opm: seed.opm,
    fcfYield: seed.mktcap > 0 ? (seed.fcf / seed.mktcap) * 100 : null,
    mktCapCr: seed.mktcap > 0 ? seed.mktcap : null,
    state: "seed",
  };
}

function peerRows(stock: Stock, overlay: Map<string, FullFundamentals>, selfId: string, selfPrice: number | null): SuPeer[] {
  const index = canonicalInstrumentIndex();
  const bySymbol = new Map([...index.values()].map((i) => [i.symbol, i]));
  const rows: SuPeer[] = generateStockDetail(stock).peers.map((p) => {
    const live = overlay.get(p.symbol) ?? null;
    return {
      id: bySymbol.get(p.symbol)?.instrument_id ?? `NSE:${p.symbol}`,
      symbol: p.symbol,
      name: p.name,
      // A peer's price is whatever was observed for THAT peer — never the active instrument's.
      price: p.price > 0 ? p.price : null,
      pe: live?.pe ?? p.pe ?? null,
      roe: live?.roe ?? p.roe ?? null,
    };
  });
  const selfFace = fundamentalsFace(stock.symbol, overlay, null);
  rows.unshift({ id: selfId, symbol: stock.symbol, name: stock.name, price: null, pe: selfFace.pe, roe: selfFace.roe });
  return syncSelfPrice(rows, selfId, selfPrice);
}

// ---------------------------------------------------------------------------
// §3B snippet
// ---------------------------------------------------------------------------

export function composeDeck(symbol: string, sector: string, quote: SuQuote, f: FundamentalsFace): string {
  const head = quote.value !== null
    ? `${formatInr(quote.value)}${quote.chgPct !== null ? ` (${quote.chgPct >= 0 ? "+" : ""}${quote.chgPct.toFixed(2)}%)` : ""} · ${sector}`
    : `No cached price observation for ${symbol} at this moment · ${sector}`;
  const tail = f.state === "live"
    ? `P/E ${f.pe !== null ? f.pe.toFixed(1) + "x" : "—"} · ROE ${f.roe !== null ? f.roe.toFixed(1) + "%" : "—"} — observed fundamentals (delayed).`
    : f.state === "seed"
      ? "Fundamentals are illustrative seed data — no live observation yet."
      : "Fundamentals unavailable.";
  return `${head}. ${tail}`;
}

export interface SnippetDeps extends QuoteDeps {
  overlay?: () => Promise<Map<string, FullFundamentals>>;
  nowMs?: number;
}

export async function buildSnippet(instrument: CanonicalInstrument, deps: SnippetDeps = {}): Promise<SuSnippet> {
  const nowMs = deps.nowMs ?? Date.now();
  const overlay = await (deps.overlay ?? (() => getFundamentalsOverlay()))().catch(() => new Map<string, FullFundamentals>());
  const quote = await quoteFace(instrument.symbol, nowMs, null, deps);
  const f = fundamentalsFace(instrument.symbol, overlay, quote.value);
  const stock = STOCKS[instrument.symbol];
  const peerCount = stock ? distinctPeerCount(peerRows(stock, overlay, instrument.instrument_id, null)) : 0;
  const hasChart = yahooTickerFromSymbol(instrument.symbol) !== "";
  const hasReplay = yahooIntradayTicker("stocks", instrument.symbol) !== "";
  return {
    instrument: toInstrument(instrument),
    deck: composeDeck(instrument.symbol, instrument.sector, quote, f),
    quote,
    metrics: { pe: f.pe, roe: f.roe, roce: f.roce, mktCapCr: f.mktCapCr, state: f.state },
    capabilities: {
      hasChart,
      timeframes: hasChart ? [...SU_TIMEFRAMES] : [],
      timeframesVerified: false,
      hasReplay,
      hasFinancials: null,
      hasPeers: peerCount >= 2,
      peerCount,
      chatEnabled: hasChart,
    },
    generated_at: new Date(nowMs).toISOString(),
  };
}

// ---------------------------------------------------------------------------
// success-only TTL caches and the deadline helper
// ---------------------------------------------------------------------------

interface TtlEntry<T> { value: T; at: number }
const LIVE_TTL_MS = 24 * 60 * 60 * 1000;
const DOSSIER_CACHE_TTL_MS = 60_000;
const liveCache = new Map<string, TtlEntry<unknown>>();
const dossierCache = new Map<string, TtlEntry<SuDossierBundle>>();

/** Test seam: drop the in-process caches. */
export function clearStocksUnifiedCaches(): void {
  liveCache.clear();
  dossierCache.clear();
}

export class DeadlineError extends Error {
  constructor(label: string) {
    super(`${label} deadline exceeded`);
    this.name = "DeadlineError";
  }
}

function withDeadline<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new DeadlineError(label)), ms);
    p.then(
      (v) => { clearTimeout(timer); resolve(v); },
      (e) => { clearTimeout(timer); reject(e); },
    );
  });
}

interface LiveResult<T> { value: T | null; reason: string | null }

/** A live scrape is cached only when it succeeded; a failure or timeout is reported and retried next time (C18). */
async function cachedLive<T>(key: string, load: () => Promise<T | null>, deadlineMs: number): Promise<LiveResult<T>> {
  const hit = liveCache.get(key);
  if (hit && Date.now() - hit.at < LIVE_TTL_MS) return { value: hit.value as T, reason: null };
  try {
    const value = await withDeadline(load(), deadlineMs, "live source");
    if (value !== null) liveCache.set(key, { value, at: Date.now() });
    return { value, reason: value === null ? "Live source unavailable" : null };
  } catch (error) {
    return { value: null, reason: error instanceof DeadlineError ? "Live source timed out" : "Live source unavailable" };
  }
}

// ---------------------------------------------------------------------------
// §3C dossier bundle — series helpers
// ---------------------------------------------------------------------------

function lastValid(s: Series): number | null {
  for (let i = s.length - 1; i >= 0; i--) {
    const v = s[i];
    if (v !== null && Number.isFinite(v)) return v;
  }
  return null;
}

function anchoredVwap(series: PriceSeries): Series {
  return vwapSeries(visibleBars(series).map((b) => ({ timestamp: b.timestamp, high: b.high, low: b.low, close: b.close, volume: b.volume })), "anchored");
}

function vwapGapText(close: number | null, vwap: number | null): string {
  if (close === null || vwap === null || vwap <= 0 || !Number.isFinite(close)) return "Unavailable";
  return `${close >= vwap ? "Above" : "Below"} by ${Math.abs((close / vwap - 1) * 100).toFixed(2)}%`;
}

/** Row-wise bars for one timeframe: SMA 20 is computed over the WHOLE series (warm-up included) and cut to the visible window; VWAP is anchored at the first visible bar. */
function seriesBars(series: PriceSeries): SuBar[] {
  const bars = visibleBars(series);
  const sma = sliceAligned(smaSeries(series.close), series.warm_up);
  const vwap = anchoredVwap(series);
  return bars.map((b, i) => ({
    t: b.timestamp, o: b.open, h: b.high, l: b.low, c: b.close, v: b.volume,
    sma20: sma[i] !== undefined && sma[i] !== null && Number.isFinite(sma[i]) ? sma[i] : null,
    vwap: vwap[i] !== undefined && vwap[i] !== null && Number.isFinite(vwap[i]) ? vwap[i] : null,
  }));
}

/** Per-timeframe pulse. Fewer than two visible bars is no timeframe at all (§3D). */
export function timeframeTechnicals(series: PriceSeries): SuTimeframeTechnicals | null {
  const bars = visibleBars(series);
  if (bars.length < 2) return null;
  const closes = series.close;
  if (closes.length < 2) return null;
  const vwap = lastValid(anchoredVwap(series));
  return {
    rsi: lastValid(rsiSeries(closes)),
    adx: lastValid(adxSeries(series.high, series.low, closes).adx),
    macd: lastValid(macdSeries(closes).histogram),
    vwap,
    gap: vwapGapText(closes[closes.length - 1], vwap),
    cadence: `${bars.length} ${series.cadence} bars`,
    status: series.status,
    bars: bars.length,
  };
}

export function seriesToBarsResponse(instrumentId: string, tf: SuTimeframe, series: PriceSeries | null): SuBarsResponse {
  if (!series || visibleBars(series).length < 2) {
    return { instrument_id: instrumentId, tf, status: "UNAVAILABLE", source: null, observed_at: null, bars: [], unavailable_reason: series?.unavailable_reason ?? "No usable OHLCV bars for this timeframe" };
  }
  return {
    instrument_id: instrumentId,
    tf,
    status: series.status,
    source: "yahoo",
    observed_at: series.observed_at,
    bars: seriesBars(series),
    unavailable_reason: null,
  };
}

// ---------------------------------------------------------------------------
// §3C dossier bundle
// ---------------------------------------------------------------------------

export interface DossierDeps extends SnippetDeps {
  buildBundle?: typeof buildStockDetailBundle;
  fetchSeries?: typeof fetchOhlcvSeries;
  quarterly?: (symbol: string) => Promise<QuarterlyData | null>;
  shareholding?: (symbol: string) => Promise<ShareholdingData | null>;
  /** Per-source deadline for each live scrape. */
  scrapeDeadlineMs?: number;
  /** Overall deadline for the Yahoo chart sources. */
  chartDeadlineMs?: number;
}

const SCRAPE_DEADLINE_MS = 6_000;
const CHART_DEADLINE_MS = 9_000;
export const SU_DOSSIER_CACHE_SUCCESS = "s-maxage=60, stale-while-revalidate=300";
export const SU_DOSSIER_CACHE_INCOMPLETE = "no-store";

function initialsOf(name: string): string {
  const words = name.replace(/\(.*?\)/g, "").trim().split(/\s+/).filter((w) => /^[A-Za-z]/.test(w));
  return (words.slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("") || name.slice(0, 2).toUpperCase());
}

/** One evaluated framework, resolved against the registry (its ONE owner): group, title and the published scoring formula come from there. */
function personaRow(scored: { full: string; score: number | null }): SuPersonaRow | null {
  const persona = CANONICAL_PERSONAS.find((p) => p.fullName === scored.full || p.name === scored.full);
  const group = persona ? personaGroup(persona.id) : null;
  const score = clampScore1dp(scored.score);
  if (!persona || !group || score === null) return null;
  return {
    id: persona.id,
    group,
    name: scored.full,
    initials: initialsOf(scored.full),
    title: persona.label ?? persona.philosophy,
    score,
    methodology: persona.formula ?? persona.philosophy,
    lens: persona.philosophy,
  };
}

export async function buildDossierBundle(instrument: CanonicalInstrument, deps: DossierDeps = {}): Promise<{ bundle: SuDossierBundle; complete: boolean }> {
  const nowMs = deps.nowMs ?? Date.now();
  const hit = dossierCache.get(instrument.instrument_id);
  if (hit && nowMs - hit.at < DOSSIER_CACHE_TTL_MS) return { bundle: hit.value, complete: true };

  const build = deps.buildBundle ?? buildStockDetailBundle;
  const fetchSeries = deps.fetchSeries ?? fetchOhlcvSeries;
  const stock = STOCKS[instrument.symbol];
  const overlay = await (deps.overlay ?? (() => getFundamentalsOverlay()))().catch(() => new Map<string, FullFundamentals>());
  const yahoo = yahooTickerFromSymbol(instrument.symbol);

  // Chart: the default timeframe through the audited bundle builder (quote,
  // range, technicals, evidence), the other three through the same series
  // fetcher — under one deadline, each timeframe failing on its own.
  interface ChartSources { primary: Awaited<ReturnType<typeof buildStockDetailBundle>> | null; others: Partial<Record<SuTimeframe, PriceSeries>> }
  const chart: ChartSources = await withDeadline(
    (async (): Promise<ChartSources> => {
      if (!yahoo) return { primary: null, others: {} };
      const primary = await build({ symbol: instrument.symbol, timeframe: SU_DEFAULT_TIMEFRAME, nowMs });
      const others: Partial<Record<SuTimeframe, PriceSeries>> = {};
      await Promise.all(SU_TIMEFRAMES.filter((t) => t !== SU_DEFAULT_TIMEFRAME).map(async (t) => {
        try {
          others[t] = await fetchSeries({ symbol: instrument.symbol, yahooSymbol: yahoo, timeframe: t, nowMs });
        } catch {
          /* this timeframe stays unavailable; the others are unaffected */
        }
      }));
      return { primary, others };
    })(),
    deps.chartDeadlineMs ?? CHART_DEADLINE_MS,
    "chart",
  ).catch((): ChartSources => ({ primary: null, others: {} }));

  const primarySeries: PriceSeries | null = chart.primary && chart.primary.httpStatus === 200 ? chart.primary.bundle.price_series : null;
  const primaryBars = primarySeries ? seriesBars(primarySeries) : [];
  const primaryOk = primaryBars.length >= 2;
  const byTimeframe: Partial<Record<SuTimeframe, SuTimeframeTechnicals>> = {};
  if (primaryOk && primarySeries) byTimeframe[SU_DEFAULT_TIMEFRAME] = timeframeTechnicals(primarySeries) as SuTimeframeTechnicals;
  for (const t of SU_TIMEFRAMES) {
    if (t === SU_DEFAULT_TIMEFRAME) continue;
    const tech = chart.others[t] ? timeframeTechnicals(chart.others[t] as PriceSeries) : null;
    if (tech) byTimeframe[t] = tech;
  }
  const verifiedTimeframes = SU_TIMEFRAMES.filter((t) => byTimeframe[t] !== undefined);
  const chartUnavailableReason = !yahoo
    ? "No Yahoo instrument mapping for this registry symbol"
    : !primaryOk
      ? chart.primary?.httpStatus === 503
        ? chart.primary.bundle.price_series.unavailable_reason ?? "Yahoo chart unavailable"
        : "No usable OHLCV bars for the default timeframe"
      : null;

  // Quote: the ONE rule over session + cache + the bundle's own observation.
  const extra: CachedQuoteCandidate | null = primarySeries
    ? {
        price: chart.primary?.bundle.quote.ltp ?? Number.NaN,
        observedAt: chart.primary?.bundle.quote.observed_at != null ? new Date(chart.primary.bundle.quote.observed_at).toISOString() : null,
        source: "yahoo",
        changeAbs: chart.primary?.bundle.quote.absolute_change ?? null,
        changePct: chart.primary?.bundle.quote.percentage_change ?? null,
        volume: null,
      }
    : null;
  const baseQuote = await quoteFace(instrument.symbol, nowMs, extra, deps);
  const range = chart.primary?.bundle.range;
  const quote: SuQuote = {
    ...baseQuote,
    low52: primaryOk && range ? range.low_52w : null,
    high52: primaryOk && range ? range.high_52w : null,
    pos52: primaryOk && range ? (range.range_position_pct !== null ? Math.min(100, Math.max(0, Math.round(range.range_position_pct * 10) / 10)) : null) : null,
  };

  const f = fundamentalsFace(instrument.symbol, overlay, quote.value);
  const fundamentals: SuDossierBundle["fundamentals"] = f.state === "live"
    ? { pe: f.pe, pb: f.pb, roe: f.roe, roce: f.roce, de: f.de, opm: f.opm, fcfYield: f.fcfYield, mktCapCr: f.mktCapCr, freshness: "DELAYED", value_type: "Observed" }
    : f.state === "seed"
      ? { pe: f.pe, pb: f.pb, roe: f.roe, roce: f.roce, de: f.de, opm: f.opm, fcfYield: f.fcfYield, mktCapCr: f.mktCapCr, freshness: "SIMULATED", value_type: "Simulated" }
      : { pe: null, pb: null, roe: null, roce: null, de: null, opm: null, fcfYield: null, mktCapCr: null, freshness: "UNAVAILABLE", value_type: "Unavailable" };

  // Live scrapes — independent of each other and of the chart, deadline-bounded.
  const deadline = deps.scrapeDeadlineMs ?? SCRAPE_DEADLINE_MS;
  const [q, sh] = await Promise.all([
    stock ? cachedLive(`qtr:${stock.symbol}`, () => (deps.quarterly ?? fetchLiveQuarterly)(stock.symbol), deadline) : Promise.resolve<LiveResult<QuarterlyData>>({ value: null, reason: "Not a registry stock" }),
    stock ? cachedLive(`sh:${stock.symbol}`, () => (deps.shareholding ?? fetchLiveShareholding)(stock.symbol), deadline) : Promise.resolve<LiveResult<ShareholdingData>>({ value: null, reason: "Not a registry stock" }),
  ]);
  const financials: SuDossierBundle["financials"] = (() => {
    if (!q.value) return { note: q.reason ?? "Quarterly financials unavailable", quarters: [], opmLatest: null, qoqProfit: null, status: "UNAVAILABLE" };
    const checked = validateQuarterlyProfit(q.value.quarters.map((x) => [x.period, x.netProfit] as const), stock?.np ?? null);
    if (!checked.ok) return { note: checked.reason, quarters: [], opmLatest: null, qoqProfit: null, status: "UNAVAILABLE" };
    const rows = checked.rows;
    const last = rows[rows.length - 1][1];
    const prev = rows[rows.length - 2][1];
    const qoq = prev > 0 ? ((last - prev) / prev) * 100 : null;
    const opmLatest = q.value.quarters[q.value.quarters.length - 1]?.opm ?? null;
    return {
      note: "Quarterly net profit, ₹ crore, as reported (delayed).",
      quarters: rows.map((r) => [r[0], r[1]] as [string, number]),
      opmLatest: opmLatest !== null && Number.isFinite(opmLatest) ? opmLatest : null,
      qoqProfit: qoq === null ? null : `${qoq >= 0 ? "+" : ""}${qoq.toFixed(1)}%`,
      status: "DELAYED",
    };
  })();
  const shareholding: SuDossierBundle["shareholding"] = (() => {
    if (!sh.value) return null;
    const checked = validateShareholding(sh.value.history);
    if (!checked.ok) return null;
    const latest = checked.rows[checked.rows.length - 1];
    return {
      asOf: latest.period,
      promoter: latest.promoter,
      dii: latest.dii,
      fii: latest.fii,
      public: latest.public,
      trend: checked.rows.map((r) => [r.period, r.promoter] as [string, number]),
      status: "DELAYED",
    };
  })();

  const peers = stock ? peerRows(stock, overlay, instrument.instrument_id, quote.value) : [];
  const comparable = peersComparable(peers);

  // Rishi Wisdom: only what was actually evaluated on verdict-allowed data; never an invented score (FD-36: the count is the evaluated set).
  const verdict = stock ? overlayVerdict(stock, overlay) : null;
  const allowed = verdict !== null && verdictsAllowed(verdict.report.dataQuality);
  const pillars = allowed && verdict?.resolved && priceScoresPublic()
    ? calculateQvpsDual(verdict.resolved.metrics).long.pillars.slice(0, 5).map((p) => [p.name, clampScore1dp(p.score)] as [string, number | null]).filter((p): p is [string, number] => p[1] !== null)
    : [];
  const personaRows: SuPersonaRow[] = allowed && verdict
    ? verdict.report.scores.map((r) => personaRow(r)).filter((r): r is SuPersonaRow => r !== null)
    : [];

  const evidence: SuEvidenceRow[] = [];
  for (const e of chart.primary?.httpStatus === 200 ? chart.primary.bundle.evidence : []) {
    evidence.push({
      section: "Chart",
      metric: e.metric_id,
      value: e.value === null ? "—" : typeof e.value === "number" ? String(Math.round(e.value * 100) / 100) : e.value,
      provider: e.source,
      freshness: e.status,
      value_type: e.valueType === "observed" ? "Observed" : e.valueType === "reference" ? "Reference" : e.valueType === "simulated" ? "Simulated" : "Unavailable",
      observed_at: e.observationAge || null,
      note: e.limitations.join(" ") || (e.derivation.kind === "DERIVED" ? "Derived from observed inputs" : "Direct observation"),
    });
  }
  const sectionRow = (section: string, metric: string, value: string, provider: string | null, freshness: SuFreshness, value_type: SuValueType, observed_at: string | null, note: string): SuEvidenceRow =>
    ({ section, metric, value, provider, freshness, value_type, observed_at, note });
  evidence.push(sectionRow("Fundamentals", "pe / roe / roce", f.pe !== null ? `${f.pe.toFixed(1)}x / ${f.roe !== null ? f.roe.toFixed(1) + "%" : "—"} / ${f.roce !== null ? f.roce.toFixed(1) + "%" : "—"}` : "Unavailable", f.state === "live" ? "Screener.in" : f.state === "seed" ? "Registry seed" : null, fundamentals.freshness, fundamentals.value_type, null, f.state === "live" ? "Observed vendor fundamentals (delayed)" : f.state === "seed" ? "Illustrative seed — not an observation" : "No fundamentals observed"));
  evidence.push(sectionRow("Financials", "quarters", financials ? String(financials.quarters.length) : "Withheld", q.value ? "Screener.in" : null, financials?.status ?? "UNAVAILABLE", financials?.status === "DELAYED" ? "Observed" : "Unavailable", null, financials?.note ?? "Quarterly results unavailable"));
  evidence.push(sectionRow("Shareholding", "promoter", shareholding ? `${shareholding.promoter.toFixed(1)}% (${shareholding.asOf})` : "Unavailable", shareholding ? "Screener.in" : null, shareholding ? "DELAYED" : "UNAVAILABLE", shareholding ? "Observed" : "Unavailable", null, shareholding ? "As reported" : (sh.reason ?? "Shareholding unavailable")));
  evidence.push(sectionRow("Peers", "distinct securities", String(distinctPeerCount(peers)), "Registry peer list", comparable ? "REFERENCE" : "UNAVAILABLE", comparable ? "Reference" : "Unavailable", null, comparable ? "Peer ratios are labelled per peer" : "Fewer than 2 peers available — comparison chart suppressed"));
  evidence.push(sectionRow("Rishi Wisdom", "pillars / personas", `${pillars.length} / ${personaRows.length}`, "Scoring engine", allowed ? "REFERENCE" : "UNAVAILABLE", allowed ? "Reference" : "Unavailable", null, allowed ? "Framework assessments over observed inputs" : verdict ? "No verdict — this record's data quality does not allow one" : "Not a registry stock"));

  const deck = (() => {
    const base = composeDeck(instrument.symbol, instrument.sector, quote, f);
    return quote.pos52 !== null ? `Trading at ${quote.pos52}% of its 52-week range. ${base}` : base;
  })();

  const bundle: SuDossierBundle = {
    instrument: toInstrument(instrument),
    deck,
    quote,
    sma20: primaryOk ? lastValid(sliceAligned(smaSeries(primarySeries!.close), primarySeries!.warm_up)) : null,
    chart: {
      status: verifiedTimeframes.length ? (byTimeframe[SU_DEFAULT_TIMEFRAME]?.status ?? "DELAYED") : "UNAVAILABLE",
      unavailable_reason: chartUnavailableReason,
      by_timeframe: byTimeframe,
      default_timeframe: primaryOk ? SU_DEFAULT_TIMEFRAME : (verifiedTimeframes[0] ?? null),
      anchoredBars: primaryBars,
      replayBars: null,
    },
    fundamentals,
    financials,
    shareholding,
    peers,
    peers_comparable: comparable,
    rishi: {
      wisdom: { scores: pillars },
      persona_rows: personaRows,
      status: allowed ? "REFERENCE" : "UNAVAILABLE",
      note: allowed ? `${personaRows.length} framework assessments evaluated on this record` : verdict ? "No framework assessment — verdicts are withheld on this record's data quality" : "Not a registry stock",
    },
    evidence,
    capabilities: { timeframes: verifiedTimeframes, hasReplay: yahooIntradayTicker("stocks", instrument.symbol) !== "", chatEnabled: verifiedTimeframes.length > 0 },
    generated_at: new Date(nowMs).toISOString(),
  };
  const complete = verifiedTimeframes.length === SU_TIMEFRAMES.length;
  if (complete) dossierCache.set(instrument.instrument_id, { value: bundle, at: nowMs });
  return { bundle, complete };
}

// ---------------------------------------------------------------------------
// §3D bars
// ---------------------------------------------------------------------------

export async function buildBars(instrument: CanonicalInstrument, tf: SuTimeframe, deps: SnippetDeps & { fetchSeries?: typeof fetchOhlcvSeries } = {}): Promise<SuBarsResponse> {
  const fetchSeries = deps.fetchSeries ?? fetchOhlcvSeries;
  const yahoo = yahooTickerFromSymbol(instrument.symbol);
  if (!yahoo) return seriesToBarsResponse(instrument.instrument_id, tf, null);
  try {
    const series = await fetchSeries({ symbol: instrument.symbol, yahooSymbol: yahoo, timeframe: tf, nowMs: deps.nowMs ?? Date.now() });
    return seriesToBarsResponse(instrument.instrument_id, tf, series);
  } catch {
    return seriesToBarsResponse(instrument.instrument_id, tf, null);
  }
}

// ---------------------------------------------------------------------------
// §3E intraday replay
// ---------------------------------------------------------------------------

export interface ReplayDeps {
  fetchBaseBars?: typeof fetchYahoo5mBars;
  nowMs?: number;
}

/** The latest NSE session's fully-elapsed 10-minute bars, each row derived from the bars up to it (lib/replay/derived — zero hindsight). */
export async function buildReplay(instrument: CanonicalInstrument, deps: ReplayDeps = {}): Promise<SuReplayResponse> {
  const nowMs = deps.nowMs ?? Date.now();
  const ticker = yahooIntradayTicker("stocks", instrument.symbol);
  const base = { instrument_id: instrument.instrument_id, interval: "10m" as const };
  if (!ticker) return { ...base, source: "unavailable", rows: [], unavailable_reason: "No intraday instrument mapping for this symbol" };
  const fetchBase = deps.fetchBaseBars ?? fetchYahoo5mBars;
  const window = defaultWindow("stocks", "10m", nowMs);
  let fetched: Awaited<ReturnType<typeof fetchYahoo5mBars>>;
  try {
    fetched = await fetchBase({ ticker, fromMs: window.fromMs, toMs: window.toMs, nowMs, cacheKey: `stocks:${instrument.symbol}:${minuteBucket(nowMs)}` });
  } catch {
    return { ...base, source: "unavailable", rows: [], unavailable_reason: "Intraday bars unavailable from the upstream source" };
  }
  const bars: Bar[] = rollupLabelled(fetched.bars, "10m", { asset: "stocks", nowMs: Math.min(nowMs, fetched.fetchedAtMs), fromMs: window.fromMs, toMs: window.toMs });
  const rows = buildReplayRows(bars);
  if (rows.length === 0) return { ...base, source: "unavailable", rows: [], unavailable_reason: "No fully-elapsed intraday bars for the latest session" };
  return { ...base, source: "delayed", rows, unavailable_reason: null };
}

// ---------------------------------------------------------------------------
// §3F chat history gate
// ---------------------------------------------------------------------------

/** Verified history = the timeframes the bundle actually served bars for. The gate is server-side and mandatory (§3F). */
export async function historyGate(instrument: CanonicalInstrument, deps: DossierDeps = {}): Promise<ReturnType<typeof chatGate>> {
  const { bundle } = await buildDossierBundle(instrument, deps);
  return chatGate(bundle.capabilities.timeframes);
}

// ---------------------------------------------------------------------------
// v9 §5 — the Rishi Wisdom reply. The instrument is bound by the CALLER from
// the path; nothing in the request body can point the answer at another
// stock. P0-1: no evaluated framework for THIS instrument → 422, never a
// fall-through to another instrument's stalwarts.
// ---------------------------------------------------------------------------

export type WisdomReply =
  | { status: 200; answer: WisdomAnswer }
  | { status: 422; body: { error: "WISDOM_UNAVAILABLE" | "NO_VISIBLE_FRAMEWORK"; message: string } };

export interface WisdomRequestBody {
  mode: "single" | "council";
  persona_id: string | null;
  group: WisdomGroup;
  question: string;
}

export async function buildWisdomReply(instrument: CanonicalInstrument, body: WisdomRequestBody, deps: DossierDeps = {}): Promise<WisdomReply> {
  const { bundle } = await buildDossierBundle(instrument, deps);
  if (bundle.rishi.persona_rows.length === 0) {
    return {
      status: 422,
      body: { error: "WISDOM_UNAVAILABLE", message: `No framework has been evaluated on ${instrument.symbol}'s observed data, so the council stays unavailable for it.` },
    };
  }
  const answer = buildWisdomAnswer(bundle, { mode: body.mode, personaId: body.persona_id, group: body.group, question: body.question });
  if (!answer) {
    return { status: 422, body: { error: "NO_VISIBLE_FRAMEWORK", message: "No evaluated framework is visible under this filter." } };
  }
  return { status: 200, answer };
}

// ---------------------------------------------------------------------------
// v9 §3.4 / §6 — CSV export of EXACTLY what /stocks is showing. It runs the
// page's own query pipeline (lib/screener/query) with the page's own params
// over the full universe, so the file can never differ from the table.
// ---------------------------------------------------------------------------

export const SU_EXPORT_COLUMNS = ["Symbol", "Company", "Sector", "instrument_id", "Price_INR", "PE", "ROE_Pct", "Pos52W_Pct", "Data quality", "Quote freshness"] as const;

export async function buildScreenerExportCsv(query: StocksQuery, deps: ScreenerDeps = {}): Promise<string> {
  const nowMs = deps.nowMs ?? Date.now();
  const all = await (deps.allRows ?? (async () => toScreenerRows(slimIndexWithFundamentals(await getFundamentalsOverlay()))))();
  const rows = applyStocksQuery(all, query);
  const pos52Of = deps.pos52Of ?? (async (): Promise<Record<string, number | null>> => ({}));
  const pos52 = await pos52Of(rows.map((r) => r.symbol)).catch((): Record<string, number | null> => ({}));
  const peek = deps.peekQuotes ?? defaultPeek;
  const readSession = deps.readSession ?? (() => defaultSession(nowMs));
  const [peeked, snapshot] = await Promise.all([peek(rows.map((r) => r.symbol)).catch(() => ({}) as Peeked), readSession().catch(() => null)]);
  const index = canonicalInstrumentIndex();
  const bySymbol = new Map([...index.values()].map((i) => [i.symbol, i]));
  const body = rows.map((r) => {
    const face = resolveQuoteFace(sessionCandidateFor(r.symbol, snapshot), [toCandidate(peeked[r.symbol])].filter((c): c is CachedQuoteCandidate => c !== null), nowMs);
    return [r.symbol, r.name, r.sector, bySymbol.get(r.symbol)?.instrument_id ?? `NSE:${r.symbol}`, face.value, r.pe, r.roe, pos52[r.symbol] ?? null, r.dataQuality, face.freshness];
  });
  return toCsv(SU_EXPORT_COLUMNS, body);
}

/** The palette's symbol search over the canonical registry (never a network call). */
export function searchInstruments(q: string, limit: number): { instrument_id: string; symbol: string; name: string; sector: string }[] {
  const needle = q.trim().toLowerCase();
  if (!needle) return [];
  const scored: { row: ReturnType<typeof toInstrument>; rank: number }[] = [];
  for (const instrument of canonicalInstrumentIndex().values()) {
    const symbol = instrument.symbol.toLowerCase();
    const name = instrument.name.toLowerCase();
    const rank = symbol.startsWith(needle) ? 0 : symbol.includes(needle) ? 1 : name.includes(needle) ? 2 : -1;
    if (rank >= 0) scored.push({ row: toInstrument(instrument), rank });
  }
  return scored.sort((a, b) => a.rank - b.rank || a.row.symbol.localeCompare(b.row.symbol)).slice(0, limit).map((s) => s.row);
}
