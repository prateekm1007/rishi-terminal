// lib/commodities/universeServer.ts — Commodities unified v4: the server
// half of the canonical contract. Builds the 23 canonical rows from the
// SAME quote function /api/prices/batch serves commodities through
// (`fetchLivePrice`, one observation per instrument, its own reuse window
// and coalescing), and the bars-derived depth (returns, technicals, 52-week
// range, day range, missing-bar provenance) from the shared chart transport
// the detail bundle already uses — so a Screener row and a Dossier hero are
// the same number by construction, never by copy.
//
// Caching: one in-process TTL per payload on the SHARED globalThis state (a
// module-level object is one per bundle — the instrumentation lesson), so
// the ISR layout render, the API route and concurrent clients share a pass.
// Nothing here is ever served stale beyond its TTL; a failed upstream leaves
// nulls (UNAVAILABLE), never a number.
import "server-only";

import { COMMODITIES } from "@/data/markets";
import { fetchLivePrice } from "@/lib/livePrice";
import { initialPriceSnapshot } from "@/lib/dashboardSnapshot";
import { fetchDailySeries52W, fetchOhlcvSeries, type PriceSeries } from "@/lib/stockDetail/ohlcv";
import { averageVolume20 } from "@/lib/stockDetail/vwap";
import { macdSeries, rsiSeries, smaSeries } from "@/lib/stockDetail/indicatorSeries";
import { unitConversionFor } from "@/lib/commodityDetail/instruments";
import {
  COMMODITY_UNIVERSE,
  buildUniverseRows,
  computeDepth,
  emptyDepth,
  type BarSeriesInput,
  type CommodityUniverseRow,
  type DepthMetrics,
  type QuoteInput,
  type RegistryMeta,
  type TechnicalSnapshot,
  type UniversePayload,
} from "./universeCore";

export const UNIVERSE_TTL_MS = 60_000;
export const DEPTH_TTL_MS = 300_000;
const DEPTH_CONCURRENCY = 4;

export function registryMeta(): Record<string, RegistryMeta> {
  const out: Record<string, RegistryMeta> = {};
  for (const c of COMMODITIES) out[c.symbol] = { name: c.name, emoji: c.emoji, category: c.category };
  return out;
}

function toQuoteInput(point: {
  price: number | null;
  changePercent24h?: number | null;
  changeAbs?: number | null;
  lastUpdated?: string | null;
  status?: string | null;
  source?: string | null;
} | null): QuoteInput {
  if (!point) return {};
  return {
    price: point.price,
    changePercent24h: point.changePercent24h ?? null,
    changeAbs: point.changeAbs ?? null,
    lastUpdated: point.lastUpdated ?? null,
    status: point.status ?? null,
    source: point.source ?? null,
  };
}

// ── Shared TTL store ──────────────────────────────────────────────────────

interface UniverseCacheState {
  universe?: { at: number; payload: UniversePayload };
  depth?: { at: number; depth: Record<string, DepthMetrics> };
  inflightUniverse?: Promise<UniversePayload>;
  inflightDepth?: Promise<Record<string, DepthMetrics>>;
}

const cacheState: UniverseCacheState = (() => {
  const g = globalThis as typeof globalThis & { __rishiCommodityUniverse?: UniverseCacheState };
  g.__rishiCommodityUniverse ??= {};
  return g.__rishiCommodityUniverse;
})();

export function resetUniverseCacheForTests(): void {
  delete cacheState.universe;
  delete cacheState.depth;
  delete cacheState.inflightUniverse;
  delete cacheState.inflightDepth;
}

function fresh<T extends { at: number }>(entry: T | undefined, ttl: number, nowMs: number): T | undefined {
  return entry && nowMs - entry.at < ttl ? entry : undefined;
}

// ── Quotes ────────────────────────────────────────────────────────────────

/** Every registry symbol through the one quote function the batch API uses. */
async function fetchUniverseQuotes(): Promise<Record<string, QuoteInput>> {
  const ids = COMMODITY_UNIVERSE.map((s) => s.id);
  const results = await Promise.allSettled(ids.map((id) => fetchLivePrice(id)));
  const out: Record<string, QuoteInput> = {};
  results.forEach((r, i) => {
    out[ids[i]] = r.status === "fulfilled" ? toQuoteInput(r.value) : {};
  });
  return out;
}

/** Quote-cache peek only (no upstream call) — for the ISR layout's first paint. */
async function peekUniverseQuotes(): Promise<Record<string, QuoteInput>> {
  const snapshot = await initialPriceSnapshot(COMMODITY_UNIVERSE.map((s) => s.id));
  const out: Record<string, QuoteInput> = {};
  for (const [id, entry] of Object.entries(snapshot)) {
    out[id] = {
      price: entry.price,
      changePercent24h: entry.changePercent24h,
      changeAbs: entry.changeAbs,
      lastUpdated: entry.lastUpdated,
      status: entry.status,
      source: entry.source,
    };
  }
  return out;
}

// ── Depth (bars) ──────────────────────────────────────────────────────────

function lastFinite(xs: readonly (number | null)[]): number | null {
  for (let i = xs.length - 1; i >= 0; i--) {
    const v = xs[i];
    if (typeof v === "number" && Number.isFinite(v)) return v;
  }
  return null;
}

function toBars(s: PriceSeries, factor: number): BarSeriesInput {
  const scale = (xs: readonly number[]) => (factor === 1 ? [...xs] : xs.map((v) => v * factor));
  return { timestamps: s.timestamps, open: scale(s.open), high: scale(s.high), low: scale(s.low), close: scale(s.close), volume: s.volume };
}

function technicalsFromDaily(daily: BarSeriesInput | null): TechnicalSnapshot {
  if (!daily || daily.close.length < 30) return { sma20: null, rsi14: null, macd_hist: null, volume: null, avg_vol_20d: null };
  const closes = daily.close.map((c) => (typeof c === "number" && Number.isFinite(c) ? c : NaN));
  // Indicator series refuse a non-finite input; close-only bars are rare but
  // must fail closed to null rather than to a wrong reading.
  if (closes.some((c) => !Number.isFinite(c))) return { sma20: null, rsi14: null, macd_hist: null, volume: null, avg_vol_20d: null };
  const macd = macdSeries(closes);
  const volumes = daily.volume.filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  return {
    sma20: lastFinite(smaSeries(closes, 20)),
    rsi14: lastFinite(rsiSeries(closes, 14)),
    macd_hist: lastFinite(macd.histogram),
    volume: volumes.length > 0 ? volumes[volumes.length - 1] : null,
    avg_vol_20d: averageVolume20(volumes),
  };
}

async function depthFor(yahoo: string, symbol: string, nowMs: number): Promise<DepthMetrics> {
  const [daily, monthly] = await Promise.allSettled([
    fetchDailySeries52W({ symbol, yahooSymbol: yahoo, nowMs }),
    fetchOhlcvSeries({ symbol, yahooSymbol: yahoo, timeframe: "MAX", nowMs }),
  ]);
  const dailySeries = daily.status === "fulfilled" && daily.value.status !== "UNAVAILABLE" ? daily.value : null;
  const monthlySeries = monthly.status === "fulfilled" && monthly.value.status !== "UNAVAILABLE" ? monthly.value : null;
  if (!dailySeries && !monthlySeries) return emptyDepth();
  // C34: the cents-quoted contracts (chart meta currency "USX") are scaled to
  // the registry's dollar unit through the ONE conversion function the detail
  // bundle uses — a raw 441.25¢ bar must never be compared with a $4.41 quote.
  const factor = unitConversionFor(yahoo)?.factor ?? 1;
  const dailyBars = dailySeries ? toBars(dailySeries, factor) : null;
  return computeDepth({
    daily: dailyBars,
    monthly: monthlySeries ? toBars(monthlySeries, factor) : null,
    technicals: technicalsFromDaily(dailyBars),
  });
}

async function mapWithConcurrency<T, R>(items: readonly T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return out;
}

/** Bars-derived metrics for every global row with a history instrument. */
export async function getCommodityDepth(nowMs = Date.now()): Promise<Record<string, DepthMetrics>> {
  const hit = fresh(cacheState.depth, DEPTH_TTL_MS, nowMs);
  if (hit) return hit.depth;
  cacheState.inflightDepth ??= (async () => {
    const specs = COMMODITY_UNIVERSE.filter((s) => s.yahoo !== null);
    const metrics = await mapWithConcurrency(specs, DEPTH_CONCURRENCY, async (s) => {
      try {
        return await depthFor(s.yahoo!, s.id, nowMs);
      } catch {
        return emptyDepth();
      }
    });
    const depth: Record<string, DepthMetrics> = {};
    specs.forEach((s, i) => {
      depth[s.id] = metrics[i];
    });
    cacheState.depth = { at: nowMs, depth };
    return depth;
  })();
  try {
    return await cacheState.inflightDepth;
  } finally {
    cacheState.inflightDepth = undefined;
  }
}

// ── Payloads ──────────────────────────────────────────────────────────────

/** A cold depth pass (14 instruments × 2 chart transports) must not hold the
 *  quote-path rows hostage: after `DEPTH_WAIT_MS` the payload ships with
 *  null depth and the pass finishes into the cache for the next poll. */
export const DEPTH_WAIT_MS = 8_000;

async function depthWithWait(nowMs: number): Promise<Record<string, DepthMetrics>> {
  const warm = fresh(cacheState.depth, DEPTH_TTL_MS, nowMs);
  if (warm) return warm.depth;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), DEPTH_WAIT_MS);
  });
  try {
    return (await Promise.race([getCommodityDepth(nowMs), timeout])) ?? {};
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** The canonical universe with depth, served to clients (TTL-cached). */
export async function getCommodityUniverse(nowMs = Date.now()): Promise<UniversePayload> {
  const hit = fresh(cacheState.universe, UNIVERSE_TTL_MS, nowMs);
  if (hit) return hit.payload;
  cacheState.inflightUniverse ??= (async () => {
    const [quotes, depth] = await Promise.all([fetchUniverseQuotes(), depthWithWait(nowMs)]);
    const rows: CommodityUniverseRow[] = buildUniverseRows({ registry: registryMeta(), quotes, depth, nowMs });
    const payload: UniversePayload = { generated_at: new Date(nowMs).toISOString(), now_ms: nowMs, rows };
    cacheState.universe = { at: nowMs, payload };
    return payload;
  })();
  try {
    return await cacheState.inflightUniverse;
  } finally {
    cacheState.inflightUniverse = undefined;
  }
}

/** First-paint variant for the ISR layout: quote-cache peek + warm depth
 *  only — never an upstream call in the render path (the Y1 contract). */
export async function getCommodityUniverseSnapshot(nowMs = Date.now()): Promise<UniversePayload> {
  const hit = fresh(cacheState.universe, UNIVERSE_TTL_MS, nowMs);
  if (hit) return hit.payload;
  const quotes = await peekUniverseQuotes();
  const depth = fresh(cacheState.depth, DEPTH_TTL_MS, nowMs)?.depth ?? {};
  const rows = buildUniverseRows({ registry: registryMeta(), quotes, depth, nowMs });
  return { generated_at: new Date(nowMs).toISOString(), now_ms: nowMs, rows };
}

/** The canonical quote-path row for ONE instrument (no depth, no fan-out):
 *  the detail route overlays it on the bundle's bar-basis quote block so
 *  every consumer of /api/commodity-detail prints the same number as the
 *  screener, ribbon, drawer and dossier hero (commodities unified v4). */
export async function getCanonicalQuoteRow(symbol: string, nowMs = Date.now()): Promise<CommodityUniverseRow | null> {
  const spec = COMMODITY_UNIVERSE.find((s) => s.id === symbol.toUpperCase());
  if (!spec) return null;
  const point = await fetchLivePrice(spec.id);
  const rows = buildUniverseRows({ registry: registryMeta(), quotes: { [spec.id]: toQuoteInput(point) }, depth: {}, nowMs });
  return rows.find((r) => r.id === spec.id) ?? null;
}
