// app/api/v1/stocks/[instrumentId]/replay/route.ts — stocks-unified-v2 §3E:
// the latest session's intraday bar replay.
//
//   GET /api/v1/stocks/:instrument_id/replay?interval=10m&date=latest
//   → { instrument_id, interval, source, rows[], unavailable_reason }
//   rows: [{ time, prev, close, dPrice, dPct, volX, vwapGap, sup, res }]
//
//   - only interval=10m and date=latest are served; anything else → 400
//   - no intraday mapping / upstream down / no fully-elapsed bars →
//     source "unavailable", rows [] — never a fallback series (C18)
//   - success → 200 `s-maxage=60`; the Yahoo transport is DELAYED data
import { NextRequest } from "next/server";
import { clientIp } from "@/lib/http/clientIp";
import { buildReplay } from "@/lib/stocksUnified/server";
import { instrumentOrRefusal, parseOrRefusal, queryObject, refuseWhenRateLimited, replayQuerySchema, sendJson, SU_CACHE_REPLAY, SU_NO_STORE } from "@/lib/stocksUnified/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RATE_LIMIT = 60;
const RATE_WINDOW_S = 60;

export async function GET(req: NextRequest, { params }: { params: Promise<{ instrumentId: string }> }) {
  try {
    const refused = await refuseWhenRateLimited(`stocks-replay:ip:${clientIp(req)}`, RATE_LIMIT, RATE_WINDOW_S);
    if (refused) return refused;
    const parsed = parseOrRefusal(replayQuerySchema, queryObject(req.url));
    if ("response" in parsed) return parsed.response;
    const { instrumentId } = await params;
    const resolved = instrumentOrRefusal(instrumentId);
    if ("response" in resolved) return resolved.response;
    const replay = await buildReplay(resolved.instrument);
    return sendJson(replay, 200, replay.source === "unavailable" ? SU_NO_STORE : SU_CACHE_REPLAY);
  } catch (error) {
    console.error("[/api/v1/stocks/replay] failed:", error);
    return sendJson({ error: "Replay unavailable" }, 503, SU_NO_STORE);
  }
}
