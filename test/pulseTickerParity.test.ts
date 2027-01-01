/**
 * Track A ticker parity (token: pulse-ticker-parity-usdinr).
 *
 * The shell top ticker must carry exactly the Pulse snapshot's 16-symbol
 * strip (TICKER_PARITY_SYMBOLS in lib/pulse/globalView.ts) in the same
 * order — USD/INR after HSI, crypto last — so the strip, the Overview
 * tape and the Global desk read one roster. The FX shock simulator spans
 * exactly the five spec sectors in fixed order.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { TICKER_SYMS } from "../lib/dashboardSymbols";
import { TICKER_PARITY_SYMBOLS } from "../lib/pulse/globalView";

const PAGE = readFileSync("app/pulse/page.tsx", "utf8");

describe("Track A — shell ticker / pulse snapshot parity", () => {
  it("TICKER_SYMS equals the pulse parity roster, symbol for symbol", () => {
    expect([...TICKER_SYMS]).toEqual([...TICKER_PARITY_SYMBOLS]);
    expect(TICKER_SYMS).toHaveLength(16);
    expect(TICKER_SYMS[TICKER_SYMS.indexOf("HSI") + 1]).toBe("USD/INR");
  });
});

describe("Track A — FX simulator roster", () => {
  it("the page passes the fixed five-sector matrix to both Macro renders", () => {
    expect(PAGE).toContain("const FX_SIM_SECTORS = ['IT', 'Pharma', 'Auto', 'FMCG', 'Banking']");
    expect(PAGE.match(/fxMatrix=\{fxMatrix5\}/g)?.length).toBe(2);
    expect(PAGE).not.toContain("fxMatrix={CURRENCY_SENSITIVITY}");
  });
});
