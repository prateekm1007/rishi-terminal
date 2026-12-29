// app/api/v1/bars/route.ts — P3-BARS-REPLAY: strictly closed intraday bars.
//
//   GET /api/v1/bars?asset=stocks|crypto|forex|commodities|bonds&symbol=SYM
//                 &tf=10m|15m|30m|1H|4H[&from=ISO][&to=ISO]
//   → { symbol, tf, source: "delayed"|"unavailable", sourceLabel,
//       bars: [{ ts, label, o, h, l, c, v, event? }] }
//
//   - default depth: the NSE session 09:15–15:30 IST for equities, a rolling
//     6h+ for 24/7 classes; every bar has fully ELAPSED (lib/bars/rollup)
//   - the Yahoo transport is DELAYED data — this route has no realtime
//     transport and never labels a Yahoo payload realtime
//   - upstream failure / empty payload / schema failure → source
//     "unavailable", bars [] — never partial data, never a fallback series,
//     never cached (C18)
//   - an unmapped intraday instrument (every bond registry symbol — the yield
//     is a level, not a price series) → "unavailable", no upstream call
//   - invalid params → 400 generic; the detail goes to the server log only
import { NextRequest, NextResponse } from "next/server";
import { symbolBelongsToAsset } from "@/lib/bars/instrument";
import { barsQuerySchema } from "@/lib/bars/params";
import { rollupLabelled } from "@/lib/bars/rollup";
import {
  NO_INTRADAY_LABEL,
  UPSTREAM_UNAVAILABLE_LABEL,
  yahooSourceLabel,
  type BarsResponse,
  type BarsSource,
} from "@/lib/bars/types";
import { defaultWindow, explicitWindow, minuteBucket } from "@/lib/bars/window";
import { BarsUnavailableError, fetchYahoo5mBars } from "@/lib/bars/yahooBars";
import { clientIp } from "@/lib/http/clientIp";
import { yahooIntradayTicker } from "@/lib/registry/yahooTicker";
import { normalizeSymbolInput } from "@/lib/registry/validateInput";
import { checkRateLimit } from "@/lib/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RATE_KEY = "bars:ip";
const RATE_LIMIT = 60;
const RATE_WINDOW_S = 60;
/** Delimited: public, 60 s — the same short horizon as the in-process cache. */
const DELAYED_CACHE = "public, max-age=0, s-maxage=60, stale-while-revalidate=60";
/** An unavailable state is not a cacheable observation (C18). */
const NO_STORE = "no-store";

function send(body: unknown, status: number, cacheControl: string): NextResponse {
  return NextResponse.json(body, { status, headers: { "Cache-Control": cacheControl } });
}

export async function GET(req: NextRequest) {
  try {
    // R6 persistent per-IP rate limit (fails open), like /api/history.
    const rl = await checkRateLimit(`${RATE_KEY}:${clientIp(req)}`, RATE_LIMIT, RATE_WINDOW_S);
    if (!rl.allowed) return send({ error: "Too many requests" }, 429, NO_STORE);

    const { searchParams } = new URL(req.url);
    const parsed = barsQuerySchema.safeParse(Object.fromEntries(searchParams));
    if (!parsed.success) {
      // generic outward, detailed inward (Rule 10)
      console.warn(
        "[/api/v1/bars] invalid params:",
        parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ").slice(0, 300),
      );
      return send({ error: "Invalid parameters" }, 400, NO_STORE);
    }
    const q = parsed.data;

    // R5: the single symbol gate — nothing reaches an upstream URL unvalidated.
    const symbol = normalizeSymbolInput(q.symbol);
    // C34: the symbol must belong to the asset class it was requested under.
    if (!symbol || !symbolBelongsToAsset(q.asset, symbol)) {
      console.warn(`[/api/v1/bars] rejected symbol (len ${q.symbol.length}) for asset ${q.asset}`);
      return send({ error: "Invalid parameters" }, 400, NO_STORE);
    }

    const unavailable = (label: string): BarsResponse => ({
      symbol,
      tf: q.tf,
      source: "unavailable" as BarsSource,
      sourceLabel: label,
      bars: [],
    });

    // PR-L / C34: no mapped intraday instrument → the honest empty answer.
    const ticker = yahooIntradayTicker(q.asset, symbol);
    if (!ticker) return send(unavailable(NO_INTRADAY_LABEL), 200, NO_STORE);

    const nowMs = Date.now();
    const explicit = q.from !== undefined || q.to !== undefined;
    const window = explicit
      ? explicitWindow(q.asset, q.tf, q.from, q.to, nowMs)
      : defaultWindow(q.asset, q.tf, nowMs);

    let fetched;
    try {
      fetched = await fetchYahoo5mBars({
        ticker,
        fromMs: window.fromMs,
        toMs: window.toMs,
        nowMs,
        cacheKey: explicit ? undefined : `${q.asset}:${symbol}:${minuteBucket(nowMs)}`,
      });
    } catch (e) {
      // Upstream failure, empty payload, schema failure — no numbers, no caching.
      console.error(
        `[/api/v1/bars] ${q.asset} ${symbol} ${q.tf} unavailable:`,
        e instanceof BarsUnavailableError ? `${e.reason}: ${e.message}` : e,
      );
      return send(unavailable(UPSTREAM_UNAVAILABLE_LABEL), 200, NO_STORE);
    }

    // The closed rule is judged at the OBSERVATION time: a cached fetch is
    // never re-read as if it were fresher than when it was observed.
    const bars = rollupLabelled(fetched.bars, q.tf, {
      asset: q.asset,
      nowMs: Math.min(nowMs, fetched.fetchedAtMs),
      fromMs: window.fromMs,
      toMs: window.toMs,
    });
    return send(
      { symbol, tf: q.tf, source: "delayed", sourceLabel: yahooSourceLabel(q.tf), bars },
      200,
      DELAYED_CACHE,
    );
  } catch (error) {
    console.error("[/api/v1/bars] failed:", error);
    return send({ error: "Bars request failed" }, 500, NO_STORE);
  }
}
