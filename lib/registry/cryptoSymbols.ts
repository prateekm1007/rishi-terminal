/**
 * PR-1 — the served crypto universe, ONE list.
 *
 * These are the symbols /api/prices has always served for crypto
 * (previously via CoinGecko ids; since PR-1 via CoinMarketCap stored
 * observations). Both the licence-safe CMC ingest (default symbols)
 * and the livePrice routing branch read this list — never a second
 * copy. (The founder direction said "all 12"; the served set in code
 * is these 15 — ingesting the full served set keeps /api/prices
 * coverage identical while staying far inside CMC Basic credits:
 * 15 symbols × ~22 weekday runs ≈ 330 credits/month vs 10,000.)
 */
export const CRYPTO_SYMBOLS = [
  "BTC",
  "ETH",
  "BNB",
  "SOL",
  "ADA",
  "AVAX",
  "DOT",
  "POL",
  "LINK",
  "UNI",
  "AAVE",
  "SKY",
  "XRP",
  "DOGE",
  "SHIB",
] as const;

export const CRYPTO_SYMBOL_SET: ReadonlySet<string> = new Set(CRYPTO_SYMBOLS);
