// app/api/v1/stocks/[instrumentId]/bundle/route.ts — stocks-unified-v2 §3C:
// the full 9-section dossier bundle.
//
//   GET /api/v1/stocks/:instrument_id/bundle
//   → { instrument, deck, quote, sma20, chart, fundamentals, financials,
//       shareholding, peers, rishi, evidence, capabilities, generated_at }
//
//   - bare ticker → 400, unknown canonical id → 404 (no-store)
//   - every section fails independently: a Yahoo outage yields
//     chart.status = "UNAVAILABLE" with the other sections intact — the
//     response is 200 and `no-store` so a retry can succeed (C18)
//   - a complete bundle → 200, `s-maxage=60, stale-while-revalidate=300`
//   - the hero quote and the highlighted peer row are ONE observation (§2)
import { NextRequest } from "next/server";
import { clientIp } from "@/lib/http/clientIp";
import { buildDossierBundle, SU_DOSSIER_CACHE_INCOMPLETE, SU_DOSSIER_CACHE_SUCCESS } from "@/lib/stocksUnified/server";
import { instrumentOrRefusal, refuseWhenRateLimited, sendJson, SU_NO_STORE } from "@/lib/stocksUnified/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RATE_LIMIT = 60;
const RATE_WINDOW_S = 60;

export async function GET(req: NextRequest, { params }: { params: Promise<{ instrumentId: string }> }) {
  try {
    const refused = await refuseWhenRateLimited(`stocks-bundle:ip:${clientIp(req)}`, RATE_LIMIT, RATE_WINDOW_S);
    if (refused) return refused;
    const { instrumentId } = await params;
    const resolved = instrumentOrRefusal(instrumentId);
    if ("response" in resolved) return resolved.response;
    const { bundle, complete } = await buildDossierBundle(resolved.instrument);
    return sendJson(bundle, 200, complete ? SU_DOSSIER_CACHE_SUCCESS : SU_DOSSIER_CACHE_INCOMPLETE);
  } catch (error) {
    console.error("[/api/v1/stocks/bundle] failed:", error);
    return sendJson({ error: "Dossier unavailable" }, 503, SU_NO_STORE);
  }
}
