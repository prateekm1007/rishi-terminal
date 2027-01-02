/**
 * Commodities unified v4 — one print per instrument inside the v8.8.4 workspace.
 *
 * The live defect (2027-01-02): the detail bundle quotes the latest DAILY BAR
 * close (GOLD $3,596.70, +1.79%) while the quote path serves the regular-market
 * observation ($3,588.90, +1.56%); the legacy workspace printed the former
 * under a card showing the latter. applyCanonicalQuote overlays the canonical
 * quote-path row onto the bundle's quote block and its evidence records;
 * bars/indicators stay the bundle's own; a row without a price is a no-op.
 */
import { describe, expect, it } from "vitest";
import { applyCanonicalQuote } from "@/lib/commodityDetail/canonicalQuote";
import type { CommodityDetailBundle } from "@/lib/commodityDetail/types";

const bundle: CommodityDetailBundle = {
  symbol: "GOLD",
  instrument: { instrument_id: "GOLD", symbol: "GOLD", name: "Gold", category: "Precious Metals", unit: "$/oz", currency: "USD", instrument_kind: "continuous_front_month_future", yahoo_instrument: "GC=F", requires_cents_normalisation: false, identifiers: { instrument_id: "GOLD", registry_symbol: "GOLD", yahoo_symbol: "GC=F", yahoo_meta_symbol: "GC=F" } },
  quote: { symbol: "GOLD", status: "DELAYED", value_type: "observed", observed_at: Date.parse("2026-12-31T10:30:00Z"), ltp: 3596.7, previous_close: 3533.6, absolute_change: 63.1, percentage_change: 1.7857, unit: "$/oz", currency: "USD", derivation: null, limitations: ["bar-basis"] },
  price_series: { symbol: "GOLD", timeframe: "1M", timeframe_fetched: "1M", yahoo_symbol: "GC=F", yahoo_meta_symbol: "GC=F", interval: "1d", range: "6mo", cadence: "daily", provider_meta: null, unit_conversion: null, adjustment_basis: "unadjusted", observed_at: null, fetched_at: 0, source: "yahoo", status: "DELAYED", timestamps: [1, 2], open: [1, 2], high: [1, 2], low: [1, 2], close: [3500, 3596.7], volume: [1, 1], warm_up: 0, visible_bars: 2, bars_dropped: 0, freshness: { state: "DELAYED", expires_at: null }, limitations: [] },
  technicals: { symbol: "GOLD", timeframe: "1M", status: "UNAVAILABLE", observed_at: null, bars: 0, parameters: { sma20: { period: 20 }, bollinger20: { period: 20, k: 2, stddev_convention: "population" }, rsi14: { period: 14, smoothing: "wilder" }, macd: { fast: 12, slow: 26, signal: 9 } }, sma20: [], bollinger: { upper: [], middle: [], lower: [] }, rsi14: [], macd: { macd: [], signal: [], histogram: [] }, last_valid_value: null, limitations: [] },
  volume: { symbol: "GOLD", status: "UNAVAILABLE", latest: null, avg_20d: null, cadence: null, limitations: [] },
  range_52w: { symbol: "GOLD", status: "UNAVAILABLE", low_52w: null, high_52w: null, as_of: null, bars_used: 0, range_position_pct: null, limitations: [] },
  contract_label: { symbol: "GOLD", label: null, status: "UNAVAILABLE", note: "", reason: null },
  unavailable: {},
  evidence: [
    { symbol: "GOLD", metric_id: "quote.ltp", value: 3596.7, unit: "$/oz", source: "Yahoo Finance chart API", limitations: [], status: "DELAYED", provenance: "yahoo", freshness: "cached", valueType: "observed", cadence: "ok", derivation: { kind: "DIRECT", lineage: null }, observationAge: "2026-12-31T10:30:00.000Z", expiry: null },
    { symbol: "GOLD", metric_id: "quote.percentage_change", value: 1.7857, unit: "%", source: "Yahoo Finance chart API", limitations: [], status: "DELAYED", provenance: "yahoo", freshness: "cached", valueType: "observed", cadence: "ok", derivation: { kind: "DERIVED", lineage: "q" }, observationAge: "2026-12-31T10:30:00.000Z", expiry: null },
    { symbol: "GOLD", metric_id: "technicals.sma20", value: 3685.6, unit: "$/oz", source: "Derived from GC=F bars", limitations: [], status: "DERIVED", provenance: "yahoo", freshness: "cached", valueType: "derived", cadence: "ok", derivation: { kind: "DERIVED", lineage: "sma" }, observationAge: "2026-12-31T10:30:00.000Z", expiry: null },
  ],
  modes: ["spot", "front_month", "futures_curve"],
  generated_at: "2027-01-02T00:00:00.000Z",
} as unknown as CommodityDetailBundle;

describe("commodities unified v4 — the v8.8.4 workspace prints the canonical quote", () => {
  it("RED control: the raw bundle carries the bar-basis quote (3596.70) that the live site printed under a 3588.90 card", () => {
    expect(bundle.quote.ltp).toBe(3596.7);
  });

  it("overlays the quote-path value, move, stamp, status and lineage; bars and indicators are untouched", () => {
    const out = applyCanonicalQuote(bundle, { price: 3588.9, change_abs_1d: 55.3, change_pct_1d: 1.565, as_of_ist: "2027-01-01T03:29:55+05:30", status: "DELAYED", source: "yahoo", parity: null });
    expect(out.quote.ltp).toBe(3588.9);
    expect(out.quote.percentage_change).toBe(1.565);
    expect(out.quote.absolute_change).toBe(55.3);
    expect(out.quote.observed_at).toBe(Date.parse("2027-01-01T03:29:55+05:30"));
    expect(out.quote.value_type).toBe("observed");
    expect(out.quote.limitations.some((l) => /canonical quote-path/.test(l))).toBe(true);
    expect(out.price_series.close).toEqual([3500, 3596.7]);
    expect(out.evidence.find((e) => e.metric_id === "quote.ltp")!.value).toBe(3588.9);
    expect(out.evidence.find((e) => e.metric_id === "quote.percentage_change")!.value).toBe(1.565);
    expect(out.evidence.find((e) => e.metric_id === "technicals.sma20")!.value).toBe(3685.6);
    expect(bundle.quote.ltp).toBe(3596.7); // pure: the input bundle is not mutated
  });

  it("a DERIVED (landed-parity) row keeps its freshness word and carries derived on value_type with the parity lineage", () => {
    const out = applyCanonicalQuote(bundle, { price: 124134.94, change_abs_1d: null, change_pct_1d: 1.53, as_of_ist: "2027-01-01T03:29:55+05:30", status: "DERIVED", source: "mcx-derived", parity: { formula: "GOLD (USD) × USD/INR × (1 + 15% duty)" } });
    expect(out.quote.status).toBe("DELAYED");
    expect(out.quote.value_type).toBe("derived");
    expect(out.quote.derivation).toContain("15% duty");
  });

  it("a row without a price (or no row) leaves the bundle untouched — never a one-sided overlay", () => {
    const same = applyCanonicalQuote(bundle, { price: null, change_abs_1d: null, change_pct_1d: null, as_of_ist: null, status: "UNAVAILABLE", source: null, parity: null });
    expect(same).toBe(bundle);
    expect(applyCanonicalQuote(bundle, null)).toBe(bundle);
    expect(applyCanonicalQuote(bundle, undefined)).toBe(bundle);
  });
});
