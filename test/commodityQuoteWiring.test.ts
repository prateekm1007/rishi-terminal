/**
 * #619 P1-9 / professional-data diagnosis 2026-12-29 — the commodity quote
 * wiring contract.
 *
 * The live defects this file pins (observed on the deployed site):
 *   - NATGAS/ALUMINUM/WHEAT/SOYBEAN/COTTON rows rendered "— UNAVAILABLE":
 *     the page ids were missing from the QUOTE-path map (the chart map had
 *     them), so no transport ever fired.
 *   - CORN rendered $16.72 — the Teucrium CORN **ETF** from Finnhub's
 *     US-market /quote — because isEquitySymbol("CORN") was TRUE (not in
 *     any commodity map) and the research fill lane passed the commodity
 *     id to a US-equity endpoint (C34 instrument identity: corn the grain
 *     is not CORN the fund; the future is 441.25c/bu).
 *   - GOLDMCX/SILVERMCX/CRUDEOILMCX rendered "— UNAVAILABLE": no feed
 *     carries MCX futures on any configured key; they now derive honestly
 *     from the international future × USD/INR with the DERIVED status.
 */
import { describe, expect, it } from "vitest";
import {
  YAHOO_COMMODITY_SYMBOLS,
  MCX_DERIVED_SYMBOLS,
  MCX_NO_BENCHMARK_SYMBOLS,
  mcxLandedParity,
  normalizeFutureUnits,
} from "@/lib/livePrice";
import { isEquitySymbol } from "@/lib/quotePath";

describe("commodity quote map — every page id has a transport (#619 P1-9)", () => {
  const PAGE_IDS = [
    "GOLD", "SILVER", "PLATINUM", "PALLADIUM", "WTI", "BRENT",
    "NATGAS", "COPPER", "ALUMINUM", "WHEAT", "CORN", "SOYBEAN", "COTTON",
  ] as const;

  it("every /commodities page id resolves to a Yahoo future (RED was: 6 of 13 missing)", () => {
    for (const id of PAGE_IDS) {
      expect(YAHOO_COMMODITY_SYMBOLS[id], `${id} has no quote transport`).toBeTruthy();
    }
  });

  it("the future symbols are the verified Yahoo contracts (NG=F, ZW=F, ZS=F, CT=F, ALI=F, ZC=F)", () => {
    expect(YAHOO_COMMODITY_SYMBOLS.NATGAS).toBe("NG=F");
    expect(YAHOO_COMMODITY_SYMBOLS.WHEAT).toBe("ZW=F");
    expect(YAHOO_COMMODITY_SYMBOLS.CORN).toBe("ZC=F");
    expect(YAHOO_COMMODITY_SYMBOLS.SOYBEAN).toBe("ZS=F");
    expect(YAHOO_COMMODITY_SYMBOLS.COTTON).toBe("CT=F");
    expect(YAHOO_COMMODITY_SYMBOLS.ALUMINUM).toBe("ALI=F");
  });

  it("commodity ids are NOT equities — the research fill must never see them (the CORN-ETF defect)", () => {
    for (const id of [...PAGE_IDS, "NATURALGAS", "SOYBEANS", "ALUMINIUM"]) {
      expect(isEquitySymbol(id), `${id} must not classify as an equity`).toBe(false);
    }
  });

  it("the MCX ids are excluded from equity classification and carry a derivation", () => {
    for (const id of ["GOLDMCX", "SILVERMCX", "CRUDEOILMCX"]) {
      expect(isEquitySymbol(id), `${id} must not classify as an equity`).toBe(false);
      expect(MCX_DERIVED_SYMBOLS[id], `${id} has no derivation spec`).toBeTruthy();
    }
  });

  it("commodities unified v4: the six new MCX ids are never equities; benchmark rows carry a leg, no-benchmark rows carry none", () => {
    for (const id of ["NATGASMCX", "COPPERMCX", "ALUMCX", "ZINCMCX", "LEADMCX", "MENTHAOIL"]) {
      expect(isEquitySymbol(id), `${id} must not classify as an equity`).toBe(false);
    }
    expect(MCX_DERIVED_SYMBOLS.NATGASMCX.future).toBe("NG=F");
    expect(MCX_DERIVED_SYMBOLS.COPPERMCX.future).toBe("HG=F");
    expect(MCX_DERIVED_SYMBOLS.ALUMCX.future).toBe("ALI=F");
    expect(MCX_DERIVED_SYMBOLS.ZINCMCX.future).toBe("ZNC=F");
    expect(MCX_NO_BENCHMARK_SYMBOLS.LEADMCX).toBe(true);
    expect(MCX_NO_BENCHMARK_SYMBOLS.MENTHAOIL).toBe(true);
    expect(MCX_DERIVED_SYMBOLS.LEADMCX).toBeUndefined();
    expect(MCX_DERIVED_SYMBOLS.MENTHAOIL).toBeUndefined();
  });

  it("ZINC rides the COMEX contract (ZNC=F — verified via the provider's own metadata)", () => {
    expect(YAHOO_COMMODITY_SYMBOLS.ZINC).toBe("ZNC=F");
  });

  it("the coffee/sugar/cocoa ids carry transports too (verified live 2026-12-29)", () => {
    expect(YAHOO_COMMODITY_SYMBOLS.COFFEE).toBe("KC=F"); // ICE coffee, ¢/lb
    expect(YAHOO_COMMODITY_SYMBOLS.SUGAR).toBe("SB=F");  // ICE sugar #11, ¢/lb
    expect(YAHOO_COMMODITY_SYMBOLS.COCOA).toBe("CC=F");  // ICE cocoa, USD/t
  });
});

describe("normalizeFutureUnits — the USX cents set (verified per contract against the chart meta's currency field)", () => {
  it("converts EVERY USX-quoted contract: grains, cotton, coffee, sugar", () => {
    for (const t of ['ZC=F', 'ZW=F', 'ZS=F', 'CT=F', 'KC=F', 'SB=F']) {
      const out = normalizeFutureUnits(t, { price: 441.25, change: -1.1, changeAbs: -4.9 });
      expect(out.price, t).toBeCloseTo(4.4125, 6);
      expect(out.changeAbs, t).toBeCloseTo(-0.049, 6);
      // the percent change is unit-free and rides unchanged
      expect(out.change, t).toBe(-1.1);
    }
  });

  it("does NOT convert USD-quoted contracts (cocoa $/t, metals, energy)", () => {
    for (const t of ['CC=F', 'HG=F', 'GC=F', 'CL=F', 'NG=F', 'ZNC=F', 'ALI=F', 'BZ=F']) {
      const obs = { price: 1000, change: 0.5, changeAbs: 5 };
      expect(normalizeFutureUnits(t, obs), t).toEqual(obs);
    }
  });
});

describe("MCX derivation spec — honest INR conversions from the international futures", () => {
  it("gold is ₹/10g: troy-ounce future × USDINR / 31.1034768 × 10", () => {
    const g = MCX_DERIVED_SYMBOLS.GOLDMCX;
    expect(g.future).toBe("GC=F");
    expect(g.grams).toBeCloseTo(10, 6);
    expect(g.troyOunceGrams).toBeCloseTo(31.1034768, 6);
  });

  it("silver is ₹/kg: the ounce future scaled to 1000 g", () => {
    const s = MCX_DERIVED_SYMBOLS.SILVERMCX;
    expect(s.future).toBe("SI=F");
    expect(s.grams).toBeCloseTo(1000, 6);
  });

  it("crude is ₹/bbl: a flat 1-bbl conversion (no gram scaling)", () => {
    const c = MCX_DERIVED_SYMBOLS.CRUDEOILMCX;
    expect(c.future).toBe("CL=F");
    expect(c.grams).toBeUndefined();
  });

  it("spot gold math: $2,631.70/oz × 83.49 ₹/$ ÷ 31.1034768 × 10 ≈ ₹70,612/10g", () => {
    const px = 2631.7 * 83.49 / 31.1034768 * 10;
    expect(px).toBeGreaterThan(70000);
    expect(px).toBeLessThan(71000);
  });
});

describe("normalizeFutureUnits — the US-cents contracts (parallel-lane catch #634)", () => {
  it("corn 441.25 cents/bu serves as $4.4125/bu; the absolute change scales, the percent DOES NOT (C36)", () => {
    const out = normalizeFutureUnits("ZC=F", { price: 441.25, change: 8.5, changeAbs: 8.5 });
    expect(out.price).toBeCloseTo(4.4125, 6);
    // the percent channel is unit-free — a +8.5% move stays +8.5%
    expect(out.change).toBe(8.5);
    expect(out.changeAbs).toBeCloseTo(0.085, 6);
  });

  it("cotton 84.28 cents/lb serves as $0.8428/lb", () => {
    expect(normalizeFutureUnits("CT=F", { price: 84.28, change: null }).price).toBeCloseTo(0.8428, 6);
    expect(normalizeFutureUnits("CT=F", { price: 84.28, change: null }).change).toBeNull();
  });

  it("dollar contracts (GC=F, NG=F, ZNC=F, ALI=F) pass through unchanged", () => {
    for (const sym of ["GC=F", "NG=F", "ZNC=F", "ALI=F"]) {
      expect(normalizeFutureUnits(sym, { price: 100, change: 1 }).price).toBe(100);
    }
  });
});
