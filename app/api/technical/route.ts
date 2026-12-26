// app/api/technical/route.ts
import { NextRequest, NextResponse } from "next/server";
import { computeIndicators } from "@/lib/technical";
import { yahooChartSchema } from "@/lib/validation/schemas";
import { normalizeSymbolInput } from "@/lib/registry/validateInput";
import { checkRateLimit } from "@/lib/rateLimit";

/** F005 (2026-12-22): filter OHLCV rows WHOLE — a day missing any of
 *  high/low/close/volume is dropped entirely, keeping the arrays
 *  aligned (the previous per-array filters shifted days out of
 *  alignment whenever Yahoo returned a null in one field). */
function cleanRows(quote: { high?: unknown[]; low?: unknown[]; close?: unknown[]; volume?: unknown[] } | undefined) {
  const n = Math.min(
    quote?.high?.length ?? 0,
    quote?.low?.length ?? 0,
    quote?.close?.length ?? 0,
    quote?.volume?.length ?? 0,
  );
  const highs: number[] = [];
  const lows: number[] = [];
  const closes: number[] = [];
  const volumes: number[] = [];
  // W5.3: the retained source index of each kept bar, so the payload can
  // state the AS-OF day of the last bar the indicators were computed from
  // (not the fetch time — a daily-close series is not "live").
  const kept: number[] = [];
  for (let i = 0; i < n; i++) {
    const h = quote?.high?.[i], l = quote?.low?.[i], c = quote?.close?.[i], v = quote?.volume?.[i];
    const ok = (x: unknown) => typeof x === "number" && Number.isFinite(x);
    if (ok(h) && ok(l) && ok(c) && ok(v)) {
      highs.push(h as number); lows.push(l as number); closes.push(c as number); volumes.push(v as number);
      kept.push(i);
    }
  }
  return { highs, lows, closes, volumes, kept };
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const symbolRaw = (searchParams.get("symbol") ?? "").trim();
  if (!symbolRaw) {
    return NextResponse.json({ error: "Missing symbol" }, { status: 400 });
  }

  // R6 persistent per-IP rate limit (fails open).
  const rl = await checkRateLimit(`data:ip:${clientIp(req)}`, 60, 60);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  // R5: registry/allow-list gate — arbitrary symbols never reach Yahoo.
  const symbol = normalizeSymbolInput(symbolRaw);
  if (!symbol) {
    return NextResponse.json({ error: `Unknown symbol: ${symbolRaw.slice(0, 20)}` }, { status: 400 });
  }

  // F005: build the Yahoo symbol from the NORMALIZED registry symbol
  // (the old code forwarded the raw input — 'tcs' reached Yahoo as
  // 'tcs.NS'). Composite tokens (indexes '^…', forex '=X', dots)
  // pass through as-is after canonicalization.
  const yahooSymbol = symbol.includes(".") || symbol.startsWith("^") || symbol.includes("=")
    ? symbol
    : `${symbol}.NS`;

  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol)}?interval=1d&range=6mo`;
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
    });

    if (!res.ok) {
      return NextResponse.json({ error: `Yahoo HTTP ${res.status}` }, { status: 502 });
    }

    // R4: trust boundary — validate Yahoo's chart payload with zod.
    const json = yahooChartSchema.parse(await res.json());
    const result = json.chart.result?.[0];
    const quote = result?.indicators?.quote?.[0];

    const { highs, lows, closes, volumes, kept } = cleanRows(quote);

    if (closes.length < 35) {
      // 35 = MACD's honest minimum; the indicator module nulls fields
      // below their own cutoffs (F004).
      return NextResponse.json({ error: "Insufficient OHLCV data" }, { status: 502 });
    }

    const indicators = computeIndicators(closes, highs, lows, volumes);

    // W5.3: the AS-OF day of the last retained bar. `lastUpdated` is the
    // FETCH time — the panel used to badge that as "LIVE", which claimed a
    // streaming quote over a 6-month daily-close series. Null when the
    // vendor sent no timestamps (the panel then states the date is unknown).
    const lastIdx = kept.length > 0 ? kept[kept.length - 1] : -1;
    const lastTs = lastIdx >= 0 ? json.chart.result?.[0]?.timestamp?.[lastIdx] : undefined;
    const asOf =
      typeof lastTs === "number" && Number.isFinite(lastTs)
        ? new Date(lastTs * 1000).toISOString().slice(0, 10)
        : null;

    return NextResponse.json(
      {
        symbol,
        yahooSymbol,
        indicators,
        asOf,
        lastUpdated: new Date().toISOString(),
        points: closes.length,
        source: "yahoo",
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "public, max-age=60, s-maxage=60",
        },
      }
    );
  } catch (e) {
    // F005 (rule 10): generic outward, detailed inward.
    console.error("[/api/technical] upstream/compute failed:", e);
    return NextResponse.json({ error: "Technical data unavailable" }, { status: 502 });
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
