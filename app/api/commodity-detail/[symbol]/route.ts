// app/api/commodity-detail/[symbol]/route.ts — v8.8.4 Commodity instrument
// research workspace contract.
//
//   GET /api/commodity-detail/<SYMBOL>?tf=<TIMEFRAMES>
//   → { instrument, quote, price_series, technicals, volume, range_52w,
//       contract_label, unavailable, evidence, generated_at }
//
//   - input gates BEFORE any upstream call: malformed symbol → 400, an
//     unknown or non-commodity symbol → 404, a bad tf → 400 (zod) — all
//     `Cache-Control: no-store`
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
// All logic lives in lib/commodityDetail/bundle.ts (unit-tested with an
// injected fetch); this file only gates, calls and responds — the same
// shape as the sibling /api/stock-detail route.
import { NextRequest, NextResponse } from "next/server";
import { symbolBelongsToAsset } from "@/lib/bars/instrument";
import { COMMODITIES } from "@/data/markets";
import { clientIp } from "@/lib/http/clientIp";
import { normalizeSymbolInput } from "@/lib/registry/validateInput"; // R5: the single symbol gate
import { checkRateLimit } from "@/lib/rateLimit";
import {
  CACHE_NO_STORE,
  assertCommoditySymbolIsolation,
  buildCommodityDetailBundle,
} from "@/lib/commodityDetail/bundle";
import { parseCommodityDetailRequest } from "@/lib/commodityDetail/instruments";
import { applyCanonicalQuote } from "@/lib/commodityDetail/canonicalQuote";
import { getCanonicalQuoteRow } from "@/lib/commodities/universeServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RATE_KEY = "commodity-detail:ip";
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
    const parsed = parseCommodityDetailRequest(raw, new URL(req.url).searchParams.get("tf"));
    if (!parsed.ok) {
      // generic outward, detailed inward (Rule 10)
      console.warn(`[/api/commodity-detail] rejected request: ${parsed.error} (len ${raw.length})`);
      return send({ error: parsed.error }, parsed.status, CACHE_NO_STORE);
    }
    // The registry gate is idempotent for a registry symbol — anything that
    // does not normalise back to itself is refused here, before the bundle.
    if (normalizeSymbolInput(parsed.symbol) !== parsed.symbol) {
      return send({ error: "Unknown symbol" }, 404, CACHE_NO_STORE);
    }
    // C34: the CLASS is pinned at the boundary — the symbol must be in the
    // commodity registry (not a stock, bond, index or FX ticker).
    const registrySymbols = new Set(COMMODITIES.map((c) => c.symbol));
    if (!registrySymbols.has(parsed.symbol) || !symbolBelongsToAsset("commodities", parsed.symbol)) {
      return send({ error: "Unknown symbol" }, 404, CACHE_NO_STORE);
    }

    const nowMs = Date.now();
    const [result, canonical] = await Promise.all([
      buildCommodityDetailBundle({ symbol: parsed.symbol, timeframe: parsed.timeframe, nowMs }),
      getCanonicalQuoteRow(parsed.symbol, nowMs).catch(() => null),
    ]);
    // Commodities unified v4: the bundle's quote block is bar-basis (last
    // daily close); the canonical quote-path observation is overlaid on it
    // so every consumer (storybook shell, v8.8.4 workspace, dossier) prints
    // the same price / % / stamp as the screener. Bars and indicators stay
    // the bundle's own. A missing canonical row leaves the bundle untouched.
    if (result.httpStatus === 200 && canonical) {
      result.bundle = applyCanonicalQuote(result.bundle, canonical);
    }
    if (result.httpStatus === 200) {
      // C34: refuse to serve a bundle with any record bound to another symbol.
      assertCommoditySymbolIsolation(result.bundle, parsed.symbol);
    }
    return send(result.bundle, result.httpStatus, result.cacheControl);
  } catch (error) {
    console.error("[/api/commodity-detail] failed:", error);
    return send({ error: "Commodity detail unavailable" }, 503, CACHE_NO_STORE);
  }
}
