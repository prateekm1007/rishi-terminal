// app/api/stock-detail/[symbol]/route.ts — v88 stock-detail contract.
//
//   GET /api/stock-detail/<SYMBOL>?tf=<TIMEFRAMES>
//   → { instrument, quote, range, price_series, technicals, evidence, generated_at }
//
//   - input gates BEFORE any upstream call: malformed symbol → 400, an
//     unknown or non-stock symbol → 404, a bad tf → 400 (zod) — all no-store
//   - success → 200, `Cache-Control: s-maxage=60, stale-while-revalidate=300`
//     (Yahoo is a DELAYED transport — the bundle is labelled DELAYED/STALE,
//     never LIVE)
//   - upstream failure (5xx, timeout, malformed payload, close-only, another
//     instrument) → 503, `Cache-Control: no-store`, every dependent section an
//     explicit UNAVAILABLE state, no numbers (C2/C18)
//   - symbol isolation (C34): the bundle is asserted server-side — a nested
//     record bound to another symbol throws and answers 503, no numbers
//   - errors are generic outward, detailed inward (server log only)
//
// All logic lives in lib/stockDetail/bundle.ts (unit-tested with a mocked
// fetch); this file only gates, calls and responds.
import { NextRequest, NextResponse } from "next/server";
import { clientIp } from "@/lib/http/clientIp";
import { normalizeSymbolInput } from "@/lib/registry/validateInput"; // R5: the single symbol gate
import { checkRateLimit } from "@/lib/rateLimit";
import {
  CACHE_NO_STORE,
  assertSymbolIsolation,
  buildStockDetailBundle,
  parseStockDetailRequest,
} from "@/lib/stockDetail/bundle";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RATE_KEY = "stock-detail:ip";
const RATE_LIMIT = 60;
const RATE_WINDOW_S = 60;

function send(body: unknown, status: number, cacheControl: string): NextResponse {
  return NextResponse.json(body, { status, headers: { "Cache-Control": cacheControl } });
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ symbol: string }> },
) {
  try {
    // R6 persistent per-IP rate limit (fails open), like every Yahoo proxy.
    const rl = await checkRateLimit(`${RATE_KEY}:${clientIp(req)}`, RATE_LIMIT, RATE_WINDOW_S);
    if (!rl.allowed) return send({ error: "Too many requests" }, 429, CACHE_NO_STORE);

    const { symbol: raw } = await params;
    const parsed = parseStockDetailRequest(raw, new URL(req.url).searchParams.get("tf"));
    if (!parsed.ok) {
      // generic outward, detailed inward (Rule 10)
      console.warn(`[/api/stock-detail] rejected request: ${parsed.error} (len ${raw.length})`);
      return send({ error: parsed.error }, parsed.status, CACHE_NO_STORE);
    }
    // R5: the gate is idempotent for a registry symbol — anything that does not
    // normalise back to itself is refused here, before the bundle builder.
    if (normalizeSymbolInput(parsed.symbol) !== parsed.symbol) {
      return send({ error: "Unknown symbol" }, 404, CACHE_NO_STORE);
    }

    const result = await buildStockDetailBundle({
      symbol: parsed.symbol,
      timeframe: parsed.timeframe,
      nowMs: Date.now(),
    });
    if (result.httpStatus === 200) {
      // C34: refuse to serve a bundle with any record bound to another symbol.
      assertSymbolIsolation(result.bundle, parsed.symbol);
    }
    return send(result.bundle, result.httpStatus, result.cacheControl);
  } catch (error) {
    console.error("[/api/stock-detail] failed:", error);
    return send({ error: "Stock detail unavailable" }, 503, CACHE_NO_STORE);
  }
}
