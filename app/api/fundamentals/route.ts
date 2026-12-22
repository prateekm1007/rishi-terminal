// app/api/fundamentals/route.ts
// Live fundamentals endpoint with Screener.in + Yahoo fallback
// Cache: 24 hours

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
    const live = await fetchLiveQuarterly(symbol);
    if (live) {
      setCache(cacheKey, live);
      return NextResponse.json(live);
    }

    // F001: no live quarterly data → explicit unavailable state with an
    // empty series. The old fallback fabricated four FY23–FY24 "quarters"
    // from annual seed numbers (source "generated") — Rule 4/16 + C1: if
    // it cannot be sourced, the series is empty and the status says so.
    // NOT cached (server-side or proxy): caching "we have nothing" would
    // freeze the refusal for the TTL and hide upstream recovery.
    return NextResponse.json(
      { symbol, quarters: [], status: "UNAVAILABLE" },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  if (type === "shareholding") {
    const live = await fetchLiveShareholding(symbol);
    if (live) {
      setCache(cacheKey, live);
      return NextResponse.json(live);
    }

    // F001: no live shareholding data → explicit unavailable state with
    // an empty history. The old fallback invented a 4-period pattern with
    // hard-coded FII/DII/public splits (TCS public: -15.3%) — Rule 4/16.
    // NOT cached: same reasoning as the quarterly branch.
    return NextResponse.json(
      { symbol, history: [], status: "UNAVAILABLE" },
      { headers: { "Cache-Control": "no-store" } },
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