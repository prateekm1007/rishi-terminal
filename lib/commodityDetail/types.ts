// lib/commodityDetail/types.ts — the commodity bundle's SHAPES (v8.8.4).
//
// Client-safe: type imports only, so the client modules describe the
// contract without executing the server-only builder (lib/commodityDetail/
// bundle.ts), which stays the source of truth for the VALUES. The builder
// re-exports every type here — import from either end, never redeclare.
//
// Isolation (C34): every nested record carries the requested registry symbol.

import type { ProvenanceState } from "@/lib/lab/metricRegistry";
import type { Series, Timeframe } from "@/lib/stockDetail/indicatorSeries";
import type { ProviderMeta, SeriesCadence, YahooInterval } from "@/lib/stockDetail/ohlcv";
import type { StockEvidenceRecord } from "@/lib/stockDetail/evidence";
import type { COMMODITY_MODES, CommodityInstrument, CommodityTimeframe } from "./constants";
import type { UnitConversion } from "./instruments";

export interface UnavailableSection {
  symbol: string;
  status: "UNAVAILABLE";
  reason: string;
}

export interface CommodityInstrumentBlock extends CommodityInstrument {
  identifiers: {
    instrument_id: string;
    registry_symbol: string;
    yahoo_symbol: string | null;
    /** The ticker Yahoo echoed back (verified equal to the requested one), or null. */
    yahoo_meta_symbol: string | null;
  };
}

export interface CommodityQuoteBlock {
  symbol: string;
  status: ProvenanceState;
  /** "observed" for a continuous-contract print, "derived" for the MCX rows, "unavailable" with no value. */
  value_type: "observed" | "derived" | "unavailable";
  observed_at: number | null;
  ltp: number | null;
  previous_close: number | null;
  absolute_change: number | null;
  percentage_change: number | null;
  unit: string;
  currency: string | null;
  /** The derivation lineage of a derived value; null for an observation. */
  derivation: string | null;
  limitations: string[];
  unavailable_reason?: string;
}

export interface CommodityPriceSeries {
  symbol: string;
  /** The REQUESTED registry symbol's window label (the class vocabulary). */
  timeframe: CommodityTimeframe;
  /** The shared transport's window actually fetched ("3Y" behind a 2Y request). */
  timeframe_fetched: Timeframe;
  yahoo_symbol: string | null;
  yahoo_meta_symbol: string | null;
  interval: YahooInterval;
  range: string;
  cadence: SeriesCadence;
  /** What Yahoo's own meta says about the instrument (prices already in the served unit). */
  provider_meta: ProviderMeta | null;
  /** The disclosed cents → USD conversion applied to every price field, or null. */
  unit_conversion: UnitConversion | null;
  /** Yahoo raw OHLCV of the continuous contract — no split or dividend adjustment applies to a futures series. */
  adjustment_basis: "unadjusted";
  observed_at: number | null;
  fetched_at: number;
  source: "yahoo";
  status: ProvenanceState;
  unavailable_reason?: string;
  /** Epoch ms, ascending; the bar's open time. */
  timestamps: number[];
  open: number[];
  high: number[];
  low: number[];
  close: number[];
  volume: number[];
  /** Leading bars beyond the visible window (indicator warm-up). */
  warm_up: number;
  visible_bars: number;
  bars_dropped: number;
  freshness: { state: ProvenanceState; expires_at: number | null };
  limitations: string[];
}

export interface CommodityTechnicalsBlock {
  symbol: string;
  timeframe: CommodityTimeframe;
  status: ProvenanceState;
  observed_at: number | null;
  bars: number;
  parameters: {
    sma20: { period: number };
    bollinger20: { period: number; k: number; stddev_convention: "population" };
    rsi14: { period: number; smoothing: "wilder" };
    macd: { fast: number; slow: number; signal: number };
  };
  sma20: Series;
  bollinger: { upper: Series; middle: Series; lower: Series };
  rsi14: Series;
  macd: { macd: Series; signal: Series; histogram: Series };
  /** The last point of every series (null while a series is still warming up); null when nothing is computable. */
  last_valid_value: Record<string, number | null> | null;
  limitations: string[];
  unavailable_reason?: string;
}

export interface CommodityVolumeBlock {
  symbol: string;
  status: ProvenanceState;
  /** Volume of the newest visible bar. */
  latest: number | null;
  /** Mean volume of the last 20 visible DAILY bars; null on any other cadence. */
  avg_20d: number | null;
  cadence: SeriesCadence | null;
  limitations: string[];
  unavailable_reason?: string;
}

export interface CommodityRangeBlock {
  symbol: string;
  status: ProvenanceState;
  low_52w: number | null;
  high_52w: number | null;
  as_of: number | null;
  bars_used: number;
  /** (ltp − low) / (high − low) × 100, RAW (clamp only for rendering). */
  range_position_pct: number | null;
  limitations: string[];
  unavailable_reason?: string;
}

/** The provider's own label for its continuous contract (Yahoo chart meta
 *  shortName when the transport exposes it) — NEVER an expiry. */
export interface CommodityContractLabelBlock {
  symbol: string;
  label: string | null;
  status: ProvenanceState;
  note: string;
  reason: string | null;
}

export interface CommodityUnavailableBlock {
  spot?: UnavailableSection;
  futures_curve: UnavailableSection;
  expiry: UnavailableSection;
  roll: UnavailableSection;
  inventory: UnavailableSection;
}

export interface CommodityDetailBundle {
  symbol: string;
  instrument: CommodityInstrumentBlock;
  quote: CommodityQuoteBlock;
  price_series: CommodityPriceSeries;
  technicals: CommodityTechnicalsBlock;
  volume: CommodityVolumeBlock;
  range_52w: CommodityRangeBlock;
  contract_label: CommodityContractLabelBlock;
  unavailable: CommodityUnavailableBlock;
  evidence: StockEvidenceRecord[];
  /** The class vocabulary, served once so the client never re-declares it. */
  modes: typeof COMMODITY_MODES;
  generated_at: string;
}
