// app/api/fundamentals/route.ts
// Live fundamentals endpoint (Screener.in, Yahoo fallback for the
// fundamentals type). F001 2026-12-22: the quarterly/shareholding types
// NO LONGER have a synthetic fallback — when live data is unavailable
// they return 503 with empty arrays and Cache-Control: no-store, and
// the response is never cached (the old path invented four quarters
// from annual rev*0.25 arithmetic and FII/DII figures out of thin air,
// then cached the fabrication for 24h).

import { NextRequest, NextResponse } from "next/server";
import { fetchFullFundamentals, fetchLiveQuarterly, fetchLiveShareholding } from "@/lib/liveFundamentals";
import { STOCKS } from "@/data/stocks/index";
import { parseSymbolsBody, normalizeSymbolInput } from "@/lib/registry/validateInput";
import { checkRateLimit } from "@/lib/rateLimit";
import { clientIp } from "@/lib/http/clientIp";

// F002 (2026-12-22): input + abuse lockdown, same discipline as
// /api/prices/batch (R5/R6) which this route was missing:
//   - GET: registry-gated symbol (existing) + persistent per-IP rate limit.
//   - POST: parsed body ONLY via parseSymbolsBody (strings, registry,
//     dedup, batch cap 50 — {"symbols":[1]} is a 400, not a 500),
//     the same per-IP rate limit, and a bounded concurrency pool for
//     upstream fetches (the old Promise.allSettled fired one unbounded
//     fan-out per request: 300 fake symbols = 300 simultaneous scrapes).
const RATE_LIMIT_MAX = 60;          // requests per IP per window…
const RATE_LIMIT_WINDOW = 60;       // …seconds (matches /api/prices/batch)
const FETCH_POOL = 8;               // max concurrent upstream fetches per request

// SEC-IP (2026-12-24): the local resolver took the FIRST x-forwarded-for
// entry — the caller-controlled one — so a rotating fake prefix minted
// unlimited `data:ip:*` buckets on both verbs. It now comes from the ONE
// shared helper (lib/http/clientIp: last entry, the trusted-proxy hop),
// the same semantics app/api/chat documents and pins.


/** Bounded pool: runs jobs with at most `size` in flight (F002). */
async function pooledMap<T>(
  items: readonly string[],
  size: number,
  job: (item: string) => Promise<T>,
): Promise<T[]> {
  const out: T[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (true) {
      const i = next++;
      if (i >= items.length) return;
      out[i] = await job(items[i]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker));
  return out;
}

// R4: cached payloads are opaque JSON snapshots — they are only ever
// re-serialised on hit, never field-read, so `unknown` is the honest type.
const cache = new Map<string, { data: unknown; cachedAt: number }>();
const CACHE_TTL = 1000 * 60 * 60 * 24; // 24 hours

function getCached(symbol: string) {
  const entry = cache.get(symbol);
  if (!entry) return null;
  if (Date.now() - entry.cachedAt > CACHE_TTL) { cache.delete(symbol); return null; }
  return entry.data;
}

function setCache(symbol: string, data: unknown) {
  cache.set(symbol, { data, cachedAt: Date.now() });
}

export async function GET(req: NextRequest) {
  const symbol = req.nextUrl.searchParams.get("symbol")?.toUpperCase();
  const type = req.nextUrl.searchParams.get("type") || "fundamentals";

  if (!symbol) return NextResponse.json({ error: "symbol required" }, { status: 400 });
  if (normalizeSymbolInput(symbol) === null) return NextResponse.json({ error: "unknown symbol" }, { status: 400 });

  // F002: persistent per-IP rate limit (fails open; validation remains the
  // hard bound — same semantics as /api/prices/batch).
  const rl = await checkRateLimit(`data:ip:${clientIp(req)}`, RATE_LIMIT_MAX, RATE_LIMIT_WINDOW);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const cacheKey = `${symbol}:${type}`;
  const cached = getCached(cacheKey);
  if (cached) {
    return NextResponse.json({ ...cached, fromCache: true }, {
      headers: { "Cache-Control": "public, s-maxage=86400" },
    });
  }

  if (type === "quarterly") {
    // F001: live or unavailable — never fabricated. Unavailable is
    // 503 + empty arrays + no-store, and is not cached.
    const live = await fetchLiveQuarterly(symbol);
    if (live) {
      setCache(cacheKey, live);
      return NextResponse.json(live);
    }
    return NextResponse.json(
      { symbol, quarters: [], available: false, reason: "live source unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (type === "shareholding") {
    // F001: live or unavailable — never fabricated (the old synthetic
    // history computed public = 100 - promo - invented FII - invented
    // DII, which produced negative public holdings for high-promoter
    // stocks like TCS).
    const live = await fetchLiveShareholding(symbol);
    if (live) {
      setCache(cacheKey, live);
      return NextResponse.json(live);
    }
    return NextResponse.json(
      { symbol, history: [], available: false, reason: "live source unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }

  // Default: fundamentals
  const live = await fetchFullFundamentals(symbol);
  if (live) {
    setCache(cacheKey, live);
    return NextResponse.json(live);
  }

  // Fallback: static
  const stock = STOCKS[symbol];
  if (!stock) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const staticData = {
    symbol,
    pe: stock.pe || 0,
    // D1 (Round 61): the seed has NO sourced EPS. The old np/sh derivation
    // (Math.round((np/sh)*100)/100) disagreed with the record's own
    // price/pe by >10% in 821/825 complete records — the np/sh units are
    // not reconcilable with price, so the ratio invents a number instead
    // of recovering one. Consultant P0 "Data Truth": with no sourced
    // reference, null is the sanctioned option (Rule 3/16 — "—" in UI).
    // The LIVE overlay path keeps real values (lib/liveFundamentals.ts).
    eps: null,
    // Y4 (Round 12): seed placeholder zeros are "unknown", not observations
    // — null them here so the live-overlay path can never launder a 0.0%
    // promoter or a 0.0x D/E into the UI as vendor data (Rule 3/16).
    marketCap: stock.mktcap || null,
    roe: stock.roe || 0,
    roce: stock.roce || 0,
    bookValue: stock.bvps || 0,
    // F006: quantities the seed does not contain are null (unknown),
    // never fabricated 0s (C1/rules 3/16) — the consumer renders "—".
    dividendYield: null,
    faceValue: 10,
    debtToEquity: stock.de || null,
    opm: stock.opm || 0,
    revCagr3y: stock.revcagr || 0,
    epsCagr: stock.epscagr || 0,
    promoterHolding: stock.promo || null,
    fcf: null,
    roa: null,
    // Static SEED fallback: R1 — the seed dataset has no provable capture
    // date, so it may never claim one (the old `now` stamp was a double
    // violation: fabricated observation time ON seed data).
    lastUpdated: null,
    source: "static",
  };
  setCache(cacheKey, staticData);
  return NextResponse.json(staticData);
}

export async function POST(req: NextRequest) {
  // F002: rate limit FIRST (per-IP, persistent limiter, fails open).
  const rl = await checkRateLimit(`data:ip:${clientIp(req)}`, RATE_LIMIT_MAX, RATE_LIMIT_WINDOW);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  // F002: parsed-and-validated body ONLY. parseSymbolsBody enforces:
  // array-of-strings ({"symbols":[1]} → 400 "symbols must be strings"),
  // registry resolution (fake symbols → 400), dedup, and the batch cap
  // (50 — oversized → 400 naming the limit).
  let parsedBody: { ok: true; symbols: string[] } | { ok: false; status: 400; error: string };
  try {
    const raw: unknown = await req.json();
    parsedBody = parseSymbolsBody(raw);
  } catch {
    // Unparseable JSON body — generic 400, detail logged server-side only.
    console.error("[/api/fundamentals] unparseable body");
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (!parsedBody.ok) {
    return NextResponse.json({ error: parsedBody.error }, { status: 400 });
  }

  const symbols = parsedBody.symbols;
  const result: Record<string, unknown> = {};

  // F002: bounded concurrency — never more than FETCH_POOL upstream
  // fetches in flight for one request (the old Promise.allSettled ran
  // one fetch per symbol simultaneously).
  await pooledMap(symbols, FETCH_POOL, async (sym) => {
    const cacheKey = `fund:${sym}`;
    const cached = getCached(cacheKey);
    if (cached) { result[sym] = { ...cached, fromCache: true }; return; }

    const live = await fetchFullFundamentals(sym);
    if (live) {
      setCache(cacheKey, live);
      result[sym] = live;
      return;
    }
    const stock = STOCKS[sym];
    if (stock) {
      result[sym] = {
        symbol: sym,
        pe: stock.pe ?? 0,
        // D1 (Round 61): same contract as the GET fallback — the seed has
        // no sourced EPS, so the batch path serves null (never the old
        // hardcoded 0, which was an observation nobody made).
        eps: null,
        // Y4: seed placeholder zeros -> null (see the GET fallback).
        marketCap: stock.mktcap || null,
        roe: stock.roe ?? 0,
        roce: stock.roce ?? 0,
        bookValue: stock.bvps ?? 0,
        // F006: same contract as GET — quantities the seed does not
        // contain are null (unknown), never fabricated 0s (C1/rules
        // 3/16) — the consumer renders "—".
        dividendYield: null,
        faceValue: 10,
        debtToEquity: stock.de || null,
        opm: stock.opm ?? 0,
        revCagr3y: stock.revcagr ?? 0,
        epsCagr: stock.epscagr ?? 0,
        promoterHolding: stock.promo || null,
        fcf: null,
        roa: null,
        // Seed fallback — no provable capture date (R1), never `now`.
        lastUpdated: null,
        source: "static",
      };
    }
  });

  return NextResponse.json(result, {
    headers: { "Cache-Control": "public, s-maxage=86400" },
  });
}
