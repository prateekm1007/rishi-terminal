/**
 * lib/commodities/presentation — unit & currency honesty for commodities
 * (PR-J, live QA 2026-12-25: unit-mismatch P0s).
 *
 * Three rules, each fixing an observed live defect:
 *
 * 1. LIVE UNIT ≠ SEED UNIT. The seed rows carry LME-style units ($/ton
 *    for copper) but the live quotes come from Yahoo COMEX futures
 *    (HG=F, quoted $/lb). Rendering the live number next to the seed's
 *    unit label was a ~2,204x lie (QA: "5.51 $/ton"). The presentation
 *    layer maps each live symbol to the unit its live source actually
 *    quotes, and the live number NEVER renders next to a seed unit.
 *
 * 2. MCX CONTRACTS ARE INR. Gold/Silver/Crude Oil MCX rows are Indian
 *    contracts (₹/10g, ₹/kg, ₹/bbl). The list page prefixed every row
 *    with a hard '$'. The currency now derives from the row, not a
 *    hardcoded '$'.
 *
 * 3. A STATIC 52W RANGE CANNOT BOUND A LIVE PRICE. When the live
 *    observation sits outside the seed's static 52W bounds (GOLD live
 *    > static high), the range bar is hidden, not clamped — a clamped
 *    bar fabricates a position the data does not support.
 *
 * Pure functions, no clock, no fetch (Rule 18) — directly testable.
 */

import type { CommodityData } from "@/data/markets";

/** The unit each live commodity source actually quotes.
 *  Seed-unit → live-unit for every symbol whose live quote is NOT in the
 *  seed's unit. Absent = the live quote is in the seed's unit already. */
const LIVE_UNITS: Record<string, string> = {
  // Yahoo COMEX copper future is quoted in US cents-or-dollars per POUND
  // (HG=F). The seed row says $/ton (LME convention). The live number is
  // per pound — rendering it against "$/ton" was the 2,204x error.
  COPPER: "$/lb",
};

/** Rows quoted in Indian rupees (MCX contracts). Everything else is USD. */
const INR_ROWS = new Set(["GOLDMCX", "SILVERMCX", "CRUDEOILMCX", "MENTHAOIL", "CARDAMOM"]);

export interface CommodityPresentation {
  /** Currency symbol for the price display (₹ for MCX, $ otherwise). */
  currencySymbol: "$" | "₹";
  /** The unit label that may honestly sit next to a LIVE quote for this
   *  row (the live source's own unit; falls back to the seed unit when
   *  the live source quotes in the same unit). */
  liveUnit: string;
  /** The unit label for the SEED/reference price (the row's own unit). */
  seedUnit: string;
}

export function commodityPresentation(row: CommodityData): CommodityPresentation {
  return {
    currencySymbol: INR_ROWS.has(row.symbol) ? "₹" : "$",
    liveUnit: LIVE_UNITS[row.symbol] ?? row.unit,
    seedUnit: row.unit,
  };
}

/** May the 52W range bar render for this row?
 *  Hidden (not clamped) when the displayed price sits outside the static
 *  bounds — the static range cannot honestly bound a live observation. */
export function range52wVisible(
  displayedPrice: number | null,
  low52w: number | null,
  high52w: number | null,
): boolean {
  if (displayedPrice === null || low52w === null || high52w === null) return false;
  if (!(high52w > low52w)) return false;
  // A live price outside the static range means the static range is stale
  // for this row — hide it rather than clamp a fabricated position.
  return displayedPrice >= low52w && displayedPrice <= high52w;
}
