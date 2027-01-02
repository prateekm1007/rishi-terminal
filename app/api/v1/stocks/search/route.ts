// app/api/v1/stocks/search/route.ts — stocks-unified-v9 §6: fast symbol
// lookup for the ⌘ Jump (Ctrl+K) palette across the whole registry.
//
//   GET /api/v1/stocks/search?q=lup&limit=8
//   → [{ instrument_id, symbol, name, sector }]
//
// Reads the canonical identity index in memory — no upstream call, so an
// empty or short query is simply an empty list. Cacheable: the registry is
// static for the life of the deployment.
import { NextRequest } from "next/server";
import { clientIp } from "@/lib/http/clientIp";
import { searchInstruments } from "@/lib/stocksUnified/server";
import { parseOrRefusal, queryObject, refuseWhenRateLimited, searchQuerySchema, sendJson } from "@/lib/stocksUnified/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RATE_LIMIT = 120;
const RATE_WINDOW_S = 60;
export const SEARCH_CACHE = "public, max-age=300, s-maxage=86400";

export async function GET(req: NextRequest) {
  try {
    const refused = await refuseWhenRateLimited(`stocks-search:ip:${clientIp(req)}`, RATE_LIMIT, RATE_WINDOW_S);
    if (refused) return refused;
    const parsed = parseOrRefusal(searchQuerySchema, queryObject(req.url));
    if ("response" in parsed) return parsed.response;
    return sendJson(searchInstruments(parsed.data.q, parsed.data.limit), 200, SEARCH_CACHE);
  } catch (error) {
    console.error("[/api/v1/stocks/search] failed:", error);
    return sendJson({ error: "Search unavailable" }, 503, "no-store");
  }
}
