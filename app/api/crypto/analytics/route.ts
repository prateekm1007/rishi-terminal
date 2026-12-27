import { NextResponse } from "next/server";
import {
  fetchCryptoCoinAnalytics,
  fetchCryptoGlobalMetrics,
  fetchFearGreed,
} from "@/lib/ingest/cryptoAnalytics";
import { CRYPTO_SYMBOLS } from "@/lib/registry/cryptoSymbols";
import { recordAppRequest, recordAppRequestDone } from "@/lib/health/measurement";

export const runtime = "nodejs";
// The analytics module keeps its own in-memory TTL caches (6h per-coin
// history, 15m markets/global, 1h FNG); a 15-minute route revalidate keeps
// served payloads fresh while staying far inside the demo/free call budgets.
export const revalidate = 900;

/**
 * GET /api/crypto/analytics
 *
 * LIVE crypto analytics (audit 2026-12-27 H4): real global aggregates
 * (total market cap, total 24h volume, BTC dominance) from CoinMarketCap,
 * the Fear & Greed index from alternative.me, and per-coin analytics
 * (market cap, 24h/7d change, ATH distance, RSI(14), MACD(12,26,9),
 * SMA(50)/SMA(200), Bollinger) computed from real provider history.
 *
 * Every field is `null` when its provider did not disclose a value — the
 * client renders those as honest "—"/UNAVAILABLE states, exactly like the
 * price lanes. Field provenance rides alongside every group (source +
 * provider-stamped as-of).
 */
export async function GET() {
  const started = Date.now();
  recordAppRequest("/api/crypto/analytics");
  try {
    const symbols = [...CRYPTO_SYMBOLS];
    const [coins, global, fearGreed] = await Promise.all([
      fetchCryptoCoinAnalytics(symbols),
      fetchCryptoGlobalMetrics(),
      fetchFearGreed(),
    ]);
    const payload = {
      global,
      fearGreed,
      coins,
      servedAt: new Date().toISOString(),
    };
    recordAppRequestDone("/api/crypto/analytics", Date.now() - started);
    return NextResponse.json(payload, {
      headers: { "Cache-Control": "public, s-maxage=900, stale-while-revalidate=1800" },
    });
  } catch (err) {
    recordAppRequestDone("/api/crypto/analytics", Date.now() - started);
    return NextResponse.json(
      { error: "analytics unavailable", detail: err instanceof Error ? err.message : "unknown" },
      { status: 503 },
    );
  }
}
