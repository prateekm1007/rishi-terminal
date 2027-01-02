// lib/commodityDetail/constants.ts — the Commodities class vocabulary, in ONE
// dependency-free module so BOTH sides of the boundary import the same
// declaration: the server bundle/route (through ./instruments) and the client
// workspace (which must never import lib/livePrice — it is server-only).

/** The chart intervals the Commodities workspace accepts, in display order
 *  (ASSET_CLASS_WORKSPACE_TEMPLATES_v8_8_4 — Commodities row). */
export const COMMODITY_TIMEFRAMES = ["1D", "1W", "1M", "3M", "6M", "1Y", "2Y", "5Y", "MAX"] as const;
export type CommodityTimeframe = (typeof COMMODITY_TIMEFRAMES)[number];

/** The chart modes / research modules of the class contract. API vocabulary
 *  is snake_case; the UI maps it to the blueprint's title-case labels. */
export const COMMODITY_MODES = ["spot", "front_month", "futures_curve"] as const;
export type CommodityMode = (typeof COMMODITY_MODES)[number];

/** How a registry commodity row is served. `mcx_no_benchmark` (commodities
 *  unified v4) is an MCX India row with no international leg on the wired
 *  transport — every metric fails closed to UNAVAILABLE, nothing derived. */
export type CommodityInstrumentKind = "continuous_front_month_future" | "mcx_derived_usd_inr" | "mcx_no_benchmark";

/** True when `tf` is one of the class's intervals (a query string is untrusted). */
export function isCommodityTimeframe(tf: unknown): tf is CommodityTimeframe {
  return typeof tf === "string" && (COMMODITY_TIMEFRAMES as readonly string[]).includes(tf.toUpperCase());
}

/** The interval served and selected when a request names none (the blueprint's
 *  default position — the third interval of the strip). */
export const DEFAULT_COMMODITY_TIMEFRAME: CommodityTimeframe = "1M";

/** The currency a registry unit declares: "$…" → USD, "/…" → INR (the MCX
 *  quoting conventions — gold ₹/10g, silver ₹/kg, crude ₹/bbl), else null
 *  (never guessed). */
export function currencyForUnit(unit: string): string | null {
  if (unit.startsWith("$")) return "USD";
  if (unit.startsWith("/")) return "INR";
  return null;
}

/** One canonical instrument of the workspace (the server resolver's shape —
 *  resolvedCommodityInstrument in ./instruments; the client receives it as an
 *  RSC prop or inside the bundle, never resolves it). */
export interface CommodityInstrument {
  /** C34: the canonical identity — the registry symbol, never the upstream's spelling. */
  instrument_id: string;
  symbol: string;
  /** The registry's name (never the upstream's long/short name). */
  name: string;
  category: string;
  /** The registry's quoting unit, e.g. "$/troy oz", "$/bbl", "/10g". */
  unit: string;
  currency: string | null;
  instrument_kind: CommodityInstrumentKind;
  /** The Yahoo continuous front-month contract (quote AND history), or null
   *  for an MCX-derived row (no history instrument exists). */
  yahoo_instrument: string | null;
  /** True when Yahoo quotes the contract in cents and the page serves dollars. */
  requires_cents_normalisation: boolean;
}
