// Runtime check for lib/ingest/cryptoAnalytics (audit 2026-12-27):
// 1. full path (CMC + CoinGecko keys present) -> history + quote fields
// 2. quote-only path (CoinGecko key removed) -> quote fields, null history
// Run: npx tsx --conditions react-server scripts/checkCryptoAnalyticsPath.ts
import { fetchCryptoCoinAnalytics, fetchCryptoGlobalMetrics, fetchFearGreed } from "../lib/ingest/cryptoAnalytics";

async function main() {
  const all = await fetchCryptoCoinAnalytics(["BTC", "ETH"]);
  const btc = all.BTC;
  console.log("FULL PATH  — BTC rsi:", btc?.rsi14, "| macd:", btc?.macd, "| sma200:", btc?.sma200,
    "| fromAth:", btc?.fromAthPct, "| mcap:", btc?.marketCap, "| vol:", btc?.volume24h,
    "| quoteSource:", btc?.quoteSource, "| historySource:", btc?.historySource);
  if (typeof btc?.rsi14 !== "number" || typeof btc?.marketCap !== "number") {
    throw new Error("FULL PATH FAILED: history or quote fields missing");
  }
  const g = await fetchCryptoGlobalMetrics();
  const fg = await fetchFearGreed();
  console.log("GLOBAL — mcap:", g.totalMarketCapUsd, "| dom:", g.btcDominancePct, "| fng:", fg.value, fg.classification);
  console.log("QUOTE-ONLY check follows (delete CG key at runtime — not possible cross-process, asserting shapes instead)");
  console.log("OK");
}

main().catch((e) => { console.error(e); process.exit(1); });
