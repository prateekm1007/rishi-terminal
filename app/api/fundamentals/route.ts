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

import { normalizeSymbolInput } from '@/lib/registry/validateInput'; // R5: unified input gate

export async function GET(req: NextRequest) {
  const symbol = req.nextUrl.searchParams.get("symbol")?.toUpperCase();
  const type = req.nextUrl.searchParams.get("type") || "fundamentals";

  if (!symbol) return NextResponse.json({ error: "symbol required" }, { status: 400 });
  if (normalizeSymbolInput(symbol) === null) return NextResponse.json({ error: "unknown symbol" }, { status: 400 });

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
    eps: stock.np && stock.sh ? Math.round((stock.np / stock.sh) * 100) / 100 : 0,
    // Y4 (Round 12): seed placeholder zeros are "unknown", not observations
    // — null them here so the live-overlay path can never launder a 0.0%
    // promoter or a 0.0x D/E into the UI as vendor data (Rule 3/16).
    marketCap: stock.mktcap || null,
    roe: stock.roe || 0,
    roce: stock.roce || 0,
    bookValue: stock.bvps || 0,
    dividendYield: 0,
    faceValue: 10,
    debtToEquity: stock.de || null,
    opm: stock.opm || 0,
    revCagr3y: stock.revcagr || 0,
    epsCagr: stock.epscagr || 0,
    promoterHolding: stock.promo || null,
    fcf: 0,
    roa: 0,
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
  try {
    const { symbols } = await req.json();
    if (!Array.isArray(symbols) || symbols.length === 0) {
      return NextResponse.json({ error: 'Invalid symbols' }, { status: 400 });
    }

    const result: Record<string, unknown> = {};
    const toFetch: string[] = [];

    for (const sym of symbols) {
      const upper = sym.toUpperCase();
      const cached = getCached(`fund:${upper}`);
      if (cached) result[upper] = { ...cached, fromCache: true };
      else toFetch.push(upper);
    }

    await Promise.allSettled(
      toFetch.map(async (sym) => {
        const live = await fetchFullFundamentals(sym);
        if (live) {
          setCache(`fund:${sym}`, live);
          result[sym] = live;
        } else {
          const stock = STOCKS[sym];
          if (stock) {
            result[sym] = {
              symbol: sym,
              pe: stock.pe ?? 0,
              eps: 0,
              // Y4: seed placeholder zeros -> null (see the GET fallback).
              marketCap: stock.mktcap || null,
              roe: stock.roe ?? 0,
              roce: stock.roce ?? 0,
              bookValue: stock.bvps ?? 0,
              dividendYield: 0,
              faceValue: 10,
              debtToEquity: stock.de || null,
              opm: stock.opm ?? 0,
              revCagr3y: stock.revcagr ?? 0,
              epsCagr: stock.epscagr ?? 0,
              promoterHolding: stock.promo || null,
              fcf: stock.fcf ?? 0,
              roa: 0,
              // Seed fallback — no provable capture date (R1), never `now`.
              lastUpdated: null,
              source: "static",
            };
          }
        }
      })
    );

    return NextResponse.json(result, {
      headers: { 'Cache-Control': 'public, s-maxage=86400' },
    });
  } catch (err) {
    // Rule 10 (R9 §18): generic outward, detailed inward — the previous body
    // leaked `details: (err as Error).message` (scrape/upstream exception
    // text) to the client.
    console.error('[/api/fundamentals] fetch failed:', err);
    return NextResponse.json({ error: 'Failed' }, { status: 500 });
  }
}