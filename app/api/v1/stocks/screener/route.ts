// app/api/v1/stocks/screener/route.ts — stocks-unified v2 §3A + v9 sliders: the opening
// screener list for all ~900 equities.
//
//   GET /api/v1/stocks/screener?sector=all&q=&sort=mktCap&dir=desc&maxPe=&minRoe=&page=1&limit=50
//   → { total, page, limit, sectors, rows[], filtered_medians }
//
//   - invalid params → 400, no-store, BEFORE any work
//   - per-IP rate limit (fails open) → 429
//   - success → 200, `s-maxage=60, stale-while-revalidate=300`; prices come
//     from the shared quote cache + NSE session only — an empty cache renders
//     every price Unavailable, never a vendor fetch (C18)
//   - the universe is the same pipeline /stocks renders through
//     (slim index + live fundamentals overlay) so table and page agree
import { NextRequest } from "next/server";
import { clientIp } from "@/lib/http/clientIp";
import { buildScreenerList } from "@/lib/stocksUnified/server";
import { parseOrRefusal, queryObject, refuseWhenRateLimited, sendJson, screenerQuerySchema, SU_CACHE_SCREENER, SU_NO_STORE } from "@/lib/stocksUnified/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RATE_LIMIT = 120;
const RATE_WINDOW_S = 60;

export async function GET(req: NextRequest) {
  try {
    const refused = await refuseWhenRateLimited(`stocks-screener:ip:${clientIp(req)}`, RATE_LIMIT, RATE_WINDOW_S);
    if (refused) return refused;
    const parsed = parseOrRefusal(screenerQuerySchema, queryObject(req.url));
    if ("response" in parsed) return parsed.response;
    const list = await buildScreenerList(parsed.data);
    return sendJson(list, 200, SU_CACHE_SCREENER);
  } catch (error) {
    console.error("[/api/v1/stocks/screener] failed:", error);
    return sendJson({ error: "Screener unavailable" }, 503, SU_NO_STORE);
  }
}
