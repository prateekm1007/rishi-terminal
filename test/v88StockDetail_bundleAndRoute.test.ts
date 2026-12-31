/**
 * V88 stock-detail contract — /api/stock-detail/[symbol] and the bundle
 * builder (C2/C18/C34/C35/C36; fail-first, C5 — raw output in the report).
 *
 * Contract pinned here:
 *   1. Input gates: malformed symbol → 400, unknown symbol → 404, bad tf → 400
 *      (zod) — all before any upstream call, all `Cache-Control: no-store`.
 *   2. Positive bundle: ONE symbol-scoped snapshot — the technicals are
 *      computed from the SAME series the chart shows; Yahoo data is
 *      DELAYED (never LIVE); `Cache-Control: s-maxage=60,
 *      stale-while-revalidate=300`.
 *   3. Upstream down (500 / timeout / network / malformed / close-only, on
 *      EITHER fetch) → HTTP 503, `Cache-Control: no-store`, every dependent
 *      section an explicit UNAVAILABLE state with a reason, NO numbers.
 *   4. Symbol isolation (C34): a mocked upstream answering with another
 *      instrument → 503, no numbers; a nested record carrying a different
 *      symbol makes the server-side assertion throw → 503.
 *   5. Evidence records carry the 7-dimension registry shape and resolve
 *      through resolveProvenanceState (DELAYED / STALE / UNAVAILABLE).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

vi.mock("@/lib/rateLimit", () => ({ checkRateLimit: vi.fn(async () => ({ allowed: true, count: 0 })) }));

import { GET } from "@/app/api/stock-detail/[symbol]/route";
import { checkRateLimit } from "@/lib/rateLimit";
import {
  SymbolIsolationError,
  assertSymbolIsolation,
  buildStockDetailBundle,
  parseStockDetailRequest,
  type InstrumentBlock,
  type StockDetailResult,
} from "@/lib/stockDetail/bundle";
import { buildEvidenceRecord, observationExpiry, observationStatus } from "@/lib/stockDetail/evidence";
import { TIMEFRAMES } from "@/lib/stockDetail/indicatorSeries";

/** Wed 30 Dec 2026 11:00 IST (05:30Z) — an open NSE session. */
const NOW = Date.UTC(2026, 11, 30, 5, 30);
const T0915_TODAY = Date.UTC(2026, 11, 30, 3, 45) / 1000;

interface Tuple { ts: number; o: number; h: number; l: number; c: number; v: number }
function tuples(n: number, intervalSec: number, endSec: number): Tuple[] {
  let s = 88;
  return Array.from({ length: n }, (_, k) => {
    s = (Math.imul(1103515245, s) + 12345) >>> 0;
    const o = 100 + k + (s % 7) * 0.1;
    return { ts: endSec - (n - 1 - k) * intervalSec, o, h: o + 2, l: o - 2, c: o + 1, v: 1000 + k };
  });
}
const WEEKLY = tuples(160, 7 * 86_400, Math.floor(NOW / 1000) - 600);
const DAILY = tuples(260, 86_400, T0915_TODAY);

function chart(t: Tuple[], opts: { symbol?: string; rmt?: number; previousClose?: number | null } = {}) {
  const meta: Record<string, unknown> = {
    symbol: opts.symbol ?? "TCS.NS", currency: "INR", exchangeName: "NSI", fullExchangeName: "NSE",
    instrumentType: "EQUITY", longName: "Tata Consultancy Services Limited", gmtoffset: 19800,
    exchangeTimezoneName: "Asia/Kolkata", regularMarketTime: opts.rmt ?? Math.floor(NOW / 1000) - 300,
    regularMarketPrice: t[t.length - 1]!.c, chartPreviousClose: t[0]!.o - 1,
  };
  if (opts.previousClose !== null) meta.previousClose = opts.previousClose ?? t[t.length - 2]!.c;
  return {
    chart: {
      result: [{
        meta, timestamp: t.map((b) => b.ts),
        indicators: { quote: [{ open: t.map((b) => b.o), high: t.map((b) => b.h), low: t.map((b) => b.l), close: t.map((b) => b.c), volume: t.map((b) => b.v) }] },
      }],
      error: null,
    },
  };
}
/** Yahoo's real daily payload carries no meta.previousClose — the fallback is the prior bar's close. */
const DAILY_PAYLOAD = chart(DAILY, { previousClose: null });
const WEEKLY_PAYLOAD = chart(WEEKLY);

type Upstream = (url: URL) => Promise<Response> | Response;
const json = (body: unknown, status = 200): Response =>
  ({ ok: status >= 200 && status < 300, status, json: async () => body }) as Response;
/** Routes by the URL: weekly chart (tf=1Y) and the daily 52-week series. */
const healthy: Upstream = (u) =>
  u.searchParams.get("range") === "1y" && u.searchParams.get("interval") === "1d" ? json(DAILY_PAYLOAD) : json(WEEKLY_PAYLOAD);

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  vi.mocked(checkRateLimit).mockResolvedValue({ allowed: true, count: 0 });
  fetchMock = vi.fn(async (input: unknown) => healthy(new URL(String(input))));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const call = async (symbol: string, query = "tf=1Y") => {
  const url = `https://t.test/api/stock-detail/${encodeURIComponent(symbol)}?${query}`;
  const req = { url, nextUrl: new URL(url), headers: new Headers() } as unknown as NextRequest;
  const res = await GET(req, { params: Promise.resolve({ symbol }) });
  return { res, status: res.status, cache: res.headers.get("cache-control"), body: (await res.json()) as Record<string, unknown> };
};

const numericLeafPaths = (v: unknown, path = "", out: string[] = []): string[] => {
  if (typeof v === "number") { if (Number.isFinite(v)) out.push(path); return out; }
  if (Array.isArray(v)) { v.forEach((x, i) => numericLeafPaths(x, `${path}[${i}]`, out)); return out; }
  if (v && typeof v === "object") { for (const [k, x] of Object.entries(v)) numericLeafPaths(x, path ? `${path}.${k}` : k, out); }
  return out;
};
/** Metadata numbers an UNAVAILABLE bundle may still carry (no market number is among them). */
const UNAVAILABLE_ALLOWED = new Set([
  "price_series.fetched_at", "price_series.warm_up", "price_series.visible_bars", "price_series.bars_dropped",
  "range.bars_used", "technicals.bars", "technicals.warm_up_policy.warm_up_bars",
  "technicals.warm_up_policy.minimum_bars.sma20", "technicals.warm_up_policy.minimum_bars.bollinger20",
  "technicals.warm_up_policy.minimum_bars.rsi14", "technicals.warm_up_policy.minimum_bars.macd",
  "technicals.warm_up_policy.minimum_bars.adx14",
  "technicals.parameters.sma20.period", "technicals.parameters.bollinger20.period", "technicals.parameters.bollinger20.k",
  "technicals.parameters.rsi14.period", "technicals.parameters.macd.fast", "technicals.parameters.macd.slow",
  "technicals.parameters.macd.signal", "technicals.parameters.adx14.period",
]);

const expectUnavailableBundle = (body: Record<string, unknown>, reason: string) => {
  for (const key of ["quote", "range", "price_series", "technicals"]) {
    const section = body[key] as Record<string, unknown>;
    expect(section.status, key).toBe("UNAVAILABLE");
    expect(section.unavailable_reason, key).toBe(reason);
    expect(section.symbol, key).toBe("TCS");
  }
  const quote = body.quote as Record<string, unknown>;
  expect(quote.ltp).toBeNull();
  expect(quote.previous_close).toBeNull();
  expect(quote.absolute_change).toBeNull();
  expect(quote.percentage_change).toBeNull();
  expect(quote.observed_at).toBeNull();
  const range = body.range as Record<string, unknown>;
  expect(range.low_52w).toBeNull();
  expect(range.high_52w).toBeNull();
  expect(range.as_of).toBeNull();
  expect(range.range_position_pct).toBeNull();
  const ps = body.price_series as Record<string, unknown>;
  expect(ps.observed_at).toBeNull();
  for (const k of ["timestamps", "open", "high", "low", "close", "volume"]) expect(ps[k], k).toEqual([]);
  const tech = body.technicals as { series: Record<string, unknown>; last_valid_value: unknown; status: unknown };
  expect(tech.status).toBe("UNAVAILABLE");
  expect(tech.last_valid_value).toBeNull();
  const series = tech.series as { sma20: unknown[]; rsi14: unknown[]; macd: { macd: unknown[] }; bollinger: { upper: unknown[] }; adx14: { adx: unknown[] } };
  expect(series.sma20).toEqual([]);
  expect(series.rsi14).toEqual([]);
  expect(series.macd.macd).toEqual([]);
  expect(series.bollinger.upper).toEqual([]);
  expect(series.adx14.adx).toEqual([]);
  const ev = body.evidence as Array<Record<string, unknown>>;
  expect(ev.length).toBeGreaterThan(0);
  for (const e of ev) {
    expect(e.symbol).toBe("TCS");
    expect(e.value).toBeNull();
    expect(e.status).toBe("UNAVAILABLE");
    expect(e.valueType).toBe("unavailable");
  }
  expect(body.instrument).toMatchObject({
    symbol: "TCS",
    currency: null,
    instrument_type: null,
    instrument_id: "NSE:TCS:INE467B01029",
    isin: "INE467B01029",
    identity_status: "OFFICIAL",
    identity_source: "nse:equity_l:2026-10-01",
    listed_on: "2004-08-25",
  });
  // NO numbers anywhere except the declared metadata counters
  const leaves = numericLeafPaths(body);
  expect(leaves.filter((p) => !UNAVAILABLE_ALLOWED.has(p))).toEqual([]);
};

describe("V88 route — request validation gates (before any upstream call)", () => {
  it.each(["../../etc/passwd", "<script>", "A".repeat(21), "TCS%20X", "T CS", ""])("malformed symbol %j → 400, no-store, no fetch", async (raw) => {
    const r = await call(raw);
    expect(r.status).toBe(400);
    expect(r.cache).toBe("no-store");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("a syntactically valid but unregistered symbol → 404, no-store, no fetch", async () => {
    const r = await call("NOT_A_TICKER");
    expect(r.status).toBe(404);
    expect(r.cache).toBe("no-store");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("a registry price symbol that is not a stock (NIFTY50, BTC) → 404 — stock-detail is stock-scoped", async () => {
    for (const s of ["NIFTY50", "BTC"]) {
      const r = await call(s);
      expect(r.status, s).toBe(404);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(["2D", "week", "MAXX", "0", "1Y5", "-1Y"])("bad tf=%j → 400 (zod), no-store, no fetch", async (tf) => {
    const r = await call("TCS", `tf=${encodeURIComponent(tf)}`);
    expect(r.status).toBe(400);
    expect(r.cache).toBe("no-store");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("parseStockDetailRequest: lowercase accepted, tf omitted/empty → 1Y, tf case-insensitive", () => {
    expect(parseStockDetailRequest(" tcs ", null)).toEqual({ ok: true, symbol: "TCS", timeframe: "1Y" });
    expect(parseStockDetailRequest("TCS", "")).toEqual({ ok: true, symbol: "TCS", timeframe: "1Y" });
    expect(parseStockDetailRequest("TCS", "1y")).toEqual({ ok: true, symbol: "TCS", timeframe: "1Y" });
    expect(parseStockDetailRequest("TCS", "3Y")).toEqual({ ok: true, symbol: "TCS", timeframe: "3Y" });
    for (const tf of TIMEFRAMES) expect(parseStockDetailRequest("TCS", tf)).toEqual({ ok: true, symbol: "TCS", timeframe: tf });
    expect(parseStockDetailRequest("../x", "1Y")).toMatchObject({ ok: false, status: 400 });
    expect(parseStockDetailRequest("ZZZZZZZ", "1Y")).toMatchObject({ ok: false, status: 404 });
    expect(parseStockDetailRequest("NIFTY50", "1Y")).toMatchObject({ ok: false, status: 404 });
    expect(parseStockDetailRequest("TCS", "1d5")).toMatchObject({ ok: false, status: 400 });
  });

  it("rate limit denial → 429, no-store", async () => {
    vi.mocked(checkRateLimit).mockResolvedValue({ allowed: false, count: 99 });
    const r = await call("TCS");
    expect(r.status).toBe(429);
    expect(r.cache).toBe("no-store");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("V88 bundle — positive snapshot (one symbol, one series)", () => {
  it("200 with the short public cache; every nested record carries the requested symbol", async () => {
    const r = await call("TCS", "tf=1Y");
    expect(r.status).toBe(200);
    expect(r.cache).toContain("s-maxage=60");
    expect(r.cache).toContain("stale-while-revalidate=300");
    expect(r.cache).not.toContain("no-store");
    const b = r.body;
    expect(b.symbol).toBe("TCS");
    expect(b.generated_at).toBe(new Date(NOW).toISOString());
    expect(fetchMock).toHaveBeenCalledTimes(2); // chart + daily 52-week series, nothing else
    for (const key of ["instrument", "quote", "range", "price_series", "technicals"]) {
      expect((b[key] as Record<string, unknown>).symbol, key).toBe("TCS");
    }
    for (const e of b.evidence as Array<Record<string, unknown>>) expect(e.symbol).toBe("TCS");
  });

  it("instrument: registry identity + canonical instrument_id/ISIN + Yahoo's own meta, nothing invented", async () => {
    const b = (await call("TCS", "tf=1Y")).body;
    expect(b.instrument).toEqual({
      symbol: "TCS",
      company_name: "Tata Consultancy Services",
      exchange: "NSE",
      currency: "INR",
      instrument_type: "EQUITY",
      instrument_id: "NSE:TCS:INE467B01029",
      isin: "INE467B01029",
      identity_status: "OFFICIAL",
      identity_source: "nse:equity_l:2026-10-01",
      listed_on: "2004-08-25",
      exchange_symbol: "TCS",
      identifiers: { symbol: "TCS", yahoo_symbol: "TCS.NS", yahoo_meta_symbol: "TCS.NS" }
    });
  });

  it("a NAME-resolved identity asks the provider for the OFFICIAL symbol and keys the id by it (TATAMOTORS → TMPV.NS)", async () => {
    const requested: string[] = [];
    fetchMock.mockImplementation(async (input: unknown) => {
      const u = new URL(String(input));
      requested.push(decodeURIComponent(u.pathname));
      const body = u.searchParams.get("range") === "1y" && u.searchParams.get("interval") === "1d" ? chart(DAILY, { symbol: "TMPV.NS", previousClose: null }) : chart(WEEKLY, { symbol: "TMPV.NS" });
      return json(body);
    });
    const b = (await call("TATAMOTORS")).body as {
      symbol: string;
      instrument: Pick<InstrumentBlock, "instrument_id" | "identity_status" | "exchange_symbol" | "identifiers">;
    };
    expect(requested.length).toBeGreaterThan(0);
    for (const r of requested) expect(r).toContain("TMPV.NS");
    expect(b.instrument.instrument_id).toBe("NSE:TMPV:INE155A01022");
    expect(b.instrument.identity_status).toBe("NAME_RESOLVED");
    expect(b.instrument.exchange_symbol).toBe("TMPV");
    expect(b.instrument.identifiers).toEqual({ symbol: "TATAMOTORS", yahoo_symbol: "TMPV.NS", yahoo_meta_symbol: "TMPV.NS", provider_symbol: "TMPV" });
    expect(b.symbol).toBe("TATAMOTORS");
  });

  it("the Yahoo meta-symbol equality check is preserved on the official symbol: a provider answering for another instrument fails closed", async () => {
    fetchMock.mockImplementation(async (input: unknown) => {
      const u = new URL(String(input));
      // the provider answers with the OLD ticker although asked for TMPV.NS
      const body = u.searchParams.get("range") === "1y" && u.searchParams.get("interval") === "1d" ? chart(DAILY, { symbol: "TATAMOTORS.NS", previousClose: null }) : chart(WEEKLY, { symbol: "TATAMOTORS.NS" });
      return json(body);
    });
    const r = await call("TATAMOTORS");
    expect(r.status).toBe(503);
    // Both outcomes carry the full bundle (`StockDetailResult`), the 503's identity row included.
    const b = r.body as { instrument: Pick<InstrumentBlock, "identity_status" | "instrument_id"> };
    expect(b.instrument.identity_status).toBe("NAME_RESOLVED");
    expect(b.instrument.instrument_id).toBe("NSE:TMPV:INE155A01022");
  });

  it("quote: ltp from Yahoo's regularMarketPrice, previous close from the prior daily bar (abs ≠ pct)", async () => {
    const q = (await call("TCS", "tf=1Y")).body.quote as Record<string, number | string | null>;
    const ltp = DAILY[DAILY.length - 1]!.c;
    const prev = DAILY[DAILY.length - 2]!.c;
    expect(q.status).toBe("DELAYED");
    expect(q.observed_at).toBe((Math.floor(NOW / 1000) - 300) * 1000);
    expect(q.ltp).toBe(ltp);
    expect(q.previous_close).toBe(prev);
    expect(q.absolute_change).toBe(ltp - prev);
    expect(q.percentage_change).toBeCloseTo(((ltp - prev) / prev) * 100, 12);
    expect(q.absolute_change).not.toBe(q.percentage_change);
  });

  it("range: 52-week low/high from the last ≤252 daily bars, position = (ltp − low)/(high − low) × 100", async () => {
    const range = (await call("TCS", "tf=1Y")).body.range as Record<string, number | string | null>;
    const lows = DAILY.slice(-252).map((b) => b.l);
    const highs = DAILY.slice(-252).map((b) => b.h);
    const low = Math.min(...lows);
    const high = Math.max(...highs);
    expect(range.status).toBe("DELAYED");
    expect(range.bars_used).toBe(252);
    expect(range.low_52w).toBe(low);
    expect(range.high_52w).toBe(high);
    expect(range.as_of).toBe(DAILY[DAILY.length - 1]!.ts * 1000);
    expect(range.adjustment_basis).toBe("unadjusted");
    expect(range.range_position_pct).toBeCloseTo(((DAILY[DAILY.length - 1]!.c - low) / (high - low)) * 100, 12);
  });

  it("price_series is the Yahoo weekly chart labelled DELAYED (never LIVE) with its warm-up and adjustment basis", async () => {
    const ps = (await call("TCS", "tf=1Y")).body.price_series as Record<string, unknown>;
    expect(ps.source).toBe("yahoo");
    expect(ps.status).toBe("DELAYED");
    expect(ps.cadence).toBe("weekly");
    expect(ps.interval).toBe("1wk");
    expect(ps.close).toEqual(WEEKLY.map((b) => b.c));
    expect(ps.adjustment_basis).toBe("unadjusted");
    expect(ps.dividend_adjusted).toBe(false);
    expect(ps.adjustment_note).toMatch(/NOT dividend-adjusted/);
    expect(ps.warm_up as number).toBeGreaterThanOrEqual(60);
    expect(JSON.stringify(ps)).not.toMatch(/"LIVE"/);
  });

  it("technicals are computed from the SAME series the chart shows (one snapshot), aligned to it", async () => {
    const b = (await call("TCS", "tf=1Y")).body;
    const ps = b.price_series as { close: number[]; timestamps: number[]; observed_at: number; status: string; warm_up: number };
    const t = b.technicals as {
      timeframe: string; status: string; observed_at: number | null; bars: number;
      series: { sma20: (number | null)[]; bollinger: { upper: (number | null)[]; middle: (number | null)[]; lower: (number | null)[] }; rsi14: (number | null)[]; macd: { macd: (number | null)[]; signal: (number | null)[]; histogram: (number | null)[] }; adx14: { adx: (number | null)[]; plus_di: (number | null)[]; minus_di: (number | null)[] } };
      last_valid_value: Record<string, number | null>;
      parameters: Record<string, unknown>;
      warm_up_policy: { warm_up_bars: number; minimum_bars: Record<string, number>; computable: Record<string, boolean> };
    };
    expect(t.timeframe).toBe("1Y");
    expect(t.status).toBe("DELAYED");
    expect(t.observed_at).toBe(ps.observed_at);
    expect(t.bars).toBe(ps.close.length);
    for (const s of [t.series.sma20, t.series.rsi14, t.series.bollinger.upper, t.series.macd.macd, t.series.adx14.adx]) {
      expect(s).toHaveLength(ps.close.length);
    }
    // the rail value is the last point of the chart's own series
    const mean20 = ps.close.slice(-20).reduce((a, x) => a + x, 0) / 20;
    expect(t.series.sma20[t.series.sma20.length - 1]).toBe(mean20);
    expect(t.last_valid_value.sma20).toBe(mean20);
    expect(t.series.bollinger.middle).toEqual(t.series.sma20);
    expect(t.last_valid_value.rsi14).toBe(t.series.rsi14[t.series.rsi14.length - 1]);
    expect(t.last_valid_value.macd).toBe(t.series.macd.macd.at(-1));
    expect(t.last_valid_value.adx14).toBe(t.series.adx14.adx.at(-1));
    expect(t.last_valid_value.plus_di14).toBe(t.series.adx14.plus_di.at(-1));
    // warm-up nulls are at the START of every series
    expect(t.series.sma20.slice(0, 19).every((v) => v === null)).toBe(true);
    expect(t.series.rsi14.slice(0, 14).every((v) => v === null)).toBe(true);
    expect(t.series.adx14.adx.slice(0, 28).every((v) => v === null)).toBe(true);
    expect(t.parameters).toEqual({
      sma20: { period: 20 }, bollinger20: { period: 20, k: 2, stddev_convention: "population" },
      rsi14: { period: 14, smoothing: "wilder" }, macd: { fast: 12, slow: 26, signal: 9 }, adx14: { period: 14, smoothing: "wilder" },
    });
    expect(t.warm_up_policy.warm_up_bars).toBe(ps.warm_up);
    expect(t.warm_up_policy.minimum_bars).toEqual({ sma20: 20, bollinger20: 20, rsi14: 15, macd: 35, adx14: 29 });
    expect(t.warm_up_policy.computable).toEqual({ sma20: true, bollinger20: true, rsi14: true, macd: true, adx14: true });
  });

  it("evidence records: registry dimensions, DERIVED lineage for computed values, DELAYED for Yahoo observations", async () => {
    const ev = (await call("TCS", "tf=1Y")).body.evidence as Array<Record<string, unknown>>;
    const dailyObsMs = (Math.floor(NOW / 1000) - 300) * 1000;
    const ids = ev.map((e) => e.metric_id);
    for (const id of ["quote.ltp", "quote.absolute_change", "quote.percentage_change", "range.low_52w", "range.high_52w", "range.position_pct", "technicals.sma20", "technicals.rsi14", "technicals.macd", "technicals.adx14", "price_series.last_close"]) {
      expect(ids, id).toContain(id);
    }
    for (const e of ev) {
      expect(e.symbol).toBe("TCS");
      expect(e.status).toBe("DELAYED");
      expect(e.provenance).toBe("yahoo");
      expect(e.freshness).toBe("delayed");
      expect(e.derivation).toHaveProperty("kind");
      expect(e.source).toBe("Yahoo Finance chart API");
      // the observation is the section's own upstream time: the quote/technicals at
      // regularMarketTime, the 52-week range at the last daily bar's own time
      const obsMs = new Date(e.observationAge as string).getTime();
      expect([dailyObsMs, T0915_TODAY * 1000]).toContain(obsMs);
      expect(Number.isFinite(e.value)).toBe(true);
      // every record derived from a series whose last bar is still forming says so
      expect((e.limitations as string[]).some((l) => /had not elapsed/.test(l))).toBe(true);
    }
    expect(new Date(ev.find((e) => e.metric_id === "range.low_52w")!.observationAge as string).getTime()).toBe(T0915_TODAY * 1000);
    expect(new Date(ev.find((e) => e.metric_id === "quote.ltp")!.observationAge as string).getTime()).toBe(dailyObsMs);
    const abs = ev.find((e) => e.metric_id === "quote.absolute_change");
    const pct = ev.find((e) => e.metric_id === "quote.percentage_change");
    expect(abs!.derivation).toEqual({ kind: "DERIVED", lineage: "quote.ltp − quote.previous_close" });
    expect(pct!.derivation).toEqual({ kind: "DERIVED", lineage: "quote.absolute_change ÷ quote.previous_close × 100" });
    expect(abs!.value).not.toBe(pct!.value);
    const ltp = ev.find((e) => e.metric_id === "quote.ltp");
    expect(ltp!.derivation).toEqual({ kind: "DIRECT", lineage: null });
    expect(ltp!.unit).toBe("INR");
    expect(ltp!.valueType).toBe("observed");
  });

  it("3M / 5Y timeframes build from the same two-call shape with the right cadence", async () => {
    fetchMock.mockImplementation(async (input: unknown) => {
      const u = new URL(String(input));
      if (u.searchParams.get("interval") === "1d") return json(DAILY_PAYLOAD);
      return json(chart(tuples(200, u.searchParams.get("interval") === "1mo" ? 30 * 86_400 : 86_400, Math.floor(NOW / 1000))));
    });
    for (const [tf, cadence] of [["3M", "daily"], ["5Y", "monthly"]] as const) {
      const b = (await call("TCS", `tf=${tf}`)).body;
      expect((b.price_series as Record<string, unknown>).cadence).toBe(cadence);
      expect((b.technicals as Record<string, unknown>).timeframe).toBe(tf);
    }
  });

  it("a shorter daily history: the 52-week range still computes, bars_used is honest and a limitation discloses it", async () => {
    fetchMock.mockImplementation(async (input: unknown) => {
      const u = new URL(String(input));
      if (u.searchParams.get("interval") === "1d") return json(chart(tuples(120, 86_400, T0915_TODAY), { previousClose: null }));
      return json(WEEKLY_PAYLOAD);
    });
    const range = (await call("TCS", "tf=1Y")).body.range as Record<string, unknown>;
    expect(range.status).toBe("DELAYED");
    expect(range.bars_used).toBe(120);
    expect(range.low_52w).not.toBeNull();
    expect((range.limitations as string[]).some((l) => /120 of 252/.test(l))).toBe(true);
  });

  it("STALE propagates honestly: a quote observed before the latest session's open is STALE on every dependent record", async () => {
    fetchMock.mockImplementation(async (input: unknown) => {
      const u = new URL(String(input));
      if (u.searchParams.get("interval") === "1d") return json(chart(DAILY, { previousClose: null, rmt: Date.UTC(2026, 11, 29, 10, 0) / 1000 }));
      return json(WEEKLY_PAYLOAD);
    });
    const b = (await call("TCS", "tf=1Y")).body;
    expect((b.quote as Record<string, unknown>).status).toBe("STALE");
    expect((b.range as Record<string, unknown>).status).toBe("STALE");
    expect((b.price_series as Record<string, unknown>).status).toBe("DELAYED"); // the chart was observed this session
    for (const e of b.evidence as Array<Record<string, unknown>>) {
      if (String(e.metric_id).startsWith("quote.")) expect(e.status).toBe("STALE");
    }
  });
});

describe("V88 — upstream down: 503, no-store, explicit UNAVAILABLE, NO numbers (C18)", () => {
  it("Yahoo HTTP 500 on the chart fetch", async () => {
    fetchMock.mockImplementation(async () => json({ chart: { result: null, error: { code: "Internal", description: "secret-upstream-host-9f3a.internal.example" } } }, 500));
    const r = await call("TCS");
    expect(r.status).toBe(503);
    expect(r.cache).toBe("no-store");
    expectUnavailableBundle(r.body, "yahoo chart http error");
    expect(JSON.stringify(r.body)).not.toMatch(/secret-upstream-host|internal\.example/);
  });

  it("Yahoo times out (≤ 8 s AbortSignal) on either fetch", async () => {
    fetchMock.mockRejectedValue(new DOMException("The operation was aborted due to timeout", "TimeoutError"));
    const r = await call("TCS");
    expect(r.status).toBe(503);
    expect(r.cache).toBe("no-store");
    expectUnavailableBundle(r.body, "yahoo chart timeout");
    const signal = (fetchMock.mock.calls[0]![1] as RequestInit).signal;
    expect(signal).toBeInstanceOf(AbortSignal);
  });

  it("a network error on the daily 52-week fetch fails the WHOLE bundle closed", async () => {
    fetchMock.mockImplementation(async (input: unknown) => {
      const u = new URL(String(input));
      if (u.searchParams.get("interval") === "1d") throw new Error("ECONNRESET at upstream host 10.0.0.7: internal topology");
      return json(WEEKLY_PAYLOAD);
    });
    const r = await call("TCS");
    expect(r.status).toBe(503);
    expect(r.cache).toBe("no-store");
    expectUnavailableBundle(r.body, "yahoo chart unreachable");
    expect(JSON.stringify(r.body)).not.toMatch(/ECONNRESET|10\.0\.0\.7/);
  });

  it("a close-only chart payload → 'close-only history cannot be cast to candles'", async () => {
    fetchMock.mockImplementation(async (input: unknown) => {
      const u = new URL(String(input));
      if (u.searchParams.get("interval") === "1d") return json(DAILY_PAYLOAD);
      return json({ chart: { result: [{ meta: { symbol: "TCS.NS" }, timestamp: WEEKLY.map((b) => b.ts), indicators: { quote: [{ close: WEEKLY.map((b) => b.c) }] } }], error: null } });
    });
    const r = await call("TCS");
    expect(r.status).toBe(503);
    expect(r.cache).toBe("no-store");
    expectUnavailableBundle(r.body, "close-only history cannot be cast to candles");
  });

  it("a malformed chart payload → 503, no-store, nothing read from it", async () => {
    fetchMock.mockImplementation(async (input: unknown) => {
      const u = new URL(String(input));
      if (u.searchParams.get("interval") === "1d") return json(DAILY_PAYLOAD);
      return json({ chart: "not the expected shape" });
    });
    const r = await call("TCS");
    expect(r.status).toBe(503);
    expect(r.cache).toBe("no-store");
    expectUnavailableBundle(r.body, "yahoo chart payload malformed");
  });

  it("an unavailable response is never cached twice: a retry fetches again (no in-process caching of failures)", async () => {
    fetchMock.mockImplementation(async () => json({}, 500));
    await call("TCS");
    await call("TCS");
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("buildStockDetailBundle returns the same fail-closed result shape directly", async () => {
    fetchMock.mockImplementation(async () => json({}, 503));
    const result: StockDetailResult = await buildStockDetailBundle({ symbol: "TCS", timeframe: "1Y", nowMs: NOW });
    expect(result.httpStatus).toBe(503);
    expect(result.cacheControl).toBe("no-store");
    expect(result.bundle.quote.status).toBe("UNAVAILABLE");
  });
});

describe("V88 — symbol isolation (C34)", () => {
  it("a mocked upstream answering with ANOTHER instrument → 503, no-store, no numbers, no foreign symbol", async () => {
    fetchMock.mockImplementation(async (input: unknown) => {
      const u = new URL(String(input));
      if (u.searchParams.get("interval") === "1d") return json(DAILY_PAYLOAD);
      return json(chart(WEEKLY, { symbol: "INFY.NS" }));
    });
    const r = await call("TCS");
    expect(r.status).toBe(503);
    expect(r.cache).toBe("no-store");
    expectUnavailableBundle(r.body, "upstream returned a different instrument");
    expect(JSON.stringify(r.body)).not.toContain("INFY");
  });

  it("the daily series answering with another instrument is refused the same way", async () => {
    fetchMock.mockImplementation(async (input: unknown) => {
      const u = new URL(String(input));
      if (u.searchParams.get("interval") === "1d") return json(chart(DAILY, { symbol: "INFY.NS", previousClose: null }));
      return json(WEEKLY_PAYLOAD);
    });
    const r = await call("TCS");
    expect(r.status).toBe(503);
    expectUnavailableBundle(r.body, "upstream returned a different instrument");
    expect(JSON.stringify(r.body)).not.toContain("INFY");
  });

  it("assertSymbolIsolation throws on ANY nested record with a different symbol — and the route turns that into 503 no-store", async () => {
    const bundleModule = await import("@/lib/stockDetail/bundle");
    const good = await bundleModule.buildStockDetailBundle({ symbol: "TCS", timeframe: "1Y", nowMs: NOW });
    expect(good.httpStatus).toBe(200);
    if (good.httpStatus !== 200) throw new Error("unreachable");
    expect(() => assertSymbolIsolation(good.bundle, "TCS")).not.toThrow();
    for (const tamper of [
      (b: typeof good.bundle) => { b.quote.symbol = "INFY"; },
      (b: typeof good.bundle) => { b.range.symbol = "INFY"; },
      (b: typeof good.bundle) => { b.price_series.symbol = "INFY"; },
      (b: typeof good.bundle) => { b.technicals.symbol = "INFY"; },
      (b: typeof good.bundle) => { b.instrument.symbol = "INFY"; },
      (b: typeof good.bundle) => { b.evidence[0]!.symbol = "INFY"; },
    ]) {
      const clone = structuredClone(good.bundle);
      tamper(clone);
      expect(() => assertSymbolIsolation(clone, "TCS")).toThrow(SymbolIsolationError);
    }
    // route level: the builder hands back a bundle with a foreign nested symbol → the assertion fires
    const spy = vi.spyOn(bundleModule, "buildStockDetailBundle").mockImplementation(async () => {
      const again = structuredClone(good.bundle);
      again.technicals.symbol = "INFY";
      return { httpStatus: 200, cacheControl: "s-maxage=60, stale-while-revalidate=300", bundle: again };
    });
    const r = await call("TCS");
    expect(r.status).toBe(503);
    expect(r.cache).toBe("no-store");
    expect(r.body).toEqual({ error: "Stock detail unavailable" });
    expect(JSON.stringify(r.body)).not.toContain("INFY");
    spy.mockRestore();
  });
});

describe("V88 evidence — the shared record resolves through the registry (never LIVE for Yahoo)", () => {
  const base = { symbol: "TCS", metric_id: "quote.ltp", value: 100, unit: "INR", source: "Yahoo Finance chart API", nowMs: NOW };

  it("buildEvidenceRecord: the 7 registry dimensions + the resolved badge", () => {
    const e = buildEvidenceRecord({ ...base, observedAtMs: NOW - 300_000, derivation: { kind: "DIRECT", lineage: null } });
    expect(e).toEqual({
      symbol: "TCS", metric_id: "quote.ltp", value: 100, unit: "INR", source: "Yahoo Finance chart API",
      provenance: "yahoo", freshness: "delayed", valueType: "observed", cadence: "ok",
      derivation: { kind: "DIRECT", lineage: null }, observationAge: new Date(NOW - 300_000).toISOString(),
      expiry: Date.UTC(2026, 11, 31, 3, 45) - (NOW - 300_000), status: "DELAYED", limitations: [],
    });
  });

  it("a null value is an UNAVAILABLE record whatever the timestamps say — with valueType 'unavailable'", () => {
    const e = buildEvidenceRecord({ ...base, value: null, observedAtMs: null, derivation: { kind: "DERIVED", lineage: "a − b" }, limitations: ["yahoo chart timeout"] });
    expect(e.status).toBe("UNAVAILABLE");
    expect(e.valueType).toBe("unavailable");
    expect(e.value).toBeNull();
    expect(e.observationAge).toBe("");
    expect(e.limitations).toEqual(["yahoo chart timeout"]);
  });

  it("observationStatus: Yahoo is DELAYED inside the latest session, STALE before its open, UNAVAILABLE without an observation time", () => {
    expect(observationStatus(NOW - 300_000, NOW)).toBe("DELAYED");
    expect(observationStatus(Date.UTC(2026, 11, 30, 3, 45), NOW)).toBe("DELAYED"); // exactly 09:15 IST today
    expect(observationStatus(Date.UTC(2026, 11, 30, 3, 44, 59), NOW)).toBe("STALE"); // a minute before the open
    expect(observationStatus(Date.UTC(2026, 11, 29, 10, 0), NOW)).toBe("STALE"); // yesterday's close
    expect(observationStatus(null, NOW)).toBe("UNAVAILABLE");
    for (const age of [0, 60_000, 3_600_000]) expect(observationStatus(NOW - age, NOW)).not.toBe("LIVE");
  });

  it("observationExpiry: the open of the NEXT trading session after the observation (weekend-aware)", () => {
    // Friday 25 Dec 2026 is an NSE holiday in the calendar file; an observation on Thu 24 Dec expires Mon 28 Dec 09:15 IST
    expect(observationExpiry(Date.UTC(2026, 11, 24, 10, 0))).toBe(Date.UTC(2026, 11, 28, 3, 45));
    expect(observationExpiry(Date.UTC(2026, 11, 30, 5, 0))).toBe(Date.UTC(2026, 11, 31, 3, 45));
    expect(observationExpiry(null)).toBeNull();
  });
});
