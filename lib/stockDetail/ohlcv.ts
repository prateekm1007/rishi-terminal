// lib/stockDetail/ohlcv.ts — v88 stock-detail contract.
//
// The Yahoo chart transport behind the stock-detail bundle: OHLCV price
// series with an honest, disclosed basis, the 52-week range, the range
// position and the quote arithmetic. Follows the repo's Yahoo conventions
// (lib/bars/yahooBars.ts, app/api/technical/route.ts): query1 chart
// endpoint, a browser User-Agent, a bounded timeout, and the payload
// zod-parsed at the trust boundary (lib/validation/schemas.ts
// yahooChartSchema, extended — never bypassed) before a single field is
// read.
//
// Fail closed (C2/C18): upstream 5xx, timeout, abort, network error, a
// malformed payload, another instrument's chart, a close-only history or an
// empty payload → an explicit UNAVAILABLE series with a reason, NO numbers,
// observed_at null — and nothing is ever cached here (no in-process cache
// at all, so a failure can never be served twice).
//
// Adjustment basis (C34): the served open/high/low/close are Yahoo's RAW
// series — split-adjusted by Yahoo, NOT dividend-adjusted. They are never
// synthesised (a close-only history is refused: no open/high/low can be cast
// from a close), and Yahoo's dividend-adjusted `adjclose` is attached only
// as a parity disclosure (dividend_adjusted = false).
//
// Freshness (C35): Yahoo is a DELAYED transport — never LIVE. The badge is
// resolved in lib/stockDetail/evidence.ts against the NSE calendar.
//
// This sandbox reaches Yahoo; the module is unit-tested with a mocked
// fetch (test/v88StockDetail_ohlcv.test.ts) and never hit from tests.

import "server-only";
import { z } from "zod";
import { yahooChartMetaSchema, yahooChartSchema } from "@/lib/validation/schemas";
import type { ProvenanceState } from "@/lib/lab/metricRegistry";
import { NSE_CLOSE_MIN } from "@/lib/marketHours";
import {
  dropIncompleteBars,
  type OhlcBar,
  type Timeframe,
} from "./indicatorSeries";
import {
  istDateParts,
  istInstantMs,
  isTradingDay,
  observationExpiry,
  observationStatus,
} from "./evidence";

export type YahooInterval = "5m" | "15m" | "1d" | "1wk" | "1mo";
export type SeriesCadence = "intraday" | "daily" | "weekly" | "monthly";
export type AdjustmentBasis = "unadjusted";
/** A chart timeframe, or the daily 52-week window that feeds the range and the quote. */
export type SeriesWindow = Timeframe | "52W";

/** ≤ 8 s: the upstream sometimes stalls; the route must answer inside the platform budget. */
export const STOCK_DETAIL_TIMEOUT_MS = 8_000;

export const DAY_MS = 86_400_000;
/** Leading bars beyond the visible window that the indicator warm-up asks for. */
export const WARM_UP_TARGET_BARS = 60;
/** Trading days in a year — the 52-week range window. */
export const RANGE_52W_BARS = 252;

/** Every way the transport can be unavailable — the explicit, outward-safe reason. */
export type UnavailableReason =
  | "yahoo chart timeout"
  | "yahoo chart aborted"
  | "yahoo chart unreachable"
  | "yahoo chart http error"
  | "yahoo chart payload malformed"
  | "yahoo chart returned an error"
  | "upstream returned a different instrument"
  | "upstream instrument identity unverifiable"
  | "close-only history cannot be cast to candles"
  | "no usable OHLCV bars"
  | "no Yahoo instrument mapping"
  | "not a registry stock"
  | "yahoo chart processing failed";

/** Thrown inward with the detail; only `reason` ever reaches a response. */
export class SeriesUnavailableError extends Error {
  constructor(
    public readonly reason: UnavailableReason,
    detail?: string,
  ) {
    super(`${reason}${detail ? `: ${detail}` : ""}`);
    this.name = "SeriesUnavailableError";
  }
}

export interface TimeframeSpec {
  interval: YahooInterval;
  cadence: SeriesCadence;
  /** The Yahoo range of the VISIBLE window (mirrors app/api/history/route.ts). */
  visibleRange: string;
  /** A longer Yahoo range that yields ≥ 60 leading bars for the indicator warm-up; null when no longer range exists. */
  warmupRange: string | null;
  /** Calendar span of the visible window in days from the request clock (daily and coarser). */
  visibleDays: number | null;
  /** Intraday: the visible window is the latest N trading sessions. */
  sessions: number | null;
}

export const TIMEFRAME_SPECS: Record<Timeframe, TimeframeSpec> = {
  "1D": { interval: "5m", cadence: "intraday", visibleRange: "1d", warmupRange: "5d", visibleDays: null, sessions: 1 },
  "1W": { interval: "15m", cadence: "intraday", visibleRange: "5d", warmupRange: "1mo", visibleDays: null, sessions: 5 },
  "1M": { interval: "1d", cadence: "daily", visibleRange: "1mo", warmupRange: "6mo", visibleDays: 30, sessions: null },
  "3M": { interval: "1d", cadence: "daily", visibleRange: "3mo", warmupRange: "6mo", visibleDays: 90, sessions: null },
  "6M": { interval: "1d", cadence: "daily", visibleRange: "6mo", warmupRange: "1y", visibleDays: 180, sessions: null },
  "1Y": { interval: "1wk", cadence: "weekly", visibleRange: "1y", warmupRange: "3y", visibleDays: 365, sessions: null },
  "3Y": { interval: "1wk", cadence: "weekly", visibleRange: "3y", warmupRange: "5y", visibleDays: 1095, sessions: null },
  "5Y": { interval: "1mo", cadence: "monthly", visibleRange: "5y", warmupRange: "max", visibleDays: 1825, sessions: null },
  "MAX": { interval: "1mo", cadence: "monthly", visibleRange: "max", warmupRange: null, visibleDays: null, sessions: null },
};

/** The daily series behind the 52-week range and the quote: Yahoo's 1y of 1d bars, all visible. */
const WINDOW_52W_SPEC: TimeframeSpec & { interval: YahooInterval } = {
  interval: "1d", cadence: "daily", visibleRange: "1y", warmupRange: null, visibleDays: null, sessions: null,
};

export interface AdjcloseParity {
  /** Yahoo attached an adjclose column to this payload. */
  present: boolean;
  last_adjclose: number | null;
  last_close: number | null;
  /** Whether the last adjclose equals the last close within 1e-9 relative (null: no adjclose / no bars). */
  identical: boolean | null;
}

/** What Yahoo's own meta says about the instrument (null on an unavailable series). */
export interface ProviderMeta {
  /** The ticker Yahoo echoed (verified equal to the requested one). */
  symbol: string;
  currency: string | null;
  instrument_type: string | null;
  long_name: string | null;
  regular_market_price: number | null;
  previous_close: number | null;
}

export interface PriceSeries {
  /** The REQUESTED registry symbol — never the upstream's spelling. */
  symbol: string;
  provider_meta: ProviderMeta | null;
  yahoo_symbol: string;
  timeframe: SeriesWindow;
  interval: YahooInterval;
  /** The Yahoo range actually fetched (visible window + warm-up). */
  range: string;
  cadence: SeriesCadence;
  /** Raw Yahoo OHLC: split-adjusted by Yahoo, NOT dividend-adjusted. */
  adjustment_basis: AdjustmentBasis;
  /** Always false — the served prices are not dividend-adjusted. */
  dividend_adjusted: boolean;
  adjustment_note: string;
  adjclose_parity: AdjcloseParity;
  /** Leading bars fetched beyond the visible window (indicator warm-up). */
  warm_up: number;
  visible_bars: number;
  bars_dropped: number;
  /** The upstream observation time (regularMarketTime, else the last bar) — never the fetch time. */
  observed_at: number | null;
  fetched_at: number;
  source: "yahoo";
  status: ProvenanceState;
  unavailable_reason?: UnavailableReason;
  /** Epoch ms, ascending; the bar's open time. */
  timestamps: number[];
  open: number[];
  high: number[];
  low: number[];
  close: number[];
  volume: number[];
  freshness: { state: ProvenanceState; expires_at: number | null };
  limitations: string[];
}

// ── Trust boundary: the shared chart schema, extended ─────────────────────

const yahooResultItem = yahooChartSchema.shape.chart.shape.result.unwrap().element;
const yahooIndicators = yahooResultItem.shape.indicators;

/**
 * `yahooChartSchema` (lib/validation/schemas.ts) EXTENDED with the fields
 * this contract reads beyond the base shape — the base object is reused as
 * is, so the base validation cannot drift: meta.identity/currency/time, the
 * corporate-action events and the adjclose column.
 */
export const stockDetailChartSchema = yahooChartSchema.extend({
  chart: yahooChartSchema.shape.chart.extend({
    result: z
      .array(
        yahooResultItem.extend({
          meta: yahooChartMetaSchema.extend({
            symbol: z.string().optional(),
            currency: z.string().optional(),
            regularMarketTime: z.number().optional(),
            longName: z.string().optional(),
            shortName: z.string().optional(),
            exchangeName: z.string().optional(),
            fullExchangeName: z.string().optional(),
            instrumentType: z.string().optional(),
            exchangeTimezoneName: z.string().optional(),
            gmtoffset: z.number().optional(),
          }),
          events: z
            .object({
              dividends: z.record(z.string(), z.unknown()).optional(),
              splits: z.record(z.string(), z.unknown()).optional(),
            })
            .optional(),
          indicators: yahooIndicators.extend({
            adjclose: z.array(z.object({ adjclose: z.array(z.number().nullable()).optional() })).optional(),
          }),
        }),
      )
      .optional(),
  }),
});
export type StockDetailChart = z.infer<typeof stockDetailChartSchema>;
type ChartMeta = NonNullable<StockDetailChart["chart"]["result"]>[number]["meta"];

const CHART_BASE = "https://query1.finance.yahoo.com/v8/finance/chart/";
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
/** Same price within 1e-9 relative — float noise is not a difference. */
const samePrice = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));

interface RawChart {
  bars: OhlcBar[];
  /** Rows considered before whole-row filtering (rows − bars.length = dropped). */
  rows: number;
  /** Rows carrying a finite close — distinguishes a close-only history from an empty payload. */
  finiteCloses: number;
  meta: ChartMeta;
  adjclose: Array<number | null | undefined>;
  dividendEvents: number;
  splitEvents: number;
}

/** Fetch and validate one Yahoo chart; throws SeriesUnavailableError inward. */
async function fetchChart(args: {
  yahooSymbol: string;
  interval: YahooInterval;
  range: string;
}): Promise<RawChart> {
  const url = `${CHART_BASE}${encodeURIComponent(args.yahooSymbol)}?interval=${encodeURIComponent(args.interval)}&range=${encodeURIComponent(args.range)}`;
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(STOCK_DETAIL_TIMEOUT_MS),
    });
  } catch (e) {
    const name = e instanceof Error ? e.name : "";
    const reason: UnavailableReason = name === "TimeoutError" ? "yahoo chart timeout" : name === "AbortError" ? "yahoo chart aborted" : "yahoo chart unreachable";
    throw new SeriesUnavailableError(reason, e instanceof Error ? e.message : String(e));
  }
  if (!res.ok) throw new SeriesUnavailableError("yahoo chart http error", `HTTP ${res.status}`);

  let json: unknown;
  try {
    json = await res.json();
  } catch (e) {
    throw new SeriesUnavailableError("yahoo chart payload malformed", e instanceof Error ? e.message : String(e));
  }
  const parsed = stockDetailChartSchema.safeParse(json);
  if (!parsed.success) {
    throw new SeriesUnavailableError("yahoo chart payload malformed", parsed.error.issues[0]?.message.slice(0, 120));
  }
  const result = parsed.data.chart.result?.[0];
  if (!result) {
    // Yahoo's own error object stays in the log only (generic outward).
    throw new SeriesUnavailableError("yahoo chart returned an error", JSON.stringify(parsed.data.chart.error ?? null).slice(0, 200));
  }
  const quote = result.indicators.quote?.[0];
  const { keptIndexes, bars, rows } = dropIncompleteBars({
    ts: result.timestamp ?? [],
    open: quote?.open ?? [],
    high: quote?.high ?? [],
    low: quote?.low ?? [],
    close: quote?.close ?? [],
    volume: quote?.volume ?? [],
  });
  // Counted over the close column itself: a close-only payload has no other columns, so `rows` is 0.
  const closeColumn = quote?.close ?? [];
  let finiteCloses = 0;
  for (let i = 0; i < closeColumn.length; i += 1) if (finite(closeColumn[i])) finiteCloses += 1;
  return {
    bars,
    rows,
    finiteCloses,
    meta: result.meta,
    adjclose: (result.indicators.adjclose?.[0]?.adjclose ?? []).filter((_, i) => keptIndexes.includes(i)),
    dividendEvents: Object.keys(result.events?.dividends ?? {}).length,
    splitEvents: Object.keys(result.events?.splits ?? {}).length,
  };
}

// ── Visible window / warm-up ──────────────────────────────────────────────

/** The exchange's UTC offset in ms for the bars (Yahoo's gmtoffset, else IST — the registry is NSE-only). */
const exchangeOffsetMs = (meta: ChartMeta): number => (finite(meta.gmtoffset) ? meta.gmtoffset * 1000 : 19800_000);

/** Index of the first VISIBLE bar; every bar before it is warm-up. */
function firstVisibleIndex(bars: readonly OhlcBar[], spec: TimeframeSpec, nowMs: number, offsetMs: number): number {
  if (spec.sessions !== null) {
    // Intraday: the latest `sessions` exchange-local trading sessions.
    const days: number[] = [];
    for (const b of bars) {
      const day = Math.floor((b.ts * 1000 + offsetMs) / DAY_MS);
      if (days[days.length - 1] !== day) days.push(day);
    }
    const from = days.length > spec.sessions ? days[days.length - spec.sessions] : days[0];
    if (from === undefined) return 0;
    return bars.findIndex((b) => Math.floor((b.ts * 1000 + offsetMs) / DAY_MS) >= from);
  }
  if (spec.visibleDays !== null) {
    const cutoff = nowMs - spec.visibleDays * DAY_MS;
    const i = bars.findIndex((b) => b.ts * 1000 >= cutoff);
    return i === -1 ? bars.length : i;
  }
  return 0;
}

const INTERVAL_MS: Partial<Record<YahooInterval, number>> = { "5m": 5 * 60_000, "15m": 15 * 60_000 };

/** The last trading day (Mon–Fri, not a holiday) of the ISO week of an IST date. */
function lastTradingDayOfWeek(y: number, m: number, d: number): { y: number; m: number; d: number } {
  const weekday = new Date(Date.UTC(y, m, d)).getUTCDay(); // 0 = Sunday
  const cursor = new Date(Date.UTC(y, m, d + (5 - (weekday === 0 ? 7 : weekday)))); // that week's Friday
  for (let i = 0; i < 5; i += 1) {
    const { y: cy, m: cm, d: cd } = istDateParts(cursor.getTime() + 12 * 3_600_000);
    if (isTradingDay(cy, cm, cd, cursor.getUTCDay())) return { y: cy, m: cm, d: cd };
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return { y, m, d };
}

/** The last trading day of the calendar month of an IST date. */
function lastTradingDayOfMonth(y: number, m: number): { y: number; m: number; d: number } {
  const cursor = new Date(Date.UTC(y, m + 1, 0)); // the month's last day
  for (let i = 0; i < 7; i += 1) {
    if (isTradingDay(cursor.getUTCFullYear(), cursor.getUTCMonth(), cursor.getUTCDate(), cursor.getUTCDay())) {
      return { y: cursor.getUTCFullYear(), m: cursor.getUTCMonth(), d: cursor.getUTCDate() };
    }
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return { y, m, d: 1 };
}

/** The data-quality note for dropped bars, with count-aware grammar:
 *  "1 incomplete bar dropped", never "1 incomplete bars dropped" (the
 *  plural on one was the audit copy defect; the disclosure is unchanged).
 *  Used by the price-series limitations the Evidence Drawer's records
 *  carry, so the drawer and the console agree with the count. */
export function incompleteBarsDroppedNote(barsDropped: number): string {
  return `${barsDropped} incomplete bar${barsDropped === 1 ? "" : "s"} dropped (a missing, non-finite or non-positive OHLCV field)`;
}

/** Whether the bar's whole period has elapsed at `nowMs`, judged against the NSE
 *  calendar (a bar is final once the last session it covers has closed). */
export function barIsFinal(tsMs: number, interval: YahooInterval, nowMs: number): boolean {
  const ms = INTERVAL_MS[interval];
  if (ms !== undefined) return tsMs + ms <= nowMs;
  const { y, m, d } = istDateParts(tsMs);
  const last =
    interval === "1d" ? { y, m, d }
    : interval === "1wk" ? lastTradingDayOfWeek(y, m, d)
    : lastTradingDayOfMonth(y, m);
  return nowMs >= istInstantMs(last.y, last.m, last.d, NSE_CLOSE_MIN);
}

// ── Assembly ───────────────────────────────────────────────────────────────

const ADJUSTMENT_NOTE =
  "Yahoo raw open/high/low/close: split-adjusted by Yahoo, NOT dividend-adjusted (dividend_adjusted=false); " +
  "Yahoo's dividend-adjusted adjclose is not served.";

const emptyParity: AdjcloseParity = { present: false, last_adjclose: null, last_close: null, identical: null };

/** The explicit UNAVAILABLE record: no numbers, observed_at null, nothing cacheable. */
export function unavailablePriceSeries(args: {
  symbol: string; yahooSymbol: string; timeframe: SeriesWindow; spec: TimeframeSpec; nowMs: number;
  reason: UnavailableReason;
}): PriceSeries {
  return {
    symbol: args.symbol,
    provider_meta: null,
    yahoo_symbol: args.yahooSymbol,
    timeframe: args.timeframe,
    interval: args.spec.interval,
    range: args.spec.warmupRange ?? args.spec.visibleRange,
    cadence: args.spec.cadence,
    adjustment_basis: "unadjusted",
    dividend_adjusted: false,
    adjustment_note: ADJUSTMENT_NOTE,
    adjclose_parity: emptyParity,
    warm_up: 0,
    visible_bars: 0,
    bars_dropped: 0,
    observed_at: null,
    fetched_at: args.nowMs,
    source: "yahoo",
    status: "UNAVAILABLE",
    unavailable_reason: args.reason,
    timestamps: [], open: [], high: [], low: [], close: [], volume: [],
    freshness: { state: "UNAVAILABLE", expires_at: null },
    limitations: [`unavailable: ${args.reason}`],
  };
}

async function fetchSeries(args: {
  symbol: string; yahooSymbol: string; timeframe: SeriesWindow; spec: TimeframeSpec; nowMs: number;
}): Promise<PriceSeries> {
  const { spec } = args;
  const range = spec.warmupRange ?? spec.visibleRange;
  let raw: RawChart;
  try {
    raw = await fetchChart({ yahooSymbol: args.yahooSymbol, interval: spec.interval, range });
  } catch (e) {
    // An unexpected (non-transport) exception is never presented as a network diagnosis.
    const reason: UnavailableReason = e instanceof SeriesUnavailableError ? e.reason : "yahoo chart processing failed";
    if (!(e instanceof SeriesUnavailableError)) console.error("[stockDetail/ohlcv] chart fetch failed:", e);
    else console.error(`[stockDetail/ohlcv] ${args.yahooSymbol} ${spec.interval}/${range} unavailable: ${e.message}`);
    return unavailablePriceSeries({ ...args, reason });
  }

  // C34 instrument identity: Yahoo must echo the requested ticker.
  const metaSymbol = raw.meta.symbol;
  if (metaSymbol === undefined) {
    console.error(`[stockDetail/ohlcv] ${args.yahooSymbol} ${spec.interval}/${range}: payload carries no meta.symbol — identity unverifiable`);
    return unavailablePriceSeries({ ...args, reason: "upstream instrument identity unverifiable" });
  }
  if (metaSymbol !== args.yahooSymbol) {
    console.error(`[stockDetail/ohlcv] instrument mismatch: requested ${args.yahooSymbol}, upstream ${metaSymbol}`);
    return unavailablePriceSeries({ ...args, reason: "upstream returned a different instrument" });
  }

  const bars = raw.bars;
  if (bars.length === 0) {
    // C1/C2: no complete OHLCV row survived. With closes present Yahoo sent a
    // close-only history: open/high/low are never synthesised from a close.
    const reason: UnavailableReason = raw.finiteCloses > 0 ? "close-only history cannot be cast to candles" : "no usable OHLCV bars";
    console.error(`[stockDetail/ohlcv] ${args.yahooSymbol} ${spec.interval}/${range}: ${reason} (${raw.finiteCloses}/${raw.rows} rows with a close)`);
    return unavailablePriceSeries({ ...args, reason });
  }
  for (let i = 1; i < bars.length; i += 1) {
    if (bars[i].ts <= bars[i - 1].ts) {
      console.error(`[stockDetail/ohlcv] non-ascending timestamps at ${i} for ${args.yahooSymbol}`);
      return unavailablePriceSeries({ ...args, reason: "yahoo chart payload malformed" });
    }
  }

  const barsDropped = raw.rows - bars.length;
  if (barsDropped > 0) {
    console.warn(`[stockDetail/ohlcv] ${args.yahooSymbol} ${spec.interval}/${range}: ${barsDropped} incomplete bar${barsDropped === 1 ? "" : "s"} dropped`);
  }
  const warmUp = firstVisibleIndex(bars, spec, args.nowMs, exchangeOffsetMs(raw.meta));
  const timestamps = bars.map((b) => b.ts * 1000);
  const close = bars.map((b) => b.close);
  const observedAtMs = finite(raw.meta.regularMarketTime) && raw.meta.regularMarketTime > 0
    ? raw.meta.regularMarketTime * 1000
    : timestamps[timestamps.length - 1];
  const adjPresent = raw.adjclose.length > 0;
  const lastAdj = adjPresent ? raw.adjclose[raw.adjclose.length - 1] : null;
  const parity: AdjcloseParity = {
    present: adjPresent,
    last_adjclose: finite(lastAdj) ? lastAdj : null,
    last_close: close[close.length - 1],
    identical: adjPresent && finite(lastAdj) ? samePrice(lastAdj, close[close.length - 1]) : null,
  };

  const limitations: string[] = [];
  if (spec.warmupRange !== null && warmUp < WARM_UP_TARGET_BARS) {
    limitations.push(`warm-up ${warmUp} bars (< ${WARM_UP_TARGET_BARS} requested): the instrument's Yahoo history is shorter than the warm-up window`);
  }
  if (args.timeframe === "MAX") {
    // The only window with no longer Yahoo range to draw warm-up bars from.
    limitations.push("no warm-up bars: the MAX window already spans the instrument's full Yahoo history");
  }

  const eventsNote =
    raw.dividendEvents > 0 || raw.splitEvents > 0
      ? ` Yahoo events in the fetched window: ${raw.dividendEvents} dividend(s), ${raw.splitEvents} split(s).`
      : "";
  const parityNote = !adjPresent
    ? " No adjclose column in this payload."
    : parity.identical
      ? " Last adjclose equals the last close in this payload."
      : " Last adjclose differs from the last close.";

  if (barsDropped > 0) {
    limitations.push(incompleteBarsDroppedNote(barsDropped));
  }
  const lastTs = timestamps[timestamps.length - 1];
  if (lastTs !== undefined && !barIsFinal(lastTs, spec.interval, args.nowMs)) {
    limitations.push("the last bar's period had not elapsed at fetch time — its OHLCV and the indicator values at that bar may still change");
  }

  const meta = raw.meta;
  return {
    symbol: args.symbol,
    provider_meta: {
      symbol: metaSymbol,
      currency: meta.currency ?? null,
      instrument_type: meta.instrumentType ?? null,
      long_name: meta.longName ?? null,
      regular_market_price: finite(meta.regularMarketPrice) ? meta.regularMarketPrice : null,
      previous_close: finite(meta.previousClose) ? meta.previousClose : null,
    },
    yahoo_symbol: args.yahooSymbol,
    timeframe: args.timeframe,
    interval: spec.interval,
    range,
    cadence: spec.cadence,
    adjustment_basis: "unadjusted",
    dividend_adjusted: false,
    adjustment_note: ADJUSTMENT_NOTE + parityNote + eventsNote,
    adjclose_parity: parity,
    warm_up: warmUp,
    visible_bars: bars.length - warmUp,
    bars_dropped: barsDropped,
    observed_at: observedAtMs,
    fetched_at: args.nowMs,
    source: "yahoo",
    status: observationStatus(observedAtMs, args.nowMs),
    timestamps,
    open: bars.map((b) => b.open),
    high: bars.map((b) => b.high),
    low: bars.map((b) => b.low),
    close,
    volume: bars.map((b) => b.volume),
    freshness: {
      state: observationStatus(observedAtMs, args.nowMs),
      expires_at: observationExpiry(observedAtMs),
    },
    limitations,
  };
}

/** The chart series for a timeframe: visible window + warm-up, or an explicit UNAVAILABLE record. */
export async function fetchOhlcvSeries(args: {
  symbol: string; yahooSymbol: string; timeframe: Timeframe; nowMs: number;
}): Promise<PriceSeries> {
  return fetchSeries({ ...args, timeframe: args.timeframe, spec: TIMEFRAME_SPECS[args.timeframe] });
}

/** The daily series behind the 52-week range and the quote (Yahoo 1d / 1y). */
export async function fetchDailySeries52W(args: {
  symbol: string; yahooSymbol: string; nowMs: number;
}): Promise<PriceSeries> {
  return fetchSeries({ ...args, timeframe: "52W", spec: WINDOW_52W_SPEC });
}

// ── 52-week range, range position, quote ──────────────────────────────────

export interface Range52W {
  low_52w: number | null;
  high_52w: number | null;
  /** The newest bar's own time (the observation), never the fetch time. */
  as_of: number | null;
  bars_used: number;
  adjustment_basis: AdjustmentBasis;
  limitations: string[];
}

const allFinite = (xs: readonly number[]): boolean => xs.every((v) => Number.isFinite(v));

/** 52-week low/high from the last ≤252 DAILY bars (lows/highs, raw Yahoo basis).
 *  Fewer than 252 bars → still computed, bars_used honest, a limitation discloses it.
 *  No bars, an unavailable or a non-daily series → all null. */
export function range52W(daily: PriceSeries): Range52W {
  const base = { adjustment_basis: "unadjusted" as const, low_52w: null, high_52w: null, as_of: null, bars_used: 0 };
  if (daily.cadence !== "daily") return { ...base, limitations: ["52-week range needs DAILY bars — the series is not daily"] };
  if (daily.status === "UNAVAILABLE") return { ...base, limitations: [`52-week range unavailable: ${daily.unavailable_reason ?? "no daily bars"}`] };
  const n = daily.close.length;
  if (n === 0) return { ...base, limitations: ["52-week range unavailable: no daily bars"] };
  const from = Math.max(0, n - RANGE_52W_BARS);
  const lows = daily.low.slice(from);
  const highs = daily.high.slice(from);
  const low = allFinite(lows) ? Math.min(...lows) : null;
  const high = allFinite(highs) ? Math.max(...highs) : null;
  const limitations: string[] = [];
  if (lows.length < RANGE_52W_BARS) {
    limitations.push(`52-week range computed from ${lows.length} of ${RANGE_52W_BARS} daily bars (the fetched window carried ${lows.length} daily bars)`);
  }
  return { low_52w: low, high_52w: high, as_of: daily.timestamps[n - 1] ?? null, bars_used: lows.length, adjustment_basis: "unadjusted", limitations };
}

/** (ltp − low) / (high − low) × 100 — ONE shared function. RAW: not clamped.
 *  null when high − low ≤ 0 or any input is null/non-finite. */
export function rangePosition(ltp: number | null, low: number | null, high: number | null): number | null {
  if (!finite(ltp) || !finite(low) || !finite(high)) return null;
  const span = high - low;
  if (!(span > 0)) return null;
  return ((ltp - low) / span) * 100;
}

/** FOR RENDERING ONLY: bound a raw range position to 0..100 for the gauge.
 *  The stored/transported value is never clamped (clampForRender(rangePosition(...))). */
export function clampForRender(position: number | null): number | null {
  if (!finite(position)) return null;
  return Math.min(100, Math.max(0, position));
}

export interface QuoteValues {
  ltp: number | null;
  previous_close: number | null;
  absolute_change: number | null;
  percentage_change: number | null;
}

/** absolute = ltp − previousClose; percentage = absolute / previousClose × 100.
 *  C36: the two changes are DIFFERENT fields computed from the inputs — one is
 *  never derived from the other — and a null input propagates to the result
 *  that needs it as null (never 0, never NaN). */
export function deriveQuote(args: { ltp: number | null; previousClose: number | null }): QuoteValues {
  const ltp = finite(args.ltp) ? args.ltp : null;
  const prev = finite(args.previousClose) ? args.previousClose : null;
  const absolute = ltp !== null && prev !== null ? ltp - prev : null;
  const percentage = absolute !== null && prev !== null && prev !== 0 ? (absolute / prev) * 100 : null;
  return { ltp, previous_close: prev, absolute_change: absolute, percentage_change: percentage };
}
