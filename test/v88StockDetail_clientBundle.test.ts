/**
 * V88 workspace client bundle — fetch guards, warm-up slicing and chart
 * data transforms (C34 symbol isolation on the client, C18 upstream-down
 * honesty, fail-first for feat/be61079d-v88-full-universe-equity-detail).
 *
 * Pinned behaviour:
 *   1. A 200 bundle whose top-level or nested symbol is NOT the requested
 *      one is discarded WHOLESALE (ok:false, no bundle handed to the UI —
 *      a stale/other ticker's numbers can never render, C34).
 *   2. A 503 UNAVAILABLE bundle is ok:false but carries the bundle so the
 *      UI can quote its limitation reason; it never renders numbers.
 *   3. AbortError reads as aborted (the workspace ignores it — a newer
 *      request owns the screen); other network failures read generic.
 *   4. Visible bars EXCLUDE the warm-up prefix (indicator inputs only).
 *   5. Chart transforms dedupe by chart second (last observation wins),
 *      skip null indicator points (line breaks, never fabricated values),
 *      and drop bars with non-finite OHLC.
 */
import { describe, expect, it, vi } from "vitest";
import {
  clampBarIndex,
  clampRangePosition,
  fetchStockDetailBundle,
  sliceAligned,
  visibleBars,
  type DetailBar,
} from "@/lib/stockDetail/clientBundle";
import { toCandlePoints, toLinePoints, toVolumePoints } from "@/lib/stockDetail/chartSeries";
import { parseStockDetailRequest, type StockDetailBundle } from "@/lib/stockDetail/bundle";
import { STOCKS } from "@/data/stocks";

const NOW = Date.UTC(2026, 11, 30, 5, 30);

function fakeBundle(overrides: {
  symbol?: string; quoteSymbol?: string; status?: string; warmUp?: number;
} = {}): StockDetailBundle {
  const symbol = overrides.symbol ?? "TCS";
  const ts = [0, 1, 2, 3, 4].map((i) => NOW - (4 - i) * 86_400_000);
  return {
    symbol,
    instrument: { symbol, company_name: "Tata Consultancy Services", exchange: "NSE", currency: "INR", instrument_type: "EQUITY", identifiers: { symbol, yahoo_symbol: "TCS.NS", yahoo_meta_symbol: "TCS.NS" } },
    quote: { symbol: overrides.quoteSymbol ?? symbol, status: (overrides.status ?? "DELAYED") as never, observed_at: ts[4], ltp: 2432.4, previous_close: 2400, absolute_change: 32.4, percentage_change: 1.35, limitations: [] },
    range: { symbol, status: "DELAYED" as never, low_52w: 2100, high_52w: 2800, as_of: ts[4], bars_used: 252, adjustment_basis: "split-adjusted" as never, range_position_pct: 47.4857, limitations: [] },
    price_series: {
      symbol, provider_meta: { symbol: "TCS.NS", currency: "INR", instrument_type: "EQUITY", long_name: null, regular_market_price: 2432.4, previous_close: 2400 },
      yahoo_symbol: "TCS.NS", timeframe: "1Y" as never, interval: "1wk" as never, range: "3y", cadence: "weekly" as never,
      adjustment_basis: "split-adjusted" as never, dividend_adjusted: false, adjustment_note: "", adjclose_parity: {} as never,
      warm_up: overrides.warmUp ?? 2, visible_bars: 3, bars_dropped: 0, observed_at: ts[4], fetched_at: NOW,
      source: "yahoo", status: "DELAYED" as never, timestamps: ts,
      open: [100, 101, 102, 103, 104], high: [110, 111, 112, 113, 114], low: [90, 91, 92, 93, 94],
      close: [105, 106, 107, 108, 109], volume: [1000, 2000, 3000, 4000, 5000],
      freshness: { state: "DELAYED" as never, expires_at: null }, limitations: [],
    },
    technicals: {
      symbol, timeframe: "1Y" as never, status: "DELAYED" as never, observed_at: ts[4], bars: 5,
      parameters: {} as never,
      series: { sma20: [null, null, 100, 101, 102], bollinger: { upper: [], middle: [], lower: [] }, rsi14: [], macd: { macd: [], signal: [], histogram: [] }, adx14: { adx: [], plus_di: [], minus_di: [] } },
      last_valid_value: null, warm_up_policy: {} as never,
    },
    evidence: [],
    generated_at: new Date(NOW).toISOString(),
  } as unknown as StockDetailBundle;
}

const resp = (body: unknown, status = 200) => ({
  ok: status >= 200 && status < 300, status, json: async () => body,
}) as Response;

describe("fetchStockDetailBundle guards", () => {
  it("200 + matching symbol -> ok with the bundle, hits the scoped URL", async () => {
    const fetcher = vi.fn(async () => resp(fakeBundle()));
    const out = await fetchStockDetailBundle("TCS", "1Y", { fetcher: fetcher as never });
    expect(out.ok).toBe(true);
    if (out.ok) expect(out.bundle.symbol).toBe("TCS");
    expect(String((fetcher.mock.calls[0] as unknown[])[0])).toContain("/api/stock-detail/TCS?tf=1Y");
  });

  it("200 but ANOTHER symbol's bundle -> discarded wholesale (C34)", async () => {
    const out = await fetchStockDetailBundle("TCS", "1Y", {
      fetcher: (async () => resp(fakeBundle({ symbol: "RELIANCE" }))) as never,
    });
    expect(out.ok).toBe(false);
    if (!out.ok) {
      expect(out.bundle).toBeUndefined();
      expect(out.reason).toMatch(/mismatch/i);
    }
  });

  it("200 but a NESTED record is bound to another symbol -> discarded", async () => {
    const out = await fetchStockDetailBundle("TCS", "1Y", {
      fetcher: (async () => resp(fakeBundle({ quoteSymbol: "INFY" }))) as never,
    });
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.bundle).toBeUndefined();
  });

  it("503 UNAVAILABLE bundle -> ok:false WITH the bundle (reason carrier, no numbers rendered)", async () => {
    const out = await fetchStockDetailBundle("TCS", "1Y", {
      fetcher: (async () => resp(fakeBundle({ status: "UNAVAILABLE" }), 503)) as never,
    });
    expect(out.ok).toBe(false);
    if (!out.ok) {
      expect(out.status).toBe(503);
      expect(out.bundle?.quote.status).toBe("UNAVAILABLE");
    }
  });

  it("AbortError reads aborted; other failures read generic without leaking internals", async () => {
    const abortErr = Object.assign(new Error("aborted"), { name: "AbortError" });
    const a = await fetchStockDetailBundle("TCS", "1Y", {
      fetcher: (async () => { throw abortErr; }) as never,
    });
    expect(a.ok).toBe(false);
    if (!a.ok) expect(a.aborted).toBe(true);

    const b = await fetchStockDetailBundle("TCS", "1Y", {
      fetcher: (async () => { throw new Error("socket hang up SECRETS"); }) as never,
    });
    expect(b.ok).toBe(false);
    if (!b.ok) {
      expect(b.aborted).toBeFalsy();
      expect(b.reason).not.toContain("SECRETS");
    }
  });

  it("malformed JSON body reads unavailable, never throws", async () => {
    const bad = { ok: true, status: 200, json: async () => { throw new Error("bad json"); } } as unknown as Response;
    const out = await fetchStockDetailBundle("TCS", "1Y", { fetcher: (async () => bad) as never });
    expect(out.ok).toBe(false);
  });
});

describe("visibleBars / sliceAligned (warm-up exclusion)", () => {
  it("drops the warm_up leading bars that only feed indicators", () => {
    const rows: DetailBar[] = visibleBars(fakeBundle({ warmUp: 2 }).price_series);
    expect(rows).toHaveLength(3);
    expect(rows[0]!.close).toBe(107);
    expect(rows[2]!.volume).toBe(5000);
  });
  it("warm_up beyond the series clamps to empty; sliceAligned mirrors it", () => {
    const b = fakeBundle({ warmUp: 99 });
    expect(visibleBars(b.price_series)).toEqual([]);
    expect(sliceAligned([1, 2, 3], 99)).toEqual([]);
    expect(sliceAligned([1, 2, 3], 1)).toEqual([2, 3]);
    expect(sliceAligned([1, 2, 3], -5)).toEqual([1, 2, 3]);
  });
});

describe("chartSeries transforms", () => {
  const rows: DetailBar[] = [
    { timestamp: NOW, open: 100, high: 110, low: 90, close: 105, volume: 10 },
    { timestamp: NOW, open: 105, high: 115, low: 95, close: 112, volume: 20 }, // same second: LAST wins
    { timestamp: NOW + 60_000, open: Number.NaN, high: 1, low: 1, close: 1, volume: 5 }, // dropped
    { timestamp: NOW + 120_000, open: 112, high: 120, low: 110, close: 118, volume: 30 },
  ];
  it("candles dedupe by chart second (IST-shifted) and drop non-finite bars", () => {
    const candles = toCandlePoints(rows);
    expect(candles).toHaveLength(2);
    expect(candles[0]!.close).toBe(112);
    expect(candles[0]!.time).toBe(Math.floor(NOW / 1000) + 19_800);
    expect(candles[1]!.time).toBe(Math.floor((NOW + 120_000) / 1000) + 19_800);
  });
  it("volume points carry direction from close vs open", () => {
    const vols = toVolumePoints(rows);
    expect(vols.map((v) => [v.value, v.up])).toEqual([[20, true], [30, true]]);
  });
  it("line points skip nulls (warm-up gaps stay gaps, never zero)", () => {
    const pts = toLinePoints([NOW, NOW + 60_000, NOW + 120_000], [null, 42.5, null]);
    expect(pts).toEqual([{ time: Math.floor((NOW + 60_000) / 1000) + 19_800, value: 42.5 }]);
    expect(toLinePoints([NOW], [null])).toEqual([]);
  });
});

describe("whole-universe resolution (C37)", () => {
  it("every registry stock resolves through the bundle gate (population, not samples)", () => {
    const keys = Object.keys(STOCKS);
    expect(keys.length).toBeGreaterThan(800); // the full supported universe, checked whole
    const failures: string[] = [];
    for (const key of keys) {
      const parsed = parseStockDetailRequest(key, "1Y");
      if (!parsed.ok) failures.push(`${key}: ${parsed.error}`);
    }
    expect(failures).toEqual([]);
  });
});

describe("clamps", () => {
  it("range position clamps ONLY for rendering; raw values pass through", () => {
    expect(clampRangePosition(112.3)).toBe(100);
    expect(clampRangePosition(-5)).toBe(0);
    expect(clampRangePosition(28.4103)).toBeCloseTo(28.4103, 10);
    expect(clampRangePosition(null)).toBeNull();
    expect(clampRangePosition(Number.NaN)).toBeNull();
  });
  it("bar index clamps into [0, len)", () => {
    expect(clampBarIndex(9, 3)).toBe(2);
    expect(clampBarIndex(-2, 3)).toBe(0);
    expect(clampBarIndex(1, 0)).toBeNull();
  });
});
