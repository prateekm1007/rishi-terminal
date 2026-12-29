export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { fetchLivePrice, unavailablePriceEntry } from "@/lib/livePrice";
import { isEquitySymbol, serveQuote, QUOTE_FRESH_WINDOW_S } from "@/lib/quotePath";
import { writeObservationQuote } from "@/lib/quoteCache";
import { readMoversSnapshot } from "@/lib/movers/store";
import { gateSnapshotToSession } from "@/lib/movers/sessionGate";
import { resolveSymbolQuote, sessionCandidateFor } from "@/lib/quoteResolution";
import { fillMissingQuotes } from "@/lib/ingest/liveQuoteFill";
import { normalizeSymbolInput, parseSymbolsList } from "@/lib/registry/validateInput";
import { checkRateLimit } from "@/lib/rateLimit";
import {
  recordAppRequest,
  recordAppRequestDone,
  recordServe,
  type ServeEvent,
} from "@/lib/health/measurement";

/** T59.2: classify a served entry by its provenance status. */
function serveKind(status: unknown): ServeEvent["servedFrom"] {
  switch (status) {
    case "LIVE": return "live";
    case "CACHED": return "cache-replay";
    case "DELAYED":
    case "RESEARCH": return "cache-replay";
    case "STATIC": return "static-reference";
    case "DERIVED": return "derived";
    default: return "unavailable";
  }
}

const DEFAULT_SYMBOLS = [
  "NIFTY50","SENSEX","BANK_NIFTY",
  "BTC","ETH","SOL","BNB",
  "GOLD","SILVER","WTI","BRENT",
  "USD/INR","EUR/INR","GBP/INR",
  "TCS","RELIANCE","INFY","WIPRO",
];

export async function GET(req: NextRequest) {
  try {
    // R6 persistent per-IP rate limit (fails open — the validation gate and
    // upstream quotas remain the hard bounds).
    const rl = await checkRateLimit(`data:ip:${clientIp(req)}`, 120, 60);
    if (!rl.allowed) {
      return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
    }

    const { searchParams } = new URL(req.url);
    const sym = (searchParams.get("symbol") ?? "").trim();
    const syms = (searchParams.get("symbols") ?? "").trim();

    // R5: registry/allow-list gate — unauthenticated data proxy; arbitrary
    // symbols are rejected with 400 before any upstream call.
    let list: string[];
    if (sym) {
      const n = normalizeSymbolInput(sym);
      if (n === null) {
        return NextResponse.json({ error: `Unknown symbol: ${sym.slice(0, 20)}` }, { status: 400 });
      }
      list = [n];
    } else if (syms) {
      const parsed = parseSymbolsList(syms);
      if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
      list = parsed.symbols;
    } else {
      list = DEFAULT_SYMBOLS;
    }

    // T59.2: application request, counted separately from upstream work.
    // Corrective gate: the returned id attributes THIS request's wall time
    // to THIS event, even under concurrent same-endpoint requests.
    const appReqId = recordAppRequest('/api/prices', { symbols: list.length });

    const t0 = Date.now();

    // ── U2 (founder round 7): NSE-equity symbols serve from the SHARED
    // quote cache (lib/quotePath.serveQuote — state mapped to status
    // honestly; NSE market state rides additively so clients can see the
    // session). Non-equity classes keep the direct multi-source path.
    const t0Results = await Promise.allSettled(
      list.map(s => (isEquitySymbol(s) ? serveQuote(s) : fetchLivePrice(s)))
    );
    const prices: Record<string, { price?: number; change?: number | null; changePercent24h?: number | null; changeAbs?: number | null; source?: string; status?: string; observedAt?: string | null; lastUpdated?: string | null; checkedAt?: string }> = {};
    t0Results.forEach((r, i) => {
      const s = list[i];
      if (r.status === "fulfilled" && r.value) {
        prices[s] = r.value as unknown as typeof prices[string];
        recordServe('/api/prices', serveKind(r.value.status), 1);
      } else {
        // T57: honest unavailability — no zeros, no seed placeholders.
        // Phase 5.1: no fabricated observation timestamp either. There is
        // no observation, so lastUpdated is null; checkedAt is the time the
        // system decided it had nothing (decision time ≠ observation time).
        prices[s] = unavailablePriceEntry();
        recordServe('/api/prices', 'unavailable', 1);
      }
    });

    // FOUNDER ORDER 2026-12-29 (data-wiring audit): write genuine
    // non-equity observations (crypto, indices, commodities) into the
    // shared quote cache. The direct fetchLivePrice path never wrote them,
    // so the SSR snapshot peeked an older cached row while the fresh
    // read-through (e.g. CoinMarketCap) never landed — the same symbol
    // rendered two different prices on one page. The write is bounded
    // (LIVE/CACHED observations only, never STATIC/DERIVED, never
    // throws) and keeps the cache the ONE source the SSR peek reads.
    if (list.some((s) => !isEquitySymbol(s))) {
      await Promise.all(
        list
          .filter((s) => !isEquitySymbol(s))
          .map((s) => {
            const entry = prices[s];
            const currency =
              entry && typeof entry.source === "string" && (entry.source === "coinmarketcap" || entry.source.startsWith("coingecko"))
                ? "USD"
                : "INR";
            // Only genuine observations carry a usable price; the helper
            // re-checks status/observedAt and never writes anything else.
            if (!entry || typeof entry.price !== "number" || !Number.isFinite(entry.price) || entry.price <= 0) {
              return Promise.resolve();
            }
            return writeObservationQuote(
              s,
              {
                price: entry.price,
                change: entry.change ?? null,
                changeAbs: entry.changeAbs ?? null,
                changePercent24h: entry.changePercent24h ?? null,
                source: entry.source ?? "unknown",
                status: entry.status ?? undefined,
                observedAt: entry.observedAt ?? null,
              },
              { currency },
            );
          }),
      );
    }

    // ── AUDIT 2026-12-27 (P0): ONE price per symbol, on every surface.
    // Production served ADANIENT ₹2,286.8 on the homepage (NSE session
    // snapshot) and ₹2,674.5 through this route (a Yahoo observation a month
    // older). The client hook overwrites the SSR value with this route's
    // answer, so the rule has to live here too: newest timestamped
    // observation wins, ties go to the licensed NSE transport, and the winner
    // keeps its own source and as-of. Best-effort: a snapshot read failure
    // leaves the cache answer untouched (never a fabricated improvement).
    if (list.some((s) => isEquitySymbol(s))) {
      try {
        const gated = gateSnapshotToSession(await readMoversSnapshot());
        const nowMs = Date.now();
        for (const symbol of list) {
          if (!isEquitySymbol(symbol)) continue;
          const current = prices[symbol];
          const session = sessionCandidateFor(symbol, gated.snapshot);
          if (!session) continue;
          const resolved = resolveSymbolQuote(
            {
              session,
              cache:
                current && typeof current.price === "number"
                  ? {
                      value: current.price,
                      asOf: current.observedAt ?? current.lastUpdated ?? null,
                      source: current.source ?? null,
                    }
                  : null,
            },
            { nowMs, freshWindowS: QUOTE_FRESH_WINDOW_S },
          );
          if (resolved.authority !== "nse" || resolved.value === null) continue;
          prices[symbol] = {
            ...current,
            price: resolved.value,
            source: resolved.source ?? current.source,
            status: resolved.status === "fresh" ? "LIVE" : "CACHED",
            observedAt: resolved.asOf,
            lastUpdated: resolved.asOf,
            changeAbs: session.changeAbs ?? current.changeAbs ?? null,
            change: session.changePct ?? current.change ?? null,
            changePercent24h: session.changePct ?? current.changePercent24h ?? null,
          };
          recordServe('/api/prices', 'cache-replay', 0);
        }
      } catch {
        // No session snapshot: the cache answer stands, labelled with its own
        // (older) observation time. Nothing is invented.
      }
    }

    // Founder override 2026-12-28: fill remaining holes from the six
    // runtime provider keys. Research-only tiers stay behind
    // ALLOW_RESEARCH_ONLY_FEEDS / DATA_MODE=prototype. Failures leave —.
    {
      const filled = await fillMissingQuotes(prices, list);
      Object.assign(prices, filled);
    }

    const wallMs = Date.now() - t0;
    recordAppRequestDone(appReqId, wallMs);

    // If single symbol requested, return unwrapped object (not Record)
    if (sym && list.length === 1) {
      const singlePrice = prices[list[0]] ?? null;
      return NextResponse.json(singlePrice, {
        headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60" },
      });
    }

    // Multi-symbol: return Record
    return NextResponse.json(prices, {
      headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60" },
    });
  } catch (error) {
    console.error("[/api/prices] error:", error);
    return NextResponse.json({ error: "Failed to fetch prices" }, { status: 500 });
  }
}
function clientIp(req: NextRequest): string {
  const fwd = req.headers.get('x-forwarded-for');
  if (fwd) {
    const parts = fwd.split(',').map(s => s.trim()).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  return req.headers.get('x-real-ip') ?? 'unknown';
}
