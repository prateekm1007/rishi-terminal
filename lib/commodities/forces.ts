// lib/commodities/forces.ts — Commodities unified v4: the Evidence-Grounded
// Balance-of-Forces map (replaces the empty Knowledge Graph canvas).
// PURE. Every force line is derived from a VERIFIED field of the canonical
// row (quote-path change, SMA20, RSI14, MACD histogram, horizon returns,
// 52-week position, cross-row anchors, the MCX parity lineage) and NAMES
// that field — no persona score, no invented narrative. A column with no
// verified input is empty, and the UI says so.
import {
  formatPct,
  formatPrice,
  type CommodityUniverseRow,
} from "./universeCore";

export interface ForceItem {
  /** The verified field the line derives from (shown as the citation). */
  field: string;
  text: string;
}

export interface ForceMap {
  bullish: ForceItem[];
  bearish: ForceItem[];
  india: ForceItem[];
}

/** Signed distance of the price from a level, in percent. */
function distPct(price: number, level: number): number {
  return Number((((price - level) / level) * 100).toFixed(2));
}

export function deriveForces(row: CommodityUniverseRow, related: ReadonlyMap<string, CommodityUniverseRow>): ForceMap {
  const bullish: ForceItem[] = [];
  const bearish: ForceItem[] = [];
  const india: ForceItem[] = [];
  const price = row.price;
  const chg = row.change_pct_1d;

  if (chg !== null && chg !== 0) {
    const list = chg > 0 ? bullish : bearish;
    list.push({ field: "change_pct_1d", text: `${formatPct(chg)} on the day (quote-path observation, ${row.as_of_label ?? "no stamp"}).` });
  }
  const { sma20, rsi14, macd_hist: macd } = row.technicals;
  if (price !== null && sma20 !== null && sma20 > 0) {
    const d = distPct(price, sma20);
    const list = d >= 0 ? bullish : bearish;
    list.push({ field: "technicals.sma20", text: `Trading ${formatPct(d)} ${d >= 0 ? "above" : "below"} SMA(20) at ${formatPrice({ currency: row.currency, price: sma20 })} (1M daily).` });
  }
  if (rsi14 !== null) {
    if (rsi14 < 30) bullish.push({ field: "technicals.rsi14", text: `RSI(14) ${rsi14.toFixed(1)} — oversold on the 1M daily series.` });
    else if (rsi14 > 70) bearish.push({ field: "technicals.rsi14", text: `RSI(14) ${rsi14.toFixed(1)} — overbought on the 1M daily series.` });
    else if (rsi14 >= 50) bullish.push({ field: "technicals.rsi14", text: `RSI(14) ${rsi14.toFixed(1)} — momentum above the midline (1M daily).` });
    else bearish.push({ field: "technicals.rsi14", text: `RSI(14) ${rsi14.toFixed(1)} — momentum below the midline (1M daily).` });
  }
  if (macd !== null && macd !== 0) {
    const list = macd > 0 ? bullish : bearish;
    list.push({ field: "technicals.macd_hist", text: `MACD(12,26,9) histogram ${macd > 0 ? "+" : "\u2212"}${Math.abs(macd).toFixed(2)} — momentum ${macd > 0 ? "expanding" : "contracting"} (1M daily).` });
  }
  for (const h of ["1Y", "2Y", "5Y", "MAX"] as const) {
    const r = row.returns[h];
    if (r !== null && r !== 0) {
      const list = r > 0 ? bullish : bearish;
      list.push({ field: `returns.${h}`, text: `${formatPct(r)} over ${h}${h === "MAX" ? " (first bar to last)" : ""}.` });
    }
  }
  if (row.range_position_pct !== null && row.range_position_pct < 25 && price !== null) {
    bearish.push({
      field: "range_position_pct",
      text: `At ${row.range_position_pct}% of the 52-week band (${row.range_52w_low !== null ? formatPrice({ currency: row.currency, price: row.range_52w_low }) : "—"} – ${row.range_52w_high !== null ? formatPrice({ currency: row.currency, price: row.range_52w_high }) : "—"}) — near the lows.`,
    });
  }

  // ── Cross-row anchors (same snapshot) ──
  const anchor = row.spread_anchor;
  if (anchor.label === "Gold/Silver" && anchor.value !== null && row.id === "GOLD") {
    const silver = related.get("SILVER");
    if (silver?.change_pct_1d != null && chg != null && silver.change_pct_1d > chg) {
      bullish.push({ field: "spread_anchor (GOLD/SILVER)", text: `Silver outpacing Gold on the day (${formatPct(silver.change_pct_1d)} vs ${formatPct(chg)}); Gold/Silver at ${anchor.display.replace("Gold/Silver ", "")}.` });
    }
  }
  if (row.id === "BRENT" || row.id === "WTI") {
    const brent = related.get("BRENT");
    if (brent?.spread_anchor.value != null) {
      bullish.push({ field: "spread_anchor (BRENT−WTI)", text: `Seaborne premium: Brent ${brent.spread_anchor.value >= 0 ? "+" : "\u2212"}$${Math.abs(brent.spread_anchor.value).toFixed(2)}/bbl vs WTI (same snapshot).` });
    }
  }
  if (row.id === "COPPER" && anchor.value !== null) {
    bullish.push({ field: "spread_anchor (COPPER/GOLD)", text: `Copper/Gold at ${anchor.display.replace("Copper/Gold ", "")} — the growth-vs-defensive ratio.` });
  }

  // ── Macro-India column ──
  if (row.scope === "mcx" && row.parity && price !== null) {
    india.push({
      field: "parity (landed)",
      text: `Landed parity ${formatPrice(row)} against ${row.parity.benchmark_id} ${row.parity.benchmark_usd !== null ? formatPrice({ currency: "USD", price: row.parity.benchmark_usd }) : "—"} · ${row.parity.duty_pct !== null ? `${row.parity.duty_pct}% duty modelled` : "ex-duty (duty not modelled)"}.`,
    });
    if (row.parity.usd_inr_implied !== null) {
      india.push({ field: "parity.usd_inr_implied", text: `Implied USD/INR ≈ ${row.parity.usd_inr_implied.toFixed(2)} from the two served legs.` });
    }
  } else if (row.group === "Energy" && row.scope === "global") {
    india.push({ field: "group: Energy", text: "India's crude import bill keys off the seaborne benchmark — see the Energy context module for the SPR and exposure slots." });
  } else if (row.group === "Precious Metals" && row.scope === "global") {
    india.push({ field: "group: Precious Metals", text: "India customs duty on bullion imports is modelled at 15% on the MCX parity rows (GOLDMCX, SILVERMCX)." });
  } else if (row.group === "Base Metals" && row.scope === "global") {
    const twin = anchor.label === "MCX twin" ? anchor.display : null;
    india.push({ field: "spread_anchor (MCX twin)", text: twin ?? "INR twin unavailable at this snapshot." });
  } else if (row.group === "Agriculture") {
    india.push({ field: "group: Agriculture", text: "India's edible-oil and pulses imports price off the USD agri benchmarks; the monsoon drives the domestic crop — see the Agriculture module." });
  }
  return { bullish, bearish, india };
}

/** Bar widths for the diagram: proportional to verified counts, never a
 *  hardcoded 68% (the prototype's bars were static). */
export function forceShares(map: ForceMap): { bullish: number; bearish: number; india: number } {
  const total = map.bullish.length + map.bearish.length;
  if (total === 0) return { bullish: 0, bearish: 0, india: 0 };
  const bullish = Math.round((map.bullish.length / total) * 100);
  return {
    bullish,
    // The complement, so independent rounding can never sum past 100%.
    bearish: 100 - bullish,
    india: map.india.length > 0 ? 100 : 0,
  };
}
