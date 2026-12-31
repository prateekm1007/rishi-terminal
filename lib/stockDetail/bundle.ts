// lib/stockDetail/bundle.ts — v88 stock-detail contract.
//
// ONE symbol-scoped bundle for GET /api/stock-detail/<SYMBOL>?tf=<TIMEFRAMES>:
//
//   { instrument, quote, range, price_series, technicals, evidence, generated_at }
//
// Principles (binding):
//   - One snapshot: the technicals are computed from the SAME fetched series
//     the chart shows (price_series), never from a second fetch.
//   - Fail closed (C2/C18): EITHER upstream fetch failing (5xx, timeout,
//     network, malformed payload, another instrument's chart, a close-only
//     history, no usable bars) makes EVERY dependent section an explicit
//     UNAVAILABLE state with a reason — no numbers anywhere — answered 503
//     with `Cache-Control: no-store`. Nothing is cached in this module.
//   - Symbol isolation (C34): every nested record carries `symbol`, equal to
//     the requested registry symbol; the transport refuses an upstream
//     answering with another ticker, and assertSymbolIsolation is the
//     server-side backstop that turns any drift into a thrown error (→ 503).
//   - Honest freshness (C35): Yahoo is a DELAYED transport — never LIVE;
//     badges resolve through lib/stockDetail/evidence.ts.
//   - C36: absolute and percentage change are separate fields derived from
//     the inputs independently; a missing input propagates as null.
//
// The route file stays thin; everything here is unit-tested with a mocked
// fetch (test/v88StockDetail_bundleAndRoute.test.ts).

import "server-only";
import { z } from "zod";
import { STOCKS } from "@/data/stocks";
import type { ProvenanceState } from "@/lib/lab/metricRegistry";
import { yahooTickerFromSymbol } from "@/lib/registry/yahooTicker";
import { isValidSymbolInput, normalizeSymbolInput } from "@/lib/registry/validateInput";
import { buildInstrumentId, type IdentityStatus } from "@/lib/registry/equityIdentity";
import { identityFieldsFor, providerSymbolFor } from "@/lib/registry/equityIdentityTable";
import {
  TIMEFRAMES,
  adxSeries,
  bollingerSeries,
  macdSeries,
  rsiSeries,
  smaSeries,
  type Series,
  type Timeframe,
} from "./indicatorSeries";
import {
  deriveQuote,
  fetchDailySeries52W,
  fetchOhlcvSeries,
  range52W,
  rangePosition,
  TIMEFRAME_SPECS,
  unavailablePriceSeries,
  type AdjustmentBasis,
  type PriceSeries,
  type UnavailableReason,
} from "./ohlcv";
import { buildEvidenceRecord, type StockEvidenceRecord } from "./evidence";

export const CACHE_SUCCESS = "s-maxage=60, stale-while-revalidate=300";
export const CACHE_NO_STORE = "no-store";
export const DEFAULT_TIMEFRAME: Timeframe = "1Y";

/** Path-segment syntax for a registry symbol (no dot or slash, so traversal and
 *  path fragments can never pass). Anything else is malformed (400) and never
 *  forwarded; a well-formed token that is not in the registry is unknown (404). */
const SYMBOL_SYNTAX = /^[A-Za-z0-9&_^=-]{1,20}$/;
const timeframeSchema = z.enum(TIMEFRAMES);

export type ParsedStockDetailRequest =
  | { ok: true; symbol: string; timeframe: Timeframe }
  | { ok: false; status: 400 | 404; error: string };

/** Validate the dynamic segment and `tf`: malformed → 400, unknown → 404 (stock-scoped). */
export function parseStockDetailRequest(rawSymbol: unknown, tfParam: unknown): ParsedStockDetailRequest {
  const raw = typeof rawSymbol === "string" ? rawSymbol.trim() : "";
  if (!SYMBOL_SYNTAX.test(raw)) return { ok: false, status: 400, error: "Malformed symbol" };
  if (!isValidSymbolInput(raw)) return { ok: false, status: 404, error: "Unknown symbol" };
  const symbol = normalizeSymbolInput(raw);
  // The stock master is this route's universe: a registry price symbol that is
  // not a stock (index, crypto, forex, bond) has no stock detail.
  if (!symbol || !Object.prototype.hasOwnProperty.call(STOCKS, symbol)) {
    return { ok: false, status: 404, error: "Unknown symbol" };
  }
  const tf = typeof tfParam === "string" ? tfParam.trim().toUpperCase() : "";
  if (tf === "") return { ok: true, symbol, timeframe: DEFAULT_TIMEFRAME };
  const parsed = timeframeSchema.safeParse(tf);
  if (!parsed.success) return { ok: false, status: 400, error: "Invalid timeframe" };
  return { ok: true, symbol, timeframe: parsed.data };
}

// ── Block shapes ──────────────────────────────────────────────────────────

export interface InstrumentBlock {
  symbol: string;
  /** Stable primary key `EXCHANGE:SYMBOL:ISIN` (or `EXCHANGE:SYMBOL` when the ISIN is unconfirmed). */
  instrument_id: string;
  /** Official ISIN from the authoritative listing; null when identity is UNRESOLVED. */
  isin: string | null;
  /** Confidence/provenance of the identity binding (OFFICIAL/ALIAS/NAME/UNRESOLVED). */
  identity_status: IdentityStatus;
  /** Provenance token for the identity row (e.g. nse:equity_l:2026-10-01). */
  identity_source: string;
  listed_on: string | null;
  /** The official/exchange symbol bound by the identity (differs from `symbol` for NAME/ALIAS rows); null when unresolved. */
  exchange_symbol: string | null;
  /** The registry's name for the symbol (never the upstream's long name). */
  company_name: string | null;
  exchange: string | null;
  currency: string | null;
  instrument_type: string | null;
  identifiers: {
    symbol: string;
    yahoo_symbol: string | null;
    yahoo_meta_symbol: string | null;
    /** The official symbol the provider was asked for when it differs from the app symbol (resolved identity). */
    provider_symbol?: string;
  };
}

/**
 * Canonical identity fields for one requested symbol, through the ONE owner
 * (`identityFieldsFor` in lib/registry/equityIdentityTable). The instrument id
 * uses the identity table's exchange only: an UNRESOLVED identity never borrows
 * the seed registry's venue (the page and the bundle used to disagree here).
 */
function instrumentIdentityFields(symbol: string): Pick<
  InstrumentBlock,
  "instrument_id" | "isin" | "identity_status" | "identity_source" | "listed_on" | "exchange_symbol"
> {
  const f = identityFieldsFor(symbol);
  return {
    instrument_id: f?.instrumentId ?? buildInstrumentId("", symbol.toUpperCase(), null),
    isin: f?.isin ?? null,
    identity_status: f?.status ?? "UNRESOLVED",
    identity_source: f?.source ?? "seed:placeholder",
    listed_on: f?.listedOn ?? null,
    exchange_symbol: f?.exchangeSymbol ?? null,
  };
}

export interface QuoteBlock {
  symbol: string;
  status: ProvenanceState;
  /** The provider the quote's series came from (the daily series' source) — never typed into a component. */
  source: "yahoo" | null;
  unavailable_reason?: UnavailableReason;
  observed_at: number | null;
  ltp: number | null;
  previous_close: number | null;
  absolute_change: number | null;
  percentage_change: number | null;
  limitations: string[];
}

export interface RangeBlock {
  symbol: string;
  status: ProvenanceState;
  unavailable_reason?: UnavailableReason;
  low_52w: number | null;
  high_52w: number | null;
  as_of: number | null;
  bars_used: number;
  adjustment_basis: AdjustmentBasis;
  /** (ltp − low) / (high − low) × 100, RAW (clamp only for rendering). */
  range_position_pct: number | null;
  limitations: string[];
}

/** Indicator parameters — the exact numbers the series below were computed with. */
export interface TechnicalParameters {
  sma20: { period: number };
  bollinger20: { period: number; k: number; stddev_convention: "population" };
  rsi14: { period: number; smoothing: "wilder" };
  macd: { fast: number; slow: number; signal: number };
  adx14: { period: number; smoothing: "wilder" };
}

export const TECHNICAL_PARAMETERS: TechnicalParameters = {
  sma20: { period: 20 },
  bollinger20: { period: 20, k: 2, stddev_convention: "population" },
  rsi14: { period: 14, smoothing: "wilder" },
  macd: { fast: 12, slow: 26, signal: 9 },
  adx14: { period: 14, smoothing: "wilder" },
};

/** Bars each indicator needs before its first honest value (the scalar cutoffs in lib/technical.ts). */
export const INDICATOR_MINIMUM_BARS: Record<keyof TechnicalParameters, number> = {
  sma20: TECHNICAL_PARAMETERS.sma20.period,
  bollinger20: TECHNICAL_PARAMETERS.bollinger20.period,
  rsi14: TECHNICAL_PARAMETERS.rsi14.period + 1, // period + 1 closes
  macd: TECHNICAL_PARAMETERS.macd.slow + TECHNICAL_PARAMETERS.macd.signal, // computeMACD's 35
  adx14: 2 * TECHNICAL_PARAMETERS.adx14.period + 1, // 2·period + 1 bars
};

export interface TechnicalsBlock {
  symbol: string;
  timeframe: Timeframe;
  status: ProvenanceState;
  unavailable_reason?: UnavailableReason;
  /** The observation the series were computed from — the chart's own snapshot. */
  observed_at: number | null;
  bars: number;
  parameters: TechnicalParameters;
  series: {
    sma20: Series;
    bollinger: { upper: Series; middle: Series; lower: Series };
    rsi14: Series;
    macd: { macd: Series; signal: Series; histogram: Series };
    adx14: { adx: Series; plus_di: Series; minus_di: Series };
  };
  /** The last point of every series (null while a series is still warming up); null when nothing is computable. */
  last_valid_value: Record<string, number | null> | null;
  warm_up_policy: {
    warm_up_bars: number;
    minimum_bars: Record<keyof TechnicalParameters, number>;
    computable: Record<keyof TechnicalParameters, boolean>;
    note: string;
    limitations: string[];
  };
}

export interface StockDetailBundle {
  symbol: string;
  instrument: InstrumentBlock;
  quote: QuoteBlock;
  range: RangeBlock;
  price_series: PriceSeries;
  technicals: TechnicalsBlock;
  evidence: StockEvidenceRecord[];
  generated_at: string;
}

export type StockDetailResult =
  | { httpStatus: 200; cacheControl: typeof CACHE_SUCCESS; bundle: StockDetailBundle }
  | { httpStatus: 503; cacheControl: typeof CACHE_NO_STORE; bundle: StockDetailBundle };

/** C34 backstop: a nested record bound to another symbol. The detail stays in the server log. */
export class SymbolIsolationError extends Error {
  constructor(public readonly offending: string, public readonly expected: string) {
    super(`symbol isolation violated: record '${offending}' is not bound to '${expected}'`);
    this.name = "SymbolIsolationError";
  }
}

/** Throw unless EVERY nested record of the bundle carries the requested symbol. */
export function assertSymbolIsolation(bundle: StockDetailBundle, expectedSymbol: string): void {
  const expect = (actual: unknown, label: string): void => {
    if (actual !== expectedSymbol) throw new SymbolIsolationError(`${label}=${String(actual)}`, expectedSymbol);
  };
  expect(bundle.symbol, "bundle");
  expect(bundle.instrument.symbol, "instrument");
  expect(bundle.instrument.identifiers.symbol, "instrument.identifiers");
  expect(bundle.quote.symbol, "quote");
  expect(bundle.range.symbol, "range");
  expect(bundle.price_series.symbol, "price_series");
  expect(bundle.technicals.symbol, "technicals");
  bundle.evidence.forEach((e, i) => expect(e.symbol, `evidence[${i}]`));
}

// ── Assembly ──────────────────────────────────────────────────────────────

/** An exchange code as the registry spells it, or null (one seed record carries a
 *  non-exchange string; it is never presented as an exchange). */
const exchangeOrNull = (v: unknown): string | null =>
  typeof v === "string" && /^[A-Z]{2,6}$/.test(v) ? v : null;

/** Every metric the evidence list carries — also the UNAVAILABLE record set. */
const EVIDENCE_METRIC_IDS: readonly string[] = [
  "quote.ltp", "quote.previous_close", "quote.absolute_change", "quote.percentage_change",
  "range.low_52w", "range.high_52w", "range.position_pct",
  "price_series.last_close",
  "technicals.sma20", "technicals.bollinger_upper", "technicals.bollinger_middle", "technicals.bollinger_lower",
  "technicals.rsi14", "technicals.macd", "technicals.macd_signal", "technicals.macd_histogram",
  "technicals.adx14", "technicals.plus_di14", "technicals.minus_di14",
];

const last = (s: Series): number | null => s[s.length - 1] ?? null;
const uniq = (xs: readonly string[]): string[] => [...new Set(xs)];
const nBars = (s: PriceSeries): number => s.close.length;

/** Every dependent section explicit, every value null, nothing numeric (C18). */
function unavailableBundle(args: {
  symbol: string; timeframe: Timeframe; yahooSymbol: string; nowMs: number; reason: UnavailableReason;
}): StockDetailResult {
  const { symbol, reason } = args;
  const registry = Object.prototype.hasOwnProperty.call(STOCKS, symbol) ? STOCKS[symbol] : undefined;
  const base = { symbol, status: "UNAVAILABLE" as const, unavailable_reason: reason };
  const nullQuote = { ltp: null, previous_close: null, absolute_change: null, percentage_change: null };
  const empty: Series = [];
  return {
    httpStatus: 503,
    cacheControl: CACHE_NO_STORE,
    bundle: {
      symbol,
      instrument: {
        symbol,
        company_name: registry?.name ?? null,
        exchange: exchangeOrNull(registry?.exchange),
        currency: null,
        instrument_type: null,
        ...instrumentIdentityFields(symbol),
        identifiers: { symbol, yahoo_symbol: args.yahooSymbol, yahoo_meta_symbol: null, ...(providerSymbolFor(symbol) !== symbol ? { provider_symbol: providerSymbolFor(symbol) } : {}) },
      },
      quote: { ...base, source: null, observed_at: null, ...nullQuote, limitations: [`unavailable: ${reason}`] },
      range: {
        ...base, low_52w: null, high_52w: null, as_of: null, bars_used: 0,
        adjustment_basis: "unadjusted", range_position_pct: null,
        limitations: [`unavailable: ${reason}`],
      },
      // The transport's own explicit record — one shape for "no series" everywhere.
      price_series: unavailablePriceSeries({
        symbol, yahooSymbol: args.yahooSymbol, timeframe: args.timeframe,
        spec: TIMEFRAME_SPECS[args.timeframe], nowMs: args.nowMs, reason,
      }),
      technicals: {
        symbol, timeframe: args.timeframe, status: "UNAVAILABLE", unavailable_reason: reason,
        observed_at: null, bars: 0, parameters: TECHNICAL_PARAMETERS,
        series: { sma20: empty, bollinger: { upper: empty, middle: empty, lower: empty }, rsi14: empty, macd: { macd: empty, signal: empty, histogram: empty }, adx14: { adx: empty, plus_di: empty, minus_di: empty } },
        last_valid_value: null,
        warm_up_policy: {
          warm_up_bars: 0, minimum_bars: { ...INDICATOR_MINIMUM_BARS },
          computable: { sma20: false, bollinger20: false, rsi14: false, macd: false, adx14: false },
          note: "no series — nothing computable",
          limitations: [`unavailable: ${reason}`],
        },
      },
      evidence: EVIDENCE_METRIC_IDS.map((metric_id) =>
        buildEvidenceRecord({ symbol, metric_id, value: null, observedAtMs: null, nowMs: args.nowMs, limitations: [`unavailable: ${reason}`] }),
      ),
      generated_at: new Date(args.nowMs).toISOString(),
    },
  };
}

/** Build the bundle. Never throws for an upstream failure — that is the 503 result. */
export async function buildStockDetailBundle(args: {
  symbol: string; timeframe: Timeframe; nowMs: number;
}): Promise<StockDetailResult> {
  const { symbol, timeframe, nowMs } = args;
  // The registry record is the instrument's identity (parseStockDetailRequest gates the input).
  const registry = Object.prototype.hasOwnProperty.call(STOCKS, symbol) ? STOCKS[symbol] : undefined;
  if (!registry) {
    // Never a bundle for an unverified symbol (parseStockDetailRequest gates this first).
    console.error(`[stockDetail/bundle] ${symbol} is not in the stock registry — refusing`);
    return unavailableBundle({ ...args, yahooSymbol: "", reason: "not a registry stock" });
  }
  // The provider is asked for the VERIFIED official symbol when the identity is resolved
  // (TATAMOTORS → TMPV.NS); the app route key stays in `identifiers.symbol`. Yahoo's own
  // meta.symbol must still equal the requested symbol (lib/stockDetail/ohlcv), so a provider
  // answering for another instrument fails closed.
  const providerSymbol = providerSymbolFor(symbol);
  const yahooSymbol = yahooTickerFromSymbol(providerSymbol);
  if (!yahooSymbol) return unavailableBundle({ ...args, yahooSymbol: "", reason: "no Yahoo instrument mapping" });

  // Two upstream calls, one per purpose: the chart (with warm-up) and the daily
  // 52-week series behind the quote and the range. Each returns an explicit
  // UNAVAILABLE record instead of throwing.
  const [series, daily] = await Promise.all([
    fetchOhlcvSeries({ symbol, yahooSymbol, timeframe, nowMs }),
    fetchDailySeries52W({ symbol, yahooSymbol, nowMs }),
  ]);
  const failed = [series, daily].find((s) => s.status === "UNAVAILABLE");
  if (failed) {
    const reason: UnavailableReason = failed.unavailable_reason ?? "no usable OHLCV bars";
    console.error(`[stockDetail/bundle] ${symbol} ${timeframe}: failing closed (${reason})`);
    return unavailableBundle({ symbol, timeframe, yahooSymbol, nowMs, reason });
  }

  const bars = nBars(series);
  const ev = (
    metric_id: string,
    value: number | null,
    observedAtMs: number | null,
    derivation: StockEvidenceRecord["derivation"],
    u: string | null,
    limitations: string[],
  ): StockEvidenceRecord =>
    buildEvidenceRecord({ symbol, metric_id, value, unit: u, observedAtMs, nowMs, derivation, limitations });

  // ── quote: the latest daily bar's close against the previous daily bar's close (one snapshot) ──
  const n = daily.close.length;
  const ltp = n >= 1 ? daily.close[n - 1] : null;
  const previousClose = n >= 2 ? daily.close[n - 2] : null;
  const quote = deriveQuote({ ltp, previousClose });
  const quoteObservedAt = daily.observed_at;
  const quoteStatus = daily.status;
  // Everything derived from the daily series inherits its caveats (dropped bars,
  // an in-progress last bar): a value is never cleaner than its input.
  const quoteLimitations = uniq([
    ...daily.limitations,
    ...(n < 2 ? ["fewer than 2 daily bars — no previous close to compare against"] : []),
  ]);

  // ── range: 52-week low/high and the raw position of the ltp inside it ──
  const range = range52W(daily);
  const rangeLimitations = uniq([...range.limitations, ...daily.limitations]);
  const position = rangePosition(quote.ltp, range.low_52w, range.high_52w);

  // ── technicals: the SAME series the chart shows (one snapshot) ──
  const p = TECHNICAL_PARAMETERS;
  const { high, low, close } = series;
  const sma20 = smaSeries(close, p.sma20.period);
  const boll = bollingerSeries(close, p.bollinger20.period, p.bollinger20.k);
  const rsi14 = rsiSeries(close, p.rsi14.period);
  const macd = macdSeries(close, p.macd.fast, p.macd.slow, p.macd.signal);
  const adx = adxSeries(high, low, close, p.adx14.period);
  const lastValid: Record<string, number | null> = {
    sma20: last(sma20), bollinger_upper: last(boll.upper), bollinger_middle: last(boll.middle), bollinger_lower: last(boll.lower),
    rsi14: last(rsi14), macd: last(macd.macd), macd_signal: last(macd.signal), macd_histogram: last(macd.histogram),
    adx14: last(adx.adx), plus_di14: last(adx.plusDi), minus_di14: last(adx.minusDi),
  };
  const computable: Record<keyof TechnicalParameters, boolean> = {
    sma20: bars >= INDICATOR_MINIMUM_BARS.sma20,
    bollinger20: bars >= INDICATOR_MINIMUM_BARS.bollinger20,
    rsi14: bars >= INDICATOR_MINIMUM_BARS.rsi14,
    macd: bars >= INDICATOR_MINIMUM_BARS.macd,
    adx14: bars >= INDICATOR_MINIMUM_BARS.adx14,
  };
  const warmUpLimitations = [
    ...series.limitations,
    ...(Object.keys(computable) as Array<keyof TechnicalParameters>)
      .filter((k) => !computable[k])
      .map((k) => `${k} not computable: ${bars} bars < ${INDICATOR_MINIMUM_BARS[k]} needed`),
  ];

  // ── evidence: one record per published number, all bound to this symbol ──
  const unit = daily.provider_meta?.currency ?? null;
  const seriesAt = series.observed_at;
  const derived = (lineage: string): StockEvidenceRecord["derivation"] => ({ kind: "DERIVED", lineage });
  const direct: StockEvidenceRecord["derivation"] = { kind: "DIRECT", lineage: null };
  const evidence: StockEvidenceRecord[] = [
    ev("quote.ltp", quote.ltp, quoteObservedAt, direct, unit, quoteLimitations),
    ev("quote.previous_close", quote.previous_close, quoteObservedAt, direct, unit, quoteLimitations),
    ev("quote.absolute_change", quote.absolute_change, quoteObservedAt, derived("quote.ltp − quote.previous_close"), unit, quoteLimitations),
    ev("quote.percentage_change", quote.percentage_change, quoteObservedAt, derived("quote.absolute_change ÷ quote.previous_close × 100"), "%", quoteLimitations),
    ev("range.low_52w", range.low_52w, range.as_of, derived(`min(low) over the last ≤252 daily bars (${range.bars_used} used)`), unit, rangeLimitations),
    ev("range.high_52w", range.high_52w, range.as_of, derived(`max(high) over the last ≤252 daily bars (${range.bars_used} used)`), unit, rangeLimitations),
    ev("range.position_pct", position, quoteObservedAt, derived("rangePosition(quote.ltp, range.low_52w, range.high_52w) — raw, unclamped"), "%", uniq([...rangeLimitations, ...quoteLimitations])),
    ev("price_series.last_close", last(close), seriesAt, direct, unit, series.limitations),
    ev("technicals.sma20", lastValid.sma20, seriesAt, derived(`SMA(${p.sma20.period}) of close, last bar`), unit, series.limitations),
    ev("technicals.bollinger_upper", lastValid.bollinger_upper, seriesAt, derived(`SMA(${p.bollinger20.period}) + ${p.bollinger20.k}·population σ, last bar`), unit, series.limitations),
    ev("technicals.bollinger_middle", lastValid.bollinger_middle, seriesAt, derived(`SMA(${p.bollinger20.period}) of close, last bar`), unit, series.limitations),
    ev("technicals.bollinger_lower", lastValid.bollinger_lower, seriesAt, derived(`SMA(${p.bollinger20.period}) − ${p.bollinger20.k}·population σ, last bar`), unit, series.limitations),
    ev("technicals.rsi14", lastValid.rsi14, seriesAt, derived(`Wilder RSI(${p.rsi14.period}), last bar`), null, series.limitations),
    ev("technicals.macd", lastValid.macd, seriesAt, derived(`EMA(${p.macd.fast}) − EMA(${p.macd.slow}), last bar`), unit, series.limitations),
    ev("technicals.macd_signal", lastValid.macd_signal, seriesAt, derived(`EMA(${p.macd.signal}) of the full MACD line, last bar`), unit, series.limitations),
    ev("technicals.macd_histogram", lastValid.macd_histogram, seriesAt, derived("macd − signal, last bar"), unit, series.limitations),
    ev("technicals.adx14", lastValid.adx14, seriesAt, derived(`Wilder ADX(${p.adx14.period}), last bar`), null, series.limitations),
    ev("technicals.plus_di14", lastValid.plus_di14, seriesAt, derived(`Wilder +DI(${p.adx14.period}), last bar`), null, series.limitations),
    ev("technicals.minus_di14", lastValid.minus_di14, seriesAt, derived(`Wilder −DI(${p.adx14.period}), last bar`), null, series.limitations),
  ];


  const exchange = exchangeOrNull(registry?.exchange);
  const bundle: StockDetailBundle = {
    symbol,
    instrument: {
      symbol,
      company_name: registry?.name ?? null,
      exchange,
      currency: daily.provider_meta?.currency ?? null,
      instrument_type: daily.provider_meta?.instrument_type ?? null,
      ...instrumentIdentityFields(symbol),
      identifiers: {
        symbol,
        yahoo_symbol: yahooSymbol,
        yahoo_meta_symbol: daily.provider_meta?.symbol ?? null,
        ...(providerSymbol !== symbol ? { provider_symbol: providerSymbol } : {}),
      },
    },
    quote: {
      symbol, status: quoteStatus, source: daily.source, observed_at: quoteObservedAt, ...quote, limitations: quoteLimitations,
    },
    range: {
      symbol, status: daily.status, low_52w: range.low_52w, high_52w: range.high_52w, as_of: range.as_of,
      bars_used: range.bars_used, adjustment_basis: range.adjustment_basis, range_position_pct: position,
      limitations: rangeLimitations,
    },
    price_series: series,
    technicals: {
      symbol, timeframe, status: series.status, observed_at: seriesAt, bars: series.close.length,
      parameters: p,
      series: { sma20, bollinger: boll, rsi14, macd, adx14: { adx: adx.adx, plus_di: adx.plusDi, minus_di: adx.minusDi } },
      last_valid_value: Object.values(lastValid).some((v) => v !== null) ? lastValid : null,
      warm_up_policy: {
        warm_up_bars: series.warm_up,
        minimum_bars: { ...INDICATOR_MINIMUM_BARS },
        computable,
        note: `the leading ${series.warm_up} bar(s) before the visible window feed the indicators; a series stays null until its minimum bars exist`,
        limitations: warmUpLimitations,
      },
    },
    evidence,
    generated_at: new Date(nowMs).toISOString(),
  };
  assertSymbolIsolation(bundle, symbol);
  return { httpStatus: 200, cacheControl: CACHE_SUCCESS, bundle };
}

