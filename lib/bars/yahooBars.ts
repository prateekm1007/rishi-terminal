// lib/bars/yahooBars.ts — P3-BARS-REPLAY: the Yahoo 5m-bars transport.
//
// Follows the existing Yahoo conventions: query1 chart endpoint, 9 s
// timeout, a browser User-Agent, the payload zod-parsed at the trust boundary
// (lib/validation/schemas.ts yahooChartSchema) before a single field is read.
//
// Cache (C3): a SHORT in-process cache — 60 s, keyed per (asset, symbol,
// minute) — so the replay controls never hammer the upstream. Only SUCCESS is
// cached: a failure is never cached (C18 — an unavailable state is not a
// cacheable observation). The per-IP rate limit lives at the route
// (lib/rateLimit, like /api/history).
//
// This sandbox cannot reach Yahoo (HTTP 429); the module is unit-tested with
// a mocked fetch (test/p3BarsReplay.route.test.ts).
import "server-only";
import { yahooChartSchema } from "@/lib/validation/schemas";
import type { Bar } from "./types";

export const BARS_CACHE_TTL_MS = 60_000;
export const YAHOO_BARS_TIMEOUT_MS = 9_000;
/** The same UA the live-price Yahoo transports send (lib/livePrice). */
export const YAHOO_BARS_USER_AGENT = "Mozilla/5.0";
const CHART_BASE = "https://query1.finance.yahoo.com/v8/finance/chart/";

export type BarsUnavailableReason = "http" | "network" | "timeout" | "json" | "schema" | "empty";

export class BarsUnavailableError extends Error {
  constructor(
    public readonly reason: BarsUnavailableReason,
    detail?: string,
  ) {
    super(`${reason}${detail ? `: ${detail}` : ""}`);
    this.name = "BarsUnavailableError";
  }
}

export interface YahooBarsResult {
  /** Ascending 5m base bars; every member is a complete observation. */
  bars: Bar[];
  /** The clock at the observation — the closed rule is judged here, never at serve time. */
  fetchedAtMs: number;
}

export interface YahooBarsArgs {
  ticker: string;
  fromMs: number;
  toMs: number;
  nowMs: number;
  /** Present only for default-window requests (explicit windows bypass the cache). */
  cacheKey?: string;
}

interface CacheEntry {
  at: number;
  fetchedAtMs: number;
  bars: Bar[];
}
const cache = new Map<string, CacheEntry>();

export function resetBarsCacheForTests(): void {
  cache.clear();
}
export function barsCacheSize(): number {
  return cache.size;
}

const usable = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;

export async function fetchYahoo5mBars(args: YahooBarsArgs): Promise<YahooBarsResult> {
  const { ticker, fromMs, toMs, nowMs, cacheKey } = args;
  if (cacheKey) {
    const hit = cache.get(cacheKey);
    if (hit && nowMs - hit.at < BARS_CACHE_TTL_MS) return { bars: hit.bars, fetchedAtMs: hit.fetchedAtMs };
  }

  const url =
    `${CHART_BASE}${encodeURIComponent(ticker)}?interval=5m` +
    `&period1=${Math.floor(fromMs / 1000)}&period2=${Math.ceil(toMs / 1000)}`;
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { "User-Agent": YAHOO_BARS_USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(YAHOO_BARS_TIMEOUT_MS),
    });
  } catch (e) {
    const timedOut = e instanceof Error && e.name === "TimeoutError";
    throw new BarsUnavailableError(timedOut ? "timeout" : "network", e instanceof Error ? e.message : String(e));
  }
  if (!res.ok) throw new BarsUnavailableError("http", `HTTP ${res.status}`);

  let json: unknown;
  try {
    json = await res.json();
  } catch (e) {
    throw new BarsUnavailableError("json", e instanceof Error ? e.message : String(e));
  }
  const parsed = yahooChartSchema.safeParse(json);
  if (!parsed.success) throw new BarsUnavailableError("schema", parsed.error.issues[0]?.message.slice(0, 120));

  const result = parsed.data.chart.result?.[0];
  const ts = result?.timestamp ?? [];
  const q = result?.indicators.quote?.[0];
  const n = Math.min(
    ts.length,
    q?.open?.length ?? 0,
    q?.high?.length ?? 0,
    q?.low?.length ?? 0,
    q?.close?.length ?? 0,
    q?.volume?.length ?? 0,
  );
  const bars: Bar[] = [];
  for (let i = 0; i < n; i += 1) {
    const o = q?.open?.[i];
    const h = q?.high?.[i];
    const l = q?.low?.[i];
    const c = q?.close?.[i];
    const v = q?.volume?.[i];
    const t = ts[i];
    // A bar is one complete OHLCV observation: a null field (Yahoo emits
    // nulls for no-trade intervals) or a non-positive price is NOT a bar —
    // null is never coerced to 0, and a partial bar is never fabricated.
    if (!usable(o) || !usable(h) || !usable(l) || !usable(c)) continue;
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0) continue;
    if (typeof t !== "number" || !Number.isFinite(t) || t <= 0) continue;
    bars.push({ ts: t * 1000, label: "", o, h, l, c, v });
  }
  if (bars.length === 0) throw new BarsUnavailableError("empty");

  const out: YahooBarsResult = { bars, fetchedAtMs: nowMs };
  if (cacheKey) cache.set(cacheKey, { at: nowMs, ...out });
  return out;
}
