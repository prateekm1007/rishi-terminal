// lib/commodityDetail/instruments.ts — v8.8.4 Commodity instrument research
// workspace: the instrument identity resolver and the class constants.
//
// PURE: no I/O, no clock. One canonical instrument per workspace (C34):
// `instrument_id` is the registry symbol in data/markets.ts COMMODITIES (17
// rows — 14 international continuous futures and 3 MCX-derived rows), and
// the Yahoo instrument is read from the ONE quote map the price path
// already uses (YAHOO_COMMODITY_SYMBOLS in lib/livePrice.ts) — no second
// mapping table, so the quote and the history can never disagree on which
// continuous contract they describe. This also repairs the three rows
// (PLATINUM, PALLADIUM, ZINC) whose legacy history path resolved to a
// non-existent `*.NS` ticker.
//
// Units (C34/C36): six contracts (ZC/ZW/ZS/CT/KC/SB) are quoted by Yahoo in
// US CENTS (the chart meta's own `currency: "USX"`) while the registry unit
// is a dollar unit. Whether a conversion applies is asked of the ONE
// conversion function (normalizeFutureUnits — probed with a sentinel price;
// the cents set is never re-listed here) and the factor is derived from its
// answer, never typed a second time.

import { COMMODITIES, type CommodityData } from "@/data/markets";
import { MCX_DERIVED_SYMBOLS, YAHOO_COMMODITY_SYMBOLS, normalizeFutureUnits } from "@/lib/livePrice";
import { z } from "zod";
import {
  COMMODITY_MODES,
  COMMODITY_TIMEFRAMES,
  DEFAULT_COMMODITY_TIMEFRAME,
  currencyForUnit,
  type CommodityInstrument,
  type CommodityInstrumentKind,
  type CommodityMode,
  type CommodityTimeframe,
} from "./constants";

// ── Class constants (ONE declaration — lib/commodityDetail/constants.ts, shared with the client) ──
export { COMMODITY_MODES, COMMODITY_TIMEFRAMES, DEFAULT_COMMODITY_TIMEFRAME, currencyForUnit };
export type { CommodityInstrument, CommodityInstrumentKind, CommodityMode, CommodityTimeframe };
const commodityTimeframeSchema = z.enum(COMMODITY_TIMEFRAMES);

/** Path-segment syntax for a registry symbol — no dot or slash, so traversal
 *  and path fragments can never pass. Anything else is malformed (400). */
const SYMBOL_SYNTAX = /^[A-Za-z0-9_-]{1,20}$/;

/** The disclosed conversion from a Yahoo quoting unit to the registry's
 *  dollar unit, or null when no conversion applies. */
export interface UnitConversion {
  from: "cents";
  to: "USD";
  factor: number;
}

/** A sentinel observation: the price the conversion is probed with. */
const PROBE_PRICE = 100;

/**
 * The unit conversion that applies to a Yahoo contract, derived from the ONE
 * conversion function by probing it: if `normalizeFutureUnits` divides the
 * sentinel, the contract is cents-quoted and the factor is read off its
 * answer (0.01). No cents list is duplicated here (C4).
 */
export function unitConversionFor(yahooSymbol: string | null): UnitConversion | null {
  if (!yahooSymbol) return null;
  const probe = normalizeFutureUnits(yahooSymbol, { price: PROBE_PRICE, change: null });
  if (probe.price === PROBE_PRICE) return null;
  const factor = probe.price / PROBE_PRICE;
  if (!Number.isFinite(factor) || factor <= 0 || factor === 1) return null;
  return { from: "cents", to: "USD", factor };
}

const COMMODITY_BY_SYMBOL = new Map<string, CommodityData>(
  COMMODITIES.map((c) => [c.symbol.toUpperCase(), c] as const),
);

/** The canonical registry symbol for a well-formed token, or null (unknown). */
export function canonicalCommoditySymbol(token: string): string | null {
  const key = token.trim().toUpperCase();
  const row = COMMODITY_BY_SYMBOL.get(key);
  return row ? row.symbol : null;
}

/**
 * Resolve a registry symbol to the workspace's one canonical instrument, or
 * null for a symbol outside the registry (fail closed — never a guess).
 * Accepts the registry symbol in any case and answers the canonical one.
 */
export function resolveCommodityInstrument(symbol: string): CommodityInstrument | null {
  const canonical = canonicalCommoditySymbol(symbol);
  if (!canonical) return null;
  const row = COMMODITY_BY_SYMBOL.get(canonical)!;
  const isMcxDerived = Object.prototype.hasOwnProperty.call(MCX_DERIVED_SYMBOLS, canonical);
  // Commodities unified v4: an MCX India registry row without a derivation
  // leg (no benchmark future on the transport) is its own kind — never a
  // "continuous future" with a null instrument.
  const isMcxNoBenchmark = !isMcxDerived && row.category === "MCX India";
  const isInternational = !isMcxDerived && !isMcxNoBenchmark;
  const yahooInstrument = isInternational ? YAHOO_COMMODITY_SYMBOLS[canonical] ?? null : null;
  return {
    instrument_id: row.symbol,
    symbol: row.symbol,
    name: row.name,
    category: row.category,
    unit: row.unit,
    currency: currencyForUnit(row.unit),
    instrument_kind: isMcxDerived
      ? "mcx_derived_usd_inr"
      : isMcxNoBenchmark
        ? "mcx_no_benchmark"
        : "continuous_front_month_future",
    yahoo_instrument: yahooInstrument,
    requires_cents_normalisation: unitConversionFor(yahooInstrument) !== null,
  };
}

/** The MCX derivation legs for an MCX-derived row (from the ONE map in
 *  lib/livePrice.ts), or null. */
export function mcxDerivationFor(symbol: string): { future: string; grams?: number; troyOunceGrams?: number; unitFactor?: number; dutyPct?: number } | null {
  return Object.prototype.hasOwnProperty.call(MCX_DERIVED_SYMBOLS, symbol)
    ? MCX_DERIVED_SYMBOLS[symbol]
    : null;
}

// ── Request parsing (the route's input gate) ──────────────────────────────

export type ParsedCommodityDetailRequest =
  | { ok: true; symbol: string; timeframe: CommodityTimeframe }
  | { ok: false; status: 400 | 404; error: string };

/** Validate the dynamic segment and `tf`: malformed → 400, outside the
 *  commodity registry → 404 (class-scoped — a stock or bond symbol has no
 *  commodity detail), a bad tf → 400 (zod). */
export function parseCommodityDetailRequest(rawSymbol: unknown, tfParam: unknown): ParsedCommodityDetailRequest {
  const raw = typeof rawSymbol === "string" ? rawSymbol.trim() : "";
  if (!SYMBOL_SYNTAX.test(raw)) return { ok: false, status: 400, error: "Malformed symbol" };
  const canonical = canonicalCommoditySymbol(raw);
  if (!canonical) return { ok: false, status: 404, error: "Unknown symbol" };
  const tf = typeof tfParam === "string" ? tfParam.trim().toUpperCase() : "";
  if (tf === "") return { ok: true, symbol: canonical, timeframe: DEFAULT_COMMODITY_TIMEFRAME };
  const parsed = commodityTimeframeSchema.safeParse(tf);
  if (!parsed.success) return { ok: false, status: 400, error: "Invalid timeframe" };
  return { ok: true, symbol: canonical, timeframe: parsed.data };
}
