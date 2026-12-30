/**
 * V88 stock-detail contract — the Yahoo OHLCV transport, 52-week range,
 * range position and quote arithmetic (C1/C2/C18/C19/C36; fail-first, C5).
 *
 * Contract pinned here (lib/stockDetail/ohlcv.ts):
 *   1. Every Yahoo payload is parsed with the zod chart schema at the trust
 *      boundary; a malformed payload fails closed — never a partial read.
 *   2. Upstream 500 / timeout / abort / network error / bad JSON → an explicit
 *      UNAVAILABLE state with a reason, NO numbers, observed_at null.
 *   3. A close-only history is UNAVAILABLE with the exact reason
 *      "close-only history cannot be cast to candles" — open/high/low are
 *      never synthesised from close.
 *   4. A bar with any missing/non-finite OHLCV field is dropped WHOLE; the
 *      arrays stay aligned and the drop count is disclosed.
 *   5. Adjustment basis is disclosed: raw Yahoo OHLC (unadjusted,
 *      dividend_adjusted=false) with the adjclose parity attached.
 *   6. A Yahoo observation is DELAYED — never LIVE — and goes STALE once the
 *      latest NSE session has opened without it (C35).
 *   7. Absolute and percentage change are different fields computed from the
 *      inputs independently; a missing input propagates as null (C36).
 *
 * Yahoo is not reached here: `fetch` is stubbed; bars are hand-built tuples.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  STOCK_DETAIL_TIMEOUT_MS,
  TIMEFRAME_SPECS,
  clampForRender,
  deriveQuote,
  fetchDailySeries52W,
  fetchOhlcvSeries,
  range52W,
  rangePosition,
  type PriceSeries,
} from "@/lib/stockDetail/ohlcv";
import { TIMEFRAMES } from "@/lib/stockDetail/indicatorSeries";

/** Wed 30 Dec 2026 11:00 IST (05:30Z) — an open NSE session (09:15–15:30 IST). */
const NOW = Date.UTC(2026, 11, 30, 5, 30);
const DAY = 86_400_000;

interface Tuple { ts: number; o: number; h: number; l: number; c: number; v: number }

/** Deterministic bars: o = 100 + k (+ a small LCG ripple), h = o + 2, l = o − 2, c = o + 1, v = 1000 + k. */
function tuples(n: number, intervalSec: number, endSec: number): Tuple[] {
  let s = 88;
  return Array.from({ length: n }, (_, k) => {
    s = (Math.imul(1103515245, s) + 12345) >>> 0;
    const o = 100 + k + (s % 7) * 0.1;
    return { ts: endSec - (n - 1 - k) * intervalSec, o, h: o + 2, l: o - 2, c: o + 1, v: 1000 + k };
  });
}

interface PayloadOpts {
  tuples: Tuple[];
  symbol?: string | null;      // meta.symbol; null = omitted
  rmt?: number | null;         // meta.regularTime (unix s); null = omitted
  previousClose?: number | null;
  currency?: string | null;
  adjclose?: "none" | "equal" | "discount";
  events?: Record<string, unknown>;
  dropColumns?: Array<"open" | "high" | "low" | "volume">;
  nullAt?: number[];           // bar indexes whose open/high/low/volume become null
  nanAt?: number[];            // bar indexes whose close becomes NaN (serialized as null by JSON)
  error?: unknown;
  noResult?: boolean;
}

/** A Yahoo v8 chart payload for the tuples (the shape lib/validation/schemas.ts parses). */
function payload(opts: PayloadOpts) {
  if (opts.noResult) return { chart: { result: undefined, error: opts.error ?? null } };
  const t = opts.tuples;
  const col = (pick: (b: Tuple) => number, applyNullAt = true) => {
    const arr: Array<number | null> = t.map(pick);
    for (const i of applyNullAt ? (opts.nullAt ?? []) : []) {
      arr[i] = null;
    }
    for (const i of opts.nanAt ?? []) {
      if (pick(t[i]!) === t[i]!.c) arr[i] = null; // NaN serialises as null in JSON
    }
    return arr;
  };
  const quote: Record<string, Array<number | null>> = {
    open: col((b) => b.o), high: col((b) => b.h), low: col((b) => b.l),
    close: col((b) => b.c, false), volume: col((b) => b.v), // nullAt touches open/high/low/volume only
  };
  for (const c of opts.dropColumns ?? []) delete quote[c];
  const meta: Record<string, unknown> = {
    regularMarketPrice: t[t.length - 1]!.c,
    chartPreviousClose: t[0]!.o - 1,
    exchangeName: "NSI", fullExchangeName: "NSE", instrumentType: "EQUITY",
    longName: "Tata Consultancy Services Limited", gmtoffset: 19800, exchangeTimezoneName: "Asia/Kolkata",
    regularMarketTime: opts.rmt === null ? undefined : (opts.rmt ?? Math.floor(NOW / 1000) - 300),
  };
  if (opts.symbol !== null) meta.symbol = opts.symbol ?? "TCS.NS";
  if (opts.currency !== null) meta.currency = opts.currency ?? "INR";
  if (opts.previousClose !== null) meta.previousClose = opts.previousClose ?? t[t.length - 2]!.c;
  const result: Record<string, unknown> = {
    meta,
    timestamp: t.map((b) => b.ts),
    indicators: {
      quote: [quote],
      ...(opts.adjclose && opts.adjclose !== "none"
        ? { adjclose: [{ adjclose: t.map((b) => (opts.adjclose === "equal" ? b.c : b.c * 0.98)) }] }
        : {}),
    },
  };
  if (opts.events) result.events = opts.events;
  return { chart: { result: [result], error: null } };
}

const response = (body: unknown, status = 200) =>
  ({ ok: status >= 200 && status < 300, status, json: async () => { if (typeof body === "string") throw new SyntaxError(body); return body; } }) as Response;

let fetchMock: ReturnType<typeof vi.fn>;
const call = (body: unknown, status = 200) => {
  fetchMock.mockImplementation(async () => response(body, status));
};

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const ARGS = { symbol: "TCS", yahooSymbol: "TCS.NS", nowMs: NOW };
const lastUrl = () => new URL(String(fetchMock.mock.calls[0]![0]));

/** C18: an unavailable series carries no numbers — every price array empty, nothing numeric. */
const expectUnavailableWithoutNumbers = (s: PriceSeries, reason: string) => {
  expect(s.status).toBe("UNAVAILABLE");
  expect(s.unavailable_reason).toBe(reason);
  expect(s.observed_at).toBeNull();
  expect(s.timestamps).toEqual([]);
  expect(s.open).toEqual([]);
  expect(s.high).toEqual([]);
  expect(s.low).toEqual([]);
  expect(s.close).toEqual([]);
  expect(s.volume).toEqual([]);
  expect(s.warm_up).toBe(0);
  expect(s.visible_bars).toBe(0);
  expect(s.freshness).toEqual({ state: "UNAVAILABLE", expires_at: null });
  expect(JSON.stringify([s.open, s.high, s.low, s.close, s.volume])).not.toMatch(/\d/);
};

describe("V88 ohlcv — timeframe → Yahoo interval/range mapping (warm-up depth where Yahoo allows)", () => {
  it("TIMEFRAMES order is the nine-value contract and every one has a spec", () => {
    expect(Object.keys(TIMEFRAME_SPECS)).toEqual([...TIMEFRAMES]);
  });

  it.each([
    ["1D", "5m", "5d"],
    ["1W", "15m", "1mo"],
    ["1M", "1d", "6mo"],
    ["3M", "1d", "6mo"],
    ["6M", "1d", "1y"],
    ["1Y", "1wk", "3y"],
    ["3Y", "1wk", "5y"],
    ["5Y", "1mo", "max"],
    ["MAX", "1mo", "max"],
  ] as const)("%s → interval %s, fetched range %s", async (tf, interval, range) => {
    call(payload({ tuples: tuples(400, 3_600, Math.floor(NOW / 1000)) }));
    await fetchOhlcvSeries({ ...ARGS, timeframe: tf });
    const u = lastUrl();
    expect(u.pathname.endsWith("/v8/finance/chart/TCS.NS")).toBe(true);
    expect(u.searchParams.get("interval")).toBe(interval);
    expect(u.searchParams.get("range")).toBe(range);
  });

  it("the visible depth mirrors /api/history (TF table) for every timeframe", () => {
    expect(TIMEFRAME_SPECS["1D"].visibleRange).toBe("1d");
    expect(TIMEFRAME_SPECS["1W"].visibleRange).toBe("5d");
    expect(TIMEFRAME_SPECS["1M"].visibleRange).toBe("1mo");
    expect(TIMEFRAME_SPECS["3M"].visibleRange).toBe("3mo");
    expect(TIMEFRAME_SPECS["6M"].visibleRange).toBe("6mo");
    expect(TIMEFRAME_SPECS["1Y"].visibleRange).toBe("1y");
    expect(TIMEFRAME_SPECS["3Y"].visibleRange).toBe("3y");
    expect(TIMEFRAME_SPECS["5Y"].visibleRange).toBe("5y");
    expect(TIMEFRAME_SPECS["MAX"].visibleRange).toBe("max");
  });
});

describe("V88 ohlcv — a valid payload", () => {
  it("1Y: weekly bars, DELAYED, aligned arrays, warm-up ≥ 60 leading bars, honest adjustment basis", async () => {
    const bars = tuples(160, 7 * 86_400, Math.floor(NOW / 1000) - 600);
    call(payload({ tuples: bars, adjclose: "discount", events: { dividends: { "1760000000": { amount: 11.5 } } } }));
    const s = await fetchOhlcvSeries({ ...ARGS, timeframe: "1Y" });
    expect(s.symbol).toBe("TCS");
    expect(s.timeframe).toBe("1Y");
    expect(s.interval).toBe("1wk");
    expect(s.source).toBe("yahoo");
    expect(s.status).toBe("DELAYED");
    expect(s.cadence).toBe("weekly");
    expect(s.observed_at).toBe((Math.floor(NOW / 1000) - 300) * 1000);
    expect(s.fetched_at).toBe(NOW);
    expect(s.close).toEqual(bars.map((b) => b.c));
    expect(s.open).toEqual(bars.map((b) => b.o));
    expect(s.timestamps).toEqual(bars.map((b) => b.ts * 1000)); // epoch ms
    expect(s.warm_up).toBeGreaterThanOrEqual(60);
    expect(s.warm_up + s.visible_bars).toBe(bars.length);
    // visible = bars within the last 365 days of the request clock
    const cutoff = NOW - 365 * DAY;
    const visible = bars.filter((b) => b.ts * 1000 >= cutoff).length;
    expect(s.visible_bars).toBe(visible);
    expect(s.warm_up).toBe(bars.length - visible);
    // adjustment disclosure
    expect(s.adjustment_basis).toBe("unadjusted");
    expect(s.dividend_adjusted).toBe(false);
    expect(s.adjustment_note).toMatch(/NOT dividend-adjusted/i);
    expect(s.adjclose_parity.present).toBe(true);
    expect(s.adjclose_parity.identical).toBe(false);
    expect(s.adjclose_parity.last_adjclose).toBeCloseTo(bars[bars.length - 1]!.c * 0.98, 9);
    // freshness: DELAYED, expires at the open of the next NSE session after the observation
    expect(s.freshness.state).toBe("DELAYED");
    expect(s.freshness.expires_at).not.toBeNull();
    expect(s.freshness.expires_at!).toBeGreaterThan(NOW);
    const signal = (fetchMock.mock.calls[0]![1] as RequestInit).signal;
    expect(signal).toBeInstanceOf(AbortSignal);
    expect(STOCK_DETAIL_TIMEOUT_MS).toBeLessThanOrEqual(8_000);
  });

  it("without adjclose the parity is honestly absent; the note still states the raw-close basis", async () => {
    call(payload({ tuples: tuples(160, 7 * 86_400, Math.floor(NOW / 1000) - 600), adjclose: "none" }));
    const s = await fetchOhlcvSeries({ ...ARGS, timeframe: "1Y" });
    expect(s.adjclose_parity.present).toBe(false);
    expect(s.dividend_adjusted).toBe(false);
    expect(s.adjustment_note).toMatch(/adjclose/i);
  });

  it("MAX: warm_up 0 with the disclosed limitation (no longer range exists)", async () => {
    call(payload({ tuples: tuples(290, 30 * 86_400, Math.floor(NOW / 1000) - 600), adjclose: "none" }));
    const s = await fetchOhlcvSeries({ ...ARGS, timeframe: "MAX" });
    expect(s.status).toBe("DELAYED");
    expect(s.warm_up).toBe(0);
    expect(s.visible_bars).toBe(290);
    expect(s.limitations.some((l) => /no warm-up/i.test(l))).toBe(true);
  });

  it("a short history discloses the actual warm-up count (< 60) as a limitation", async () => {
    call(payload({ tuples: tuples(30, 86_400, Math.floor(NOW / 1000) - 600), adjclose: "none" }));
    const s = await fetchOhlcvSeries({ ...ARGS, timeframe: "1M" });
    expect(s.status).toBe("DELAYED");
    expect(s.warm_up).toBe(0);
    expect(s.limitations.some((l) => /warm-up 0 bars/.test(l))).toBe(true);
  });

  it("1D (5m): visible = the latest trading session's bars, warm-up = the earlier sessions", async () => {
    // three sessions of 75 five-minute bars ending 10:55 IST today; sessions start 09:15 IST (03:45Z)
    const sessionStart = Date.UTC(2026, 11, 30, 3, 45) / 1000;
    const prior1 = Date.UTC(2026, 11, 29, 3, 45) / 1000;
    const prior2 = Date.UTC(2026, 11, 28, 3, 45) / 1000;
    const day = (startSec: number) => tuples(75, 300, startSec + 74 * 300);
    const bars = [...day(prior2), ...day(prior1), ...day(sessionStart)];
    call(payload({ tuples: bars, adjclose: "none" }));
    const s = await fetchOhlcvSeries({ ...ARGS, timeframe: "1D" });
    expect(s.status).toBe("DELAYED");
    expect(s.visible_bars).toBe(75);
    expect(s.warm_up).toBe(150);
    expect(s.timestamps[s.timestamps.length - 1]).toBe((sessionStart + 74 * 300) * 1000); // epoch ms
  });

  it("1W (15m): visible = the latest 5 trading sessions", async () => {
    const start = Date.UTC(2026, 11, 22, 3, 45) / 1000; // 2026-12-22 (Tue) 09:15 IST
    const bars = Array.from({ length: 8 }, (_, d) => tuples(25, 900, start + d * 86_400 + 24 * 900)).flat();
    call(payload({ tuples: bars, adjclose: "none" }));
    const s = await fetchOhlcvSeries({ ...ARGS, timeframe: "1W" });
    expect(s.visible_bars).toBe(125);
    expect(s.warm_up).toBe(75);
  });
});

describe("V88 ohlcv — upstream down (C18): explicit UNAVAILABLE, no numbers", () => {
  it("HTTP 500 from Yahoo", async () => {
    call({ chart: { result: null, error: { code: "Not Found", description: "No data found, symbol may be delisted" } } }, 500);
    const s = await fetchOhlcvSeries({ ...ARGS, timeframe: "1Y" });
    expectUnavailableWithoutNumbers(s, "yahoo chart http error");
    expect(s.fetched_at).toBe(NOW);
    expect(s.cadence).toBe("weekly");
  });

  it("timeout (TimeoutError) and a plain abort are distinct reasons", async () => {
    fetchMock.mockRejectedValue(new DOMException("The operation was aborted due to timeout", "TimeoutError"));
    const t = await fetchOhlcvSeries({ ...ARGS, timeframe: "1Y" });
    expectUnavailableWithoutNumbers(t, "yahoo chart timeout");
    fetchMock.mockRejectedValue(new DOMException("The operation was aborted", "AbortError"));
    const a = await fetchOhlcvSeries({ ...ARGS, timeframe: "1Y" });
    expectUnavailableWithoutNumbers(a, "yahoo chart aborted");
  });

  it("a network error (ECONNRESET) is 'unreachable' — and the error text never reaches the record", async () => {
    fetchMock.mockRejectedValue(new Error("ECONNRESET at upstream host 10.0.0.7: internal topology"));
    const s = await fetchOhlcvSeries({ ...ARGS, timeframe: "1Y" });
    expectUnavailableWithoutNumbers(s, "yahoo chart unreachable");
    expect(JSON.stringify(s)).not.toMatch(/ECONNRESET|10\.0\.0\.7|topology/);
  });

  it("failures are never cached: a second call fetches again", async () => {
    call({ chart: { result: null, error: null } }, 500);
    await fetchOhlcvSeries({ ...ARGS, timeframe: "1Y" });
    await fetchOhlcvSeries({ ...ARGS, timeframe: "1Y" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("V88 ohlcv — close-only history", () => {
  it("close but no open/high/low/volume → UNAVAILABLE 'close-only history cannot be cast to candles'", async () => {
    call(payload({ tuples: tuples(80, 86_400, Math.floor(NOW / 1000)), dropColumns: ["open", "high", "low", "volume"] }));
    const s = await fetchOhlcvSeries({ ...ARGS, timeframe: "1M" });
    expectUnavailableWithoutNumbers(s, "close-only history cannot be cast to candles");
  });

  it("close + high + low but no open and no volume is still close-only (no candle can be cast)", async () => {
    call(payload({ tuples: tuples(80, 86_400, Math.floor(NOW / 1000)), dropColumns: ["open", "volume"] }));
    const s = await fetchOhlcvSeries({ ...ARGS, timeframe: "1M" });
    expectUnavailableWithoutNumbers(s, "close-only history cannot be cast to candles");
  });
});

describe("V88 ohlcv — malformed payloads fail closed at the zod boundary", () => {
  it("a shape that is not a chart payload → 'payload malformed'", async () => {
    call({ chart: "not the expected shape" });
    const s = await fetchOhlcvSeries({ ...ARGS, timeframe: "1Y" });
    expectUnavailableWithoutNumbers(s, "yahoo chart payload malformed");
  });

  it("a non-numeric close column (string) → 'payload malformed'", async () => {
    call({ chart: { result: [{ meta: { symbol: "TCS.NS" }, timestamp: [1, 2], indicators: { quote: [{ close: ["1", 2] }] } }], error: null } });
    const s = await fetchOhlcvSeries({ ...ARGS, timeframe: "1Y" });
    expectUnavailableWithoutNumbers(s, "yahoo chart payload malformed");
  });

  it("a body that is not JSON → 'payload malformed'", async () => {
    call("<html>Gateway Timeout</html>");
    const s = await fetchOhlcvSeries({ ...ARGS, timeframe: "1Y" });
    expectUnavailableWithoutNumbers(s, "yahoo chart payload malformed");
  });

  it("Yahoo's own chart.error with no result → 'returned an error' (the provider text stays in the log)", async () => {
    call({ chart: { result: undefined, error: { code: "Not Found", description: "No data found, symbol may be delisted" } } });
    const s = await fetchOhlcvSeries({ ...ARGS, timeframe: "1Y" });
    expectUnavailableWithoutNumbers(s, "yahoo chart returned an error");
    expect(JSON.stringify(s)).not.toMatch(/delisted/);
  });

  it("a valid shape with zero bars → 'no usable OHLCV bars'", async () => {
    call({ chart: { result: [{ meta: { symbol: "TCS.NS" }, timestamp: [], indicators: { quote: [{}] } }], error: null } });
    const s = await fetchOhlcvSeries({ ...ARGS, timeframe: "1Y" });
    expectUnavailableWithoutNumbers(s, "no usable OHLCV bars");
  });
});

describe("V88 ohlcv — symbol isolation (C34)", () => {
  it("Yahoo answering with ANOTHER instrument's chart is refused — no cross-symbol fallback", async () => {
    call(payload({ tuples: tuples(80, 86_400, Math.floor(NOW / 1000)), symbol: "INFY.NS" }));
    const s = await fetchOhlcvSeries({ ...ARGS, timeframe: "1M" });
    expectUnavailableWithoutNumbers(s, "upstream returned a different instrument");
    expect(JSON.stringify(s)).not.toContain("INFY");
  });

  it("a payload whose meta.symbol is absent cannot prove identity → refused", async () => {
    call(payload({ tuples: tuples(80, 86_400, Math.floor(NOW / 1000)), symbol: null }));
    const s = await fetchOhlcvSeries({ ...ARGS, timeframe: "1M" });
    expectUnavailableWithoutNumbers(s, "upstream instrument identity unverifiable");
  });

  it("the record's symbol is the REQUESTED symbol, never the upstream's", async () => {
    call(payload({ tuples: tuples(80, 86_400, Math.floor(NOW / 1000)) }));
    const s = await fetchOhlcvSeries({ ...ARGS, timeframe: "1M" });
    expect(s.symbol).toBe("TCS");
    expect(s.yahoo_symbol).toBe("TCS.NS");
  });
});

describe("V88 ohlcv — incomplete bars are dropped WHOLE (never column-wise)", () => {
  it("bars with a null open, a null volume or a NaN-ish close are dropped as whole rows; arrays stay aligned", async () => {
    const bars = tuples(100, 86_400, Math.floor(NOW / 1000) - 86_400);
    call(payload({ tuples: bars, nullAt: [3, 40], nanAt: [77], adjclose: "none" }));
    const s = await fetchOhlcvSeries({ ...ARGS, timeframe: "3M" });
    expect(s.status).toBe("DELAYED");
    expect(s.close).toHaveLength(97);
    expect(s.timestamps).toHaveLength(97);
    expect(s.close.every((c) => Number.isFinite(c))).toBe(true);
    expect(s.open.every((c) => Number.isFinite(c))).toBe(true);
    expect(s.volume.every((c) => Number.isFinite(c))).toBe(true);
    // every kept row is the SAME row across columns (o/c stay 1 apart in this fixture)
    for (let i = 0; i < s.close.length; i += 1) expect(s.close[i]! - s.open[i]!).toBeCloseTo(1, 9);
    expect(s.limitations.some((l) => /3 incomplete bars/.test(l))).toBe(true);
    expect(s.bars_dropped).toBe(3);
  });

  it("ALL bars incomplete (every open null) is close-only, not an empty success", async () => {
    const bars = tuples(50, 86_400, Math.floor(NOW / 1000));
    call(payload({ tuples: bars, nullAt: bars.map((_, i) => i), adjclose: "none" }));
    // nullAt nulls open/high/low/volume at every index → close-only
    const s = await fetchOhlcvSeries({ ...ARGS, timeframe: "1M" });
    expectUnavailableWithoutNumbers(s, "close-only history cannot be cast to candles");
  });
});

describe("V88 ohlcv — freshness: DELAYED never LIVE; STALE once a newer session opened without it (C35)", () => {
  it("an observation from the PREVIOUS session during an open session is STALE", async () => {
    const yesterdayClose = Date.UTC(2026, 11, 29, 10, 0) / 1000; // Mon 29 Dec 15:30 IST
    call(payload({ tuples: tuples(80, 86_400, Math.floor(NOW / 1000) - 86_400), rmt: yesterdayClose, adjclose: "none" }));
    const s = await fetchOhlcvSeries({ ...ARGS, timeframe: "1M" });
    expect(s.status).toBe("STALE");
    expect(s.freshness.state).toBe("STALE");
    expect(s.freshness.expires_at).toBe(Date.UTC(2026, 11, 30, 3, 45)); // today's 09:15 IST open
  });

  it("after the close the same-day close is still DELAYED (not stale); before the open, yesterday's is too", async () => {
    call(payload({ tuples: tuples(80, 86_400, Math.floor(NOW / 1000)), rmt: Date.UTC(2026, 11, 30, 10, 0) / 1000, adjclose: "none" }));
    const evening = await fetchOhlcvSeries({ ...ARGS, nowMs: Date.UTC(2026, 11, 30, 12, 30), timeframe: "1M" });
    expect(evening.status).toBe("DELAYED");
    const thuPreOpen = await fetchOhlcvSeries({ ...ARGS, nowMs: Date.UTC(2026, 11, 31, 2, 0), timeframe: "1M" });
    expect(thuPreOpen.status).toBe("DELAYED"); // the latest session is still Wednesday 30 Dec
    expect(thuPreOpen.freshness.expires_at).toBe(Date.UTC(2026, 11, 31, 3, 45));
  });

  it("no upstream observation time and no bars → never a freshness claim (UNAVAILABLE)", async () => {
    call({ chart: { result: [{ meta: { symbol: "TCS.NS", regularMarketPrice: 1 }, indicators: { quote: [{}] } }], error: null } });
    const s = await fetchOhlcvSeries({ ...ARGS, timeframe: "1M" });
    expectUnavailableWithoutNumbers(s, "no usable OHLCV bars");
  });
});

describe("V88 ohlcv — the daily 52-week series", () => {
  it("fetches interval=1d range=1y as window '52W' with no warm-up", async () => {
    call(payload({ tuples: tuples(260, 86_400, Math.floor(NOW / 1000)), adjclose: "none" }));
    const s = await fetchDailySeries52W(ARGS);
    expect(lastUrl().searchParams.get("interval")).toBe("1d");
    expect(lastUrl().searchParams.get("range")).toBe("1y");
    expect(s.timeframe).toBe("52W");
    expect(s.cadence).toBe("daily");
    expect(s.warm_up).toBe(0);
    expect(s.visible_bars).toBe(260);
    expect(s.status).toBe("DELAYED");
  });
});

describe("V88 ohlcv — range52W", () => {
  const mk = (n: number): PriceSeries => {
    const bars = tuples(n, 86_400, Math.floor(NOW / 1000));
    return {
      symbol: "TCS", provider_meta: null, timeframe: "52W", interval: "1d", cadence: "daily", yahoo_symbol: "TCS.NS",
      range: "1y", adjustment_basis: "unadjusted", dividend_adjusted: false, adjustment_note: "",
      adjclose_parity: { present: false, last_adjclose: null, last_close: null, identical: null },
      warm_up: 0, visible_bars: n, bars_dropped: 0, observed_at: NOW, fetched_at: NOW, source: "yahoo",
      status: "DELAYED", timestamps: bars.map((b) => b.ts * 1000), open: bars.map((b) => b.o),
      high: bars.map((b) => b.h), low: bars.map((b) => b.l), close: bars.map((b) => b.c),
      volume: bars.map((b) => b.v), freshness: { state: "DELAYED", expires_at: null }, limitations: [],
    };
  };

  it("252+ daily bars → low = min(low), high = max(high) over the LAST 252 bars, bars_used 252", () => {
    const s = mk(260);
    const r = range52W(s);
    expect(r.bars_used).toBe(252);
    expect(r.low_52w).toBe(Math.min(...s.low.slice(-252)));
    expect(r.high_52w).toBe(Math.max(...s.high.slice(-252)));
    expect(r.as_of).toBe(s.timestamps[s.timestamps.length - 1]);
    expect(r.adjustment_basis).toBe("unadjusted");
    expect(r.limitations).toEqual([]);
  });

  it("fewer than 252 bars → still computed, bars_used honest, a limitation discloses the short window", () => {
    const s = mk(100);
    const r = range52W(s);
    expect(r.bars_used).toBe(100);
    expect(r.low_52w).toBe(Math.min(...s.low));
    expect(r.high_52w).toBe(Math.max(...s.high));
    expect(r.limitations.some((l) => /100 of 252/.test(l))).toBe(true);
  });

  it("0 bars → all null; an unavailable series → all null; a non-daily series → all null", () => {
    const empty = range52W({ ...mk(0), status: "UNAVAILABLE" });
    expect(empty).toEqual({ low_52w: null, high_52w: null, as_of: null, bars_used: 0, adjustment_basis: "unadjusted", limitations: [expect.any(String)] });
    const unavail = range52W({ ...mk(300), status: "UNAVAILABLE", unavailable_reason: "yahoo chart timeout" });
    expect(unavail.low_52w).toBeNull();
    expect(unavail.high_52w).toBeNull();
    expect(unavail.bars_used).toBe(0);
    const weekly = range52W({ ...mk(300), cadence: "weekly" });
    expect(weekly.low_52w).toBeNull();
    expect(weekly.limitations.some((l) => /daily/.test(l))).toBe(true);
  });

  it("a dropped (null) low inside the window propagates — no partial min over a column with holes", () => {
    const s = mk(260);
    s.low[200] = null as unknown as number;
    const r = range52W(s);
    expect(r.low_52w).toBeNull();
    expect(r.high_52w).toBe(Math.max(...s.high.slice(-252)));
  });
});

describe("V88 ohlcv — rangePosition (one shared function; raw, unclamped) and clampForRender", () => {
  it("(ltp − low) / (high − low) × 100", () => {
    expect(rangePosition(150, 100, 200)).toBe(50);
    expect(rangePosition(125, 100, 200)).toBeCloseTo(25, 12);
    expect(rangePosition(100, 100, 200)).toBe(0);
    expect(rangePosition(200, 100, 200)).toBe(100);
  });
  it("null when high − low ≤ 0 or any input is null/non-finite", () => {
    expect(rangePosition(150, 200, 100)).toBeNull();
    expect(rangePosition(150, 100, 100)).toBeNull();
    expect(rangePosition(null, 100, 200)).toBeNull();
    expect(rangePosition(150, null, 200)).toBeNull();
    expect(rangePosition(150, 100, null)).toBeNull();
    expect(rangePosition(NaN, 100, 200)).toBeNull();
    expect(rangePosition(Infinity, 100, 200)).toBeNull();
  });
  it("keeps the raw value beyond the band; clampForRender (rendering only) bounds it to 0..100", () => {
    expect(rangePosition(250, 100, 200)).toBe(150);
    expect(rangePosition(50, 100, 200)).toBe(-50);
    expect(clampForRender(150)).toBe(100);
    expect(clampForRender(-50)).toBe(0);
    expect(clampForRender(42.5)).toBe(42.5);
    expect(clampForRender(null)).toBeNull();
  });
});

describe("V88 ohlcv — deriveQuote (C36: absolute ≠ percentage; null propagates)", () => {
  it("absolute = ltp − previousClose; percentage = absolute / previousClose × 100 — computed from the inputs, not from each other", () => {
    expect(deriveQuote({ ltp: 110, previousClose: 100 })).toEqual({ ltp: 110, previous_close: 100, absolute_change: 10, percentage_change: 10 });
    // abs 50 but pct 100: the two fields are DIFFERENT numbers here — never aliased
    expect(deriveQuote({ ltp: 100, previousClose: 50 })).toEqual({ ltp: 100, previous_close: 50, absolute_change: 50, percentage_change: 100 });
    expect(deriveQuote({ ltp: 90, previousClose: 100 })).toEqual({ ltp: 90, previous_close: 100, absolute_change: -10, percentage_change: -10 });
    expect(deriveQuote({ ltp: 100, previousClose: 100 })).toEqual({ ltp: 100, previous_close: 100, absolute_change: 0, percentage_change: 0 });
  });

  it("a null ltp nulls the change but keeps the observed previous close; a null previous close nulls both changes", () => {
    expect(deriveQuote({ ltp: null, previousClose: 100 })).toEqual({ ltp: null, previous_close: 100, absolute_change: null, percentage_change: null });
    expect(deriveQuote({ ltp: 100, previousClose: null })).toEqual({ ltp: 100, previous_close: null, absolute_change: null, percentage_change: null });
    expect(deriveQuote({ ltp: null, previousClose: null })).toEqual({ ltp: null, previous_close: null, absolute_change: null, percentage_change: null });
  });

  it("previousClose 0: the absolute change is real, the percentage is undefined → null (never Infinity/NaN)", () => {
    expect(deriveQuote({ ltp: 100, previousClose: 0 })).toEqual({ ltp: 100, previous_close: 0, absolute_change: 100, percentage_change: null });
    expect(deriveQuote({ ltp: NaN, previousClose: 100 })).toEqual({ ltp: null, previous_close: 100, absolute_change: null, percentage_change: null });
    expect(deriveQuote({ ltp: 100, previousClose: Infinity })).toEqual({ ltp: 100, previous_close: null, absolute_change: null, percentage_change: null });
  });

  it("non-aliasing over a fixed series: abs and pct are equal only when previousClose is exactly 100", () => {
    let s = 7;
    for (let i = 0; i < 200; i += 1) {
      s = (Math.imul(1103515245, s) + 12345) >>> 0;
      const prev = 1 + (s % 5000) / 10;
      s = (Math.imul(1103515245, s) + 12345) >>> 0;
      const ltp = 1 + (s % 5000) / 10;
      const q = deriveQuote({ ltp, previousClose: prev });
      if (prev !== 100) expect(q.percentage_change).not.toBe(q.absolute_change);
      expect(q.percentage_change).toBeCloseTo((q.absolute_change! / prev) * 100, 9);
    }
  });
});
