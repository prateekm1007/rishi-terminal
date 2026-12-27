/**
 * lib/ingest/researchFeeds — prototype-gated adapters for free /
 * research-only provider tiers (founder order, 2026-12-27).
 *
 * Honesty contract (C1/C2/C18/C35, FEED_LICENCE_REGISTER in
 * lib/licensing.ts): these tiers are NOT commercially licensed for
 * public surfaces. They are wired ONLY behind the prototype gate
 * (`DATA_MODE=prototype` or `ALLOW_RESEARCH_ONLY_FEEDS=true`), every
 * success is tagged `tier: "research-only"` + `dataStatus: "PROTOTYPE"`
 * (never `LIVE`, never "licensed"), and every failure — gate off,
 * missing key, 403/429, empty or malformed payload, network error —
 * fails closed to `status: "unavailable"` with `data: null`. Nothing
 * here throws to the caller and nothing persists rows: storage and
 * public eligibility stay with the licence-safe lane only.
 *
 * Rate-limit discipline: one single-symbol GET per call, successes
 * cached in-process per provider TTL (conservative on free tiers —
 * Alpha Vantage's 25/day budget gets a 6 h TTL), failures never
 * cached. Keys are sent per each provider's documented contract
 * (header where supported; query token where the provider requires
 * it) and are NEVER logged, returned, or interpolated into reasons
 * (redacted defensively). The network is injectable (`fetchImpl`)
 * so the contract is testable with zero live calls.
 */

import { researchFeedGateEnabled } from "@/lib/licensing";

export type ResearchProviderId =
  | "fmp"
  | "finnhub"
  | "alphavantage"
  | "twelvedata"
  | "coingecko-demo";

export interface ProviderResult<T> {
  status: "ok" | "unavailable";
  data: T | null;
  /** Wire provider id ("fmp", …) — never a display brand. */
  source: string;
  tier: "research-only";
  dataStatus: "PROTOTYPE" | "UNAVAILABLE";
  /** Upstream observation instant when the payload carries one at
   *  instant precision; null when it does not (never fetch time, C35). */
  observedAt: string | null;
  reason?: string;
}

export interface ResearchQuote {
  symbol: string;
  price: number;
  currency: string | null;
}

export interface ResearchEnv {
  DATA_MODE?: string;
  ALLOW_RESEARCH_ONLY_FEEDS?: string;
  FMP_API_KEY?: string;
  FINNHUB_API_KEY?: string;
  ALPHA_VANTAGE_API_KEY?: string;
  TWELVE_DATA_API_KEY?: string;
  COINGECKO_DEMO_API_KEY?: string;
  COINGECKO_API_KEY?: string;
}

export interface ResearchFetchOptions {
  env?: ResearchEnv;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 10_000;

/** Conservative per-provider success TTLs (free-tier budgets). */
const CACHE_TTL_MS: Record<ResearchProviderId, number> = {
  fmp: 900_000,
  finnhub: 900_000,
  alphavantage: 21_600_000, // 25 calls/day free tier: 6 h TTL
  twelvedata: 900_000,
  "coingecko-demo": 300_000,
};

/** Env var names per provider (values are founder-held; names only here). */
export const RESEARCH_ENV_NAMES: Record<ResearchProviderId, readonly string[]> = {
  fmp: ["FMP_API_KEY"],
  finnhub: ["FINNHUB_API_KEY"],
  alphavantage: ["ALPHA_VANTAGE_API_KEY"],
  twelvedata: ["TWELVE_DATA_API_KEY"],
  // Demo key preferred; the wiring audit's COINGECKO_API_KEY is the fallback.
  "coingecko-demo": ["COINGECKO_DEMO_API_KEY", "COINGECKO_API_KEY"],
};

/**
 * The prototype gate. Exact-match after trim/lowercase — a typo fails
 * toward OFF (this is a licensing kill switch, not a convenience flag).
 */
export function researchFeedsEnabled(env: ResearchEnv): boolean {
  return researchFeedGateEnabled(env.DATA_MODE, env.ALLOW_RESEARCH_ONLY_FEEDS);
}

function providerKey(provider: ResearchProviderId, env: ResearchEnv): string {
  for (const name of RESEARCH_ENV_NAMES[provider]) {
    const v = (env[name as keyof ResearchEnv] ?? "").trim();
    if (v.length > 0) return v;
  }
  return "";
}

/** Defensive: provider error text must never carry our key back out. */
function redact(text: string, secret: string): string {
  return secret ? text.split(secret).join("[redacted]") : text;
}

function unavailable(
  provider: ResearchProviderId,
  reason: string,
  secret: string,
): ProviderResult<ResearchQuote> {
  return {
    status: "unavailable",
    data: null,
    source: provider,
    tier: "research-only",
    dataStatus: "UNAVAILABLE",
    observedAt: null,
    reason: redact(reason, secret),
  };
}

function ok(
  provider: ResearchProviderId,
  quote: ResearchQuote,
  observedAt: string | null,
): ProviderResult<ResearchQuote> {
  return {
    status: "ok",
    data: quote,
    source: provider,
    tier: "research-only",
    dataStatus: "PROTOTYPE",
    observedAt,
  };
}

// ── Success-only in-process cache ─────────────────────────────────────

interface CacheEntry {
  result: ProviderResult<ResearchQuote>;
  expiresAt: number;
}
const quoteCache = new Map<string, CacheEntry>();

/** Drops every cached research quote (tests; ops cache-bust). */
export function clearResearchQuoteCache(): void {
  quoteCache.clear();
}

// ── Raw single-symbol fetch (shared by adapter + operator probe) ──────

interface RawQuote {
  httpStatus: number | null;
  result: ProviderResult<ResearchQuote>;
  /** Numeric rate-limit header summary when the provider sends any. */
  rateLimit: string | null;
}

const COINGECKO_IDS: Record<string, string> = {
  BTC: "bitcoin",
  ETH: "ethereum",
  SOL: "solana",
  BNB: "binancecoin",
  XRP: "ripple",
  ADA: "cardano",
  DOGE: "dogecoin",
};

function rateLimitSummary(res: Response): string | null {
  const parts: string[] = [];
  for (const name of ["x-ratelimit-limit", "x-ratelimit-remaining", "x-ratelimit-reset", "retry-after"]) {
    const v = res.headers?.get?.(name);
    if (v) parts.push(`${name}=${v.slice(0, 32)}`);
  }
  return parts.length > 0 ? parts.join(" ").slice(0, 160) : null;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function positiveNumber(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Epoch-seconds -> ISO instant; anything else -> null (never "now"). */
function epochIso(v: unknown): string | null {
  const n = typeof v === "number" ? v : NaN;
  if (!Number.isFinite(n) || n <= 0) return null;
  const d = new Date(n * 1000);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

async function fetchQuoteRaw(
  provider: ResearchProviderId,
  symbol: string,
  env: ResearchEnv,
  fetchImpl: typeof fetch,
  timeoutMs: number,
): Promise<RawQuote> {
  const key = providerKey(provider, env);
  const enc = encodeURIComponent(symbol);
  let url = "";
  let headers: Record<string, string> = { Accept: "application/json" };
  switch (provider) {
    case "fmp":
      // FMP stable contract: apikey query parameter (header auth is not
      // offered by this API version; the URL is never logged).
      url = `https://financialmodelingprep.com/stable/quote?symbol=${enc}&apikey=${encodeURIComponent(key)}`;
      break;
    case "finnhub":
      url = `https://finnhub.io/api/v1/quote?symbol=${enc}&token=${encodeURIComponent(key)}`;
      break;
    case "alphavantage":
      url = `https://www.alphavantage.co/query?function=GLOBAL_QUOTE&symbol=${enc}&apikey=${encodeURIComponent(key)}`;
      break;
    case "twelvedata":
      url = `https://api.twelvedata.com/quote?symbol=${enc}`;
      headers = { ...headers, Authorization: `apikey ${key}` };
      break;
    case "coingecko-demo": {
      const id = COINGECKO_IDS[symbol];
      if (!id) {
        return {
          httpStatus: null,
          result: unavailable(provider, `coingecko-demo: no id mapping for ${symbol}`, key),
          rateLimit: null,
        };
      }
      url = `https://api.coingecko.com/api/v3/simple/price?ids=${id}&vs_currencies=usd`;
      headers = { ...headers, "x-cg-demo-api-key": key };
      break;
    }
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetchImpl(url, { headers, signal: ctrl.signal });
  } catch (e) {
    clearTimeout(timer);
    const msg = e instanceof Error ? e.message : "fetch failed";
    return { httpStatus: null, result: unavailable(provider, `network: ${msg}`, key), rateLimit: null };
  }
  clearTimeout(timer);
  const rateLimit = rateLimitSummary(res);
  if (!res.ok) {
    return {
      httpStatus: res.status,
      result: unavailable(provider, `provider HTTP ${res.status}`, key),
      rateLimit,
    };
  }
  let body: unknown;
  try {
    body = (await res.json()) as unknown;
  } catch {
    return { httpStatus: res.status, result: unavailable(provider, "unparseable JSON", key), rateLimit };
  }

  let quote: ResearchQuote | null = null;
  let observedAt: string | null = null;
  switch (provider) {
    case "fmp": {
      const first = Array.isArray(body) ? (body[0] as unknown) : null;
      if (isRecord(first)) {
        const price = positiveNumber(first.price);
        if (price !== null) {
          quote = { symbol, price, currency: null };
          observedAt = epochIso(first.timestamp);
        }
      }
      break;
    }
    case "finnhub": {
      if (isRecord(body)) {
        const price = positiveNumber(body.c);
        if (price !== null) {
          quote = { symbol, price, currency: null };
          observedAt = epochIso(body.t);
        }
      }
      break;
    }
    case "alphavantage": {
      // Free-tier throttling answers HTTP 200 with {Note|Information}.
      if (isRecord(body) && ("Note" in body || "Information" in body)) break;
      const gq = isRecord(body) ? body["Global Quote"] : null;
      if (isRecord(gq)) {
        const price = positiveNumber(gq["05. price"]);
        if (price !== null) quote = { symbol, price, currency: null };
      }
      break;
    }
    case "twelvedata": {
      if (isRecord(body)) {
        const code = typeof body.code === "number" ? body.code : null;
        const price = code === null ? positiveNumber(body.close) : null;
        if (price !== null) {
          quote = {
            symbol,
            price,
            currency: typeof body.currency === "string" && body.currency ? body.currency : null,
          };
        }
      }
      break;
    }
    case "coingecko-demo": {
      const id = COINGECKO_IDS[symbol] ?? "";
      const row = isRecord(body) ? body[id] : null;
      if (isRecord(row)) {
        const price = positiveNumber(row.usd);
        if (price !== null) quote = { symbol, price, currency: "USD" };
      }
      break;
    }
  }

  if (!quote) {
    return {
      httpStatus: res.status,
      result: unavailable(provider, "empty or invalid provider payload", key),
      rateLimit,
    };
  }
  return { httpStatus: res.status, result: ok(provider, quote, observedAt), rateLimit };
}

// ── Public adapter ────────────────────────────────────────────────────

const SYMBOL_RE = /^[A-Z0-9][A-Z0-9.\-]{0,19}$/;

/**
 * One research-only quote for `symbol`, or an explicit unavailable.
 * Gate first (no upstream call while off), then key, then symbol
 * shape, then a single spaced upstream GET behind the success cache.
 */
export async function fetchResearchQuote(
  provider: ResearchProviderId,
  symbolRaw: string,
  opts: ResearchFetchOptions = {},
): Promise<ProviderResult<ResearchQuote>> {
  const env = opts.env ?? (process.env as ResearchEnv);
  const key = providerKey(provider, env);
  if (!researchFeedsEnabled(env)) {
    return unavailable(provider, "research feeds disabled (DATA_MODE is not prototype)", key);
  }
  if (!key) {
    return unavailable(provider, `${RESEARCH_ENV_NAMES[provider][0]} not configured`, key);
  }
  const symbol = symbolRaw.trim().toUpperCase();
  if (!SYMBOL_RE.test(symbol)) {
    return unavailable(provider, "invalid symbol", key);
  }
  const cacheKey = `${provider}:${symbol}`;
  const hit = quoteCache.get(cacheKey);
  if (hit && hit.expiresAt > Date.now()) return hit.result;

  const raw = await fetchQuoteRaw(
    provider,
    symbol,
    env,
    opts.fetchImpl ?? fetch,
    opts.timeoutMs ?? DEFAULT_TIMEOUT_MS,
  );
  if (raw.result.status === "ok") {
    quoteCache.set(cacheKey, {
      result: raw.result,
      expiresAt: Date.now() + CACHE_TTL_MS[provider],
    });
  }
  return raw.result;
}

// ── Operator probe (scripts/probeProviderKeys.ts) ─────────────────────

export interface ProviderProbeTarget {
  target: "us" | "in";
  symbol: string;
  httpStatus: number | null;
  ok200: boolean;
  rateLimit: string | null;
}

export interface ProviderProbeReport {
  provider: ResearchProviderId;
  configured: boolean;
  targets: ProviderProbeTarget[];
}

/** Minimal probe symbols per provider: one US control + one Indian
 *  variant in the provider's documented Indian format. CoinGecko
 *  Demo serves crypto only, so it has no Indian-equity target. */
const PROBE_TARGETS: Record<ResearchProviderId, { target: "us" | "in"; symbol: string }[]> = {
  fmp: [
    { target: "us", symbol: "AAPL" },
    { target: "in", symbol: "RELIANCE.NS" },
  ],
  finnhub: [
    { target: "us", symbol: "AAPL" },
    { target: "in", symbol: "RELIANCE.NS" },
  ],
  alphavantage: [
    { target: "us", symbol: "AAPL" },
    { target: "in", symbol: "RELIANCE.BSE" },
  ],
  twelvedata: [
    { target: "us", symbol: "AAPL" },
    { target: "in", symbol: "RELIANCE.NS" },
  ],
  "coingecko-demo": [{ target: "us", symbol: "BTC" }],
};

/**
 * Read-only operator probe: one minimal GET per target, bypassing
 * the adapter cache and the prototype gate (probing is how an
 * operator earns the right to enable the gate). Reports HTTP
 * statuses only — never values, never keys.
 */
export async function probeResearchProvider(
  provider: ResearchProviderId,
  opts: ResearchFetchOptions = {},
): Promise<ProviderProbeReport> {
  const env = opts.env ?? (process.env as ResearchEnv);
  if (!providerKey(provider, env)) {
    return { provider, configured: false, targets: [] };
  }
  const targets: ProviderProbeTarget[] = [];
  for (const t of PROBE_TARGETS[provider]) {
    const raw = await fetchQuoteRaw(
      provider,
      t.symbol,
      env,
      opts.fetchImpl ?? fetch,
      opts.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    );
    targets.push({
      target: t.target,
      symbol: t.symbol,
      httpStatus: raw.httpStatus,
      ok200: raw.httpStatus === 200 && raw.result.status === "ok",
      rateLimit: raw.rateLimit,
    });
  }
  return { provider, configured: true, targets };
}
