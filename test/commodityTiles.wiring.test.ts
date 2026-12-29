// test/commodityTiles.wiring.test.ts — the /commodities tile wiring
// (issue #619 item 9: "Commodities without values … wire a permitted
// source or remove the tile").
//
// THE DEFECT: the exchange-futures map only carried GOLD/SILVER/WTI/
// BRENT/COPPER — the NATGAS, ALUMINUM, ZINC, WHEAT and CORN tiles the
// page renders had NO wired source and rendered honest UNAVAILABLE while
// the exchange instruments were one mapping away (all verified live
// against the providers' own metadata, 2026-12-29: ZNC=F 'Zinc Futures,
// COMEX' 4050 $/t; ALI=F 'Aluminum Futures, COMEX' 2587.75 $/t; ZW=F
// 'Chicago SRW Wheat Futures, CBOT' 542.75 ¢/bu; ZC=F 'Corn Futures,
// CBOT' 441.25 ¢/bu; NG=F 'Natural Gas, NY Mercantile' 2.763 $/MMBtu).
// The CORN tile additionally shadow-filled with the keyed research lane's
// US ETF ("CORN", ~$16.72) — a different instrument entirely — because
// the futures map missed it; the wiring puts the exchange future first.
import { describe, expect, it } from "vitest";
import {
  YAHOO_COMMODITY_SYMBOLS,
  COMMODITY_CENTS_PER_UNIT,
  applyCommodityUnitConversion,
} from "@/lib/livePrice";
import { COMMODITIES } from "@/data/markets";

const TILE_SYMBOLS = COMMODITIES.map(m => m.symbol);

describe("commodity tile wiring", () => {
  it("wires every international commodity tile to an exchange future", () => {
    // The three *MCX tiles are INR contracts on the Indian exchange —
    // no international future is the same instrument, so wiring them to
    // COMEX/CBOT would serve the WRONG instrument (the C1 line). They
    // stay honest-unavailable; everything international is wired.
    const mcx = new Set(["GOLDMCX", "SILVERMCX", "CRUDEOILMCX"]);
    for (const sym of TILE_SYMBOLS.filter(s => !mcx.has(s))) {
      expect(YAHOO_COMMODITY_SYMBOLS[sym], `${sym} must map to a futures ticker`).toBeTruthy();
    }
    for (const sym of mcx) {
      expect(YAHOO_COMMODITY_SYMBOLS[sym], `${sym} must NOT be wired to a foreign instrument`).toBeUndefined();
    }
  });

  it("maps the seven previously-unavailable tiles to their verified instruments", () => {
    expect(YAHOO_COMMODITY_SYMBOLS.NATGAS).toBe("NG=F");
    expect(YAHOO_COMMODITY_SYMBOLS.ALUMINUM).toBe("ALI=F");
    expect(YAHOO_COMMODITY_SYMBOLS.ZINC).toBe("ZNC=F");
    expect(YAHOO_COMMODITY_SYMBOLS.WHEAT).toBe("ZW=F");
    expect(YAHOO_COMMODITY_SYMBOLS.CORN).toBe("ZC=F");
    expect(YAHOO_COMMODITY_SYMBOLS.SOYBEAN).toBe("ZS=F");
    expect(YAHOO_COMMODITY_SYMBOLS.COTTON).toBe("CT=F");
  });

  it("keeps the verified instrument identities (COMEX/CBOT/NYMEX)", () => {
    // The futures tickers were verified against the providers' own
    // instrument metadata on 2026-12-29 (see the map's comment) — pin them
    // so a silent retarget cannot swap the instrument the tile serves.
    expect(YAHOO_COMMODITY_SYMBOLS.WTI).toBe("CL=F");
    expect(YAHOO_COMMODITY_SYMBOLS.BRENT).toBe("BZ=F");
    expect(YAHOO_COMMODITY_SYMBOLS.COPPER).toBe("HG=F");
    expect(YAHOO_COMMODITY_SYMBOLS.GOLD).toBe("GC=F");
    expect(YAHOO_COMMODITY_SYMBOLS.SILVER).toBe("SI=F");
  });

  it("marks exactly the four cent-quoted contracts for the unit conversion", () => {
    expect(Object.keys(COMMODITY_CENTS_PER_UNIT).sort()).toEqual(["CORN", "COTTON", "SOYBEAN", "WHEAT"]);
  });

  it("converts the grains' price and absolute change from cents to dollars", () => {
    const point = {
      price: 542.75,
      change: -0.88,
      changePercent24h: -0.88,
      changeAbs: -4.75,
      source: "yahoo",
      status: "LIVE",
      observedAt: "2026-12-29T09:30:00Z",
    };
    const out = applyCommodityUnitConversion("WHEAT", point) as typeof point;
    expect(out.price).toBeCloseTo(5.4275, 6);
    expect(out.changeAbs).toBeCloseTo(-0.0475, 6);
    // percent, source, status and the observation time ride unchanged
    expect(out.changePercent24h).toBe(-0.88);
    expect(out.source).toBe("yahoo");
    expect(out.status).toBe("LIVE");
    expect(out.observedAt).toBe("2026-12-29T09:30:00Z");
  });

  it("leaves non-grain commodities and absent fields untouched", () => {
    const point = { price: 2.763, changeAbs: null, source: "yahoo", status: "LIVE", observedAt: null };
    expect(applyCommodityUnitConversion("NATGAS", point)).toEqual(point);
    const grain = { price: 441.25, changeAbs: null as number | null, source: "yahoo", status: "LIVE", observedAt: null };
    const out = applyCommodityUnitConversion("CORN", grain) as typeof grain;
    expect(out.price).toBeCloseTo(4.4125, 6);
    // a null absolute change stays null — never reinterpreted as a number
    expect(out.changeAbs).toBeNull();
  });
});
