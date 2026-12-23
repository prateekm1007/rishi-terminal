/**
 * F005 (consultant audit P1-2, 2026-12-22) — fix /api/technical.
 * Rule 21: RED before the fix; raw output in the PR.
 *
 * The consultant's findings at afa40d9 (verified in the source):
 *   - Highs, lows and closes are filtered SEPARATELY, so one missing
 *     value shifts the days out of alignment.
 *   - The RAW input symbol (not the normalized one) is sent to Yahoo.
 *   - Internal error text (e instanceof Error ? e.message) goes to the
 *     client — rule 10 violation.
 *
 * The contract this file pins (C2/rules 9/10):
 *   1. OHLC rows are filtered WHOLE: a day with any missing H/L/C/V is
 *      dropped entirely, so arrays stay aligned.
 *   2. The Yahoo URL is built from the NORMALIZED registry symbol.
 *   3. Upstream/processing errors answer a generic body, detailed
 *      inward (console.error), never e.message to the client.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { GET as getTechnical } from "@/app/api/technical/route";

const calls: string[] = [];
const REAL_FETCH = globalThis.fetch;

function stubYahoo(rows: { high: number | null; low: number | null; close: number | null; volume: number | null }[]) {
  const timestamps = rows.map((_, i) => 1700000000 + i * 86400);
  const quote = {
    high: rows.map((r) => r.high),
    low: rows.map((r) => r.low),
    close: rows.map((r) => r.close),
    volume: rows.map((r) => r.volume),
  };
  const body = {
    chart: {
      result: [{ meta: { symbol: "X" }, timestamp: timestamps, indicators: { quote: [quote] } }],
      error: null,
    },
  };
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input: unknown) => {
    calls.push(String(input));
    return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
  });
}

function req(path: string): NextRequest {
  return { nextUrl: new URL(`https://x${path}`), url: `https://x${path}`, headers: new Headers() } as unknown as NextRequest;
}

afterEach(() => {
  vi.restoreAllMocks();
  calls.length = 0;
  (globalThis as { fetch: unknown }).fetch = REAL_FETCH;
});

describe("F005: /api/technical row alignment, normalized symbol, safe errors", () => {
  it("rows with a missing value are dropped WHOLE — no day-shifting between arrays", async () => {
    // Day 30 (index 30) has high=null; day 41 has volume=null.
    const rows = Array.from({ length: 60 }, (_, i) => ({
      high: 100 + i, low: 90 + i, close: 95 + i, volume: 1000,
    })) as { high: number | null; low: number; close: number; volume: number | null }[];
    rows[30].high = null;
    rows[41].volume = null;
    stubYahoo(rows);
    const res = await getTechnical(req("/api/technical?symbol=TCS"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { points: number; indicators: { rsi: number | null } };
    // 60 - 2 dropped days = 58 aligned points.
    expect(body.points).toBe(58);
  });

  it("the Yahoo URL uses the NORMALIZED registry symbol, not the raw input", async () => {
    const rows = Array.from({ length: 60 }, (_, i) => ({ high: 100 + i, low: 90 + i, close: 95 + i, volume: 1000 }));
    stubYahoo(rows);
    // The registry normalizes case/aliases; the route must send the
    // canonical symbol upstream.
    await getTechnical(req("/api/technical?symbol=tcs"));
    const url = calls[0] ?? "";
    expect(url).toContain("/TCS.NS"); // normalized uppercase, not raw 'tcs'
  });

  it("upstream exceptions answer a generic error — never e.message to the client", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("ECONNRESET at upstream host 10.0.0.7: internal topology"));
    const res = await getTechnical(req("/api/technical?symbol=TCS"));
    expect(res.status).toBe(502);
    const body = (await res.json()) as { error: string };
    expect(body.error).not.toMatch(/ECONNRESET|10\.0\.0\.7|topology/i);
    expect(body.error).toMatch(/unavailable|failed|error/i);
  });

  it("zod rejection of a malformed upstream payload is generic outward too", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      new Response(JSON.stringify({ chart: "not the expected shape" }), { status: 200, headers: { "Content-Type": "application/json" } })
    );
    const res = await getTechnical(req("/api/technical?symbol=TCS"));
    expect([400, 502]).toContain(res.status);
    const body = (await res.json()) as { error: string };
    expect(body.error).not.toMatch(/Expected|received|parse|schema/i);
  });

  it("positive control: a clean 60-row payload still computes indicators", async () => {
    const rows = Array.from({ length: 60 }, (_, i) => ({ high: 100 + i + 2, low: 90 + i, close: 95 + i, volume: 1000 + i * 10 }));
    stubYahoo(rows);
    const res = await getTechnical(req("/api/technical?symbol=TCS"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { indicators: { rsi: number | null; macd: number | null } };
    expect(body.indicators.rsi).not.toBeNull();
    expect(body.indicators.macd).not.toBeNull();
  });
});
