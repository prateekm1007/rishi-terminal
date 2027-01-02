// app/api/v1/stocks/[instrumentId]/bars/route.ts — stocks-unified-v2 §3D:
// per-timeframe OHLCV bars for the dossier chart.
//
//   GET /api/v1/stocks/:instrument_id/bars?tf=1M|3M|1Y|5Y
//   → { instrument_id, tf, status, source, observed_at, bars[], unavailable_reason }
//   bars: [{ t, o, h, l, c, v, sma20?, vwap? }] ascending by t
//
//   - bad tf → 400, bare ticker → 400, unknown canonical id → 404 (no-store)
//   - fewer than two bars → status "UNAVAILABLE", bars [] — the client
//     disables that timeframe instead of rendering an empty pane (§3D)
//   - success → `s-maxage=60` (1M/3M/1Y) or `s-maxage=3600, swr=86400` (5Y);
//     an unavailable answer is never cached (C18)
import { NextRequest } from "next/server";
import { clientIp } from "@/lib/http/clientIp";
import { buildBars } from "@/lib/stocksUnified/server";
import { barsQuerySchema, instrumentOrRefusal, parseOrRefusal, queryObject, refuseWhenRateLimited, sendJson, SU_CACHE_BARS_5Y, SU_CACHE_BARS_SHORT, SU_NO_STORE } from "@/lib/stocksUnified/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RATE_LIMIT = 60;
const RATE_WINDOW_S = 60;

export async function GET(req: NextRequest, { params }: { params: Promise<{ instrumentId: string }> }) {
  try {
    const refused = await refuseWhenRateLimited(`stocks-bars:ip:${clientIp(req)}`, RATE_LIMIT, RATE_WINDOW_S);
    if (refused) return refused;
    const parsed = parseOrRefusal(barsQuerySchema, queryObject(req.url));
    if ("response" in parsed) return parsed.response;
    const { instrumentId } = await params;
    const resolved = instrumentOrRefusal(instrumentId);
    if ("response" in resolved) return resolved.response;
    const bars = await buildBars(resolved.instrument, parsed.data.tf);
    if (bars.status === "UNAVAILABLE") return sendJson(bars, 200, SU_NO_STORE);
    return sendJson(bars, 200, parsed.data.tf === "5Y" ? SU_CACHE_BARS_5Y : SU_CACHE_BARS_SHORT);
  } catch (error) {
    console.error("[/api/v1/stocks/bars] failed:", error);
    return sendJson({ error: "Bars unavailable" }, 503, SU_NO_STORE);
  }
}
