// app/api/v1/stocks/[instrumentId]/chat/route.ts — stocks-unified-v2 §3F:
// grounded research chat, scoped to ONE canonical instrument.
//
//   POST /api/v1/stocks/:instrument_id/chat   { personaId, message, history? }
//
//   - the instrument comes from the PATH; the client can never choose the
//     subject — the symbol is bound server-side into the chat request (C2/C7)
//   - SERVER-SIDE HISTORY GATE (mandatory): when no timeframe carries verified
//     bars the route answers 422 INSUFFICIENT_HISTORY and nothing is generated
//   - a refused gate is `no-store`; the body is zod-validated before any work
//   - allowed requests are forwarded to the ONE chat implementation
//     (/api/chat) on this origin with the registry symbol attached — there is
//     no second prompt, persona or quota path here
import { NextRequest } from "next/server";
import { clientIp } from "@/lib/http/clientIp";
import { historyGate } from "@/lib/stocksUnified/server";
import { chatBodySchema, instrumentOrRefusal, refuseWhenRateLimited, sendJson, SU_NO_STORE } from "@/lib/stocksUnified/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RATE_LIMIT = 12;
const RATE_WINDOW_S = 60;
/** The chat route's own upstream budget; the forward is cut if it exceeds this. */
const FORWARD_TIMEOUT_MS = 60_000;
const FORWARD_HEADERS = ["cookie", "authorization", "x-forwarded-for", "x-real-ip", "accept-language"] as const;

export async function POST(req: NextRequest, { params }: { params: Promise<{ instrumentId: string }> }) {
  try {
    const refused = await refuseWhenRateLimited(`stocks-chat:ip:${clientIp(req)}`, RATE_LIMIT, RATE_WINDOW_S);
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
    const parsed = chatBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      console.warn("[/api/v1/stocks/chat] invalid body:", parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ").slice(0, 300));
      return sendJson({ error: "Invalid request body" }, 400, SU_NO_STORE);
    }

    // §3F: the gate reads VERIFIED history, never a declared capability.
    const gate = await historyGate(resolved.instrument);
    if (!gate.allowed) return sendJson(gate.body, gate.status, SU_NO_STORE);

    const headers: Record<string, string> = { "content-type": "application/json", accept: "application/json" };
    for (const h of FORWARD_HEADERS) {
      const v = req.headers.get(h);
      if (v) headers[h] = v;
    }
    if (!headers["x-forwarded-for"]) headers["x-forwarded-for"] = clientIp(req);
    const upstream = new URL("/api/chat", req.nextUrl.origin);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FORWARD_TIMEOUT_MS);
    req.signal.addEventListener("abort", () => controller.abort(), { once: true });
    try {
      const upstreamRes = await fetch(upstream, {
        method: "POST",
        headers,
        body: JSON.stringify({ ...parsed.data, symbol: resolved.instrument.symbol }),
        signal: controller.signal,
        cache: "no-store",
      });
      const text = await upstreamRes.text();
      return new Response(text, {
        status: upstreamRes.status,
        headers: { "content-type": upstreamRes.headers.get("content-type") ?? "application/json", "cache-control": "no-store" },
      });
    } catch (error) {
      console.error("[/api/v1/stocks/chat] forward failed:", error instanceof Error ? error.name : error);
      return sendJson({ error: "Chat unavailable" }, 503, SU_NO_STORE);
    } finally {
      clearTimeout(timer);
    }
  } catch (error) {
    console.error("[/api/v1/stocks/chat] failed:", error);
    return sendJson({ error: "Chat unavailable" }, 503, SU_NO_STORE);
  }
}
