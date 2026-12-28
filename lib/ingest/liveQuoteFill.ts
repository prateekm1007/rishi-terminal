/**
 * Server-side live quote gap-fill (founder override 2026-12-28).
 *
 * When a surface has no usable observation, configured provider keys may
 * fill the hole. Rules:
 *   - Keys are read from process.env only; values are never logged.
 *   - Research-only tiers (FMP, Finnhub, Alpha Vantage, Twelve Data,
 *     CoinGecko Demo) run only when researchFeedGateEnabled is true.
 *   - CMC may fill crypto holes whenever CMC_API_KEY is present
 *     (licence-safe Basic lane).
 *   - A fill without an upstream observedAt is refused (C35).
 *   - An existing finite positive price is never overwritten.
 *   - Failures leave the row unavailable — never a fixture number.
 */

import { researchFeedGateEnabled } from "@/lib/licensing";
import { CRYPTO_SYMBOL_SET } from "@/lib/registry/cryptoSymbols";
import {
  applyKeyedGapFills,
  fetchAlphaVantageFxRate,
  fetchCoingeckoSimplePrice,
  fetchFmpQuotes,
  fetchTwelveDataQuotes,
  keyedQuoteFills,
} from "@/lib/ingest/keyedFeeds";
import { fetchCmcCryptoQuotes } from "@/lib/ingest/licenceSafeSources";
import { fetchResearchQuote } from "@/lib/ingest/researchFeeds";
import { isBondSymbol, YAHOO_COMMODITY_SYMBOLS, COMMODITY_NSE_SYMBOLS } from "@/lib/livePrice";
import { isEquitySymbol } from "@/lib/quotePath";

export interface FillableQuote {
  price?: number | null;
  change?: number | null;
  changePercent24h?: number | null;
  source?: string;
  status?: string;
  observedAt?: string | null;
  lastUpdated?: string | null;
}

export interface LiveFillEnv {
  DATA_MODE?: string;
  ALLOW_RESEARCH_ONLY_FEEDS?: string;
  FMP_API_KEY?: string;
  FINNHUB_API_KEY?: string;
  ALPHA_VANTAGE_API_KEY?: string;
  TWELVE_DATA_API_KEY?: string;
  COINGECKO_DEMO_API_KEY?: string;
  COINGECKO_API_KEY?: string;
  CMC_API_KEY?: string;
}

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

function hasPrice(entry: FillableQuote | undefined): boolean {
  return !!entry && typeof entry.price === "number" && Number.isFinite(entry.price) && entry.price > 0;
}

function missingOf(prices: Record<string, FillableQuote>, symbols: string[]): string[] {
  return symbols.filter((s) => !hasPrice(prices[s]));
}

function fxPair(symbol: string): { from: string; to: string } | null {
  const compact = symbol.replace("/", "").toUpperCase();
  if (/^[A-Z]{6}$/.test(compact)) {
    return { from: compact.slice(0, 3), to: compact.slice(3) };
  }
  return null;
}

function isFxSymbol(symbol: string): boolean {
  return fxPair(symbol) !== null && !CRYPTO_SYMBOL_SET.has(symbol);
}

function isCommoditySymbol(symbol: string): boolean {
  return !!(YAHOO_COMMODITY_SYMBOLS[symbol] || COMMODITY_NSE_SYMBOLS[symbol]);
}

function applyRows(
  prices: Record<string, FillableQuote>,
  rows: Parameters<typeof keyedQuoteFills>[0],
  requested: string[],
  status: "LIVE" | "RESEARCH" = "RESEARCH",
): Record<string, FillableQuote> {
  const fills = keyedQuoteFills(rows, requested);
  const stamped: typeof fills = {};
  for (const [symbol, fill] of Object.entries(fills)) {
    if (!fill.asOf) continue; // C35: no observation time → no fill
    stamped[symbol] = fill;
  }
  const { prices: next, filled } = applyKeyedGapFills(prices, stamped);
  for (const symbol of filled) {
    const row = next[symbol];
    if (!row) continue;
    next[symbol] = {
      ...row,
      status,
      changePercent24h: row.changePercent24h ?? row.change ?? null,
    };
  }
  return next;
}

export async function fillMissingQuotes(
  prices: Record<string, FillableQuote>,
  symbols: string[],
  opts: { env?: LiveFillEnv; fetchImpl?: typeof fetch } = {},
): Promise<Record<string, FillableQuote>> {
  const env = opts.env ?? (process.env as LiveFillEnv);
  const fetchImpl = opts.fetchImpl ?? fetch;
  let next = { ...prices };
  const gate = researchFeedGateEnabled(env.DATA_MODE, env.ALLOW_RESEARCH_ONLY_FEEDS);

  const missingCrypto = missingOf(next, symbols.filter((s) => CRYPTO_SYMBOL_SET.has(s)));
  const cmcKey = (env.CMC_API_KEY ?? "").trim();
  if (missingCrypto.length > 0 && cmcKey) {
    try {
      const res = await fetchCmcCryptoQuotes(fetchImpl, { apiKey: cmcKey, symbols: missingCrypto, timeoutMs: 6000 });
      if (res.status === "LIVE") next = applyRows(next, res.rows, missingCrypto, "LIVE");
    } catch {
      /* hole stays unavailable */
    }
  }

  if (!gate) return next;

  const missingEq = missingOf(next, symbols.filter((s) => isEquitySymbol(s)));
  const twelveKey = (env.TWELVE_DATA_API_KEY ?? "").trim();
  if (missingEq.length > 0 && twelveKey) {
    try {
      const res = await fetchTwelveDataQuotes(fetchImpl, {
        apiKey: twelveKey,
        symbols: missingEq.map((symbol) => ({ symbol, exchange: "NSE" })),
        timeoutMs: 6000,
      });
      if (res.status === "LIVE") next = applyRows(next, res.rows, missingEq);
    } catch {
      /* hole stays unavailable */
    }
  }

  const stillEq = missingOf(next, missingEq);
  const fmpKey = (env.FMP_API_KEY ?? "").trim();
  if (stillEq.length > 0 && fmpKey) {
    try {
      const res = await fetchFmpQuotes(fetchImpl, {
        apiKey: fmpKey,
        symbols: stillEq.map((s) => `${s}.NS`),
        timeoutMs: 6000,
      });
      if (res.status === "LIVE") next = applyRows(next, res.rows, stillEq);
    } catch {
      /* hole stays unavailable */
    }
  }

  const finnhubKey = (env.FINNHUB_API_KEY ?? "").trim();
  if (finnhubKey) {
    for (const symbol of missingOf(next, stillEq)) {
      try {
        const res = await fetchResearchQuote("finnhub", symbol, { env, fetchImpl, timeoutMs: 6000 });
        if (res.status === "ok" && res.data && res.observedAt) {
          next = applyRows(
            next,
            [{
              feedId: "finnhub-quotes",
              symbol,
              period: res.observedAt,
              value: res.data.price,
              unit: res.data.currency ?? "USD",
              currency: res.data.currency,
              observedAt: res.observedAt,
              source: "finnhub",
              attribution: "Finnhub (research-only)",
              attributes: {},
            }],
            [symbol],
          );
        }
      } catch {
        /* hole stays unavailable */
      }
    }
  }

  const missingFx = missingOf(next, symbols.filter(isFxSymbol));
  const avKey = (env.ALPHA_VANTAGE_API_KEY ?? "").trim();
  if (missingFx.length > 0 && avKey) {
    for (const symbol of missingFx) {
      const pair = fxPair(symbol);
      if (!pair) continue;
      try {
        const res = await fetchAlphaVantageFxRate(fetchImpl, {
          apiKey: avKey,
          from: pair.from,
          to: pair.to,
          timeoutMs: 6000,
        });
        if (res.status === "LIVE") {
          const remapped = res.rows.map((row) => ({ ...row, symbol }));
          next = applyRows(next, remapped, [symbol]);
        }
      } catch {
        /* hole stays unavailable */
      }
    }
  }

  if (twelveKey) {
    const stillFx = missingOf(next, missingFx);
    if (stillFx.length > 0) {
      try {
        const res = await fetchTwelveDataQuotes(fetchImpl, {
          apiKey: twelveKey,
          symbols: stillFx.map((symbol) => ({ symbol: symbol.includes("/") ? symbol : `${symbol.slice(0, 3)}/${symbol.slice(3)}` })),
          timeoutMs: 6000,
        });
        if (res.status === "LIVE") next = applyRows(next, res.rows, stillFx);
      } catch {
        /* hole stays unavailable */
      }
    }
  }

  const stillCrypto = missingOf(next, missingCrypto);
  const cgKey = (env.COINGECKO_DEMO_API_KEY ?? env.COINGECKO_API_KEY ?? "").trim();
  if (stillCrypto.length > 0 && cgKey) {
    try {
      const ids = stillCrypto.map((s) => COINGECKO_IDS[s]).filter((id): id is string => !!id);
      if (ids.length > 0) {
        const res = await fetchCoingeckoSimplePrice(fetchImpl, { apiKey: cgKey, ids, timeoutMs: 6000 });
        if (res.status === "LIVE") {
          const idToSym = Object.fromEntries(Object.entries(COINGECKO_IDS).map(([sym, id]) => [id.toUpperCase(), sym]));
          const remapped = res.rows.map((row) => ({
            ...row,
            symbol: idToSym[row.symbol] ?? row.symbol,
          }));
          next = applyRows(next, remapped, stillCrypto);
        }
      }
    } catch {
      /* hole stays unavailable */
    }
  }

  const missingCmdty = missingOf(next, symbols.filter(isCommoditySymbol));
  if (missingCmdty.length > 0 && twelveKey) {
    try {
      const res = await fetchTwelveDataQuotes(fetchImpl, {
        apiKey: twelveKey,
        symbols: missingCmdty.map((symbol) => ({ symbol })),
        timeoutMs: 6000,
      });
      if (res.status === "LIVE") next = applyRows(next, res.rows, missingCmdty);
    } catch {
      /* hole stays unavailable */
    }
  }

  // Bonds: research quote adapters may fill a missing yield/price when the
  // gate is on. Failures leave the hole unavailable — never a fixture yield.
  const missingBonds = missingOf(next, symbols.filter((s) => isBondSymbol(s)));
  if (missingBonds.length > 0 && twelveKey) {
    try {
      const res = await fetchTwelveDataQuotes(fetchImpl, {
        apiKey: twelveKey,
        symbols: missingBonds.map((symbol) => ({ symbol })),
        timeoutMs: 6000,
      });
      if (res.status === "LIVE") next = applyRows(next, res.rows, missingBonds);
    } catch {
      /* hole stays unavailable */
    }
  }
  const stillBonds = missingOf(next, missingBonds);
  if (stillBonds.length > 0 && fmpKey) {
    try {
      const res = await fetchFmpQuotes(fetchImpl, {
        apiKey: fmpKey,
        symbols: stillBonds,
        timeoutMs: 6000,
      });
      if (res.status === "LIVE") next = applyRows(next, res.rows, stillBonds);
    } catch {
      /* hole stays unavailable */
    }
  }

  return next;
}
