// app/api/v1/stocks/[instrumentId]/rishi-wisdom/ask/route.ts —
// stocks-unified-v9 §5/§6: the Rishi Wisdom Council's ask endpoint.
//
//   POST /api/v1/stocks/:instrument_id/rishi-wisdom/ask
//        { mode: "single" | "council", persona_id?, group, question }
//   → a strictly validated five-field reply (framework · methodology ·
//     inputs used · evidence cited · clear limitations)
//
//   - the instrument comes from the PATH; the body cannot name another
//     stock, so one instrument's stalwarts can never answer for another (P0-1)
//   - the reply is ASSEMBLED from this instrument's own bundle — its registry
//     row, its numbers, its evidence, a fixed disclaimer. No model is called,
//     so nothing in a reply can be invented and no quota is spent
//   - P0-1: no framework evaluated on this instrument's observed data → 422
//     WISDOM_UNAVAILABLE (the surface keeps its disabled state)
//   - the reply is parsed through the strict wire schema before it leaves;
//     a reply that fails it is a 502, never a partially-valid body
import { NextRequest } from "next/server";
import { clientIp } from "@/lib/http/clientIp";
import { buildWisdomReply } from "@/lib/stocksUnified/server";
import { instrumentOrRefusal, refuseWhenRateLimited, sendJson, SU_NO_STORE, wisdomBodySchema } from "@/lib/stocksUnified/http";
import { WisdomAnswerSchema } from "@/lib/stocksUnified/wisdomSchema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RATE_LIMIT = 30;
const RATE_WINDOW_S = 60;

export async function POST(req: NextRequest, { params }: { params: Promise<{ instrumentId: string }> }) {
  try {
    const refused = await refuseWhenRateLimited(`stocks-wisdom:ip:${clientIp(req)}`, RATE_LIMIT, RATE_WINDOW_S);
    if (refused) return refused;
    const { instrumentId } = await params;
    const resolved = instrumentOrRefusal(instrumentId);
    if ("response" in resolved) return resolved.response;

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return sendJson({ error: "Invalid request body" }, 400, SU_NO_STORE);
    }
    const parsed = wisdomBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      console.warn("[/api/v1/stocks/rishi-wisdom/ask] invalid body:", parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ").slice(0, 300));
      return sendJson({ error: "Invalid request body" }, 400, SU_NO_STORE);
    }

    const reply = await buildWisdomReply(resolved.instrument, parsed.data);
    if (reply.status !== 200) return sendJson(reply.body, reply.status, SU_NO_STORE);

    const checked = WisdomAnswerSchema.safeParse(reply.answer);
    if (!checked.success) {
      console.error("[/api/v1/stocks/rishi-wisdom/ask] reply failed the five-field contract:", checked.error.issues.map((i) => i.path.join(".")).join(","));
      return sendJson({ error: "Wisdom reply unavailable" }, 502, SU_NO_STORE);
    }
    return sendJson(checked.data, 200, SU_NO_STORE);
  } catch (error) {
    console.error("[/api/v1/stocks/rishi-wisdom/ask] failed:", error);
    return sendJson({ error: "Wisdom reply unavailable" }, 503, SU_NO_STORE);
  }
}
