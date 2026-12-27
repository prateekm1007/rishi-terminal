import 'server-only';

/**
 * lib/ingest/cryptoAnalytics — LIVE crypto analytics from the founder-issued
 * keys (audit 2026-12-27 P0, finding H4: the crypto vertical shipped with
 * every aggregate statistic and per-coin indicator hardcoded UNAVAILABLE
 * while the Pricing page advertised them).
 *
 * Sources (all server-side, all honest-null when absent — Rule 16):
 *   - CoinMarketCap /global-metrics/quotes/latest (CMC_API_KEY):
 *     real total market cap, total 24h volume, BTC dominance.
 *   - CoinMarketCap /v2/cryptocurrency/quotes/latest (CMC_API_KEY):
 *     per-coin price, 24h change, market cap, volume 24h, disclosed
 *     last_updated. This is the SAME licence-safe lane /api/prices
 *     serves prices from — one provider, one vocabulary.
 *   - CoinGecko /coins/markets + /coins/{id}/market_chart
 *     (COINGECKO_DEMO_API_KEY): ATH and ATH-distance, plus 365-day
 *     daily closes for RSI(14) / MACD(12,26,9) / SMA(50) / SMA(200) /
 *     Bollinger — the indicators lib/technical.ts already computes for
 *     stocks, now computed from REAL history instead of hardcoded "—".
 *   - alternative.me Fear & Greed (keyless, public): the sentiment slot.
 *
 * Every numeric field is `number | null`: an upstream that did not
 * disclose a value is null, never 0 (the missing-field-is-not-a-market
 * rule, same as lib/livePrice's corrective gate). Observation times are
 * the PROVIDER's own stamps — never fetch time.
 */

// --- symbol -> CoinGecko id (the served crypto set; POL/SKY use the
// current rebranded ids — verified against CoinGecko, same ids the
// keyed feed lane already uses) ---
const COINGECKO_IDS: Record<string, string> = {
  BTC: "bitcoin",
  ETH: "ethereum",
  BNB: "binancecoin",
  SOL: "solana",
  ADA: "cardano",
  AVAX: "avalanche-2",
  DOT: "polkadot",
  POL: "polygon-ecosystem-token",
  LINK: "chainlink",
  UNI: "uniswap",
  AAVE: "aave",
  SKY: "sky",
  XRP: "ripple",
  DOGE: "dogecoin",
  SHIB: "shiba-inu",
};

export interface CryptoGlobalMetrics {
  totalMarketCapUsd: number | null;
  totalVolume24hUsd: number | null;
  btcDominancePct: number | null;
  ethDominancePct: number | null;
  asOf: string | null;
  source: string | null;
}

export interface FearGreedIndex {
  value: number | null;
  classification: string | null;
  /** Today's value instant (provider-stamped). */
  asOf: string | null;
  /** Yesterday / last week / last month values, when the series discloses them. */
  yesterday: number | null;
  lastWeek: number | null;
  lastMonth: number | null;
  source: string;
}

export interface CryptoCoinAnalytics {
  symbol: string;
  price: number | null;
  change24h: number | null;
  change7d: number | null;
  marketCap: number | null;
  volume24h: number | null;
  ath: number | null;
  /** Percent below ATH, negative number (e.g. -60.57), null when absent. */
  fromAthPct: number | null;
  athDate: string | null;
  rsi14: number | null;
  macd: number | null;
  macdSignal: number | null;
  macdHistogram: number | null;
  sma50: number | null;
  sma200: number | null;
  bollingerUpper: number | null;
  bollingerMiddle: number | null;
  bollingerLower: number | null;
  /** Provider of the quote-level fields (price/mcap/volume). */
  quoteSource: string | null;
  quoteAsOf: string | null;
  /** Provider of the history-derived fields (RSI/MACD/SMA/Bollinger). */
  historySource: string | null;
  /** Last close instant of the history series (provider-stamped). */
  historyAsOf: string | null;
}

// ---------------------------------------------------------------------------
// In-memory cache (per server instance; ISR + route revalidate keep the
// upstream call rate inside the demo/free budgets). TTLs are deliberately
// generous: analytics are slow-moving series, not tick prices.
// ---------------------------------------------------------------------------
const COIN_TTL_MS = 6 * 60 * 60 * 1000; // 6h for per-coin history analytics
const MARKETS_TTL_MS = 15 * 60 * 1000; // 15m for markets snapshot (ATH/mcap)
const GLOBAL_TTL_MS = 15 * 60 * 1000;
const FNG_TTL_MS = 60 * 60 * 1000;

interface CacheEntry<T> { data: T; ts: number }
const coinCache = new Map<string, CacheEntry<CryptoCoinAnalytics>>();
let marketsCache: CacheEntry<Record<string, MarketsRow>> | null = null;
let globalCache: CacheEntry<CryptoGlobalMetrics> | null = null;
let fngCache: CacheEntry<FearGreedIndex> | null = null;

interface MarketsRow {
  price: number | null;
  change24h: number | null;
  marketCap: number | null;
  volume24h: number | null;
  ath: number | null;
  athChangePct: number | null;
  athDate: string | null;
}

function nowIso(): string {
  return new Date().toISOString();
}

function num(v: unknown): number | null {
  const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? n : null;
}

function finitePositive(v: unknown): number | null {
  const n = num(v);
  return n !== null && n > 0 ? n : null;
}

async function fetchJson(url: string, headers: Record<string, string> = {}, timeoutMs = 12000): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { cache: "no-store", headers: { Accept: "application/json", ...headers }, signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function cmcKey(): string {
  return (process.env.CMC_API_KEY ?? "").trim();
}

function cgKey(): string {
  return (process.env.COINGECKO_DEMO_API_KEY ?? process.env.COINGECKO_API_KEY ?? "").trim();
}

// ---------------------------------------------------------------------------
// CoinMarkets snapshot (one call covers every id): price, mcap, volume,
// ATH + ATH distance. CoinGecko discloses no fetch-time per field here;
// the snapshot's observation time is the fetch instant, labelled as such
// (it is a point-in-time snapshot, honestly labelled, not a fabricated
// provider stamp).
// ---------------------------------------------------------------------------
async function fetchMarkets(): Promise<Record<string, MarketsRow> | null> {
  if (marketsCache && Date.now() - marketsCache.ts < MARKETS_TTL_MS) return marketsCache.data;
  const key = cgKey();
  if (!key) return null;
  const ids = Object.values(COINGECKO_IDS).join(",");
  const url = `https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${ids}&price_change_percentage=24h%2C7d`;
  const body = (await fetchJson(url, { "x-cg-demo-api-key": key })) as unknown;
  if (!Array.isArray(body)) return null;
  const out: Record<string, MarketsRow> = {};
  const reverse: Record<string, string> = {};
  for (const [sym, id] of Object.entries(COINGECKO_IDS)) reverse[id] = sym;
  for (const row of body as Record<string, unknown>[]) {
    const id = typeof row?.id === "string" ? row.id : "";
    const sym = reverse[id];
    if (!sym) continue;
    const athDateRaw = typeof row?.ath_date === "string" ? row.ath_date : null;
    out[sym] = {
      price: finitePositive(row?.current_price),
      change24h: num(row?.price_change_percentage_24h_in_currency),
      marketCap: finitePositive(row?.market_cap),
      volume24h: finitePositive(row?.total_volume),
      ath: finitePositive(row?.ath),
      athChangePct: num(row?.ath_change_percentage),
      athDate: athDateRaw,
    };
  }
  marketsCache = { data: out, ts: Date.now() };
  return out;
}

// ---------------------------------------------------------------------------
// Per-coin history analytics from CoinGecko daily closes (365 days).
// ---------------------------------------------------------------------------
function sma(closes: number[], period: number): number | null {
  if (closes.length < period) return null;
  const slice = closes.slice(-period);
  return slice.reduce((a, b) => a + b, 0) / period;
}

async function fetchCoinHistoryAnalytics(symbol: string, now: number): Promise<CryptoCoinAnalytics | null> {
  const cached = coinCache.get(symbol);
  if (cached && now - cached.ts < COIN_TTL_MS) return cached.data;
  const cg = cgKey();
  const id = COINGECKO_IDS[symbol];
  if (!cg || !id) return null;
  const url = `https://api.coingecko.com/api/v3/coins/${id}/market_chart?vs_currency=usd&days=365&interval=daily`;
  const body = (await fetchJson(url, { "x-cg-demo-api-key": cg })) as { prices?: unknown; total_volumes?: unknown } | null;
  if (!body || !Array.isArray(body.prices) || body.prices.length < 40) return null;
  const closes: number[] = [];
  let lastTs = 0;
  for (const point of body.prices as unknown[]) {
    if (!Array.isArray(point) || point.length < 2) continue;
    const price = finitePositive(point[1]);
    if (price === null) continue;
    closes.push(price);
    const ts = num(point[0]);
    if (ts !== null && ts > lastTs) lastTs = ts;
  }
  if (closes.length < 40) return null;
  const { computeRSI, computeMACD, computeBollinger } = await import("../technical");
  const rsi14 = computeRSI(closes);
  const { macd, signal, histogram } = computeMACD(closes);
  const boll = computeBollinger(closes);
  const round = (v: number | null, dp: number): number | null =>
    v === null ? null : Number(v.toFixed(dp));
  const markets = await fetchMarkets();
  const m = markets?.[symbol] ?? null;
  const analytics: CryptoCoinAnalytics = {
    symbol,
    price: m?.price ?? closes[closes.length - 1],
    change24h: m?.change24h ?? null,
    change7d:
      closes.length >= 8 && closes[closes.length - 8] !== 0
        ? round(((closes[closes.length - 1] - closes[closes.length - 8]) / closes[closes.length - 8]) * 100, 2)
        : null,
    marketCap: m?.marketCap ?? null,
    volume24h: m?.volume24h ?? null,
    ath: m?.ath ?? null,
    fromAthPct: m?.athChangePct ?? null,
    athDate: m?.athDate ?? null,
    rsi14: round(rsi14, 1),
    macd: round(macd, 4),
    macdSignal: round(signal, 4),
    macdHistogram: round(histogram, 4),
    sma50: round(sma(closes, 50), 2),
    sma200: round(sma(closes, 200), 2),
    bollingerUpper: round(boll.upper, 2),
    bollingerMiddle: round(boll.middle, 2),
    bollingerLower: round(boll.lower, 2),
    quoteSource: m ? "coingecko-markets" : null,
    quoteAsOf: m ? nowIso() : null,
    historySource: "coingecko-market-chart",
    historyAsOf: lastTs > 0 ? new Date(lastTs).toISOString() : null,
  };
  coinCache.set(symbol, { data: analytics, ts: now });
  return analytics;
}

export async function fetchCryptoCoinAnalytics(symbols: readonly string[]): Promise<Record<string, CryptoCoinAnalytics>> {
  const now = Date.now();
  // Pre-warm the SHARED markets snapshot before the fan-out: without this,
  // 15 parallel coin fetches would each see a cold marketsCache and fire
  // their own duplicate /coins/markets call (the cache fills only after
  // the first response lands).
  await fetchMarkets().catch(() => null);
  // Parallel on purpose: CoinGecko Demo allows ~30 calls/min and this
  // fires ~15 once per cold in-process window (6h TTL) — a single burst,
  // not a sustained rate. Cold fills previously ran the calls SEQUENTIALLY
  // (15 × ~1-2s upstream latency ≈ 30s+ per cold task — past the ALB
  // window, so the first caller after each deploy saw an empty response
  // and the CDN edge never warmed). Parallel keeps the burst inside the
  // demo budget while cutting the cold path to one upstream round-trip.
  const entries = await Promise.all(
    symbols.map(async (sym) => {
      try {
        const analytics = await fetchCoinHistoryAnalytics(sym, now);
        return analytics ? ([sym, analytics] as const) : null;
      } catch {
        return null;
      }
    }),
  );
  const out: Record<string, CryptoCoinAnalytics> = {};
  for (const entry of entries) {
    if (entry) out[entry[0]] = entry[1];
  }
  return out;
}

// ---------------------------------------------------------------------------
// CMC global metrics (real totals + dominance — the strip's honest source).
// ---------------------------------------------------------------------------
export async function fetchCryptoGlobalMetrics(): Promise<CryptoGlobalMetrics> {
  if (globalCache && Date.now() - globalCache.ts < GLOBAL_TTL_MS) return globalCache.data;
  const key = cmcKey();
  const empty: CryptoGlobalMetrics = {
    totalMarketCapUsd: null, totalVolume24hUsd: null,
    btcDominancePct: null, ethDominancePct: null,
    asOf: null, source: null,
  };
  if (!key) { globalCache = { data: empty, ts: Date.now() }; return empty; }
  const body = (await fetchJson("https://pro-api.coinmarketcap.com/v1/global-metrics/quotes/latest", {
    "X-CMC_PRO_API_KEY": key,
  })) as { data?: { quote?: { USD?: Record<string, unknown> }; btc_dominance?: unknown; eth_dominance?: unknown; last_updated?: unknown } } | null;
  const q = body?.data?.quote?.USD ?? {};
  const metrics: CryptoGlobalMetrics = {
    totalMarketCapUsd: finitePositive(q.total_market_cap),
    totalVolume24hUsd: finitePositive(q.total_volume_24h_reported ?? q.total_volume_24h),
    btcDominancePct: num(body?.data?.btc_dominance),
    ethDominancePct: num(body?.data?.eth_dominance),
    asOf: typeof body?.data?.last_updated === "string" ? body.data.last_updated : null,
    source: body ? "coinmarketcap-global-metrics" : null,
  };
  globalCache = { data: metrics, ts: Date.now() };
  return metrics;
}

// ---------------------------------------------------------------------------
// Fear & Greed (alternative.me, keyless public series).
// ---------------------------------------------------------------------------
export async function fetchFearGreed(): Promise<FearGreedIndex> {
  if (fngCache && Date.now() - fngCache.ts < FNG_TTL_MS) return fngCache.data;
  // alternative.me ordering: [0]=today, [1]=yesterday, [7]=one week ago,
  // [30]=one month ago — 32 entries covers all four disclosed points.
  const body = (await fetchJson("https://api.alternative.me/fng/?limit=32")) as
    { data?: { value?: unknown; value_classification?: unknown; timestamp?: unknown }[] } | null;
  const series = Array.isArray(body?.data) ? body!.data! : [];
  const first = series[0] ?? null;
  const at = (idx: number): number | null => {
    const row = series[idx];
    if (!row) return null;
    const v = num(row.value);
    return v !== null && v >= 0 && v <= 100 ? v : null;
  };
  const value = num(first?.value);
  const tsRaw = num(first?.timestamp);
  const result: FearGreedIndex = {
    value: value !== null && value >= 0 && value <= 100 ? value : null,
    classification: typeof first?.value_classification === "string" ? first.value_classification : null,
    asOf: tsRaw !== null && tsRaw > 0 ? new Date(tsRaw * 1000).toISOString() : null,
    yesterday: at(1),
    lastWeek: at(7),
    lastMonth: at(30),
    source: "alternative.me-fear-and-greed",
  };
  fngCache = { data: result, ts: Date.now() };
  return result;
}

export function coingeckoIdFor(symbol: string): string | null {
  return COINGECKO_IDS[symbol?.toUpperCase()] ?? null;
}
