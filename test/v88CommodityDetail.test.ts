/**
 * V88 COMMODITY WORKSPACE — /api/commodity-detail/[symbol] and the bundle
 * builder (v8.8.4 Commodity instrument research workspace).
 *
 * Contract pinned here (C2/C18/C19/C34/C35/C36/C37; fail-first, C5 — raw
 * output in the evidence file):
 *
 *   1. UNIT COHERENCE — a cents-quoted contract (ZC=F, Yahoo `currency:
 *      "USX"`) is served in DOLLARS in the quote AND in every OHLC field of
 *      the chart series, the range and the indicators, with the conversion
 *      disclosed (`unit_conversion` from "cents" to "USD", factor 0.01) in
 *      the evidence record. A dollar-quoted contract (GC=F) carries no
 *      conversion.
 *   2. CLASS CONTRACT — the futures curve, expiry, roll and inventory (and
 *      spot for a continuous row) are explicit UNAVAILABLE sections with the
 *      rule text; nothing numeric rides in them.
 *   3. MCX-DERIVED ROWS — the quote is the price path's DERIVED figure
 *      (value_type "derived", DERIVED lineage in evidence), and NO history
 *      number exists anywhere in the bundle.
 *   4. ISOLATION (C34) — an upstream answering with another instrument
 *      → 503 no-store; a nested record bound to another symbol → the
 *      assertion throws and the route answers 503 with no numbers.
 *   5. INPUT GATES — malformed → 400, unknown / non-commodity → 404, bad
 *      tf → 400 — all before any upstream call, all `no-store`.
 *   6. UPSTREAM DOWN — 5xx / timeout / close-only → 503, `no-store`, every
 *      dependent section explicit, NO numbers.
 *   7. ARITHMETIC (C36) — absolute and percentage change are two fields
 *      computed independently from the inputs; the range position is ONE
 *      shared value equal to an independent hand computation.
 *   8. FRESHNESS (C35) — DELAYED inside the observation's own Globex
 *      session, STALE once a newer session opened, never LIVE; the session
 *      rule is checked against hand-converted New York instants (C19).
 *   9. 2Y — cut from the shared transport's 3Y weekly window, disclosed.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

vi.mock("@/lib/rateLimit", () => ({ checkRateLimit: vi.fn(async () => ({ allowed: true, count: 0 })) }));
// Passthrough: every test calls the REAL builder; the isolation test swaps one answer.
vi.mock("@/lib/commodityDetail/bundle", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/commodityDetail/bundle")>();
  return { ...actual, buildCommodityDetailBundle: vi.fn(actual.buildCommodityDetailBundle) };
});

import { GET } from "@/app/api/commodity-detail/[symbol]/route";
import { checkRateLimit } from "@/lib/rateLimit";
import { resetProviderHealth } from "@/lib/registry/providerHealth";
import {
  CommoditySymbolIsolationError,
  UNAVAILABLE_REASONS,
  assertCommoditySymbolIsolation,
  buildCommodityDetailBundle,
  type CommodityDetailBundle,
} from "@/lib/commodityDetail/bundle";
import {
  COMMODITY_MODES,
  COMMODITY_TIMEFRAMES,
  currencyForUnit,
  mcxDerivationFor,
  parseCommodityDetailRequest,
  resolveCommodityInstrument,
  unitConversionFor,
  type CommodityTimeframe,
} from "@/lib/commodityDetail/instruments";
import {
  commodityObservationFreshness,
  nextGlobexOpenMs,
  newYorkOffsetMs,
} from "@/lib/commodityDetail/freshness";
import { METRIC_DIMENSION_KEYS } from "@/lib/lab/metricRegistry";
import { COMMODITIES } from "@/data/markets";
import { YAHOO_COMMODITY_SYMBOLS } from "@/lib/livePrice";

/** Wed 30 Dec 2026 15:00 IST = 09:30Z = 04:30 America/New_York (EST, UTC−5). */
const NOW = Date.UTC(2026, 11, 30, 9, 30);
/** Ten minutes before NOW — inside the Tue 18:00 → Wed 17:00 Globex session. */
const RMT = Math.floor(NOW / 1000) - 600;

interface Tuple { ts: number; o: number; h: number; l: number; c: number; v: number }

/** Deterministic bars: `n` bars of `stepSec` ending at `endSec`, prices walking around `base`. */
function tuples(n: number, stepSec: number, endSec: number, base: number): Tuple[] {
  const out: Tuple[] = [];
  for (let k = 0; k < n; k += 1) {
    const s = (Math.imul(1103515245, 88 + k) + 12345) >>> 0;
    const c = base + 20 * Math.sin(k / 9) + (s % 7) * 0.25;
    out.push({ ts: endSec - (n - 1 - k) * stepSec, o: c - 0.5, h: c + 1.25, l: c - 1.5, c, v: 100_000 + (s % 50) * 1_000 });
  }
  return out;
}

const DAY = 86_400;
/** The last COMPLETED trade date's midnight New York: Tue 29 Dec 2026 (05:00Z). */
const LAST_DAILY_SEC = Math.floor(Date.UTC(2026, 11, 29, 5) / 1000);
const STEP_SEC: Record<string, number> = { "5m": 300, "15m": 900, "1d": DAY, "1wk": 7 * DAY, "1mo": 30 * DAY };
const COUNT: Record<string, number> = { "5m": 78, "15m": 160, "1d": 120, "1wk": 160, "1mo": 60 };

/** A Yahoo chart payload for a contract: bars in its OWN quoting unit. */
function chart(t: Tuple[], opts: { symbol: string; currency: string; scale: number; rmt?: number | null }) {
  const mul = (x: number): number => x * opts.scale;
  return {
    chart: {
      result: [{
        meta: {
          symbol: opts.symbol, currency: opts.currency, exchangeName: "CMX", fullExchangeName: "COMEX",
          instrumentType: "FUTURE", shortName: "Front month", gmtoffset: -18000, exchangeTimezoneName: "America/New_York",
          regularMarketTime: opts.rmt === undefined ? RMT : opts.rmt,
          regularMarketPrice: mul(t[t.length - 1]!.c), chartPreviousClose: mul(t[0]!.o - 1),
        },
        timestamp: t.map((b) => b.ts),
        indicators: {
          quote: [{ open: t.map((b) => mul(b.o)), high: t.map((b) => mul(b.h)), low: t.map((b) => mul(b.l)), close: t.map((b) => mul(b.c)), volume: t.map((b) => b.v) }],
        },
      }],
      error: null,
    },
  };
}

/** The quoting unit of each fixture contract: ZC=F is cents (USX), GC=F dollars. */
const CONTRACT: Record<string, { currency: string; scale: number; base: number }> = {
  "GC=F": { currency: "USD", scale: 1, base: 3500 },
  "ZC=F": { currency: "USX", scale: 1, base: 440 },
};
const RAW: Record<string, Tuple[]> = { "GC=F": tuples(260, DAY, LAST_DAILY_SEC, 3500), "ZC=F": tuples(260, DAY, LAST_DAILY_SEC, 440) };

/** A healthy Yahoo: the daily 52-week series (1d / 1y) and every chart window, echoing the requested ticker. */
const healthy = (u: URL, overrides: { symbol?: string; currency?: string | null; rmt?: number | null } = {}): unknown => {
  if (u.hostname.includes("er-api")) return { rates: {} }; // the FX fallback lane, never needed by a healthy fixture
  const yahoo = decodeURIComponent(u.pathname.split("/chart/")[1] ?? "");
  const spec = CONTRACT[yahoo];
  if (!spec) {
    // The MCX legs: fetchLivePrice asks for the future and INR=X with no query.
    if (yahoo === "INR=X") {
      return { chart: { result: [{ meta: { symbol: "INR=X", currency: "INR", regularMarketPrice: 85, regularMarketTime: RMT, chartPreviousClose: 84 } }], error: null } };
    }
    return { chart: { result: [], error: { code: "Not Found" } } };
  }
  const interval = u.searchParams.get("interval") ?? "";
  const range = u.searchParams.get("range") ?? "";
  const symbol = overrides.symbol ?? yahoo;
  const currency = overrides.currency === undefined ? spec.currency : overrides.currency;
  const rmt = overrides.rmt === undefined ? RMT : overrides.rmt;
  // Provider-faithful: Yahoo declares `validRanges` starting at "1mo" for every continuous futures
  // contract and answers the 1-day / 5-minute window with ZERO bars (measured 2026-12-31 on
  // GC=F, CL=F, ZC=F, HG=F, SI=F, NG=F); the meta still names the contract.
  if (interval === "5m") {
    return { chart: { result: [{ meta: { symbol, currency: currency ?? "", regularMarketTime: rmt }, timestamp: [], indicators: { quote: [{ open: [], high: [], low: [], close: [], volume: [] }] } }], error: null } };
  }
  if (interval === "" && range === "") return chart(RAW[yahoo]!, { symbol, currency: currency ?? "", scale: spec.scale, rmt }); // the MCX futures leg
  if (interval === "1d" && range === "1y") return chart(RAW[yahoo]!, { symbol, currency: currency ?? "", scale: spec.scale, rmt });
  const t = tuples(COUNT[interval] ?? 60, STEP_SEC[interval] ?? DAY, RMT, spec.base);
  return chart(t, { symbol, currency: currency ?? "", scale: spec.scale, rmt });
};

type Fetcher = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;
const json = (body: unknown, status = 200): Response => ({ ok: status >= 200 && status < 300, status, json: async () => body }) as Response;
const upstream = (handle: (u: URL) => unknown | Promise<unknown>): Fetcher => async (input) => json(await handle(new URL(String(input))));

/** The reason the bundle fails closed on: a quote with no observation time cannot be aged (C35). */
const NO_OBSERVATION_TIME_REASON = "the futures leg disclosed no observation time — no freshness claim can be made";

/** The same healthy Yahoo with the MCX FUTURES leg's observation time withheld —
 *  `regularMarketTime` null, or the key absent: the two shapes a payload that
 *  discloses no observation time takes. Only that leg's answer changes (it still
 *  carries a price); the USD/INR leg and every other answer are unchanged. */
const healthyWithoutObservationTime = (u: URL, shape: "null" | "absent"): unknown => {
  const h = healthy(u) as { chart: { result: Array<{ meta: Record<string, unknown> }> } };
  const yahoo = decodeURIComponent(u.pathname.split("/chart/")[1] ?? "");
  if (yahoo === "GC=F" && !u.searchParams.get("interval") && !u.searchParams.get("range")) {
    if (shape === "null") h.chart.result[0]!.meta.regularMarketTime = null;
    else delete h.chart.result[0]!.meta.regularMarketTime;
  }
  return h;
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  vi.mocked(checkRateLimit).mockResolvedValue({ allowed: true, count: 0 });
  resetProviderHealth();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const build = (symbol: string, timeframe: CommodityTimeframe = "1M", fetchImpl?: Fetcher) =>
  buildCommodityDetailBundle({ symbol, timeframe, nowMs: NOW, fetchImpl });

const call = async (symbol: string, query = "tf=1M", fetchImpl?: Fetcher) => {
  const stub = vi.fn(fetchImpl ?? (async (input: unknown) => json(healthy(new URL(String(input))))));
  vi.stubGlobal("fetch", stub);
  const url = `https://t.test/api/commodity-detail/${encodeURIComponent(symbol)}?${query}`;
  const req = { url, nextUrl: new URL(url), headers: new Headers() } as unknown as NextRequest;
  const res = await GET(req, { params: Promise.resolve({ symbol }) });
  return { res, stub, status: res.status, cache: res.headers.get("cache-control"), body: (await res.json()) as Record<string, unknown> };
};

const numericLeafPaths = (v: unknown, path = "", out: string[] = []): string[] => {
  if (typeof v === "number") { if (Number.isFinite(v)) out.push(path); return out; }
  if (Array.isArray(v)) { v.forEach((x, i) => numericLeafPaths(x, `${path}[${i}]`, out)); return out; }
  if (v && typeof v === "object") { for (const [k, x] of Object.entries(v)) numericLeafPaths(x, path ? `${path}.${k}` : k, out); }
  return out;
};
/** Metadata numbers an UNAVAILABLE bundle may still carry — no market number is among them. */
const UNAVAILABLE_ALLOWED = new Set([
  "price_series.fetched_at", "price_series.warm_up", "price_series.visible_bars", "price_series.bars_dropped",
  "range_52w.bars_used", "technicals.bars",
  "technicals.parameters.sma20.period", "technicals.parameters.bollinger20.period", "technicals.parameters.bollinger20.k",
  "technicals.parameters.rsi14.period", "technicals.parameters.macd.fast", "technicals.parameters.macd.slow",
  "technicals.parameters.macd.signal",
]);
const assertNoMarketNumbers = (bundle: unknown): void => {
  const leaks = numericLeafPaths(bundle).filter((p) => !UNAVAILABLE_ALLOWED.has(p));
  expect(leaks, "an UNAVAILABLE bundle carries numbers").toEqual([]);
};

const evidenceOf = (b: CommodityDetailBundle, id: string) => b.evidence.find((e) => e.metric_id === id)!;

// ── Independent references (C19) ─────────────────────────────────────────
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
function smaRef(closes: number[], period: number): number {
  const w = closes.slice(-period);
  return mean(w);
}
/** Wilder RSI(14), written from the definition — independent of lib/stockDetail. */
function rsiRef(closes: number[], period = 14): number {
  const gains: number[] = [];
  const losses: number[] = [];
  for (let i = 1; i < closes.length; i += 1) {
    const d = closes[i]! - closes[i - 1]!;
    gains.push(d > 0 ? d : 0);
    losses.push(d < 0 ? -d : 0);
  }
  let ag = mean(gains.slice(0, period));
  let al = mean(losses.slice(0, period));
  for (let i = period; i < gains.length; i += 1) {
    ag = (ag * (period - 1) + gains[i]!) / period;
    al = (al * (period - 1) + losses[i]!) / period;
  }
  return al === 0 ? 100 : 100 - 100 / (1 + ag / al);
}

describe("commodity instruments — the class constants and the registry", () => {
  it("every registry row resolves to one canonical instrument, and the 14 international rows map to the SAME Yahoo contract the quote path uses", () => {
    expect(COMMODITIES).toHaveLength(17);
    const kinds = { continuous_front_month_future: 0, mcx_derived_usd_inr: 0 };
    for (const row of COMMODITIES) {
      const inst = resolveCommodityInstrument(row.symbol.toLowerCase())!;
      expect(inst.instrument_id, row.symbol).toBe(row.symbol);
      expect(inst.name).toBe(row.name);
      expect(inst.unit).toBe(row.unit);
      expect(inst.currency, `${row.symbol} ${row.unit}`).toBe(row.unit.startsWith("/") ? "INR" : "USD");
      kinds[inst.instrument_kind] += 1;
      if (inst.instrument_kind === "continuous_front_month_future") {
        expect(inst.yahoo_instrument, row.symbol).toBe(YAHOO_COMMODITY_SYMBOLS[row.symbol]);
      } else {
        expect(inst.yahoo_instrument).toBeNull();
        expect(mcxDerivationFor(row.symbol)?.future).toBeTruthy();
      }
    }
    expect(kinds).toEqual({ continuous_front_month_future: 14, mcx_derived_usd_inr: 3 });
  });

  it("the three repaired rows (PLATINUM, PALLADIUM, ZINC) resolve to real Yahoo contracts, not *.NS", () => {
    for (const s of ["PLATINUM", "PALLADIUM", "ZINC"]) {
      const y = resolveCommodityInstrument(s)!.yahoo_instrument!;
      expect(y).toMatch(/=F$/);
      expect(y).not.toMatch(/\.NS$/);
    }
  });

  it("the cents conversion is asked of the ONE conversion function: exactly the registry's cents-quoted rows, factor 0.01, never re-listed", () => {
    const cents = COMMODITIES.filter((c) => resolveCommodityInstrument(c.symbol)!.requires_cents_normalisation).map((c) => c.symbol);
    // ZW WHEAT, ZC CORN, ZS SOYBEAN, CT COTTON quote in US cents (the chart meta's own `currency: USX`)
    expect(cents.sort()).toEqual(["CORN", "COTTON", "SOYBEAN", "WHEAT"]);
    expect(unitConversionFor("ZC=F")).toEqual({ from: "cents", to: "USD", factor: 0.01 });
    expect(unitConversionFor("GC=F")).toBeNull();
    expect(unitConversionFor(null)).toBeNull();
    expect(currencyForUnit("$/bu")).toBe("USD");
    expect(currencyForUnit("/10g")).toBe("INR");
    expect(currencyForUnit("bushels")).toBeNull();
  });

  it("class constants: nine intervals, three modes; the request gate is class-scoped (400 malformed / 404 unknown or non-commodity)", () => {
    expect(COMMODITY_TIMEFRAMES).toEqual(["1D", "1W", "1M", "3M", "6M", "1Y", "2Y", "5Y", "MAX"]);
    expect(COMMODITY_MODES).toEqual(["spot", "front_month", "futures_curve"]);
    expect(parseCommodityDetailRequest("corn", "")).toEqual({ ok: true, symbol: "CORN", timeframe: "1M" });
    expect(parseCommodityDetailRequest("GOLD", "2y")).toEqual({ ok: true, symbol: "GOLD", timeframe: "2Y" });
    expect(parseCommodityDetailRequest("../etc/passwd", "")).toEqual({ ok: false, status: 400, error: "Malformed symbol" });
    expect(parseCommodityDetailRequest("RELIANCE", "")).toEqual({ ok: false, status: 404, error: "Unknown symbol" });
    expect(parseCommodityDetailRequest("IN10YS", "")).toEqual({ ok: false, status: 404, error: "Unknown symbol" });
    expect(parseCommodityDetailRequest("GOLD", "3Y")).toEqual({ ok: false, status: 400, error: "Invalid timeframe" });
  });
});

describe("C34/C36 — unit coherence: quote AND chart series in the SAME unit", () => {
  it("CORN (ZC=F, quoted by Yahoo in cents): dollars in the quote, every OHLC field, the range and the indicator; factor 0.01 disclosed", async () => {
    const res = await build("CORN", "1M", upstream(healthy));
    expect(res.httpStatus).toBe(200);
    const b = res.bundle;
    const f = 0.01;
    const daily = RAW["ZC=F"]!;
    expect(b.price_series.unit_conversion).toEqual({ from: "cents", to: "USD", factor: 0.01 });
    expect(b.instrument.requires_cents_normalisation).toBe(true);
    // quote: the latest daily close vs the prior daily close, both in dollars
    const ltp = daily[daily.length - 1]!.c * f;
    const prev = daily[daily.length - 2]!.c * f;
    expect(b.quote.ltp).toBeCloseTo(ltp, 8);
    expect(b.quote.previous_close).toBeCloseTo(prev, 8);
    expect(b.quote.unit).toBe("$/bu");
    // every OHLC field of the series: the chart window is 1d/6mo → the fixture's 120 daily bars walking around 440 cents
    const closes = b.price_series.close;
    expect(closes.every((c) => c > 3 && c < 6), "closes in dollars per bushel").toBe(true);
    expect(closes.some((c) => c > 400), "a cents value leaked into the chart").toBe(false);
    for (let i = 0; i < b.price_series.open.length; i += 1) {
      expect(b.price_series.high[i]! - b.price_series.low[i]!).toBeCloseTo(2.75 * f, 8);
      expect(b.price_series.low[i]!).toBeLessThanOrEqual(b.price_series.open[i]!);
    }
    // range in dollars too
    expect(b.range_52w.low_52w).toBeCloseTo(Math.min(...daily.map((x) => x.l)) * f, 8);
    expect(b.range_52w.high_52w).toBeCloseTo(Math.max(...daily.map((x) => x.h)) * f, 8);
    expect(b.range_52w.low_52w).toBeLessThan(6);
    // disclosed in the evidence record of every price-valued metric
    for (const id of ["quote.ltp", "price_series.last_close", "range.low_52w", "technicals.sma20"]) {
      expect(evidenceOf(b, id).limitations.join(" "), id).toContain("unit_conversion: Yahoo cents → USD (×0.01)");
      expect(evidenceOf(b, id).unit).toBe("$/bu");
    }
    expect(b.price_series.provider_meta?.currency).toBe("USX");
    expect(b.price_series.limitations.join(" ")).toContain("quoting unit per Yahoo's own meta: USX");
  });

  it("GOLD (GC=F, dollars): no conversion, the served value is Yahoo's own, and the two changes are SEPARATE fields", async () => {
    const res = await build("GOLD", "1M", upstream(healthy));
    const b = res.bundle;
    const daily = RAW["GC=F"]!;
    expect(b.price_series.unit_conversion).toBeNull();
    expect(b.instrument.requires_cents_normalisation).toBe(false);
    expect(b.quote.ltp).toBe(daily[daily.length - 1]!.c);
    // C36: absolute = ltp − previousClose; percentage = absolute ÷ previousClose × 100 — one is never the other
    const abs = b.quote.ltp! - b.quote.previous_close!;
    expect(b.quote.absolute_change).toBeCloseTo(abs, 10);
    expect(b.quote.percentage_change).toBeCloseTo((abs / b.quote.previous_close!) * 100, 10);
    expect(b.quote.absolute_change === b.quote.percentage_change).toBe(false);
    expect(b.quote.unit).toBe("$/oz");
    expect(b.price_series.provider_meta?.currency).toBe("USD");
  });

  it("C37 at the trust boundary: a meta currency that contradicts the disclosed conversion fails closed (both directions)", async () => {
    const cornAsUsd = await build("CORN", "1M", upstream((u) => healthy(u, { currency: "USD" })));
    expect(cornAsUsd.httpStatus).toBe(503);
    expect(cornAsUsd.cacheControl).toBe("no-store");
    assertNoMarketNumbers(cornAsUsd.bundle);
    expect(cornAsUsd.bundle.quote.unavailable_reason).toContain("contradicts the disclosed unit conversion");
    const goldAsCents = await build("GOLD", "1M", upstream((u) => healthy(u, { currency: "USX" })));
    expect(goldAsCents.httpStatus).toBe(503);
    assertNoMarketNumbers(goldAsCents.bundle);
  });

  it("2Y is cut from the shared transport's 3Y weekly window and says so", async () => {
    const res = await build("GOLD", "2Y", upstream(healthy));
    const s = res.bundle.price_series;
    expect(s.timeframe).toBe("2Y");
    expect(s.timeframe_fetched).toBe("3Y");
    expect(s.cadence).toBe("weekly");
    const cutoff = NOW - 730 * 86_400_000;
    expect(s.warm_up).toBe(s.timestamps.filter((t) => t < cutoff).length);
    expect(s.visible_bars).toBe(s.timestamps.length - s.warm_up);
    expect(s.limitations.join(" ")).toContain("2Y window cut from the 5y 1wk fetch");
  });
});

describe("v8.8.4 class contract — no curve, expiry, roll or inventory assertion without dated contract-level observations", () => {
  it("a continuous row: spot, futures curve, expiry, roll and inventory are explicit Unavailable with the rule text — and no number rides in them", async () => {
    const b = (await build("GOLD", "1M", upstream(healthy))).bundle;
    for (const key of ["spot", "futures_curve", "expiry", "roll", "inventory"] as const) {
      expect(b.unavailable[key]?.status, key).toBe("UNAVAILABLE");
      expect(b.unavailable[key]?.reason, key).toMatch(/no dated contract-level observations|no separate spot observation|no exchange stock-report/);
      expect(b.unavailable[key]?.symbol).toBe("GOLD");
      expect(numericLeafPaths(b.unavailable[key])).toEqual([]);
    }
    expect(b.unavailable.expiry.reason).toContain("the provider's continuous-contract label is not an expiry");
    expect(b.contract_label.label).toBeNull();
    expect(b.contract_label.reason).toContain("shortName is not exposed");
    expect(b.contract_label.note).toContain("NOT a contract expiry");
    const curveEvidence = b.evidence.filter((e) => e.metric_id.startsWith("curve."));
    expect(curveEvidence.map((e) => e.metric_id)).toEqual(["curve.spot", "curve.futures_curve", "curve.expiry", "curve.roll", "curve.inventory"]);
    for (const e of curveEvidence) {
      expect(e.value).toBeNull();
      expect(e.status).toBe("UNAVAILABLE");
      expect(e.valueType).toBe("unavailable");
      expect(e.limitations[0]).toMatch(/unavailable/i);
    }
  });

  it("an MCX-derived row has no spot section (the served value is the derived quote) and no contract label", async () => {
    const b = (await build("GOLDMCX", "1M", upstream(healthy))).bundle;
    expect(b.unavailable.spot).toBeUndefined();
    for (const key of ["futures_curve", "expiry", "roll", "inventory"] as const) {
      expect(b.unavailable[key]?.status).toBe("UNAVAILABLE");
    }
    expect(b.contract_label.label).toBeNull();
  });
});

describe("MCX-derived rows — DERIVED quote, no history numbers anywhere", () => {
  it("GOLDMCX: the price path's derived figure labelled DERIVED with its lineage; price series, technicals, volume and range Unavailable", async () => {
    const res = await build("GOLDMCX", "1M", upstream(healthy));
    expect(res.httpStatus).toBe(200);
    const b = res.bundle;
    // independent reference: GC=F 3500 USD/oz × 85 INR/USD ÷ 31.1034768 g/oz × 10 g
    const legs = mcxDerivationFor("GOLDMCX")!;
    const lastClose = RAW["GC=F"]![RAW["GC=F"]!.length - 1]!.c;
    expect(b.quote.ltp).toBeCloseTo((lastClose * 85 / legs.troyOunceGrams!) * legs.grams!, 4);
    expect(b.quote.value_type).toBe("derived");
    expect(b.quote.derivation).toContain("international future GC=F (USD) × USD/INR spot");
    expect(b.quote.previous_close).toBeNull();
    expect(b.quote.absolute_change).toBeNull();
    expect(b.quote.percentage_change).toBeNull();
    expect(b.quote.unit).toBe("/10g");
    expect(b.quote.currency).toBe("INR");
    expect(b.quote.status).toBe("DELAYED");
    const ev = evidenceOf(b, "quote.ltp");
    expect(ev.valueType).toBe("observed");
    expect(ev.derivation.kind).toBe("DERIVED");
    expect(b.price_series.status).toBe("UNAVAILABLE");
    expect(b.price_series.unavailable_reason).toBe("no history instrument for MCX-derived rows");
    expect(b.price_series.close).toEqual([]);
    expect(b.technicals.sma20).toEqual([]);
    expect(b.technicals.last_valid_value).toBeNull();
    expect(b.technicals.unavailable_reason).toBe("no history instrument for MCX-derived rows");
    expect(b.volume.latest).toBeNull();
    expect(b.range_52w.low_52w).toBeNull();
    expect(b.range_52w.range_position_pct).toBeNull();
    // The ONLY market number in the whole bundle is the derived quote itself (and its evidence twin).
    const nums = numericLeafPaths(b).filter((p) => !UNAVAILABLE_ALLOWED.has(p));
    expect(nums).toEqual(["quote.observed_at", "quote.ltp", "evidence[0].expiry", "evidence[0].value"]);
  });

  it("GOLDMCX with a derivation leg down → 503, no-store, no numbers", async () => {
    const res = await build("GOLDMCX", "1M", upstream((u) => (decodeURIComponent(u.pathname).includes("INR") ? json({}, 500) : healthy(u))));
    expect(res.httpStatus).toBe(503);
    expect(res.cacheControl).toBe("no-store");
    assertNoMarketNumbers(res.bundle);
    expect(res.bundle.quote.unavailable_reason).toContain("derivation leg did not answer");
  });

  // Positive control: the test above — the same legs WITH an observation time serve 200 and the number.
  it.each(["null", "absent"] as const)("GOLDMCX whose futures leg discloses no observation time (regularMarketTime %s) → 503, no-store, NO numbers — a price that cannot be aged is never served", async (shape) => {
    const res = await build("GOLDMCX", "1M", upstream((u) => healthyWithoutObservationTime(u, shape)));
    expect(res.httpStatus).toBe(503);
    expect(res.cacheControl).toBe("no-store");
    assertNoMarketNumbers(res.bundle);
    expect(res.bundle.quote).toMatchObject({
      status: "UNAVAILABLE", value_type: "unavailable", ltp: null, observed_at: null,
      unavailable_reason: NO_OBSERVATION_TIME_REASON, limitations: [`unavailable: ${NO_OBSERVATION_TIME_REASON}`],
    });
    expect(res.bundle.evidence.every((e) => e.value === null && e.status === "UNAVAILABLE")).toBe(true);
    // the class shape of an MCX row is kept: no spot section (the served value IS the derived quote)
    expect(res.bundle.unavailable.spot).toBeUndefined();
    for (const key of ["futures_curve", "expiry", "roll", "inventory"] as const) {
      expect(res.bundle.unavailable[key]?.status, key).toBe("UNAVAILABLE");
    }
  });
});

describe("C19 — independent references: range position, SMA(20), RSI(14)", () => {
  it("range_position_pct is ONE shared value equal to the hand formula, and the evidence twin is identical", async () => {
    const b = (await build("GOLD", "1M", upstream(healthy))).bundle;
    const daily = RAW["GC=F"]!;
    const lows = daily.slice(-252).map((x) => x.l);
    const highs = daily.slice(-252).map((x) => x.h);
    const low = Math.min(...lows);
    const high = Math.max(...highs);
    const ltp = daily[daily.length - 1]!.c;
    const expected = ((ltp - low) / (high - low)) * 100;
    expect(b.range_52w.low_52w).toBeCloseTo(low, 10);
    expect(b.range_52w.high_52w).toBeCloseTo(high, 10);
    expect(b.range_52w.range_position_pct).toBeCloseTo(expected, 10);
    expect(evidenceOf(b, "range.position_pct").value).toBe(b.range_52w.range_position_pct);
    expect(evidenceOf(b, "range.position_pct").unit).toBe("%");
  });

  it("technicals equal an independently computed SMA(20) and Wilder RSI(14) over the SAME (converted) closes", async () => {
    for (const symbol of ["GOLD", "CORN"]) {
      const b = (await build(symbol, "1M", upstream(healthy))).bundle;
      const closes = b.price_series.close;
      expect(closes).toHaveLength(120);
      const sma = b.technicals.sma20;
      expect(sma[18]).toBeNull();
      expect(sma[19]).toBeCloseTo(smaRef(closes.slice(0, 20), 20), 8);
      expect(sma[119]).toBeCloseTo(smaRef(closes, 20), 8);
      expect(b.technicals.last_valid_value?.sma20).toBeCloseTo(smaRef(closes, 20), 8);
      const rsi = b.technicals.rsi14;
      expect(rsi[13]).toBeNull();
      // the first Wilder value sits at index period (14 changes need 15 closes)
      expect(rsi[14]).toBeCloseTo(rsiRef(closes.slice(0, 15)), 8);
      expect(rsi[15]).toBeCloseTo(rsiRef(closes.slice(0, 16)), 8);
      expect(rsi[119]).toBeCloseTo(rsiRef(closes), 8);
      expect(b.technicals.last_valid_value?.rsi14).toBeCloseTo(rsiRef(closes), 8);
      // indicator evidence carries the chart's own unit for the SMA, none for the RSI index
      expect(evidenceOf(b, "technicals.sma20").unit).toBe(b.quote.unit);
      expect(evidenceOf(b, "technicals.rsi14").unit).toBeNull();
    }
  });

  it("volume: the newest visible bar's volume, and the 20-bar mean only over DAILY bars", async () => {
    const daily = (await build("GOLD", "1M", upstream(healthy))).bundle;
    const vols = daily.price_series.volume.slice(daily.price_series.warm_up);
    expect(daily.volume.cadence).toBe("daily");
    expect(daily.volume.latest).toBe(vols[vols.length - 1]);
    expect(daily.volume.avg_20d).toBeCloseTo(mean(vols.slice(-20)), 8);
    const weekly = (await build("GOLD", "1Y", upstream(healthy))).bundle;
    expect(weekly.volume.cadence).toBe("weekly");
    expect(weekly.volume.latest).toBeGreaterThan(0);
    expect(weekly.volume.avg_20d).toBeNull();
    expect(weekly.volume.limitations.join(" ")).toContain("20-bar average unavailable — the weekly series is not daily");
  });
});

describe("the 52-week range — the roll disclosure (C1/C34): on the block and on every range.* evidence record", () => {
  /** ONE factual limitation: it names the series and the mechanism — never that a roll occurred. */
  const RANGE_ROLL_NOTE =
    "the 52-week low, high and position are read off Yahoo's unadjusted continuous front-month series; a contract roll inside the window shifts the series by the spread between the expiring and the next contract and can set or move the low, the high and the position (no roll adjustment is applied; dated contract data is unavailable)";
  const QUOTE_ROLL_NOTE =
    "the previous close is the prior daily bar of Yahoo's continuous front-month series; a contract roll between the two bars contributes to the change (no roll adjustment is applied)";

  it.each([["GOLD", "1M"], ["GOLD", "1D"], ["CORN", "1M"]] as const)("%s %s: range_52w.limitations and each range.* record carry the roll note exactly once", async (symbol, tf) => {
    const b = (await build(symbol, tf, upstream(healthy))).bundle;
    expect(b.range_52w.status).not.toBe("UNAVAILABLE");
    expect(b.range_52w.limitations.filter((l) => l === RANGE_ROLL_NOTE)).toHaveLength(1);
    const records = b.evidence.filter((e) => e.metric_id.startsWith("range."));
    expect(records.map((e) => e.metric_id)).toEqual(["range.low_52w", "range.high_52w", "range.position_pct"]);
    for (const e of records) {
      expect(e.value, e.metric_id).not.toBeNull();
      expect(e.limitations.filter((l) => l === RANGE_ROLL_NOTE), e.metric_id).toHaveLength(1);
    }
    // the range carries its OWN disclosure, not the quote's two-bar one; the quote keeps its own
    expect(b.quote.limitations).toContain(QUOTE_ROLL_NOTE);
    expect(b.range_52w.limitations).not.toContain(QUOTE_ROLL_NOTE);
    expect(b.quote.limitations).not.toContain(RANGE_ROLL_NOTE);
  });

  it("the note rides only with numbers: an MCX row's unavailable range and its null range.* records carry none of it", async () => {
    const mcx = (await build("GOLDMCX", "1M", upstream(healthy))).bundle;
    expect(mcx.range_52w.status).toBe("UNAVAILABLE");
    expect(mcx.range_52w.limitations.join(" ")).not.toContain("52-week low, high and position");
    for (const id of ["range.low_52w", "range.high_52w", "range.position_pct"]) {
      expect(evidenceOf(mcx, id).value, id).toBeNull();
      expect(evidenceOf(mcx, id).limitations.join(" "), id).not.toContain("52-week low, high and position");
    }
  });
});

describe("C35 — freshness: DELAYED inside the observation's own session, STALE once a newer one opened, never LIVE", () => {
  it("the Globex session rule against hand-converted New York instants (EST and EDT, a weekend, both DST switches)", () => {
    expect(newYorkOffsetMs(Date.parse("2026-12-30T09:30:00Z"))).toBe(-5 * 3_600_000);
    expect(newYorkOffsetMs(Date.parse("2026-07-07T13:30:00Z"))).toBe(-4 * 3_600_000);
    // Wed 30 Dec 04:30 EST, in the Tue 18:00 → Wed 17:00 session → next open Wed 18:00 EST = 23:00Z
    expect(nextGlobexOpenMs(Date.parse("2026-12-30T09:30:00Z"))).toBe(Date.parse("2026-12-30T23:00:00Z"));
    // Wed 23:30 EST (after 18:00) → next open Thu 18:00 EST
    expect(nextGlobexOpenMs(Date.parse("2026-12-31T04:30:00Z"))).toBe(Date.parse("2026-12-31T23:00:00Z"));
    // Fri 08 Jan 2027 10:00 EST → Friday opens no session → Sun 10 Jan 18:00 EST
    expect(nextGlobexOpenMs(Date.parse("2027-01-08T15:00:00Z"))).toBe(Date.parse("2027-01-10T23:00:00Z"));
    // Sat 09 Jan 12:00 EST → Sunday 18:00 EST
    expect(nextGlobexOpenMs(Date.parse("2027-01-09T17:00:00Z"))).toBe(Date.parse("2027-01-10T23:00:00Z"));
    // Wed 07 Jul 2027 09:00 EDT → Wed 18:00 EDT = 22:00Z
    expect(nextGlobexOpenMs(Date.parse("2027-07-07T13:00:00Z"))).toBe(Date.parse("2027-07-07T22:00:00Z"));
    // Sun 14 Mar 2027 01:00 EST (before the 02:00 switch) → Sun 18:00 EDT = 22:00Z
    expect(nextGlobexOpenMs(Date.parse("2027-03-14T06:00:00Z"))).toBe(Date.parse("2027-03-14T22:00:00Z"));
    // Fri 05 Nov 2027 09:00 EDT → Sun 07 Nov 18:00 EST (after the switch back) = 23:00Z
    expect(nextGlobexOpenMs(Date.parse("2027-11-05T13:00:00Z"))).toBe(Date.parse("2027-11-07T23:00:00Z"));
  });

  it("a recent observation is DELAYED; one older than the last session open is STALE; no observation time is UNAVAILABLE — and no badge is ever LIVE", () => {
    expect(commodityObservationFreshness(NOW - 600_000, NOW)).toEqual({
      status: "DELAYED", expiryMs: Date.parse("2026-12-30T23:00:00Z") - (NOW - 600_000), expiresAtMs: Date.parse("2026-12-30T23:00:00Z"),
    });
    expect(commodityObservationFreshness(Date.parse("2026-12-28T14:00:00Z"), NOW).status).toBe("STALE"); // Mon 09:00 EST
    expect(commodityObservationFreshness(null, NOW)).toEqual({ status: "UNAVAILABLE", expiryMs: null, expiresAtMs: null });
    expect(commodityObservationFreshness(NOW, NOW, "unavailable").status).toBe("UNAVAILABLE");
  });

  it("the bundle: a fresh print reads DELAYED everywhere, an old one STALE everywhere; Yahoo is never LIVE", async () => {
    const fresh = (await build("GOLD", "1M", upstream(healthy))).bundle;
    for (const s of [fresh.quote.status, fresh.price_series.status, fresh.technicals.status, fresh.volume.status, fresh.range_52w.status]) {
      expect(s).toBe("DELAYED");
    }
    expect(fresh.quote.observed_at).toBe(RMT * 1000);
    expect(fresh.price_series.freshness.expires_at).toBe(Date.parse("2026-12-30T23:00:00Z"));
    expect(evidenceOf(fresh, "quote.ltp").expiry).toBe(Date.parse("2026-12-30T23:00:00Z") - RMT * 1000);
    // Mon 28 Dec 09:00 EST — a newer session (Mon 18:00) opened without it
    const stale = (await build("GOLD", "1M", upstream((u) => healthy(u, { rmt: Math.floor(Date.parse("2026-12-28T14:00:00Z") / 1000) })))).bundle;
    for (const s of [stale.quote.status, stale.price_series.status, stale.technicals.status, stale.range_52w.status]) expect(s).toBe("STALE");
    expect(stale.evidence.every((e) => e.status !== "LIVE")).toBe(true);
    expect(JSON.stringify(stale)).not.toMatch(/"LIVE"/);
    expect(JSON.stringify(fresh)).not.toMatch(/"LIVE"/);
  });
});

describe("evidence — the 7 registry dimensions on every record, bound to the symbol", () => {
  it("every record carries all seven dimensions plus symbol, metric_id, value, source, limitations and a registry status", async () => {
    const b = (await build("CORN", "1M", upstream(healthy))).bundle;
    expect(b.evidence.length).toBeGreaterThanOrEqual(24);
    const ids = b.evidence.map((e) => e.metric_id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const e of b.evidence) {
      for (const k of METRIC_DIMENSION_KEYS) expect(e, `${e.metric_id}.${k}`).toHaveProperty(k);
      expect(e.symbol).toBe("CORN");
      expect(e.source).toBe("Yahoo Finance chart API");
      expect(e.provenance).toBe("yahoo");
      expect(e.freshness).toBe("delayed");
      expect(["DELAYED", "STALE", "UNAVAILABLE"]).toContain(e.status);
      expect(Array.isArray(e.limitations)).toBe(true);
    }
    expect(evidenceOf(b, "quote.absolute_change").derivation).toEqual({ kind: "DERIVED", lineage: "quote.ltp − quote.previous_close" });
    expect(evidenceOf(b, "quote.percentage_change").derivation.lineage).toContain("÷");
    expect(b.modes).toEqual(["spot", "front_month", "futures_curve"]);
    expect(new Date(b.generated_at).toISOString()).toBe(new Date(NOW).toISOString());
  });
});

describe("C18 — upstream down: 503, no-store, every dependent section explicit, NO numbers", () => {
  it("a 500 from Yahoo on EITHER fetch", async () => {
    const res = await build("GOLD", "1M", upstream((u) => (u.searchParams.get("range") === "1y" ? json({}, 500) : healthy(u))));
    expect(res.httpStatus).toBe(503);
    expect(res.cacheControl).toBe("no-store");
    assertNoMarketNumbers(res.bundle);
    expect(res.bundle.quote.status).toBe("UNAVAILABLE");
    expect(res.bundle.price_series.status).toBe("UNAVAILABLE");
    expect(res.bundle.technicals.status).toBe("UNAVAILABLE");
    expect(res.bundle.volume.status).toBe("UNAVAILABLE");
    expect(res.bundle.range_52w.status).toBe("UNAVAILABLE");
    expect(res.bundle.evidence.every((e) => e.value === null && e.status === "UNAVAILABLE")).toBe(true);
  });

  it("a timeout, a malformed payload, a close-only history and another instrument's chart", async () => {
    const timeout: Fetcher = async () => { throw new DOMException("aborted", "TimeoutError"); };
    expect((await build("GOLD", "1M", timeout)).httpStatus).toBe(503);
    expect((await build("GOLD", "1M", upstream(() => ({ chart: { result: [{ meta: {} }] } })))).httpStatus).toBe(503);
    const closeOnly = upstream((u) => {
      const h = healthy(u) as { chart: { result: Array<{ meta: object; timestamp: number[]; indicators: object }> } };
      const r = h.chart.result[0]!;
      return { chart: { result: [{ ...r, indicators: { quote: [{ close: new Array(r.timestamp.length).fill(100) }] } }] } };
    });
    expect((await build("GOLD", "1M", closeOnly)).httpStatus).toBe(503);
    const other = await build("CORN", "1M", upstream((u) => healthy(u, { symbol: "ZW=F" })));
    expect(other.httpStatus).toBe(503);
    expect(other.bundle.quote.unavailable_reason).toBe("upstream returned a different instrument");
    assertNoMarketNumbers(other.bundle);
  });

  it("an unknown or non-canonical symbol never gets a bundle", async () => {
    const res = await build("RELIANCE", "1M", upstream(healthy));
    expect(res.httpStatus).toBe(503);
    assertNoMarketNumbers(res.bundle);
    expect(res.bundle.quote.unavailable_reason).toBe("not a registry commodity");
  });
});

describe("C34 — symbol isolation", () => {
  it("the assertion throws on ANY nested record bound to another symbol (A → B never shows A's data)", async () => {
    const good = (await build("GOLD", "1M", upstream(healthy))).bundle;
    expect(() => assertCommoditySymbolIsolation(good, "GOLD")).not.toThrow();
    const tamper = (fn: (b: CommodityDetailBundle) => void): void => {
      const copy = JSON.parse(JSON.stringify(good)) as CommodityDetailBundle;
      fn(copy);
      expect(() => assertCommoditySymbolIsolation(copy, "GOLD")).toThrow(CommoditySymbolIsolationError);
    };
    tamper((b) => { b.quote.symbol = "CORN"; });
    tamper((b) => { b.instrument.identifiers.yahoo_meta_symbol = "ZW=F"; b.instrument.instrument_id = "CORN"; });
    tamper((b) => { b.price_series.close[0] = 1; b.price_series.symbol = "SILVER"; });
    tamper((b) => { b.technicals.symbol = "WTI"; });
    tamper((b) => { b.volume.symbol = "WTI"; });
    tamper((b) => { b.range_52w.symbol = "BRENT"; });
    tamper((b) => { b.contract_label.symbol = "ZINC"; });
    tamper((b) => { b.unavailable.roll!.symbol = "ZINC"; });
    tamper((b) => { b.evidence[3]!.symbol = "COPPER"; });
    // every nested record carries the same symbol in a healthy bundle
    expect(() => assertCommoditySymbolIsolation(good, "CORN")).toThrow(CommoditySymbolIsolationError);
  });

  it("the route answers 503 no-store with no numbers when the bundle is not isolated", async () => {
    const good = await buildCommodityDetailBundle({ symbol: "GOLD", timeframe: "1M", nowMs: NOW, fetchImpl: upstream(healthy) });
    if (good.httpStatus !== 200) throw new Error("fixture did not build");
    const tampered = JSON.parse(JSON.stringify(good.bundle)) as CommodityDetailBundle;
    tampered.quote.symbol = "CORN";
    vi.mocked(buildCommodityDetailBundle).mockResolvedValueOnce({ ...good, bundle: tampered });
    const url = "https://t.test/api/commodity-detail/GOLD?tf=1M";
    const req = { url, nextUrl: new URL(url), headers: new Headers() } as unknown as NextRequest;
    const res = await GET(req, { params: Promise.resolve({ symbol: "GOLD" }) });
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ error: "Commodity detail unavailable" });
  });
});

describe("the route — gates before any upstream call; cache headers by outcome", () => {
  it("200 → s-maxage=60, stale-while-revalidate=300; the symbol is canonical", async () => {
    const r = await call("corn", "tf=2Y");
    expect(r.status).toBe(200);
    expect(r.cache).toBe("s-maxage=60, stale-while-revalidate=300");
    expect(r.body.symbol).toBe("CORN");
    expect((r.body.price_series as { timeframe: string }).timeframe).toBe("2Y");
    expect(r.stub).toHaveBeenCalledTimes(2); // the chart and the daily 52-week series, nothing else
  });

  it("400 malformed / 404 unknown or non-commodity / 400 bad tf — all no-store, no upstream call", async () => {
    const malformed = await call("..%2Fetc%2Fpasswd");
    expect(malformed.status).toBe(400);
    expect(malformed.cache).toBe("no-store");
    expect(malformed.body).toEqual({ error: "Malformed symbol" });
    const stock = await call("RELIANCE");
    expect(stock.status).toBe(404);
    expect(stock.cache).toBe("no-store");
    expect(stock.body).toEqual({ error: "Unknown symbol" });
    const unknown = await call("NOSUCHCOMMODITY");
    expect(unknown.status).toBe(404);
    const badTf = await call("GOLD", "tf=3Y");
    expect(badTf.status).toBe(400);
    expect(badTf.body).toEqual({ error: "Invalid timeframe" });
    // the symbol gate answers before tf is even read — a non-commodity symbol is 404 whatever the tf says
    const stockTf = await call("RELIANCE", "tf=zzz");
    expect(stockTf.status).toBe(404);
    for (const r of [malformed, stock, unknown, badTf, stockTf]) expect(r.stub).not.toHaveBeenCalled();
  });

  it("upstream down through the route → 503 no-store, no numbers; 429 when the limiter refuses", async () => {
    const r = await call("GOLD", "tf=1M", upstream(() => json({}, 503)));
    expect(r.status).toBe(503);
    expect(r.cache).toBe("no-store");
    assertNoMarketNumbers(r.body);
    vi.mocked(checkRateLimit).mockResolvedValue({ allowed: false, count: 99 });
    const limited = await call("GOLD");
    expect(limited.status).toBe(429);
    expect(limited.cache).toBe("no-store");
  });

  it("an MCX row whose futures leg discloses no observation time → 503 no-store, no numbers, through the route", async () => {
    const r = await call("GOLDMCX", "tf=1M", upstream((u) => healthyWithoutObservationTime(u, "absent")));
    expect(r.status).toBe(503);
    expect(r.cache).toBe("no-store");
    assertNoMarketNumbers(r.body);
    expect(r.body.quote).toMatchObject({ status: "UNAVAILABLE", ltp: null, unavailable_reason: NO_OBSERVATION_TIME_REASON });
  });
});

describe("1D — a DECLARED provider limitation, not an upstream failure (FD-37 rules 4 and 7)", () => {
  // Measured 2026-12-31 against Yahoo's chart API for GC=F, CL=F, ZC=F, HG=F, SI=F and NG=F:
  // every continuous futures contract declares meta.validRanges starting at "1mo" and answers a
  // 1-day / 5-minute request with ZERO bars (7-day / 15-minute answers ~580). So 1D is not a
  // transient gap to fail closed on — it is a class fact to state. The chart, the indicators
  // computed on it and the latest visible volume become an explicit UNAVAILABLE with the reason;
  // the daily-observation sections (quote, 52-week range) still ship.
  it("1D ships the daily-observation sections and states the declared reason on the chart-derived ones — and never asks the provider for a 1-day chart", async () => {
    const seen: URL[] = [];
    const fetchImpl: Fetcher = async (input) => {
      const u = new URL(String(input));
      seen.push(u);
      return json(healthy(u));
    };
    const r = await build("GOLD", "1D", fetchImpl);
    expect(r.httpStatus, "a declared limitation is a served bundle, not a 503").toBe(200);
    expect(r.cacheControl).not.toMatch(/no-store/);
    const b = r.bundle;
    for (const section of [b.price_series, b.technicals, b.volume] as const) {
      expect(section.status).toBe("UNAVAILABLE");
      expect(section.unavailable_reason).toBe(UNAVAILABLE_REASONS.oneDay);
      expect(section.limitations.join(" ")).toContain(UNAVAILABLE_REASONS.oneDay);
    }
    expect(b.price_series.close).toEqual([]);
    expect(b.technicals.sma20).toEqual([]);
    expect(b.technicals.last_valid_value).toBeNull();
    expect(b.volume.latest).toBeNull();
    expect(b.volume.avg_20d).toBeNull();
    // the daily observation still ships
    expect(b.quote.status).not.toBe("UNAVAILABLE");
    expect(b.quote.ltp).not.toBeNull();
    expect(b.range_52w.status).not.toBe("UNAVAILABLE");
    expect(b.range_52w.low_52w).not.toBeNull();
    // evidence: the chart-derived numbers are null with the reason; the daily ones are present
    for (const id of ["price_series.last_close", "technicals.sma20", "technicals.rsi14", "technicals.macd", "volume.latest", "volume.avg_20d"]) {
      const e = evidenceOf(b, id);
      expect(e.value, id).toBeNull();
      expect(e.status, id).toBe("UNAVAILABLE");
      expect(e.limitations.join(" "), id).toContain(UNAVAILABLE_REASONS.oneDay);
    }
    for (const id of ["quote.ltp", "range.low_52w", "range.high_52w"]) {
      expect(evidenceOf(b, id).value, id).not.toBeNull();
    }
    // one upstream chart call only — the daily 52-week series; no 1-day request is made
    const chartCalls = seen
      .filter((u) => u.pathname.includes("/chart/"))
      .map((u) => `${u.searchParams.get("range")}/${u.searchParams.get("interval")}`);
    expect(chartCalls).toEqual(["1y/1d"]);
  });

  it("the daily fetch failing on a 1D request still fails the whole bundle closed (503, no-store, no numbers)", async () => {
    const r = await build("GOLD", "1D", upstream(() => json({}, 503)));
    expect(r.httpStatus).toBe(503);
    expect(r.cacheControl).toMatch(/no-store/);
    assertNoMarketNumbers(r.bundle);
  });

  it("1W is NOT covered by the declared rule: a failed 1-week chart still fails the bundle closed", async () => {
    const failing: Fetcher = async (input) => {
      const u = new URL(String(input));
      return u.searchParams.get("interval") === "15m" ? json({ chart: { result: null, error: { code: "Not Found" } } }) : json(healthy(u));
    };
    const r = await build("GOLD", "1W", failing);
    expect(r.httpStatus).toBe(503);
    expect(r.cacheControl).toMatch(/no-store/);
    assertNoMarketNumbers(r.bundle);
  });
});
