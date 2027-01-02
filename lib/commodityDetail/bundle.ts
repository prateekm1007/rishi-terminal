// lib/commodityDetail/bundle.ts — v8.8.4 Commodity instrument research
// workspace. ONE symbol-scoped bundle for GET /api/commodity-detail/<SYMBOL>.
//
//   { instrument, quote, price_series, technicals, volume, range_52w,
//     contract_label, unavailable, evidence, generated_at }
//
// Principles (binding):
//   - ONE canonical instrument (C34): every nested record carries the
//     requested registry symbol and `assertCommoditySymbolIsolation` turns
//     any drift into a thrown error (→ 503). The quote and the history read
//     the SAME Yahoo continuous contract (YAHOO_COMMODITY_SYMBOLS).
//   - Units (C34/C36): the chart OHLCV and the quote are served in the SAME
//     unit — the registry's dollar unit. Contracts Yahoo quotes in cents are
//     converted on every OHLC field through the ONE conversion the quote
//     path already applies (normalizeFutureUnits), and the conversion is
//     disclosed (`unit_conversion`, factor 0.01) in the evidence record.
//     Absolute and percentage change are separate fields (deriveQuote).
//   - Fail closed (C2/C18): upstream 5xx, timeout, malformed payload, another
//     instrument's chart, a close-only history, a derived quote with no
//     observation time → 503, `Cache-Control: no-store`, every dependent
//     section an explicit UNAVAILABLE state with a reason and NO numbers.
//     Nothing is cached in this module.
//   - Class contract: no futures curve, expiry or roll-yield assertion
//     without dated contract-level observations — none exist in this repo
//     (Yahoo `=F` is a continuous front-month series), so the curve, expiry,
//     roll and inventory sections are explicit Unavailable with that reason;
//     spot too (no separate spot observation exists for the registry rows).
//   - MCX-derived rows: the quote is the price path's own DERIVED figure
//     (international future × USD/INR — lib/livePrice.fetchLivePrice), served
//     as value_type "derived" ONLY when the futures leg disclosed its own
//     observation time (C35 — the timestamp is never the fetch or serve time);
//     without one the bundle fails closed (503, no numbers). No history
//     instrument exists, so price_series and every dependent section are
//     Unavailable by design.
//   - Freshness (C35): Yahoo is a DELAYED transport — never LIVE; badges are
//     resolved against the futures exchange calendar (./freshness).
//   - Rolls: the quote's change AND the 52-week range are read off the SAME
//     unadjusted continuous series; each carries its own roll disclosure
//     (RANGE_ROLL_NOTE for the range). Neither claims a roll occurred.
//
// Reuse, not rebuild: the transport, validation, 52-week range, quote
// arithmetic and indicator series are lib/stockDetail's; the fetch seam
// (`fetchImpl`) exists because that transport reads the global fetch.

import "server-only";
import { CACHE_NO_STORE, CACHE_SUCCESS } from "@/lib/stockDetail/bundle";
import { buildEvidenceRecord, type StockEvidenceRecord } from "@/lib/stockDetail/evidence";
import {
  bollingerSeries,
  macdSeries,
  rsiSeries,
  smaSeries,
  type Series,
  type Timeframe,
} from "@/lib/stockDetail/indicatorSeries";
import {
  DAY_MS,
  TIMEFRAME_SPECS,
  deriveQuote,
  fetchDailySeries52W,
  fetchOhlcvSeries,
  range52W,
  rangePosition,
  unavailablePriceSeries,
  type PriceSeries,
  type ProviderMeta,
} from "@/lib/stockDetail/ohlcv";
import { averageVolume20 } from "@/lib/stockDetail/vwap";
import { fetchLivePrice } from "@/lib/livePrice";
import {
  COMMODITY_MODES,
  resolveCommodityInstrument,
  unitConversionFor,
  mcxDerivationFor,
  type CommodityInstrument,
  type CommodityTimeframe,
} from "./instruments";
import { commodityEvidence, commodityObservationFreshness } from "./freshness";

export { CACHE_NO_STORE, CACHE_SUCCESS };
export type Fetcher = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

// ── Class constants ───────────────────────────────────────────────────────

/** The class contract's modes — served so the client never re-declares them. */
export const COMMODITY_CHART_MODES = COMMODITY_MODES;

/** Every commodity interval maps to the shared transport's window of the
 *  same name except 2Y, which that (NSE) vocabulary does not know: it is
 *  cut here from the 3Y weekly fetch's visible 2-year window (disclosed). */
const FETCH_TIMEFRAME: Record<CommodityTimeframe, Timeframe> = {
  "1D": "1D", "1W": "1W", "1M": "1M", "3M": "3M", "6M": "6M", "1Y": "1Y", "2Y": "3Y", "5Y": "5Y", "MAX": "MAX",
};
const TWO_Y_DAYS = 730;

/** The class contract's missing-data rule, stated once (ASSET_CLASS_WORKSPACE_TEMPLATES_v8_8_4). */
export const NO_CONTRACT_LEVEL_OBSERVATIONS =
  "no dated contract-level observations: Yahoo serves a continuous front-month series with no contract month, expiry, roll or inventory detail";

export const UNAVAILABLE_REASONS = {
  futures_curve: `Futures curve unavailable — ${NO_CONTRACT_LEVEL_OBSERVATIONS}.`,
  expiry: `Contract expiry unavailable — ${NO_CONTRACT_LEVEL_OBSERVATIONS}; the provider's continuous-contract label is not an expiry.`,
  roll: `Roll yield unavailable — ${NO_CONTRACT_LEVEL_OBSERVATIONS}.`,
  inventory: "Inventory unavailable — no exchange stock-report observation is connected for this instrument.",
  spot: "Spot unavailable — no separate spot observation; the served value is the front-month continuous contract.",
  mcxHistory: "no history instrument for MCX-derived rows",
  /** A DECLARED provider limitation (FD-37 rule 4) — measured 2026-12-31 on GC=F, CL=F, ZC=F,
   *  HG=F, SI=F and NG=F: `meta.validRanges` starts at "1mo"; a 1-day / 5-minute request
   *  returns zero bars while 7-day / 15-minute returns ~580. The chart, the indicators computed
   *  on it and the latest visible volume are UNAVAILABLE with this reason; the daily observation
   *  (quote, 52-week range) still ships. 1W is not covered by it (it is served). */
  oneDay:
    "1-day history unavailable — Yahoo's chart API declares no range shorter than one month for continuous futures contracts (validRanges start at 1 month) and returns zero bars for a 1-day request; use 1W or longer",
} as const;

// ── Block shapes: declared once in ./types.ts (client-safe) and re-exported here ──
import type {
  CommodityContractLabelBlock,
  CommodityDetailBundle,
  CommodityInstrumentBlock,
  CommodityPriceSeries,
  CommodityQuoteBlock,
  CommodityRangeBlock,
  CommodityTechnicalsBlock,
  CommodityUnavailableBlock,
  CommodityVolumeBlock,
  UnavailableSection,
} from "./types";
export type {
  CommodityContractLabelBlock,
  CommodityDetailBundle,
  CommodityInstrumentBlock,
  CommodityPriceSeries,
  CommodityQuoteBlock,
  CommodityRangeBlock,
  CommodityTechnicalsBlock,
  CommodityUnavailableBlock,
  CommodityVolumeBlock,
  UnavailableSection,
};

export type CommodityDetailResult =
  | { httpStatus: 200; cacheControl: typeof CACHE_SUCCESS; bundle: CommodityDetailBundle }
  | { httpStatus: 503; cacheControl: typeof CACHE_NO_STORE; bundle: CommodityDetailBundle };

/** C34 backstop: a nested record bound to another symbol. The detail stays in the server log. */
export class CommoditySymbolIsolationError extends Error {
  constructor(public readonly offending: string, public readonly expected: string) {
    super(`symbol isolation violated: record '${offending}' is not bound to '${expected}'`);
    this.name = "CommoditySymbolIsolationError";
  }
}

/** Throw unless EVERY nested record of the bundle carries the requested symbol. */
export function assertCommoditySymbolIsolation(bundle: CommodityDetailBundle, expectedSymbol: string): void {
  const expect = (actual: unknown, label: string): void => {
    if (actual !== expectedSymbol) throw new CommoditySymbolIsolationError(`${label}=${String(actual)}`, expectedSymbol);
  };
  expect(bundle.symbol, "bundle");
  expect(bundle.instrument.instrument_id, "instrument.instrument_id");
  expect(bundle.instrument.symbol, "instrument.symbol");
  expect(bundle.instrument.identifiers.instrument_id, "instrument.identifiers.instrument_id");
  expect(bundle.instrument.identifiers.registry_symbol, "instrument.identifiers.registry_symbol");
  // The ticker Yahoo echoed must be the requested contract — never another ticker's.
  const metaSymbol = bundle.instrument.identifiers.yahoo_meta_symbol;
  if (metaSymbol !== null && metaSymbol !== bundle.instrument.identifiers.yahoo_symbol) {
    throw new CommoditySymbolIsolationError(`instrument.identifiers.yahoo_meta_symbol=${String(metaSymbol)}`, expectedSymbol);
  }
  expect(bundle.quote.symbol, "quote");
  expect(bundle.price_series.symbol, "price_series");
  expect(bundle.technicals.symbol, "technicals");
  expect(bundle.volume.symbol, "volume");
  expect(bundle.range_52w.symbol, "range_52w");
  expect(bundle.contract_label.symbol, "contract_label");
  for (const key of Object.keys(bundle.unavailable) as Array<keyof CommodityUnavailableBlock>) {
    const section = bundle.unavailable[key];
    if (section) expect(section.symbol, `unavailable.${key}`);
  }
  bundle.evidence.forEach((e, i) => expect(e.symbol, `evidence[${i}]`));
}

// ── Assembly ──────────────────────────────────────────────────────────────

const TECHNICAL_PARAMETERS = {
  sma20: { period: 20 },
  bollinger20: { period: 20, k: 2, stddev_convention: "population" as const },
  rsi14: { period: 14, smoothing: "wilder" as const },
  macd: { fast: 12, slow: 26, signal: 9 },
};

/** Every metric the evidence list carries — also the UNAVAILABLE record set. */
const EVIDENCE_METRIC_IDS: readonly string[] = [
  "quote.ltp", "quote.previous_close", "quote.absolute_change", "quote.percentage_change",
  "price_series.last_close",
  "technicals.sma20", "technicals.bollinger_upper", "technicals.bollinger_middle", "technicals.bollinger_lower",
  "technicals.rsi14", "technicals.macd", "technicals.macd_signal", "technicals.macd_histogram",
  "range.low_52w", "range.high_52w", "range.position_pct",
  "volume.latest", "volume.avg_20d",
  "curve.spot", "curve.futures_curve", "curve.expiry", "curve.roll", "curve.inventory",
  "contract.label",
];

const last = (s: Series): number | null => s[s.length - 1] ?? null;
const uniq = (xs: readonly string[]): string[] => [...new Set(xs)];
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const scale = (xs: readonly number[], f: number): number[] => xs.map((x) => x * f);

/** Index of the first bar inside a `visibleDays` calendar window cut from the request clock — the shared transport's visible-window rule, for the one interval it does not know (2Y). */
function firstVisibleIndex(timestamps: readonly number[], visibleDays: number, nowMs: number): number {
  const cutoff = nowMs - visibleDays * DAY_MS;
  const i = timestamps.findIndex((t) => t >= cutoff);
  return i === -1 ? timestamps.length : i;
}

/**
 * The fetch seam: the shared transports (lib/stockDetail/ohlcv.ts,
 * lib/livePrice.ts) read the global `fetch`, so a caller-supplied impl is
 * installed for the duration of this bundle's upstream calls only. Never
 * passed in production (the route calls without it); unit tests use it to
 * answer with fixtures instead of stubbing a global across the whole file.
 */
async function withFetchImpl<T>(fetchImpl: Fetcher | undefined, fn: () => Promise<T>): Promise<T> {
  if (!fetchImpl) return fn();
  const original = globalThis.fetch;
  globalThis.fetch = fetchImpl as typeof fetch;
  try {
    return await fn();
  } finally {
    globalThis.fetch = original;
  }
}

const unavailableSections = (
  symbol: string,
  kind: CommodityInstrument["instrument_kind"],
): CommodityUnavailableBlock => {
  const section = (reason: string): UnavailableSection => ({ symbol, status: "UNAVAILABLE", reason });
  return {
    ...(kind === "continuous_front_month_future" ? { spot: section(UNAVAILABLE_REASONS.spot) } : {}),
    futures_curve: section(UNAVAILABLE_REASONS.futures_curve),
    expiry: section(UNAVAILABLE_REASONS.expiry),
    roll: section(UNAVAILABLE_REASONS.roll),
    inventory: section(UNAVAILABLE_REASONS.inventory),
  };
};

/** The provider's continuous-contract label: what the shared transport
 *  exposes of Yahoo's own meta. Its `shortName` is not surfaced, and a
 *  future's `longName` is absent on Yahoo — so null, with the reason. */
const contractLabel = (symbol: string, meta: ProviderMeta | null): CommodityContractLabelBlock => ({
  symbol,
  label: meta?.long_name ?? null,
  status: meta?.long_name ? "DELAYED" : "UNAVAILABLE",
  note: "The provider's own label for its continuous contract as served by the transport — NOT a contract expiry.",
  reason: meta?.long_name ? null : "Yahoo chart meta shortName is not exposed by the shared chart transport (lib/stockDetail/ohlcv.ts); no contract label is served in its place",
});

/** The unavailable reason behind a `curve.<key>` evidence id. */
const curveReason = (curve: CommodityUnavailableBlock, id: string): string => {
  const key = id.slice("curve.".length) as keyof CommodityUnavailableBlock;
  return curve[key]?.reason ?? "unavailable";
};

/** C35: the fail-closed reason for a derived quote whose futures leg disclosed
 *  no observation time. The timestamp is never replaced by the fetch or serve
 *  time, so the quote cannot be aged — it is not served at all. */
const NO_OBSERVATION_TIME_REASON = "the futures leg disclosed no observation time — no freshness claim can be made";

/** C1/C34: ONE factual limitation on the 52-week range — the series it is read
 *  off and the mechanism a roll has on it. It states the mechanism, never that
 *  a roll occurred (that cannot be known without dated contract data). */
const RANGE_ROLL_NOTE =
  "the 52-week low, high and position are read off Yahoo's unadjusted continuous front-month series; a contract roll inside the window shifts the series by the spread between the expiring and the next contract and can set or move the low, the high and the position (no roll adjustment is applied; dated contract data is unavailable)";

/** The unit an evidence record's value is stated in (percent, none, or the registry's price unit). */
const unitFor = (id: string, unit: string): string | null =>
  id.endsWith("percentage_change") || id === "range.position_pct"
    ? "%"
    : id.startsWith("volume.") || id.startsWith("curve.") || id === "contract.label"
      ? null
      : unit;

/** Every dependent section explicit, every value null, nothing numeric (C18). */
function unavailableBundle(args: {
  instrument: CommodityInstrument; timeframe: CommodityTimeframe; nowMs: number; reason: string;
}): CommodityDetailResult {
  const { instrument, timeframe, nowMs, reason } = args;
  const symbol = instrument.symbol;
  const base = { symbol, status: "UNAVAILABLE" as const };
  const note = `unavailable: ${reason}`;
  const unit = instrument.unit;
  const curve = unavailableSections(symbol, instrument.instrument_kind);
  return {
    httpStatus: 503,
    cacheControl: CACHE_NO_STORE,
    bundle: {
      symbol,
      instrument: {
        ...instrument,
        identifiers: { instrument_id: instrument.instrument_id, registry_symbol: symbol, yahoo_symbol: instrument.yahoo_instrument, yahoo_meta_symbol: null },
      },
      quote: {
        ...base, value_type: "unavailable", observed_at: null, ltp: null, previous_close: null,
        absolute_change: null, percentage_change: null, unit, currency: instrument.currency,
        derivation: null, limitations: [note], unavailable_reason: reason,
      },
      price_series: {
        ...base, timeframe, timeframe_fetched: FETCH_TIMEFRAME[timeframe],
        yahoo_symbol: instrument.yahoo_instrument, yahoo_meta_symbol: null,
        interval: TIMEFRAME_SPECS[FETCH_TIMEFRAME[timeframe]].interval,
        range: TIMEFRAME_SPECS[FETCH_TIMEFRAME[timeframe]].warmupRange ?? TIMEFRAME_SPECS[FETCH_TIMEFRAME[timeframe]].visibleRange,
        cadence: TIMEFRAME_SPECS[FETCH_TIMEFRAME[timeframe]].cadence, provider_meta: null,
        unit_conversion: null, adjustment_basis: "unadjusted",
        observed_at: null, fetched_at: nowMs, source: "yahoo", unavailable_reason: reason,
        timestamps: [], open: [], high: [], low: [], close: [], volume: [],
        warm_up: 0, visible_bars: 0, bars_dropped: 0,
        freshness: { state: "UNAVAILABLE", expires_at: null }, limitations: [note],
      },
      technicals: {
        ...base, timeframe, observed_at: null, bars: 0, parameters: TECHNICAL_PARAMETERS,
        sma20: [], bollinger: { upper: [], middle: [], lower: [] }, rsi14: [],
        macd: { macd: [], signal: [], histogram: [] }, last_valid_value: null,
        limitations: [note], unavailable_reason: reason,
      },
      volume: {
        ...base, latest: null, avg_20d: null, cadence: null, limitations: [note], unavailable_reason: reason,
      },
      range_52w: {
        ...base, low_52w: null, high_52w: null, as_of: null, bars_used: 0, range_position_pct: null,
        limitations: [note], unavailable_reason: reason,
      },
      contract_label: { symbol, label: null, status: "UNAVAILABLE", note: "The provider's own label for its continuous contract — NOT a contract expiry.", reason },
      unavailable: curve,
      evidence: EVIDENCE_METRIC_IDS.map((id) =>
        commodityEvidence(
          buildEvidenceRecord({
            symbol, metric_id: id, value: null, unit: unitFor(id, unit), observedAtMs: null, nowMs,
            limitations: [id.startsWith("curve.") ? curveReason(curve, id) : note],
          }),
          null,
          nowMs,
        ),
      ),
      modes: COMMODITY_MODES,
      generated_at: new Date(nowMs).toISOString(),
    },
  };
}

/** Build the bundle. Never throws for an upstream failure — that is the 503 result. */
export async function buildCommodityDetailBundle(args: {
  symbol: string; timeframe: CommodityTimeframe; nowMs: number; fetchImpl?: Fetcher;
}): Promise<CommodityDetailResult> {
  const { symbol, timeframe, nowMs } = args;
  const instrument = resolveCommodityInstrument(symbol);
  if (!instrument || instrument.instrument_id !== symbol) {
    // Never a bundle for an unverified or non-canonical symbol (the route gates this first).
    console.error(`[commodityDetail/bundle] ${symbol} is not a registry commodity — refusing`);
    const fallback: CommodityInstrument = {
      instrument_id: symbol, symbol, name: symbol, category: "", unit: "", currency: null,
      instrument_kind: "continuous_front_month_future", yahoo_instrument: null, requires_cents_normalisation: false,
    };
    return unavailableBundle({ instrument: fallback, timeframe, nowMs, reason: "not a registry commodity" });
  }
  const yahooSymbol = instrument.yahoo_instrument;
  const unitConversion = unitConversionFor(yahooSymbol);
  const factor = unitConversion?.factor ?? 1;
  const curve = unavailableSections(symbol, instrument.instrument_kind);
  const conversionNote = unitConversion
    ? `unit_conversion: Yahoo ${unitConversion.from} → ${unitConversion.to} (×${unitConversion.factor}) on every price — the same conversion the quote path applies (normalizeFutureUnits)`
    : null;

  const ev = (
    metric_id: string,
    value: number | null,
    observedAtMs: number | null,
    derivation: StockEvidenceRecord["derivation"],
    u: string | null,
    limitations: string[],
  ): StockEvidenceRecord =>
    commodityEvidence(
      buildEvidenceRecord({ symbol, metric_id, value, unit: u, observedAtMs, nowMs, derivation, limitations }),
      observedAtMs,
      nowMs,
    );
  const direct: StockEvidenceRecord["derivation"] = { kind: "DIRECT", lineage: null };
  const derived = (lineage: string): StockEvidenceRecord["derivation"] => ({ kind: "DERIVED", lineage });

  // ── MCX-derived rows: the price path's DERIVED quote, no history instrument ──
  if (!yahooSymbol) {
    const legs = mcxDerivationFor(symbol);
    const lineage = legs
      ? `international future ${legs.future} (USD) × USD/INR spot${legs.grams && legs.troyOunceGrams ? `; USD per troy ounce converted to ${legs.grams} g (troy ounce = ${legs.troyOunceGrams} g)` : ""} — the registry's MCX convention, not an MCX quote`
      : null;
    const point = await withFetchImpl(args.fetchImpl, () => fetchLivePrice(symbol));
    const price = point && finite(point.price) && point.price > 0 ? point.price : null;
    if (!point || point.status !== "DERIVED" || price === null) {
      const reason = "mcx derived quote unavailable — a derivation leg did not answer";
      console.error(`[commodityDetail/bundle] ${symbol}: failing closed (${reason}; status ${point?.status ?? "none"})`);
      return unavailableBundle({ instrument, timeframe, nowMs, reason });
    }
    // The observation time is the futures leg's OWN (fetchLivePrice) — never the fetch
    // or serve time (C35). Without it the badge resolves UNAVAILABLE beside a served
    // number the page cannot age: fail closed — no numbers at all (C2/C18).
    const observedAtMs = point.observedAt ? Date.parse(point.observedAt) : NaN;
    const observedAt = Number.isFinite(observedAtMs) ? observedAtMs : null;
    if (observedAt === null) {
      console.error(`[commodityDetail/bundle] ${symbol}: failing closed (${NO_OBSERVATION_TIME_REASON})`);
      return unavailableBundle({ instrument, timeframe, nowMs, reason: NO_OBSERVATION_TIME_REASON });
    }
    const noHistory = `unavailable: ${UNAVAILABLE_REASONS.mcxHistory}`;
    const unit = instrument.unit;
    const quoteLimitations = [
      "derived from two Yahoo legs (the international future and USD/INR) — not an MCX observation; a two-legged derivation discloses no native change",
    ];
    const bundle: CommodityDetailBundle = {
      symbol,
      instrument: {
        ...instrument,
        identifiers: { instrument_id: symbol, registry_symbol: symbol, yahoo_symbol: null, yahoo_meta_symbol: null },
      },
      quote: {
        symbol, status: commodityObservationFreshness(observedAt, nowMs).status, value_type: "derived",
        observed_at: observedAt, ltp: price, previous_close: null, absolute_change: null, percentage_change: null,
        unit, currency: instrument.currency, derivation: lineage, limitations: quoteLimitations,
      },
      price_series: {
        symbol, status: "UNAVAILABLE", timeframe, timeframe_fetched: FETCH_TIMEFRAME[timeframe],
        yahoo_symbol: null, yahoo_meta_symbol: null, interval: "1d", range: "", cadence: "daily", provider_meta: null,
        unit_conversion: null, adjustment_basis: "unadjusted", observed_at: null, fetched_at: nowMs, source: "yahoo",
        unavailable_reason: UNAVAILABLE_REASONS.mcxHistory, timestamps: [], open: [], high: [], low: [], close: [], volume: [],
        warm_up: 0, visible_bars: 0, bars_dropped: 0, freshness: { state: "UNAVAILABLE", expires_at: null },
        limitations: [noHistory],
      },
      technicals: {
        symbol, status: "UNAVAILABLE", timeframe, observed_at: null, bars: 0, parameters: TECHNICAL_PARAMETERS,
        sma20: [], bollinger: { upper: [], middle: [], lower: [] }, rsi14: [], macd: { macd: [], signal: [], histogram: [] },
        last_valid_value: null, limitations: [noHistory], unavailable_reason: UNAVAILABLE_REASONS.mcxHistory,
      },
      volume: { symbol, status: "UNAVAILABLE", latest: null, avg_20d: null, cadence: null, limitations: [noHistory], unavailable_reason: UNAVAILABLE_REASONS.mcxHistory },
      range_52w: {
        symbol, status: "UNAVAILABLE", low_52w: null, high_52w: null, as_of: null, bars_used: 0, range_position_pct: null,
        limitations: [noHistory], unavailable_reason: UNAVAILABLE_REASONS.mcxHistory,
      },
      contract_label: { symbol, label: null, status: "UNAVAILABLE", note: "No continuous contract label — an MCX-derived row has no history instrument.", reason: UNAVAILABLE_REASONS.mcxHistory },
      unavailable: curve,
      evidence: [
        ev("quote.ltp", price, observedAt, { kind: "DERIVED", lineage: lineage ?? "MCX derivation" }, unit, quoteLimitations),
        ...EVIDENCE_METRIC_IDS.filter((id) => id !== "quote.ltp" && !id.startsWith("curve.")).map((id) => ev(id, null, null, direct, unitFor(id, unit), [noHistory])),
        ...EVIDENCE_METRIC_IDS.filter((id) => id.startsWith("curve.")).map((id) =>
          ev(id, null, null, direct, null, [curveReason(curve, id)])),
      ],
      modes: COMMODITY_MODES,
      generated_at: new Date(nowMs).toISOString(),
    };
    assertCommoditySymbolIsolation(bundle, symbol);
    return { httpStatus: 200, cacheControl: CACHE_SUCCESS, bundle };
  }

  // ── Continuous front-month rows: two upstream calls, one per purpose ──
  // 1D is a DECLARED provider limitation (UNAVAILABLE_REASONS.oneDay), not an
  // upstream failure: the chart window is not requested at all, and its
  // sections are built below as an explicit UNAVAILABLE with the reason while
  // the daily observation (quote, 52-week range) still ships.
  const declaredOneDay = timeframe === "1D";
  const seriesUnavailableReason: string | null = declaredOneDay ? UNAVAILABLE_REASONS.oneDay : null;
  const [series, dailyRaw] = await withFetchImpl(args.fetchImpl, async () => {
    const daily = fetchDailySeries52W({ symbol, yahooSymbol, nowMs });
    if (declaredOneDay) {
      return [
        unavailablePriceSeries({ symbol, yahooSymbol, timeframe: FETCH_TIMEFRAME[timeframe], spec: TIMEFRAME_SPECS[FETCH_TIMEFRAME[timeframe]], nowMs, reason: "no usable OHLCV bars" }),
        await daily,
      ] as const;
    }
    return Promise.all([fetchOhlcvSeries({ symbol, yahooSymbol, timeframe: FETCH_TIMEFRAME[timeframe], nowMs }), daily]);
  });
  const failed = dailyRaw.status === "UNAVAILABLE" ? dailyRaw : !declaredOneDay && series.status === "UNAVAILABLE" ? series : null;
  if (failed) {
    const reason = failed.unavailable_reason ?? "no usable OHLCV bars";
    console.error(`[commodityDetail/bundle] ${symbol} ${timeframe}: failing closed (${reason})`);
    return unavailableBundle({ instrument, timeframe, nowMs, reason });
  }
  // C34/C37 at the trust boundary: Yahoo's own meta names the quoting unit
  // (`currency` "USX" = US cents). When it contradicts the disclosed
  // conversion, the static rule is no longer trusted — fail closed rather
  // than serve a number in the wrong unit by 100×.
  const quotedIn = dailyRaw.provider_meta?.currency ?? series.provider_meta?.currency ?? null;
  if (quotedIn !== null && (quotedIn === "USX") !== (unitConversion !== null)) {
    const reason = `upstream quoting currency (${quotedIn}) contradicts the disclosed unit conversion`;
    console.error(`[commodityDetail/bundle] ${symbol}: failing closed (${reason})`);
    return unavailableBundle({ instrument, timeframe, nowMs, reason });
  }

  // C34: the served unit. Every price field goes through the ONE conversion's factor.
  const daily: PriceSeries = { ...dailyRaw, low: scale(dailyRaw.low, factor), high: scale(dailyRaw.high, factor), close: scale(dailyRaw.close, factor) };
  const meta = series.provider_meta;
  const metaConverted: ProviderMeta | null = meta
    ? {
        ...meta,
        regular_market_price: meta.regular_market_price !== null ? meta.regular_market_price * factor : null,
        previous_close: meta.previous_close !== null ? meta.previous_close * factor : null,
      }
    : null;

  // Visible window: the transport's own, except the 2Y cut from the 3Y weekly fetch.
  const n = series.close.length;
  const reWindowed = timeframe === "2Y";
  const warmUp = reWindowed ? firstVisibleIndex(series.timestamps, TWO_Y_DAYS, nowMs) : series.warm_up;
  const visibleVolumes = series.volume.slice(warmUp);

  // ── quote: the latest daily bar's close against the previous daily bar (one snapshot) ──
  const nd = daily.close.length;
  const ltp = nd >= 1 ? daily.close[nd - 1] : null;
  const previousClose = nd >= 2 ? daily.close[nd - 2] : null;
  const q = deriveQuote({ ltp, previousClose });
  const quoteObservedAt = daily.observed_at;
  const quoteStatus = commodityObservationFreshness(quoteObservedAt, nowMs).status;
  const quoteLimitations = uniq([
    ...daily.limitations,
    ...(nd < 2 ? ["fewer than 2 daily bars — no previous close to compare against"] : []),
    "the previous close is the prior daily bar of Yahoo's continuous front-month series; a contract roll between the two bars contributes to the change (no roll adjustment is applied)",
    ...(conversionNote ? [conversionNote] : []),
  ]);

  // ── 52-week range and the raw position of the ltp inside it ──
  // The range is read off the SAME unadjusted continuous series as the quote's
  // change, so it carries its own roll disclosure (RANGE_ROLL_NOTE) — the quote's
  // two-bar note (above) does not speak for the low, the high or the position.
  const range = range52W(daily);
  const position = rangePosition(q.ltp, range.low_52w, range.high_52w);
  const rangeLimitations = uniq([...range.limitations, ...daily.limitations, RANGE_ROLL_NOTE, ...(conversionNote ? [conversionNote] : [])]);

  // ── technicals: the SAME series the chart shows (one snapshot) ──
  const p = TECHNICAL_PARAMETERS;
  const close = scale(series.close, factor);
  const sma20 = smaSeries(close, p.sma20.period);
  const boll = bollingerSeries(close, p.bollinger20.period, p.bollinger20.k);
  const rsi14 = rsiSeries(close, p.rsi14.period);
  const macd = macdSeries(close, p.macd.fast, p.macd.slow, p.macd.signal);
  const lastValid: Record<string, number | null> = {
    sma20: last(sma20), rsi14: last(rsi14), macd: last(macd.macd), macd_signal: last(macd.signal), macd_histogram: last(macd.histogram),
    bollinger_upper: last(boll.upper), bollinger_middle: last(boll.middle), bollinger_lower: last(boll.lower),
  };
  const seriesAt = series.observed_at;
  const seriesFresh = commodityObservationFreshness(seriesAt, nowMs);
  const seriesState = seriesUnavailableReason !== null ? ("UNAVAILABLE" as const) : seriesFresh.status;
  const seriesLimitations = uniq([
    ...(seriesUnavailableReason !== null ? [`unavailable: ${seriesUnavailableReason}`] : series.limitations),
    ...(conversionNote ? [conversionNote] : []),
    ...(quotedIn === null ? ["Yahoo's chart meta carried no quoting currency; the static cents/dollars rule was applied"] : [`quoting unit per Yahoo's own meta: ${quotedIn}`]),
    ...(reWindowed ? [`2Y window cut from the ${series.range} ${series.interval} fetch; the leading ${warmUp} bar(s) feed the indicators only`] : []),
    "bar finality and the visible window are judged by the shared transport against the IST calendar; the contract's own session close is not modelled",
  ]);

  // ── volume: the newest visible bar; the 20-bar mean only over DAILY bars ──
  const isDaily = series.cadence === "daily";
  const latestVolume = visibleVolumes.length > 0 ? visibleVolumes[visibleVolumes.length - 1] : null;
  const avg20 = isDaily ? averageVolume20(visibleVolumes) : null;
  const volumeLimitations = [
    ...(seriesUnavailableReason !== null ? [] : isDaily ? [] : [`20-bar average unavailable — the ${series.cadence} series is not daily`]),
    ...seriesLimitations,
  ];

  // ── evidence: one record per published number, all bound to this symbol ──
  const unit = instrument.unit;
  const labelBlock = contractLabel(symbol, metaConverted);
  const evidence: StockEvidenceRecord[] = [
    ev("quote.ltp", q.ltp, quoteObservedAt, direct, unit, quoteLimitations),
    ev("quote.previous_close", q.previous_close, quoteObservedAt, direct, unit, quoteLimitations),
    ev("quote.absolute_change", q.absolute_change, quoteObservedAt, derived("quote.ltp − quote.previous_close"), unit, quoteLimitations),
    ev("quote.percentage_change", q.percentage_change, quoteObservedAt, derived("quote.absolute_change ÷ quote.previous_close × 100"), "%", quoteLimitations),
    ev("price_series.last_close", n >= 1 ? close[n - 1] : null, seriesAt, direct, unit, seriesLimitations),
    ev("technicals.sma20", lastValid.sma20, seriesAt, derived(`SMA(${p.sma20.period}) of close, last bar`), unit, seriesLimitations),
    ev("technicals.bollinger_upper", lastValid.bollinger_upper, seriesAt, derived(`SMA(${p.bollinger20.period}) + ${p.bollinger20.k}·population σ, last bar`), unit, seriesLimitations),
    ev("technicals.bollinger_middle", lastValid.bollinger_middle, seriesAt, derived(`SMA(${p.bollinger20.period}) of close, last bar`), unit, seriesLimitations),
    ev("technicals.bollinger_lower", lastValid.bollinger_lower, seriesAt, derived(`SMA(${p.bollinger20.period}) − ${p.bollinger20.k}·population σ, last bar`), unit, seriesLimitations),
    ev("technicals.rsi14", lastValid.rsi14, seriesAt, derived(`Wilder RSI(${p.rsi14.period}), last bar`), null, seriesLimitations),
    ev("technicals.macd", lastValid.macd, seriesAt, derived(`EMA(${p.macd.fast}) − EMA(${p.macd.slow}), last bar`), unit, seriesLimitations),
    ev("technicals.macd_signal", lastValid.macd_signal, seriesAt, derived(`EMA(${p.macd.signal}) of the full MACD line, last bar`), unit, seriesLimitations),
    ev("technicals.macd_histogram", lastValid.macd_histogram, seriesAt, derived("macd − signal, last bar"), unit, seriesLimitations),
    ev("range.low_52w", range.low_52w, quoteObservedAt, derived(`min(low) over the last ≤252 daily bars (${range.bars_used} used)`), unit, rangeLimitations),
    ev("range.high_52w", range.high_52w, quoteObservedAt, derived(`max(high) over the last ≤252 daily bars (${range.bars_used} used)`), unit, rangeLimitations),
    ev("range.position_pct", position, quoteObservedAt, derived("rangePosition(quote.ltp, range.low_52w, range.high_52w) — raw, unclamped"), "%", uniq([...rangeLimitations, ...quoteLimitations])),
    ev("volume.latest", latestVolume, seriesAt, direct, null, volumeLimitations),
    ev("volume.avg_20d", avg20, seriesAt, derived("mean volume of the last 20 visible daily bars"), null, volumeLimitations),
    ...EVIDENCE_METRIC_IDS.filter((id) => id.startsWith("curve.")).map((id) => ev(id, null, null, direct, null, [curveReason(curve, id)])),
    ev("contract.label", null, null, direct, null, [labelBlock.reason ?? "unavailable"]),
  ];

  const bundle: CommodityDetailBundle = {
    symbol,
    instrument: {
      ...instrument,
      identifiers: {
        instrument_id: symbol, registry_symbol: symbol, yahoo_symbol: yahooSymbol, yahoo_meta_symbol: meta?.symbol ?? null,
      },
    },
    quote: {
      symbol, status: quoteStatus, value_type: "observed", observed_at: quoteObservedAt,
      ltp: q.ltp, previous_close: q.previous_close, absolute_change: q.absolute_change, percentage_change: q.percentage_change,
      unit, currency: instrument.currency, derivation: null, limitations: quoteLimitations,
    },
    price_series: {
      symbol, status: seriesState, timeframe, timeframe_fetched: FETCH_TIMEFRAME[timeframe], unavailable_reason: seriesUnavailableReason ?? undefined,
      yahoo_symbol: yahooSymbol, yahoo_meta_symbol: meta?.symbol ?? null,
      interval: series.interval, range: series.range, cadence: series.cadence, provider_meta: metaConverted,
      unit_conversion: unitConversion, adjustment_basis: "unadjusted",
      observed_at: seriesAt, fetched_at: series.fetched_at, source: "yahoo",
      timestamps: series.timestamps, open: scale(series.open, factor), high: scale(series.high, factor),
      low: scale(series.low, factor), close, volume: series.volume,
      warm_up: warmUp, visible_bars: n - warmUp, bars_dropped: series.bars_dropped,
      freshness: { state: seriesState, expires_at: seriesFresh.expiresAtMs },
      limitations: seriesLimitations,
    },
    technicals: {
      symbol, timeframe, status: seriesState, unavailable_reason: seriesUnavailableReason ?? undefined, observed_at: seriesAt, bars: n, parameters: p,
      sma20, bollinger: boll, rsi14, macd,
      last_valid_value: Object.values(lastValid).some((v) => v !== null) ? lastValid : null,
      limitations: seriesLimitations,
    },
    volume: {
      symbol, status: seriesState, unavailable_reason: seriesUnavailableReason ?? undefined,
      latest: latestVolume, avg_20d: avg20, cadence: seriesUnavailableReason !== null ? null : series.cadence, limitations: volumeLimitations,
    },
    range_52w: {
      symbol, status: commodityObservationFreshness(quoteObservedAt, nowMs).status,
      low_52w: range.low_52w, high_52w: range.high_52w, as_of: range.as_of, bars_used: range.bars_used,
      range_position_pct: position, limitations: rangeLimitations,
    },
    contract_label: labelBlock,
    unavailable: curve,
    evidence,
    modes: COMMODITY_MODES,
    generated_at: new Date(nowMs).toISOString(),
  };
  assertCommoditySymbolIsolation(bundle, symbol);
  return { httpStatus: 200, cacheControl: CACHE_SUCCESS, bundle };
}
