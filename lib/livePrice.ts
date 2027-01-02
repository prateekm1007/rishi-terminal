// lib/livePrice.ts
// Universal live pricing
// Stocks/Commodities: NSE India API
// Crypto: stored CoinMarketCap observations (licence-safe lane, PR-1)
// Forex: ExchangeRate-API
// Bonds: stored FRED yields (macro/liveMacroServer) or null — never static

// Phase 5 T45/T46: provider health accounting + request coalescing.
// Phase 6 T60/T62: result-snapshot reuse + DB persistent cache (storage-
// entitled sources only) + honest observation timestamps.
import { withProviderHealth, coalesce, getCachedResult, putCachedResult, ProviderCooldownError } from './registry/providerHealth';
import { PROVIDER_IDS, isProviderApproved } from './registry/providerRegistry';
import { persistentCacheGet, persistentCacheSet } from './cache/persistentCache';
import { isPersistableSource } from './cache/storageRights';
import { recordUpstreamAttempt } from './health/measurement';
import { CRYPTO_SYMBOL_SET } from './registry/cryptoSymbols'; // PR-1 served crypto set
import { getAdminSupabase } from './services/supabaseAdmin'; // PR-1 stored CMC reads
import { fetchStoredFredYield } from './macro/liveMacroServer'; // PR-2 stored FRED fallback
import { fetchCmcCryptoQuotes } from './ingest/licenceSafeSources'; // bounded CMC read-through
import yahooAliasesJson from "./registry/yahooAliases.json";

// Corrective gate: the storage-rights allow-list moved to
// lib/cache/storageRights.ts so the persistent-cache READ path can
// re-validate entitlement against the same single source of truth.
// Re-exported here for existing consumers (observations.ts, tests).

// =============================================================================
// NSE INDIA API — Stocks + MCX Commodities
// =============================================================================

const NSE_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
  'Accept': 'application/json',
  'Accept-Language': 'en-US,en;q=0.9',
  'Referer': 'https://www.nseindia.com/',
};

// NSE equity quote
// =============================================================================
// YAHOO FINANCE v8 — Indian stock price (NSE suffix)
// =============================================================================
const YAHOO_STOCK_CACHE: Record<string, { price: number; change: number | null; changePercent24h: number | null; changeAbs: number | null; observedAt: string | null; ts: number }> = {};

/**
 * Pure: price + 24h % change from a Yahoo chart `meta` object.
 *
 * 2026-09-30 drift: chart meta no longer carries `previousClose`. It now has
 * `chartPreviousClose` (close before the chart window) plus a precomputed
 * `regularMarketChangePercent`. The old `Number(meta.previousClose) || price`
 * fell back to prev = price, silently zeroing every Indian-stock change —
 * homepage tickers were stuck at 0.00% while prices still served.
 * Trust order: regularMarketChangePercent (Yahoo's own, vs true prev close)
 * → previousClose (legacy shape) → chartPreviousClose.
 *
 * Commit O (Coder Directions #9, Rule 16): ONE parser for EVERY Yahoo chart
 * payload — the older fetchYahooQuote duplicate (previousClose || price)
 * is gone. A change that cannot be established from the payload is `null`,
 * never 0: a missing upstream field is not a market observation, and a
 * fabricated 0% would (a) render as a real flat day and (b) ride into the
 * AI price evidence item as a verifiable "live" fact.
 * Returns null when no usable price exists.
 */
export function yahooChangeFromMeta(
  meta: Record<string, unknown> | null | undefined
): { price: number; change: number | null; changePercent24h: number | null; changeAbs: number | null } | null {
  const price = Number(meta?.regularMarketPrice);
  if (!Number.isFinite(price) || price <= 0) return null;
  const nativeAbsRaw = Number(meta?.regularMarketChange);
  const nativeAbs = Number.isFinite(nativeAbsRaw) ? nativeAbsRaw : null;
  // A GENUINE disclosed previous close only — 0/NaN/absent never qualify.
  const legacy = Number(meta?.previousClose);
  const chart = Number(meta?.chartPreviousClose);
  const prev = Number.isFinite(legacy) && legacy > 0 ? legacy : Number.isFinite(chart) && chart > 0 ? chart : null;
  // Prefer the payload's native rupee/absolute move. When Yahoo omits
  // regularMarketChange, price − previousClose is the same native figure
  // (GRASIM 3123.4 − 3103.0 = 20.40), never a reconstruction from rounded %.
  const changeAbs = nativeAbs ?? (prev !== null ? price - prev : null);
  const direct = Number(meta?.regularMarketChangePercent);
  if (Number.isFinite(direct)) return { price, change: direct, changePercent24h: direct, changeAbs };
  if (prev === null) return { price, change: null, changePercent24h: null, changeAbs };
  const pct = ((price - prev) / prev) * 100;
  return { price, change: pct, changePercent24h: pct, changeAbs };
}

/** NSE equity quote-equity payload: pChange is percent, change is native ₹. */
export function nseChangeFromPriceInfo(priceInfo: Record<string, unknown> | null | undefined): {
  changePercent24h: number | null;
  changeAbs: number | null;
} {
  const pctRaw = priceInfo?.pChange;
  const absRaw = priceInfo?.change;
  const pct = pctRaw == null || pctRaw === "" ? NaN : Number(pctRaw);
  const abs = absRaw == null || absRaw === "" ? NaN : Number(absRaw);
  return {
    changePercent24h: Number.isFinite(pct) ? pct : null,
    changeAbs: Number.isFinite(abs) ? abs : null,
  };
}

async function getYahooNSEPrice(symbol: string): Promise<{ price: number; change: number | null; changePercent24h: number | null; changeAbs: number | null; observedAt: string | null } | null> {
  const now = Date.now();
  const cached = YAHOO_STOCK_CACHE[symbol];
  if (cached && now - cached.ts < 60000) {
    // Replay preserves the ORIGINAL observation time (corrective gate 3).
    return { price: cached.price, change: cached.change, changePercent24h: cached.changePercent24h ?? null, changeAbs: cached.changeAbs ?? null, observedAt: cached.observedAt };
  }

  try {
    const yahooSym = `${symbol}.NS`;
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSym)}?interval=1d&range=2d`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: (() => { const ac = new AbortController(); setTimeout(() => ac.abort(), 6000); return ac.signal; })(),
    });
    if (!res.ok) return null;
    const json = await res.json();
    const meta = json?.chart?.result?.[0]?.meta;
    const result = yahooChangeFromMeta(meta);
    if (!result) return null;
    // Corrective gate 3: carry Yahoo's own observation time when disclosed
    // (same field the bulk path already uses); null when not — never now.
    const rt = Number(meta?.regularMarketTime);
    const observedAt = Number.isFinite(rt) && rt > 0 ? new Date(rt * 1000).toISOString() : null;
    YAHOO_STOCK_CACHE[symbol] = { ...result, changeAbs: result.changeAbs ?? null, observedAt, ts: now };
    return { ...result, observedAt };
  } catch {
    return null;
  }
}

// =============================================================================
// YAHOO FINANCE v7 — alternate endpoint (different rate limit pool)
// =============================================================================
async function getYahooNSEPriceV7(symbol: string): Promise<{ price: number; change: number | null; changePercent24h: number | null; changeAbs: number | null; observedAt: string | null } | null> {
  try {
    const yahooSym = `${symbol}.NS`;
    const url = `https://query2.finance.yahoo.com/v7/finance/quote?symbols=${encodeURIComponent(yahooSym)}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0', 'Accept': 'application/json' },
      signal: (() => { const ac = new AbortController(); setTimeout(() => ac.abort(), 6000); return ac.signal; })(),
    });
    if (!res.ok) return null;
    const json = await res.json();
    const q = json?.quoteResponse?.result?.[0];
    if (!q?.regularMarketPrice) return null;
    const price = Number(q.regularMarketPrice);
    // Commit O (Rule 16): a missing disclosed change is null, never 0.
    const changeNum = Number(q.regularMarketChangePercent);
    const change = Number.isFinite(changeNum) ? changeNum : null;
    const absNum = Number(q.regularMarketChange);
    const changeAbs = Number.isFinite(absNum) ? absNum : null;
    // Corrective gate 3: v7 quotes disclose regularMarketTime — carry it.
    const rt = Number(q.regularMarketTime);
    const observedAt = Number.isFinite(rt) && rt > 0 ? new Date(rt * 1000).toISOString() : null;
    // C36: regularMarketChangePercent IS a percent.
    return { price, change, changePercent24h: change, changeAbs, observedAt };
  } catch {
    return null;
  }
}

// =============================================================================
// ALPHAVANTAGE — BSE quote lane (founder-issued key, audit 2026-12-27 C1/H9)
//
// A DATED, licensed-key source of India equity prices that carries its own
// observation date ("07. latest trading day") — the property the stale-Yahoo
// layer lacked. Registered APPROVED for equity-quotes-in with the upstream
// free budget (25 req/day) enforced HERE, not by hope:
//   - one module-level UTC-day counter (in-memory, per server instance);
//   - the lane sits at the TAIL of the stock chain, so it only fires when
//     NSE/BSE/Yahoo all missed;
//   - results ride the same persistent quote cache as every other lane.
// A symbol the free tier cannot serve returns null — never a guess.
// =============================================================================
const AV_BSE_DAILY_BUDGET = 25;
let avBudgetDay = "";
let avBudgetUsed = 0;

function avBudgetAvailable(now: Date): boolean {
  const day = now.toISOString().slice(0, 10);
  if (day !== avBudgetDay) {
    avBudgetDay = day;
    avBudgetUsed = 0;
  }
  return avBudgetUsed < AV_BSE_DAILY_BUDGET;
}

async function getAlphaVantageBSEPrice(symbol: string): Promise<{ price: number; change: number | null; changePercent24h: number | null; observedAt: string | null } | null> {
  const apiKey = (process.env.ALPHA_VANTAGE_API_KEY ?? process.env.ALPHAVANTAGE_API_KEY ?? "").trim();
  if (!apiKey) return null;
  const now = new Date();
  if (!avBudgetAvailable(now)) return null;
  avBudgetUsed += 1;
  try {
    const url = `https://www.alphavantage.co/query?function=GLOBAL_QUOTE&symbol=${encodeURIComponent(`${symbol}.BSE`)}&apikey=${apiKey}`;
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: (() => { const ac = new AbortController(); setTimeout(() => ac.abort(), 8000); return ac.signal; })(),
    });
    if (!res.ok) return null;
    const json = await res.json();
    // AV error payloads arrive as { Information | Error Message } with no
    // Global Quote — treat as a miss, never a 0.
    const quote = json?.['Global Quote'];
    if (!quote || typeof quote !== 'object') return null;
    const price = Number(quote['05. price']);
    if (!Number.isFinite(price) || price <= 0) return null;
    const pctRaw = Number(String(quote['10. change percent'] ?? '').replace('%', ''));
    const absRaw = Number(quote['09. change']);
    const pct = Number.isFinite(pctRaw) ? pctRaw : null;
    const change = Number.isFinite(absRaw) ? absRaw : pct;
    const day = typeof quote['07. latest trading day'] === 'string' ? quote['07. latest trading day'] : null;
    // The provider discloses an observation DATE only — carry exactly that
    // (date-only ISO, midnight UTC). No intraday time is invented: a
    // fabricated "session close" stamp would dress provider provenance up
    // end-to-end (the same defect class the fundamentals path removed).
    const observedAt = day && !Number.isNaN(Date.parse(day))
      ? new Date(Date.parse(day)).toISOString()
      : null;
    return { price, change, changePercent24h: pct, observedAt };
  } catch {
    return null;
  }
}

// =============================================================================
// SCREENER.IN — REMOVED from the price routing layer (Phase 5.1).
//
// The registry marks Screener RESEARCH_ONLY (display/redistribution rights
// unresolved, founder-flagged FD-1). Production price routing may therefore
// never reach it — not even as a last-resort fallback. The explicitly frozen
// legacy fundamentals path (lib/liveFundamentals.ts → lib/scrapers/screener.ts)
// is a separate surface and is unchanged.
//
// Enforcement is structural, not conventional: attempt() refuses to call any
// provider whose registry status is not APPROVED (T55), so a RESEARCH_ONLY
// provider cannot be introduced into a fallback chain again without failing
// the gating test.
// =============================================================================

// BSE INDIA API — additional free source for Indian stocks
// =============================================================================
const BSE_SCRIP_MAP: Record<string, string> = {
  RELIANCE: '500325', TCS: '532540', INFY: '500209', WIPRO: '507685',
  HDFCBANK: '500180', ICICIBANK: '532174', SBIN: '500112', ITC: '500875',
  HINDUNILVR: '500696', BHARTIARTL: '532454', KOTAKBANK: '500247',
  LT: '500510', AXISBANK: '532215', BAJFINANCE: '500034', ASIANPAINT: '500820',
  MARUTI: '532500', HCLTECH: '532281', SUNPHARMA: '524715', TATAMOTORS: '500570',
  TITAN: '500114', ADANIENT: '512599', ULTRACEMCO: '532538', NTPC: '532555',
  POWERGRID: '532898', ONGC: '500312', JSWSTEEL: '500228', TATASTEEL: '500470',
  TECHM: '532755', NESTLE: '500790', DRREDDY: '500124', CIPLA: '500087',
  DIVISLAB: '532488', HINDALCO: '500440', COALINDIA: '533278', BPCL: '500547',
  EICHERMOT: '505200', BAJAJFINSV: '532978', GRASIM: '500300', APOLLOHOSP: '508869',
};

async function getBSEPrice(symbol: string): Promise<{ price: number; change: number | null; changePercent24h: number | null; changeAbs: number | null } | null> {
  const scripCode = BSE_SCRIP_MAP[symbol];
  if (!scripCode) return null;
  try {
    const url = `https://api.bseindia.com/BseIndiaAPI/api/getScripHeaderData/w?Debtflag=&scripcode=${scripCode}&seriesid=`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0',
        'Referer': 'https://www.bseindia.com/',
        'Accept': 'application/json',
      },
      signal: (() => { const ac = new AbortController(); setTimeout(() => ac.abort(), 6000); return ac.signal; })(),
    });
    if (!res.ok) return null;
    const json = await res.json();
    const price = parseFloat(json?.CurrRate ?? json?.Ltp ?? '0');
    // Commit O (Rule 16): a missing disclosed change is null — a fabricated
    // 0% would present an unknown session as a flat one.
    // C36: PcntChange is the PERCENT (preferred); Change is an absolute —
    // the percent channel only ever carries PcntChange, never the absolute.
    const pctRaw = parseFloat(json?.PcntChange);
    const absRaw = parseFloat(json?.Change);
    const pct = Number.isFinite(pctRaw) ? pctRaw : null;
    const abs = Number.isFinite(absRaw) ? absRaw : null;
    if (price <= 0) return null;
    return { price, change: pct, changePercent24h: pct, changeAbs: abs };
  } catch {
    return null;
  }
}
async function getNSEStockPrice(symbol: string): Promise<{ price: number; change: number | null; changePercent24h: number | null; changeAbs: number | null } | null> {
  try {
    const url = `https://www.nseindia.com/api/quote-equity?symbol=${encodeURIComponent(symbol)}`;
    const res = await fetch(url, {
      headers: NSE_HEADERS,
      signal: (() => { const ac = new AbortController(); setTimeout(() => ac.abort(), 8000); return ac.signal; })(),
    });
    if (!res.ok) return null;

    const data = await res.json();
    const price = data?.priceInfo?.lastPrice;

    if (price == null) return null;

    // C36: NSE pChange IS a percent. Native rupee `change` rides changeAbs
    // and is never back-calculated from the rounded percent when present.
    const parsed = nseChangeFromPriceInfo(data?.priceInfo ?? null);
    return {
      price: Number(price),
      change: parsed.changePercent24h,
      changePercent24h: parsed.changePercent24h,
      changeAbs: parsed.changeAbs,
    };
  } catch (err) {
    console.error(`[NSE] ${symbol} error:`, (err as Error).message);
    return null;
  }
}

// NSE commodity/derivatives quote
async function getNSEDerivativePrice(symbol: string): Promise<{ price: number; change: number | null; changePercent24h: number | null; changeAbs: number | null } | null> {
  try {
    const url = `https://www.nseindia.com/api/quote-derivative?symbol=${encodeURIComponent(symbol)}`;
    const res = await fetch(url, {
      headers: NSE_HEADERS,
      signal: (() => { const ac = new AbortController(); setTimeout(() => ac.abort(), 8000); return ac.signal; })(),
    });
    if (!res.ok) return null;

    const data = await res.json();
    const price = data?.underlyingValue ?? data?.priceInfo?.lastPrice;

    if (price == null) return null;

    // Commit O (Rule 16): a missing pChange is unavailability, not a flat day.
    const parsed = nseChangeFromPriceInfo(data?.priceInfo ?? null);
    // C36: NSE pChange is a PERCENT — restated on the percent channel.
    return {
      price: Number(price),
      change: parsed.changePercent24h,
      changePercent24h: parsed.changePercent24h,
      changeAbs: parsed.changeAbs,
    };
  } catch (err) {
    console.error(`[NSE-D] ${symbol} error:`, (err as Error).message);
    return null;
  }
}


// =============================================================================
// YAHOO FINANCE -- Indices + Commodity Futures (works from cloud without auth)
// =============================================================================

// R5: moved from app/api/history/route.ts so the input gate
// (lib/registry/validateInput.ts) can share the same alias set.
export const YAHOO_SPECIAL: Record<string, string> = {
  BGV01: 'BSLIMITED.NS',
  // Indexes
  NIFTY50:    "^NSEI",
  SENSEX:     "^BSESN",
  BANK_NIFTY: "^NSEBANK",
  NIFTYBANK:  "^NSEBANK",
  NIFTYIT:    "^CNXIT",
  NIFTYFMCG:  "^CNXFMCG",
  NIFTYMETAL: "^CNXMETAL",
  NIFTYAUTO:  "^CNXAUTO",
  SPX:        "^GSPC",
  DJI:        "^DJI",
  IXIC:       "^IXIC",
  FTSE:       "^FTSE",
  DAX:        "^GDAXI",
  N225:       "^N225",
  HSI:        "^HSI",
  VIX:        "^VIX",
  INDIAVIX:   "^INDIAVIX",

  // Precious Metals
  GOLD:       "GC=F",
  SILVER:     "SI=F",
  PLATINUM:   "PL=F",
  PALLADIUM:  "PA=F",
  COPPER:     "HG=F",

  // Energy
  WTI:        "CL=F",
  BRENT:      "BZ=F",
  NATGAS:     "NG=F",
  NATURALGAS: "NG=F",

  // Agriculture
  WHEAT:      "ZW=F",
  CORN:       "ZC=F",
  SOYBEANS:   "ZS=F",
  COFFEE:     "KC=F",
  SUGAR:      "SB=F",
  COTTON:     "CT=F",
  COCOA:      "CC=F",
  LUMBER:     "LBS=F",
  CATTLE:     "LE=F",

  // Industrial Metals
  ALUMINUM:   "ALI=F",

  // US Treasuries (ETF proxies for yield charts)
  US2Y:       "SHY",
  US5Y:       "IEF",
  US10Y:      "IEF",
  US30Y:      "TLT",
  US3MTB:     "BIL",

  // India bonds - ETF proxy (closest available)
  IN6YS:          "0P0001JM69.BO",
  IN10YS:         "0P0001JM69.BO",
  IN15YS:         "0P0001JM69.BO",
  IN2YS:          "0P0001JM69.BO",
  IN91DTB:        "0P0001JM69.BO",
  IN182DTB:       "0P0001JM69.BO",
  MAHARASHTRA_SDL: "0P0001JM69.BO",
  KARNATAKA_SDL:   "0P0001JM69.BO",
  TAMIL_NADU_SDL:  "0P0001JM69.BO",
  RELIANCE_CORP:   "RELIANCE.NS",
  HDFC_CORP:       "HDFCBANK.NS",
  INFOSYS_CORP:    "INFY.NS",
};

export const YAHOO_INDEX_SYMBOLS: Record<string, string> = {
  NIFTY50:    '^NSEI',
  SENSEX:     '^BSESN',
  BANK_NIFTY: '^NSEBANK',
  // PR-3: Nifty IT display id (data/indexes) gets its wire symbol —
  // previously it normalized but resolved to no Yahoo quote at all.
  NIFTYIT:     '^CNXIT',
  SPX:        '^GSPC',
  DJI:        '^DJI',
  IXIC:       '^IXIC',
  DAX:        '^GDAXI',
  FTSE:       '^FTSE',
  HSI:        '^HSI',
  N225:       '^N225',
  VIX:        '^VIX',
};

export const YAHOO_COMMODITY_SYMBOLS: Record<string, string> = {
  GOLD:       'GC=F',
  SILVER:     'SI=F',
  CRUDEOIL:   'CL=F',
  WTI:        'CL=F',
  BRENT:      'BZ=F',
  BRENTCRUDE: 'BZ=F',
  PLATINUM:   'PL=F',
  PALLADIUM:  'PA=F',
  COPPER:     'HG=F',
  NATURALGAS: 'NG=F',
  // #619 P1-9 / professional-data diagnosis 2026-12-29: these page ids
  // were missing from the QUOTE map (the chart map carried them), so no
  // transport ever fired and the rows rendered "— UNAVAILABLE". Worse,
  // isEquitySymbol (quotePath) classified the unmapped ids as NSE equities
  // and the research fill lane passed them to US-market endpoints — CORN
  // came back $16.72 (the Teucrium CORN ETF) instead of the 441.25c/bu
  // future (C34 instrument identity). All symbols below verified live
  // (HTTP 200, ~65 ms): NG=F, ALI=F, ZW=F, ZC=F, ZS=F, CT=F.
  NATGAS:     'NG=F',
  ALUMINUM:   'ALI=F',
  ALUMINIUM:  'ALI=F',
  WHEAT:      'ZW=F',
  CORN:       'ZC=F',
  SOYBEAN:    'ZS=F',
  SOYBEANS:   'ZS=F',
  COTTON:     'CT=F',
  COFFEE:     'KC=F',
  SUGAR:      'SB=F',
  COCOA:      'CC=F',
  // ZINC: the COMEX contract exists — ZNC=F 'Zinc Futures' (verified live
  // 2026-12-29: 4050.0 USD/ton, metadata shortName 'Zinc Futures,Sep-2026').
  // An earlier probe missed it (only 'ALUMINUM=F'-style guesses were tried);
  // caught by the parallel lane's #634 and re-verified against the
  // provider's own metadata before wiring.
  ZINC:       'ZNC=F',
};

/**
 * #619 P1-9 (parallel-lane catch #634, re-verified 2026-12-29): the CBOT
 * grains and ICE cotton quote in US CENTS on Yahoo — the chart meta's own
 * `currency: "USX"` field says so (ZC=F 'Corn Futures' 441.25 = 441.25
 * cents/bu = $4.41/bu; the /commodities units in data/markets.ts are
 * $/bu and ¢/lb-dollar). The conversion is a disclosed UNIT change on a
 * real observation: price and absolute change divide by 100, the percent
 * change rides unchanged (it is unit-free).
 */
// Verified per contract against the chart meta's own `currency` field
// (2026-12-29): USX (cents) = ZC/ZW/ZS (CBOT grains, ¢/bu), CT (ICE
// cotton, ¢/lb), KC (ICE coffee, ¢/lb), SB (ICE sugar #11, ¢/lb). Cocoa
// CC=F quotes USD per metric ton — NOT in the set. NG/ALI/ZNC/COMEX
// metals and the energy complex quote USD.
const YAHOO_FUTURES_QUOTED_IN_CENTS = new Set(['ZC=F', 'ZW=F', 'ZS=F', 'CT=F', 'KC=F', 'SB=F']);

/** Pure: convert a raw future observation to dollars when the contract
 *  quotes in cents; identity otherwise. */
export function normalizeFutureUnits(
  yahooSymbol: string,
  obs: { price: number; change: number | null; changeAbs?: number | null },
): { price: number; change: number | null; changeAbs?: number | null } {
  if (!YAHOO_FUTURES_QUOTED_IN_CENTS.has(yahooSymbol)) return obs;
  // C36: the price and its ABSOLUTE move are the same quantity in dollars;
  // the `change` field is the PERCENT channel (PricePoint contract) and is
  // unit-free — it must NOT scale with the unit conversion (the first
  // version divided it by 100, printing +8.5% moves as +0.085% — caught
  // by the round-29 conversion review).
  return {
    price: obs.price / 100,
    change: obs.change,
    changeAbs: obs.changeAbs === null || obs.changeAbs === undefined ? obs.changeAbs : obs.changeAbs / 100,
  };
}

/**
 * #619 P1-9: MCX India tiles — no configured key carries MCX futures, so
 * these derive HONESTLY from the two live legs both Yahoo serves: the
 * international future (USD) and the USD/INR spot. The DERIVED status
 * is preserved (never presented as an observation); the page units are
 * the MCX quoting conventions — gold ₹/10g, silver ₹/kg, crude ₹/bbl.
 */
export interface McxDerivation {
  /** The Yahoo future symbol for the USD leg. */
  future: string;
  /** Grams of metal one quoted lot covers (gold 10 g, silver 1 kg);
   *  undefined for flat per-barrel conversions. */
  grams?: number;
  /** Troy-ounce conversion (only for the metal legs). */
  troyOunceGrams?: number;
  /** Commodities unified v4: the multiplier from the benchmark's USD quote
   *  (in ITS own unit) to the MCX quoting unit, for legs that are neither
   *  ounce-to-gram nor flat — copper $/lb → ₹/kg (2.2046226218 kg⁻¹·lb),
   *  aluminium/zinc $/ton → ₹/kg (0.001). Never combined with `grams`. */
  unitFactor?: number;
  /** Commodities unified v4: the customs duty, in percent, that the landed
   *  parity carries (the founder brief's USD → INR translator: benchmark ×
   *  USD/INR × (1 + duty)). Undefined = the duty is NOT modelled and the
   *  parity is served ex-duty; the universe contract discloses which. */
  dutyPct?: number;
}

export const MCX_DERIVED_SYMBOLS: Record<string, McxDerivation> = {
  GOLDMCX:      { future: 'GC=F', grams: 10, troyOunceGrams: 31.1034768, dutyPct: 15 },
  SILVERMCX:    { future: 'SI=F', grams: 1000, troyOunceGrams: 31.1034768, dutyPct: 15 },
  CRUDEOILMCX:  { future: 'CL=F' },
  // Commodities unified v4 (founder brief 2027-01-02): the MCX scope grows
  // to nine rows. Each new leg rides a Yahoo contract ALREADY verified on
  // the quote path (NG=F, HG=F, ALI=F, ZNC=F — see the map above); LEADMCX
  // and MENTHAOIL deliberately have NO entry because no benchmark future
  // answered on the configured transport (PB=F: "No data found" on
  // 2027-01-02; mentha oil is a uniquely Indian contract) — they fail
  // closed to UNAVAILABLE rather than deriving from a proxy.
  NATGASMCX:    { future: 'NG=F' },
  COPPERMCX:    { future: 'HG=F', unitFactor: 2.2046226218 },
  ALUMCX:       { future: 'ALI=F', unitFactor: 0.001 },
  ZINCMCX:      { future: 'ZNC=F', unitFactor: 0.001 },
};

/** Pounds per kilogram — the exact international avoirdupois definition
 *  (1 lb = 0.45359237 kg), used by the copper $/lb → ₹/kg leg. */
export const LBS_PER_KG = 2.2046226218487757;

/** MCX India registry rows with NO international leg on the wired transport
 *  (commodities unified v4). They are commodities — never equities — and
 *  carry no derivation: the price path answers null (UNAVAILABLE) before
 *  the equity fallback chain can mis-route them (the CORN-ETF defect class). */
export const MCX_NO_BENCHMARK_SYMBOLS: Readonly<Record<string, true>> = {
  LEADMCX: true,
  MENTHAOIL: true,
};

/**
 * Legacy v8 chart quote (indices, commodity futures, FX ETF proxies).
 * Commit O: parsing is delegated to the ONE unified chart-meta parser
 * (yahooChangeFromMeta) — the competing previousClose || price
 * interpretation is retired; an unestablishable change is null, never 0.
 */
async function fetchYahooQuote(
  yahooSymbol: string
): Promise<{ price: number; change: number | null; changePercent24h: number | null; changeAbs: number | null; observedAt: string | null } | null> {
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol)}`;
    const ac1 = new AbortController();
    const t1 = setTimeout(() => ac1.abort(), 6000);
    let res: Response;
    try {
      res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: ac1.signal,
      });
    } finally {
      clearTimeout(t1);
    }
    if (!res.ok) return null;
    const json = await res.json();
    const meta = json?.chart?.result?.[0]?.meta;
    const parsed = yahooChangeFromMeta(meta);
    if (!parsed) return null;
    // Corrective gate 3: the same meta field the stock path already trusts;
    // null when Yahoo discloses no observation time — never the fetch time.
    const rt = Number(meta?.regularMarketTime);
    const observedAt = Number.isFinite(rt) && rt > 0 ? new Date(rt * 1000).toISOString() : null;
    return { price: parsed.price, change: parsed.change, changePercent24h: parsed.changePercent24h, changeAbs: parsed.changeAbs, observedAt };
  } catch {
    return null;
  }
}
// =============================================================================
// COMMODITY MAPPING — MCX symbol to NSE/Global
// =============================================================================

// MCX commodities trade on NSE derivatives segment
// Exported for lib/quotePath (U2): the single classification source for
// which symbols belong to the shared NSE-equity cache path reads livePrice's
// OWN routing sets — one source of truth, no duplicated exclusion lists.
export const COMMODITY_NSE_SYMBOLS: Record<string, string> = {
  GOLD: 'GOLD',
  SILVER: 'SILVER',
  CRUDEOIL: 'CRUDEOIL',
  NATURALGAS: 'NATURALGAS',
  COPPER: 'COPPER',
  ALUMINIUM: 'ALUMINIUM',
  ZINC: 'ZINC',
  NICKEL: 'NICKEL',
  LEAD: 'LEAD',
};

// For commodities not on NSE, use static USD prices (updated periodically)
// Brent crude tracks WTI closely; MCX gold tracks international gold
export const COMMODITY_STATIC_USD: Record<string, number> = {
  BRENTCRUDE: 65.0,    // USD per barrel - update periodically
  PLATINUM: 980.0,     // USD per troy oz
  PALLADIUM: 980.0,    // USD per troy oz
  // fix(COTTON-STATIC): ICE Cotton No.2 quotes US CENTS per pound; this
  // table stores DOLLARS per its name (and every surface renders the
  // value against the seed unit $/lb). 68 cents → 0.68 $/lb. The old 68
  // rendered as "$68.00/lb" — ~77× the real price (live QA 2026-12-25,
  // AUDIT-13 STEP 2b; fail-first test: test/cottonStaticCents.test.ts).
  COTTON: 0.68,        // USD per pound (ICE quote is 68 cents/lb)
  RUBBER: 180.0,       // USD per 100kg
  MENTHAOIL: 950.0,    // INR per kg (MCX)
  CARDAMOM: 1800.0,    // INR per kg (MCX)
};

// =============================================================================
// CRYPTO — stored CoinMarketCap observations (licence-safe lane, PR-1)
// =============================================================================

/** P0 (live audit 2026-12-28): how long a STORED CMC observation may back
 *  a served quote. Past this window the store-first lane hands the read
 *  through to the bounded live fetch — crypto trades 24/7, so a stored
 *  row cannot claim to be the current price for a day. Mirrors
 *  QUOTE_FRESH_WINDOW_S (the equity snapshot window) in spirit; kept
 *  local so the crypto lane owns its own bound. */
const CMC_STORED_FRESH_MS = 30 * 60 * 1000;

/**
 * PR-1: crypto reads the licence-safe CMC lane's STORED observations
 * (licence_safe_observations, feed cmc-crypto — key-gated ingest,
 * attribution "CoinMarketCap"), never the unlicensed CoinGecko public
 * API. Deliberately NOT routed through attempt(): that primitive
 * refuses non-APPROVED providers (CMC stays RESEARCH_ONLY for UPSTREAM
 * calls until the founder key lands in the secret store), and replaying
 * our own licence-cleared rows is not an upstream call. Status CACHED
 * with the row's ORIGINAL observedAt — never the serve time. Missing
 * or garbage rows are no observation (null), never a coerced 0.
 */
async function getStoredCmcPrice(symbol: string): Promise<PricePoint | null> {
  try {
    const db = getAdminSupabase();
    const { data, error } = await db
      .from("licence_safe_observations")
      .select("feed_id,symbol,period,value,unit,currency,observed_at,fetched_at,attributes")
      .eq("feed_id", "cmc-crypto")
      .eq("symbol", symbol)
      .order("fetched_at", { ascending: false })
      .limit(1);
    if (error || !data || data.length === 0) return null;
    const row = data[0] as {
      value: number | string | null;
      period: string;
      observed_at: string | null;
      fetched_at: string | null;
      attributes: Record<string, unknown> | null;
    };
    const price =
      typeof row.value === "number" && Number.isFinite(row.value) && row.value > 0 ? row.value : null;
    if (price === null) return null;
    // P0 (live audit 2026-12-28): a STORED observation older than the
    // crypto fresh window is not the current price — the store-first rule
    // used to serve a 28-hour-old CMC row ("BTC $49,279 … Sun 27 Dec") as
    // the live quote whenever the licence-safe ingest had not run. Past
    // the window this returns null so the caller's bounded read-through
    // (per-symbol TTL + hourly cap) re-observes from the same licensed
    // feed; the honest fallback chain is unchanged.
    const fetchedMs = row.fetched_at ? Date.parse(row.fetched_at) : NaN;
    if (!Number.isFinite(fetchedMs) || Date.now() - fetchedMs > CMC_STORED_FRESH_MS) {
      return null;
    }
    const attrs = row.attributes ?? {};
    const pctRaw = attrs.percentChange24h;
    const pct = typeof pctRaw === "number" && Number.isFinite(pctRaw) ? pctRaw : null;
    const volRaw = attrs.volume24h;
    const volume24h =
      typeof volRaw === "number" && Number.isFinite(volRaw) && volRaw >= 0 ? volRaw : null;
    return {
      price,
      // C36: CMC discloses a PERCENT change only. The absolute-change channel
      // stays null — copying the percent into it printed "BTC +$0.78" on a
      // $49,279 asset (a 500× understatement, live QA 2026-12-27).
      change: null,
      changePercent24h: pct,
      volume24h,
      source: "coinmarketcap",
      status: "CACHED",
      observedAt: row.observed_at ?? row.period ?? null,
    };
  } catch {
    return null;
  }
}

/**
 * Crypto read-through (bounded, licensed).
 *
 * PR-1 served crypto ONLY from the licence-safe store. When the ingest has not
 * run for a symbol yet (live QA 2026-12-27: 13 of 15 served symbols were
 * UNAVAILABLE while CMC_API_KEY sat configured on the same server), the honest
 * answer was "nothing" even though the licensed feed could answer. This lane
 * asks CMC directly — the same licensed feed, attribution "CoinMarketCap" —
 * and re-labels the answer CACHED with CMC's own `last_updated`.
 *
 * Bounds, because a per-request upstream call is a budget hazard:
 *   - per symbol TTL (CRYPTO_READ_THROUGH_TTL_MS) — one call per symbol per window;
 *   - hourly cap (CRYPTO_READ_THROUGH_MAX_PER_HOUR) — past it, Unavailable;
 *   - single-flight via coalesce();
 *   - no key / non-LIVE / malformed → null, never a substituted number.
 */
const CRYPTO_READ_THROUGH_TTL_MS = 15 * 60_000;
export const CRYPTO_READ_THROUGH_MAX_PER_HOUR = 30;
const cryptoReadThroughCache = new Map<string, { at: number; point: PricePoint | null }>();
let cryptoReadThroughWindow: { startedAt: number; count: number } = { startedAt: 0, count: 0 };

/** Test hook: clear the read-through TTL cache and the hourly window. */
export function resetCryptoReadThroughForTests(): void {
  cryptoReadThroughCache.clear();
  cryptoReadThroughWindow = { startedAt: 0, count: 0 };
}

function percentFromAttrs(attrs: Record<string, unknown> | undefined): number | null {
  const raw = attrs?.percentChange24h;
  return typeof raw === "number" && Number.isFinite(raw) ? raw : null;
}

async function fetchCmcReadThrough(symbol: string): Promise<PricePoint | null> {
  const apiKey = process.env.CMC_API_KEY?.trim();
  if (!apiKey) return null;
  const now = Date.now();
  if (now - cryptoReadThroughWindow.startedAt >= 3_600_000) {
    cryptoReadThroughWindow = { startedAt: now, count: 0 };
  }
  if (cryptoReadThroughWindow.count >= CRYPTO_READ_THROUGH_MAX_PER_HOUR) return null;
  cryptoReadThroughWindow.count += 1;

  const result = await fetchCmcCryptoQuotes(fetch, {
    apiKey,
    symbols: [symbol],
    timeoutMs: 4_000,
  });
  if (result.status !== "LIVE") return null;
  const row = result.rows.find((r) => r.symbol === symbol);
  const price = row?.value;
  if (!row || typeof price !== "number" || !Number.isFinite(price) || price <= 0) return null;
  return {
    price,
    // C36: percent-only upstream → absolute channel null.
    change: null,
    changePercent24h: percentFromAttrs(row.attributes),
    volume24h: null,
    source: "coinmarketcap",
    status: "CACHED",
    observedAt: row.observedAt ?? row.period ?? null,
  };
}

/** Store first (zero cost); on a miss, one bounded read-through. */
async function getCryptoPrice(symbol: string): Promise<PricePoint | null> {
  const stored = await getStoredCmcPrice(symbol);
  if (stored) return stored;

  const cached = cryptoReadThroughCache.get(symbol);
  if (cached && Date.now() - cached.at < CRYPTO_READ_THROUGH_TTL_MS) return cached.point;

  const point = await coalesce(`cmc-readthrough:${symbol}`, () => fetchCmcReadThrough(symbol));
  cryptoReadThroughCache.set(symbol, { at: Date.now(), point });
  return point;
}

// =============================================================================
// FOREX — ExchangeRate-API (free, no auth)
// =============================================================================

const forexCache: { rates: Record<string, number>; fetchedAt: number } | null = null;
let forexCacheData: { rates: Record<string, number>; observedAt: string | null; fetchedAt: number } | null = null;
let forexFetchPromise: Promise<void> | null = null;

async function fetchForexRates(): Promise<void> {
  const now = Date.now();
  if (forexCacheData && now - forexCacheData.fetchedAt < 300000) return; // 5 min cache
  if (forexFetchPromise) return forexFetchPromise;

  forexFetchPromise = (async () => {
    try {
      const res = await fetch('https://open.er-api.com/v6/latest/USD', {
        signal: (() => { const ac = new AbortController(); setTimeout(() => ac.abort(), 8000); return ac.signal; })(),
      });
      if (!res.ok) throw new Error(`ExchangeRate HTTP ${res.status}`);
      const data = await res.json();
      // Corrective gate 3: er-api discloses time_last_update_unix — carry it
      // as the observation time of this rate table; null when absent.
      const upd = Number(data?.time_last_update_unix);
      const observedAt = Number.isFinite(upd) && upd > 0 ? new Date(upd * 1000).toISOString() : null;
      forexCacheData = { rates: data.rates, observedAt, fetchedAt: now };
    } catch (err) {
      console.error('[Forex] fetch error:', err);
    } finally {
      forexFetchPromise = null;
    }
  })();

  return forexFetchPromise;
}

// Forex pairs stored as "BASE/QUOTE" e.g. "EUR/USD"
const YAHOO_FOREX_SYMBOLS: Record<string, string> = {
  'EUR/USD': 'EURUSD=X',
  'GBP/USD': 'GBPUSD=X',
  'JPY/USD': 'JPY=X',
  'AUD/USD': 'AUDUSD=X',
  'NZD/USD': 'NZDUSD=X',
  'CHF/USD': 'CHF=X',
  'USD/INR': 'INR=X',
  'EUR/INR': 'EURINR=X',
  'GBP/INR': 'GBPINR=X',
  'JPY/INR': 'JPYINR=X',
};

async function getForexRate(pair: string): Promise<{ price: number; change: number | null; changePercent24h: number | null; source?: string; observedAt?: string | null } | null> {
  // Try Yahoo Finance first (has 24h change data). Attribution matters
  // (Phase 6): the data source is yahoo here — without the explicit label
  // attempt() would stamp the chain id (exchangerate-api), mislabelling a
  // Yahoo observation AND accidentally qualifying it for persistence.
  if (YAHOO_FOREX_SYMBOLS[pair]) {
    const yahooData = await fetchYahooQuote(YAHOO_FOREX_SYMBOLS[pair]);
    if (yahooData) return { ...yahooData, source: "yahoo" };
  }

  // Fallback to ExchangeRate-API (no 24h change). The rate table's own
  // upstream update time (when disclosed) rides along as observedAt.
  // Round 9 §16: this table is a RATE OBSERVATION with no 24h comparison —
  // `change` is null ("no change disclosed"), never a fabricated 0% move.
  // A 0.00% on the wire would render as a real market observation (Rule 16).
  await fetchForexRates();
  if (!forexCacheData) return null;

  const [base, quote] = pair.split('/');
  if (!base || !quote) return null;

  const rates = forexCacheData.rates;

  // Convert: base/quote = (1/USD_base) * USD_quote
  // rates are all relative to USD
  if (base === 'USD') {
    const price = rates[quote];
    // C36: er-api discloses no change at all — both channels null.
    return price ? { price, change: null, changePercent24h: null, observedAt: forexCacheData.observedAt } : null;
  }

  if (quote === 'USD') {
    const baseRate = rates[base];
    return baseRate ? { price: 1 / baseRate, change: null, changePercent24h: null, observedAt: forexCacheData.observedAt } : null;
  }

  // Cross rate
  const baseRate = rates[base];
  const quoteRate = rates[quote];
  if (!baseRate || !quoteRate) return null;

  return { price: quoteRate / baseRate, change: null, changePercent24h: null, observedAt: forexCacheData.observedAt };
}

// =============================================================================
// BOND YIELDS — Live via Yahoo Finance ETF implied yield + FRED fallback
// =============================================================================

// US Treasury ETF proxies → derive implied yield from price
const US_TREASURY_ETF: Record<string, { ticker: string; duration: number; coupon: number }> = {
  US2Y:   { ticker: 'SHY',  duration: 1.9,  coupon: 4.35 },
  US5Y:   { ticker: 'IEF',  duration: 4.5,  coupon: 4.10 },
  US10Y:  { ticker: 'IEF',  duration: 7.5,  coupon: 4.15 },
  US30Y:  { ticker: 'TLT',  duration: 16.5, coupon: 4.45 },
  US3MTB: { ticker: 'BIL',  duration: 0.25, coupon: 0    },
};

// FRED series IDs for US Treasury yields (free, no auth)
const FRED_SERIES: Record<string, string> = {
  US3MTB: 'DTB3',
  US2Y:   'DGS2',
  US5Y:   'DGS5',
  US10Y:  'DGS10',
  US30Y:  'DGS30',
};

// India G-Sec yield curve (RBI reference via Yahoo Finance bond fund proxy)
const INDIA_GSEC_ETF: Record<string, string> = {
  IN2YS:   '0P0001JM69.BO',
  IN6YS:   '0P0001JM69.BO',
  IN10YS:  '0P0001JM69.BO',
  IN15YS:  '0P0001JM69.BO',
  IN91DTB: '0P0001JM69.BO',
  IN182DTB:'0P0001JM69.BO',
};

// India 10Y is NOT in the static table. It is served from the stored FRED
// monthly series (INDIRLTLT01STM, see INDIA_10Y_SERIES below) — the same
// number the Economy Plus / Pulse 10Y G-Sec card renders — and reads
// UNAVAILABLE when the store has no observation. Serving a 7.20 table entry
// (or a "static base + invented ETF delta" derivation on top of it) would
// print a second, hardcoded India-10Y beside the live card.
const INDIA_10Y_SYMBOL = "IN10YS";
const INDIA_10Y_SERIES = "INDIRLTLT01STM";

// Static reference yields for the OTHER Indian tenors / SDLs / corporates
// (editorial reference levels, Jun 2026). These feed the ETF-proxy DERIVED
// path only and are never served as LIVE.
const BOND_YIELDS_STATIC: Record<string, number> = {
  IN1YS:   6.80,
  IN2YS:   6.90,
  IN3YS:   7.00,
  IN4YS:   7.05,
  IN5YS:   7.10,
  IN6YS:   7.15,
  IN7YS:   7.18,
  IN8YS:   7.19,
  IN9YS:   7.21,
  IN11YS:  7.22,
  IN12YS:  7.23,
  IN14YS:  7.24,
  IN15YS:  7.25,
  IN20YS:  7.30,
  IN25YS:  7.32,
  IN30YS:  7.35,
  IN91DTB: 6.80,
  IN182DTB:6.85,
  MAHARASHTRA_SDL: 7.52,
  KARNATAKA_SDL:   7.48,
  TAMIL_NADU_SDL:  7.45,
  RELIANCE_CORP:   8.35,
  HDFC_CORP:       8.05,
  INFOSYS_CORP:    7.60,
  // PR-2: US3MTB/US2Y/US5Y/US10Y/US30Y static entries REMOVED — the US
  // path is FRED-live → stored licence-safe observation → unavailable.
  // No hardcoded static yield is ever served for US tenors again.
};

// Bond yield cache — `observedAt` is the ORIGINAL upstream observation
// time (FRED's own DATE column) so cache replays preserve provenance
// instead of substituting the cache-fill time (corrective gate 3).
const bondYieldCache: Record<string, { yield: number; change: number | null; changePercent24h: number | null; observedAt: string | null; fetchedAt: number }> = {};
const BOND_CACHE_TTL = 300_000; // 5 minutes

/**
 * The base a DERIVED Indian tenor starts from. Returns null when the tenor has
 * no declared static base, so a caller can never invent one (the old
 * `BOND_YIELDS_STATIC[symbol] ?? 7.0` silently fabricated a 7.0% yield for any
 * tenor that had lost its table entry — including India 10Y).
 */
export function derivationBaseYield(symbol: string): number | null {
  return BOND_YIELDS_STATIC[symbol] ?? null;
}

/** Test hook: clear the 5-minute bond cache between cases. */
export function resetBondYieldCacheForTests(): void {
  for (const key of Object.keys(bondYieldCache)) delete bondYieldCache[key];
}

async function fetchFREDYield(fredSeries: string): Promise<number | null> {
  try {
    const url = `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${fredSeries}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const text = await res.text();
    const lines = text.trim().split('\n').filter(l => !l.startsWith('DATE'));
    const last = lines[lines.length - 1];
    const prev = lines[lines.length - 2];
    if (!last) return null;
    const val = parseFloat(last.split(',')[1]);
    return isNaN(val) ? null : val;
  } catch {
    return null;
  }
}

async function fetchUSBondYield(symbol: string): Promise<{ price: number; change: number | null; changePercent24h: number | null; source?: string; status?: "LIVE" | "CACHED" | "STATIC" | "DERIVED" | "UNAVAILABLE"; observedAt?: string | null } | null> {
  const now = Date.now();
  const cached = bondYieldCache[symbol];
  if (cached && now - cached.fetchedAt < BOND_CACHE_TTL) {
    // Corrective gate 3: replay carries the ORIGINAL FRED observation date,
    // never the cache-fill time.
    // C36: FRED's change is an absolute delta in yield POINTS (pp) —
    // changePercent24h stays null; a percent display must not alias it.
    return { price: cached.yield, change: cached.change, changePercent24h: null, source: "fred-csv", status: "CACHED", observedAt: cached.observedAt };
  }

  const fredSeries = FRED_SERIES[symbol];
  if (fredSeries) {
    try {
      const url = `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${fredSeries}`;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        const text = await res.text();
        const lines = text.trim().split('\n').filter(l => !l.startsWith('DATE') && l.split(',')[1] !== '.');
        const last = lines[lines.length - 1];
        const prev = lines[lines.length - 2];
        if (last) {
          const yieldVal = parseFloat(last.split(',')[1]);
          const prevVal  = prev ? parseFloat(prev.split(',')[1]) : yieldVal;
          if (!isNaN(yieldVal)) {
            const change = yieldVal - prevVal;
            // Corrective gate 3: FRED discloses the observation DATE in the
            // CSV's first column. Carry it EXACTLY as disclosed (date-only,
            // no time-of-day invented) — this is what makes persistence
            // possible without ever fabricating a timestamp.
            const fredDate = last.split(',')[0]?.trim();
            const observedAt = fredDate && /^\d{4}-\d{2}-\d{2}$/.test(fredDate) ? fredDate : null;
            bondYieldCache[symbol] = { yield: yieldVal, change, changePercent24h: null, observedAt, fetchedAt: now };
            console.log(`[FRED] ${symbol} -> ${yieldVal}%`);
            // FRED's daily series publishes the previous business day's
            // close; a row dated before today is a REPLAY of that close, not a
            // live print. Labelling a 2026-12-22 observation "LIVE" on
            // 2026-12-27 (live QA) is the stale-dressed-as-live failure.
            const todayUtc = new Date(now).toISOString().slice(0, 10);
            const isToday = observedAt === todayUtc;
            return {
              price: yieldVal,
              change,
              changePercent24h: null,
              source: "fred-csv",
              status: isToday ? "LIVE" : "CACHED",
              observedAt,
            };
          }
        }
      }
    } catch (err) {
      console.error(`[FRED] ${symbol} error:`, err);
    }
  }

  // PR-2 fallback: latest licence-safe STORED FRED observation
  // (Actions ingest → licence_safe_observations), served as CACHED with
  // its original observation date. Supersedes the retired static map
  // (US2Y 4.42 / US5Y 4.28 / US10Y 4.42 / US30Y 4.68): when FRED-live and
  // the store both miss, the caller renders Unavailable — never a
  // hardcoded yield wearing a STATIC label.
  if (fredSeries) {
    const stored = await fetchStoredFredYield(fredSeries);
    if (stored) {
      bondYieldCache[symbol] = { yield: stored.value, change: null, changePercent24h: null, observedAt: stored.observedAt, fetchedAt: now };
      return { price: stored.value, change: null, changePercent24h: null, source: "fred-csv", status: "CACHED", observedAt: stored.observedAt };
    }
  }
  return null;
}

async function fetchIndiaBondYield(symbol: string): Promise<{ price: number; change: number | null; changePercent24h: number | null; source?: string; status?: "LIVE" | "CACHED" | "STATIC" | "DERIVED" | "UNAVAILABLE"; observedAt?: string | null } | null> {
  const now = Date.now();
  const cached = bondYieldCache[symbol];
  if (cached && now - cached.fetchedAt < BOND_CACHE_TTL) {
    // Corrective gate 3: the cached value is DERIVED (static base + inverse
    // ETF delta) — it has no single upstream observation time, so null is
    // the honest replay (the old code substituted the cache-fill time).
    // C36: yahoo-etf-proxy change is an absolute price delta (pp) too.
    return { price: cached.yield, change: cached.change, changePercent24h: null, source: "yahoo-etf-proxy", status: "CACHED", observedAt: cached.observedAt };
  }

  // India 10Y: ONE value across the product. The Economy Plus / Pulse card
  // reads INDIRLTLT01STM from the store (monthly, labelled); the tile reads the
  // same stored observation here, replayed as CACHED with the series' own
  // period. No static table, no ETF-proxy derivation: with nothing stored the
  // answer is unavailable (null), never a hardcoded 7.20.
  if (symbol === INDIA_10Y_SYMBOL) {
    const storedYield = await fetchStoredFredYield(INDIA_10Y_SERIES);
    if (!storedYield) return null;
    bondYieldCache[symbol] = {
      yield: storedYield.value,
      change: null,
      changePercent24h: null,
      observedAt: storedYield.observedAt,
      fetchedAt: now,
    };
    return {
      price: storedYield.value,
      change: null,
      changePercent24h: null,
      source: "fred-csv",
      status: "CACHED",
      observedAt: storedYield.observedAt,
    };
  }

  // Try Yahoo Finance ETF proxy to detect directional change
  const etfTicker = INDIA_GSEC_ETF[symbol];
  if (etfTicker) {
    try {
      const etfData = await fetchYahooQuote(etfTicker);
      if (etfData) {
        // Commit O (Rule 16): the derivation needs the ETF's own change as
        // its input. When the upstream disclosed none there is NO directional
        // signal — skip the derivation honestly (the static fallback below
        // serves) instead of computing "change 0" from a missing field.
        if (etfData.change == null) return null;
        // ETF price up = yield down, ETF price down = yield up (inverse)
        // No base → no derivation: a fabricated 7.0 (or any substituted
        // constant) would be a hardcoded yield wearing a DERIVED label.
        const staticYield = derivationBaseYield(symbol);
        if (staticYield == null) return null;
        const yieldChange = -(etfData.change * 0.05); // rough inverse approximation
        const liveYield = Number((staticYield + yieldChange).toFixed(3));
        // Corrective gate 3: the ETF's own observation time is NOT the
        // observation time of this DERIVED yield — store null, never now.
        bondYieldCache[symbol] = { yield: liveYield, change: yieldChange, changePercent24h: null, observedAt: null, fetchedAt: now };
        console.log(`[India-Bond] ${symbol} -> ${liveYield}% (ETF proxy)`);
        // T47: static base + inverse ETF change = DERIVED, never LIVE.
        return { price: liveYield, change: yieldChange, changePercent24h: null, source: "yahoo-etf-proxy", status: "DERIVED", observedAt: null };
      }
    } catch (err) {
      console.error(`[India-Bond] ${symbol} error:`, err);
    }
  }

  // Fallback: static
  const staticYield = BOND_YIELDS_STATIC[symbol];
  if (staticYield) return { price: staticYield, change: null, changePercent24h: null, source: "static-yields-in", status: "STATIC" };
  return null;
}

async function fetchCorporateBondYield(symbol: string): Promise<{ price: number; change: number | null; changePercent24h: number | null; source?: string; status?: "LIVE" | "CACHED" | "STATIC" | "DERIVED" | "UNAVAILABLE" } | null> {
  const staticYield = BOND_YIELDS_STATIC[symbol];
  if (staticYield) return { price: staticYield, change: null, changePercent24h: null, source: "static-yields-corp", status: "STATIC" };
  return null;
}

export function isBondSymbol(symbol: string): boolean {
  return (
    symbol in BOND_YIELDS_STATIC ||
    symbol in FRED_SERIES ||
    symbol in INDIA_GSEC_ETF
  );
}

// =============================================================================
// EXPORT: YAHOO_SYMBOLS (kept for backward compatibility)
// =============================================================================

export const YAHOO_SYMBOLS: Record<string, string> = {};

// =============================================================================
// MAIN EXPORT FUNCTION
// =============================================================================

// LP3 (round 21): the PROVIDER-IDENTIFIER alias map — registry symbol ->
// the symbol Yahoo actually serves today. Concept note: this is NOT the
// registry rename map (lib/registry/tickerAliases.json — what users may
// type); the two legitimately differ where Yahoo lags or leads the
// registry. The 44 verified entries come from
// lib/registry/yahooAliases.json (generated from provider probes, see
// scripts/generateYahooAliases.ts); BGV01 is the pre-existing hand entry.
// Consumers: the per-symbol chain below (fetchLivePrice entry) and
// bulkRefreshQuotes (lib/quotePath) — the alias applies at the
// PROVIDER-QUERY layer only; quote_cache rows stay keyed by the REQUESTED
// registry symbol so the /api/health coverage RPC (p_universe = STOCKS
// keys) keeps counting them.
export const STOCK_ALIASES: Record<string,string> = {
  BGV01: 'BSLIMITED',
  // $comment keys are documentation, not aliases (same filter as
  // tickerRegistry's TICKER_ALIASES).
  ...Object.fromEntries(
    Object.entries(yahooAliasesJson).filter(([k]) => !k.startsWith("$")),
  ),
};
// ── Phase 5 T47/T48: provenance-carrying price points ────────────────
export type PriceStatus = "LIVE" | "CACHED" | "STATIC" | "DERIVED" | "UNAVAILABLE";
export interface PricePoint {
  price: number;
  /** 24h % change when the upstream disclosed it (directly or via a
   *  genuine previous close), else null — null is NOT 0 (Rule 16; Commit O). */
  change: number | null;
  /** C36 (audit 2026-12-25): the PERCENT channel, stated explicitly at the
   *  parse boundary. Every fetcher here serves its 24h move as a PERCENT on
   *  `change` (CoinGecko usd_24h_change, Yahoo regularMarketChangePercent,
   *  NSE pChange) or discloses none (er-api, static tables). `change` alone
   *  cannot say which — so the percent is restated here and every
   *  %-display reads ONLY changePercent24h; the two fields never alias. */
  changePercent24h: number | null;
  /** Native absolute move in the quote currency (NSE `change`, Yahoo
   *  `regularMarketChange`, BSE `Change`). Null when the upstream did not
   *  disclose one — display then falls back to absChangeFromPercent. */
  changeAbs?: number | null;
  source: string;
  status?: PriceStatus;
  /** 24h trading volume when the upstream disclosed one, else null.
   *  Populated for crypto (stored CoinMarketCap observations, PR-1) and
   *  Yahoo bulk NSE quotes; null is
   *  NOT 0 — absent volume is unavailability, not zero trading
   *  (audit 2026-10-02 P1). */
  volume24h?: number | null;
  /** Phase 6: ISO time of the ORIGINAL upstream observation (never the
   *  serve time — a CACHED replay keeps the observation timestamp).
   *  Corrective gate 3: string|null — null means the upstream disclosed no
   *  observation time. The current time is NEVER passed off as one. */
  observedAt: string | null;
}

// Phase 6 T62: storage-entitled sources + reference symbol set.
// Persist ONLY providers whose terms permit storing observed values
// (evidence: docs/FREE_OPEN_DATA_RESEARCH.md §2.6/§2.7/§2.9 and
// docs/DATA_PROVIDER_MATRIX.md "Phase 6 storage policy"). Scraped or
// terms-unverified sources (NSE, BSE, Yahoo, CoinGecko, screener,
// yahoo-etf-proxy) stay out — an outage on those yields honest
// UNAVAILABLE, never a stored copy. The allow-list itself lives in
// lib/cache/storageRights.ts (single source of truth, read-path enforced).

export { isPersistableSource };

/**
 * T61: symbols whose observations are eligible for nightly persistence
 * under the storage-rights gate — FRED yield curve + FX reference pairs.
 * India G-Sec (yahoo-etf-proxy, DERIVED) and equity quotes are
 * deliberately excluded: no storage rights.
 */
export const REFERENCE_SYMBOLS: string[] = [
  ...new Set([...Object.keys(FRED_SERIES), ...Object.keys(YAHOO_FOREX_SYMBOLS)]),
];

/**
 * Run one provider in a fallback chain with health accounting (T45).
 * A provider whose circuit is open (3 consecutive failures → 60 s cooldown)
 * throws ProviderCooldownError; here that becomes null so the next fallback
 * is tried. The winning provider's registry id rides on the result (T48).
 * A result that already carries `source`/`status` (e.g. bond layers with
 * mixed internals) keeps its own provenance.
 */
async function attempt(
  id: string,
  fn: () => Promise<{ price: number; change: number | null; source?: string; status?: PriceStatus; observedAt?: string | null } | null>,
): Promise<PricePoint | null> {
  // Phase 5.1 (T55 enforced at the primitive): ONLY APPROVED providers may
  // serve production routing. Fail-closed inside the routing primitive itself
  // — a RESEARCH_ONLY/REJECTED/unregistered id can never be invoked, even if
  // a future edit adds it to a chain. Without an upstream call there is no
  // observation, so the result is null (honest unavailability downstream).
  if (!isProviderApproved(id)) {
    console.warn(`[livePrice] blocked non-APPROVED provider in routing chain: ${id}`);
    return null;
  }
  // Phase 6.1 (T59.2): the single path records its REAL upstream attempts in
  // the measurement ledger (the bulk path records its own). Health counters
  // and ledger counts are independent measures of the same calls and must
  // reconcile (T59.4).
  const t0 = Date.now();
  try {
    const r = await withProviderHealth(id, fn);
    recordUpstreamAttempt({
      providerId: id, path: "single", ok: true,
      latencyMs: Date.now() - t0, httpFailureClass: null,
      symbolsRequested: 1, symbolsReturned: r ? 1 : 0,
    });
    if (!r) return null;
    // Corrective gate 3: preserve the upstream's observation time when it
    // disclosed one; null when it did not. The old code stamped the serve
    // time here — manufacturing an observation time that never existed.
    const observedAt = r.observedAt ?? null;
    return { status: "LIVE", ...r, source: r.source ?? id, observedAt } as PricePoint;
  } catch (err) {
    // Cooldown, timeout, network, parse — recorded in health; fall through.
    recordUpstreamAttempt({
      providerId: id, path: "single", ok: false,
      latencyMs: Date.now() - t0,
      httpFailureClass: err instanceof ProviderCooldownError ? "cooldown" : null,
      symbolsRequested: 1, symbolsReturned: 0,
    });
    return null;
  }
}

/**
 * #619 P1-9: the MCX derived quotes — international future × USD/INR spot,
 * both legs from the Yahoo transports that already work. DERIVED status
 * (never presented as a direct observation); the observation time is the
 * futures leg's (the dominant price input), and a failed leg yields null
 * (an honest UNAVAILABLE, never a one-legged invention).
 */
async function fetchMcxDerived(symbol: string): Promise<PricePoint | null> {
  const spec = MCX_DERIVED_SYMBOLS[symbol];
  if (!spec) return null;
  const [future, usdinr] = await Promise.all([
    fetchYahooQuote(spec.future),
    getForexRate('USD/INR'),
  ]);
  if (!future || !usdinr || !(future.price > 0) || !(usdinr.price > 0)) return null;
  const price = mcxLandedParity(spec, future.price, usdinr.price);
  if (price === null) return null;
  // Commodities unified v4: a two-legged DERIVED move is disclosed only when
  // BOTH legs disclosed their own percent — (1+f)(1+x)−1 — and is labelled a
  // derivation downstream; one missing leg leaves it null, never 0.
  const f = future.changePercent24h;
  const x = usdinr.changePercent24h;
  const changePct =
    typeof f === 'number' && Number.isFinite(f) && typeof x === 'number' && Number.isFinite(x)
      ? ((1 + f / 100) * (1 + x / 100) - 1) * 100
      : null;
  return {
    price,
    change: changePct,
    changePercent24h: changePct,
    changeAbs: null,
    source: 'mcx-derived',
    status: 'DERIVED',
    observedAt: future.observedAt,
  };
}

/**
 * Commodities unified v4 — the USD → INR landed-parity translator (PURE).
 *
 *   parity = benchmark(USD, its own unit) × USD/INR × unit conversion × (1 + duty)
 *
 * Unit conversion is exactly ONE of: ounce→gram (`grams`/`troyOunceGrams`),
 * a flat multiplier (`unitFactor`), or identity. The duty applies only when
 * the spec models one (gold/silver 15% per the founder brief); an ex-duty
 * parity is still returned and the caller discloses `dutyPct` as undefined.
 * Fails closed to null on a non-finite or non-positive result.
 */
export function mcxLandedParity(
  spec: McxDerivation,
  benchmarkUsd: number,
  usdInr: number,
): number | null {
  if (!(benchmarkUsd > 0) || !(usdInr > 0)) return null;
  if (!Number.isFinite(benchmarkUsd) || !Number.isFinite(usdInr)) return null;
  const inr = benchmarkUsd * usdInr;
  let unitPrice: number;
  if (spec.grams && spec.troyOunceGrams) {
    unitPrice = (inr / spec.troyOunceGrams) * spec.grams;
  } else if (typeof spec.unitFactor === 'number') {
    unitPrice = inr * spec.unitFactor;
  } else {
    unitPrice = inr;
  }
  const duty = typeof spec.dutyPct === 'number' && Number.isFinite(spec.dutyPct) ? spec.dutyPct : 0;
  const parity = unitPrice * (1 + duty / 100);
  return Number.isFinite(parity) && parity > 0 ? parity : null;
}

async function fetchLivePriceInner(
  symbol: string
): Promise<PricePoint | null> {
  // 0. Market indices (Yahoo Finance)
  if (YAHOO_INDEX_SYMBOLS[symbol]) {
    return attempt(PROVIDER_IDS.YAHOO, () => fetchYahooQuote(YAHOO_INDEX_SYMBOLS[symbol]));
  }
  // 1. Crypto — stored CoinMarketCap observations (PR-1: CoinGecko cut;
  // direct stored read, not attempt() — see getStoredCmcPrice).
  if (CRYPTO_SYMBOL_SET.has(symbol)) {
    return getCryptoPrice(symbol);
  }
  // 2. Bonds (FRED CSV primary; Yahoo ETF proxy + static reference fallbacks)
  if (isBondSymbol(symbol)) {
    if (symbol in FRED_SERIES || US_TREASURY_ETF[symbol]) {
      return attempt(PROVIDER_IDS.FRED_CSV, () => fetchUSBondYield(symbol));
    } else if (INDIA_GSEC_ETF[symbol]) {
      return attempt(PROVIDER_IDS.YAHOO, () => fetchIndiaBondYield(symbol));
    } else {
      return attempt(PROVIDER_IDS.FRED_CSV, () => fetchCorporateBondYield(symbol));
    }
  }
  // 3. Forex pairs (ExchangeRate-API)
  if (symbol.includes('/')) {
    return attempt(PROVIDER_IDS.EXCHANGERATE_API, () => getForexRate(symbol));
  }
  // 4. Commodities via Yahoo Finance futures. The CBOT/ICE contracts that
  //    quote in US cents (YAHOO_FUTURES_QUOTED_IN_CENTS — the chart meta's
  //    own currency field) convert to the page's dollar units here, the
  //    ONE place the conversion lives (Rule 14).
  if (YAHOO_COMMODITY_SYMBOLS[symbol]) {
    const yahooSymbol = YAHOO_COMMODITY_SYMBOLS[symbol];
    return attempt(PROVIDER_IDS.YAHOO, async () => {
      const raw = await fetchYahooQuote(yahooSymbol);
      if (!raw) return null;
      return { ...raw, ...normalizeFutureUnits(yahooSymbol, raw) };
    });
  }
  // 4b. MCX Commodities on NSE derivatives (fallback)
  if (COMMODITY_NSE_SYMBOLS[symbol]) {
    const viaYahoo = await attempt(
      PROVIDER_IDS.YAHOO,
      () => fetchYahooQuote(`${COMMODITY_NSE_SYMBOLS[symbol]}.NS`),
    );
    if (viaYahoo) return viaYahoo;
    return attempt(PROVIDER_IDS.NSE, () => getNSEDerivativePrice(COMMODITY_NSE_SYMBOLS[symbol]));
  }
  // 4c. #619 P1-9: MCX India tiles derive from the international future ×
  //     USD/INR (both legs Yahoo, both live) — status DERIVED, the
  //     derivation disclosed, never presented as a direct observation.
  if (MCX_DERIVED_SYMBOLS[symbol]) {
    return attempt(PROVIDER_IDS.YAHOO, () => fetchMcxDerived(symbol));
  }
  // 4d. Commodities unified v4: an MCX registry row with no benchmark leg
  //     answers null HERE — an honest UNAVAILABLE — and can never fall
  //     through to the equity chain below.
  if (MCX_NO_BENCHMARK_SYMBOLS[symbol]) {
    return null;
  }
  // 5. Static commodity reference values — served but honestly labelled
  //    STATIC (T47: never presented as live). A reference table has no
  //    session, so its change is null — never a fabricated flat day.
  if (COMMODITY_STATIC_USD[symbol]) {
    return {
      price: COMMODITY_STATIC_USD[symbol],
      change: null,
      changePercent24h: null,
      source: "static-commodities",
      status: "STATIC",
      observedAt: null, // a reference table entry has no observation time
    };
  }
  // 6. Indian stocks — multi-source fallback chain, health-gated per provider.
  //    Phase 5.1: chain terminates at the last APPROVED provider (BSE).
  //    Screener (RESEARCH_ONLY) was removed — it is unreachable by design;
  //    total failure of every APPROVED source yields honest UNAVAILABLE.
  //
  //    Commit O (Coder Directions #13): request-level deadline + parallel
  //    first-choice sources. The pre-O chain waited SERIALLY through
  //    NSE (8 s) -> Yahoo v8 (6 s) -> Yahoo v7 (6 s) -> BSE (6 s) — a
  //    ~26 s worst-case wall when the first source hung. Now both
  //    first-choice sources start in parallel; NSE gets a short preference
  //    window (its answer, when it arrives fast, wins — no quality
  //    downgrade), and Yahoo's answer is taken the moment NSE's window
  //    closes. The tail providers (Yahoo v7, BSE) run only while the
  //    request deadline has budget left. Losers are bounded by their own
  //    per-fetch aborts (6-8 s; full signal-threaded cancellation would be
  //    a wider rewrite — recorded honestly). The winner's own source +
  //    observation timestamp ride unchanged (attempt()); provider health
  //    still skips open circuits fast; the in-memory caches + coalescing
  //    bound the added upstream volume of the race to cold misses only.
  const REQUEST_DEADLINE_MS = 9_000;
  const NSE_HEAD_START_MS = 1_200;
  const deadlineAt = Date.now() + REQUEST_DEADLINE_MS;
  const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
  const within = (p: Promise<PricePoint | null>, ms: number) =>
    Promise.race([p, sleep(ms).then(() => null)]);

  const nseP = attempt(PROVIDER_IDS.NSE, () => getNSEStockPrice(symbol));
  const yahooP = attempt(PROVIDER_IDS.YAHOO, () => getYahooNSEPrice(symbol));

  // NSE preference window; Yahoo is already in flight underneath.
  let point: PricePoint | null = await within(nseP, NSE_HEAD_START_MS);
  if (!point) point = await within(yahooP, 2_000);
  // NSE may still settle within budget after Yahoo's window — take it.
  if (!point && Date.now() < deadlineAt) {
    point = await within(nseP, Math.max(0, deadlineAt - Date.now()));
  }
  // Tail providers, only inside the request deadline.
  if (!point && Date.now() < deadlineAt) {
    point = await within(
      attempt(PROVIDER_IDS.YAHOO, () => getYahooNSEPriceV7(symbol)),
      deadlineAt - Date.now(),
    );
  }
  if (!point && Date.now() < deadlineAt) {
    point = await within(
      attempt(PROVIDER_IDS.BSE, () => getBSEPrice(symbol)),
      deadlineAt - Date.now(),
    );
  }
  // AUDIT 2026-12-27 (C1/H9): AlphaVantage GLOBAL_QUOTE (BSE) as the
  // dated tail lane — the free budget (25/day) is enforced inside the
  // fetcher, and the provider's own "latest trading day" stamp rides the
  // observation so the freshness gate can classify it honestly.
  if (!point && Date.now() < deadlineAt) {
    point = await within(
      attempt(PROVIDER_IDS.ALPHAVANTAGE, () => getAlphaVantageBSEPrice(symbol)),
      deadlineAt - Date.now(),
    );
  }
  return point;
}

// ── Phase 6 T62: persistent-cache write-through + last-known fallback ───
const SNAPSHOT_REUSE_MS = 30_000;   // T60 result-reuse window (matches CDN s-maxage)
const PERSIST_WRITE_THROTTLE_MS = 60_000; // max one DB write per key per minute
const PERSIST_TTL_MS = 24 * 60 * 60 * 1000;        // quote-class storage TTL
const PERSIST_TTL_BOND_MS = 7 * 24 * 60 * 60 * 1000; // daily-series class
const PERSIST_MAX_AGE_QUOTE_MS = PERSIST_TTL_MS;
const PERSIST_MAX_AGE_BOND_MS = PERSIST_TTL_BOND_MS;

const lastPersistAt: Record<string, number> = {};

/**
 * Phase 5.1 (T57): the honest unavailable entry. Two different timestamps
 * exist and must never be conflated:
 * - `lastUpdated: null` — there is NO observation, so there is NO observation
 *   time. Stamp "now" here would dress the absence of data up as a recent
 *   data point.
 * - `checkedAt: <now>` — the time the system DECIDED it had no observation
 *   (decision time, operationally useful, semantically distinct).
 */
export function unavailablePriceEntry(): {
  status: "UNAVAILABLE";
  lastUpdated: null;
  checkedAt: string;
} {
  return { status: "UNAVAILABLE", lastUpdated: null, checkedAt: new Date().toISOString() };
}

/** Write-through, storage-entitled only, throttled, never throws.
 *  Corrective gate 3: an entry whose upstream disclosed no observation
 *  time is NEVER persisted — migration 009 demands observed_at NOT NULL
 *  and we do not manufacture a timestamp to satisfy the schema. */
async function persistIfEntitled(key: string, symbol: string, point: PricePoint): Promise<void> {
  if (!isPersistableSource(point.source)) return;
  if (!point.observedAt) return;
  const now = Date.now();
  if (now - (lastPersistAt[key] ?? 0) < PERSIST_WRITE_THROTTLE_MS) return;
  lastPersistAt[key] = now;
  const ttl = isBondSymbol(symbol) ? PERSIST_TTL_BOND_MS : PERSIST_TTL_MS;
  await persistentCacheSet(
    key,
    point.source,
    { price: point.price, change: point.change },
    ttl,
    point.observedAt,
  );
}

/**
 * T62 fallback: total upstream failure -> serve the last legitimately
 * persisted observation (storage-entitled sources only) as CACHED with its
 * original observedAt; else null so callers report honest UNAVAILABLE.
 */
async function lastKnownObservation(symbol: string): Promise<(PricePoint & { lastUpdated: string | null }) | null> {
  const persisted = await persistentCacheGet<{ price: number; change: number }>(`quote:${symbol}`);
  if (!persisted) return null;
  const maxAge = isBondSymbol(symbol) ? PERSIST_MAX_AGE_BOND_MS : PERSIST_MAX_AGE_QUOTE_MS;
  const observedMs = Date.parse(persisted.observedAt);
  if (!Number.isFinite(observedMs) || Date.now() - observedMs > maxAge) return null;
  const payload = persisted.payload;
  if (!payload || !Number.isFinite(payload.price) || payload.price <= 0) return null;
  return {
    price: payload.price,
    // Commit O (Rule 16): a persisted entry without a usable change replays
    // the price honestly; the change is null, never a fabricated 0.
    change: Number.isFinite(payload.change) ? payload.change : null,
    // C36: the persisted store predates the percent channel — a replay
    // carries no percent claim (never guesses from the absolute channel).
    changePercent24h: null,
    source: persisted.providerId,
    status: "CACHED",
    observedAt: persisted.observedAt,
    lastUpdated: persisted.observedAt,
  };
}

export async function fetchLivePrice(
  symbol: string
): Promise<(PricePoint & { lastUpdated: string | null }) | null> {
  symbol = STOCK_ALIASES[symbol] ?? symbol;

  // T60: reuse a recent snapshot — one observation serves sequential widget
  // polls within the reuse window. The replay is honestly labelled CACHED
  // and keeps the ORIGINAL observation timestamp as lastUpdated (null stays
  // null — the serve time is never substituted; corrective gate 3).
  const reused = getCachedResult<PricePoint>(`quote:${symbol}`, SNAPSHOT_REUSE_MS);
  if (reused && Number.isFinite(reused.price) && reused.price > 0) {
    // A LIVE observation replayed from the reuse store becomes CACHED;
    // STATIC/DERIVED semantics are intrinsic and must survive the replay.
    const replayStatus: PriceStatus =
      reused.status && reused.status !== "LIVE" ? reused.status : "CACHED";
    return { ...reused, status: replayStatus, lastUpdated: reused.observedAt ?? null };
  }

  // T46: concurrent identical requests share one upstream pass.
  const result = await coalesce(`liveprice:${symbol}`, () => fetchLivePriceInner(symbol));

  // T57: the fallback is UNAVAILABLE — never a seed placeholder, never
  // zeros dressed up as a quote. T62 refines it: before reporting
  // unavailability, try the last legitimately persisted observation.
  if (!result || !Number.isFinite(result.price) || result.price <= 0) {
    return await lastKnownObservation(symbol);
  }

  // Forex LIVE/CACHED must not depend on whether THIS request missed the
  // 30 s T60 reuse window. A disclosed observation older than the shared
  // quote-freshness window is a replay, so /forex and /forex/[pair] both
  // report CACHED for the same stale print. Undisclosed observation time
  // keeps the upstream LIVE claim (T60 / corrective-gate 3).
  const served =
    symbol.includes("/") &&
    result.status === "LIVE" &&
    typeof result.observedAt === "string" &&
    result.observedAt &&
    !forexObservationIsFresh(result.observedAt)
      ? { ...result, status: "CACHED" as const }
      : result;

  putCachedResult(`quote:${symbol}`, served);
  // T62 write-through (throttled; awaited so a serverless freeze cannot
  // silently drop the write; bounded by the cache layer's 1.5 s budget).
  await persistIfEntitled(`quote:${symbol}`, symbol, served);

  // Corrective gate 3: lastUpdated is the ORIGINAL observation time or null —
  // never the serve time dressed up as one.
  return { ...served, lastUpdated: served.observedAt ?? null };
}

/** Same 1800 s bound as lib/quotePath.QUOTE_FRESH_WINDOW_S (Rule 14). */
const FOREX_FRESH_WINDOW_MS = 1800_000;

function forexObservationIsFresh(observedAt: string): boolean {
  const t = Date.parse(observedAt);
  if (!Number.isFinite(t)) return false;
  const ageMs = Date.now() - t;
  return ageMs >= 0 && ageMs <= FOREX_FRESH_WINDOW_MS;
}
