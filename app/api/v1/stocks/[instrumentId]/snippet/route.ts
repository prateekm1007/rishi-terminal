// app/api/v1/stocks/[instrumentId]/snippet/route.ts — stocks-unified-v2 §3B:
// the Quick Snippet drawer payload.
//
//   GET /api/v1/stocks/:instrument_id/snippet
//   → { instrument, deck, quote, metrics, capabilities, generated_at }
//
//   - bare ticker → 400, unknown canonical id → 404 (no-store, before any work)
//   - success → 200, `s-maxage=60, stale-while-revalidate=300`
//   - NO vendor fetch on this path: the quote is the shared cache + NSE
//     session; nothing observed renders Unavailable (C18). The drawer is
//     prefetched on hover, so this route must stay cheap.
import { NextRequest } from "next/server";
import { clientIp } from "@/lib/http/clientIp";
import { buildSnippet } from "@/lib/stocksUnified/server";
import { instrumentOrRefusal, refuseWhenRateLimited, sendJson, SU_CACHE_SNIPPET, SU_NO_STORE } from "@/lib/stocksUnified/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RATE_LIMIT = 120;
const RATE_WINDOW_S = 60;

export async function GET(req: NextRequest, { params }: { params: Promise<{ instrumentId: string }> }) {
  try {
    const refused = await refuseWhenRateLimited(`stocks-snippet:ip:${clientIp(req)}`, RATE_LIMIT, RATE_WINDOW_S);
    if (refused) return refused;
    const { instrumentId } = await params;
    const resolved = instrumentOrRefusal(instrumentId);
    if ("response" in resolved) return resolved.response;
    const snippet = await buildSnippet(resolved.instrument);
    return sendJson(snippet, 200, SU_CACHE_SNIPPET);
  } catch (error) {
    console.error("[/api/v1/stocks/snippet] failed:", error);
    return sendJson({ error: "Snippet unavailable" }, 503, SU_NO_STORE);
  }
}
