/**
 * PR-J tests — commodity unit & currency honesty (live QA 2026-12-25).
 *
 * Pins the three observed P0 defects as fail-first invariants over EVERY
 * row in data/markets.ts:
 *   1. A live COMEX copper quote never renders as "$/ton" (~2,204x wrong).
 *   2. MCX contracts render with ₹, never a hardcoded $.
 *   3. A static 52W range never bounds (or clamps) a live price outside it.
 */
import { describe, expect, it } from "vitest";
import { COMMODITIES } from "@/data/markets";
import { commodityPresentation, range52wVisible } from "@/lib/commodities/presentation";

const bySymbol = Object.fromEntries(COMMODITIES.map((c) => [c.symbol, c]));

describe("PR-J: commodity presentation units", () => {
  it("copper's live unit is $/lb (COMEX HG=F), never the seed's $/ton", () => {
    const p = commodityPresentation(bySymbol.COPPER);
    expect(p.liveUnit).toBe("$/lb");
    expect(p.seedUnit).not.toBe(p.liveUnit); // the mismatch is real and explicit
  });

  it("every non-copper row's live unit falls back to its seed unit", () => {
    for (const c of COMMODITIES) {
      if (c.symbol === "COPPER") continue;
      const p = commodityPresentation(c);
      expect(p.liveUnit).toBe(c.unit);
    }
  });

  it("MCX contracts render with ₹ — every other row with $", () => {
    for (const c of COMMODITIES) {
      const p = commodityPresentation(c);
      const expected = /MCX|MENTHAOIL|CARDAMOM/.test(c.symbol) ? "₹" : "$";
      expect(p.currencySymbol).toBe(expected);
    }
  });
});

describe("PR-J: 52W visibility vs live price", () => {
  it("a live price above the static high HIDES the range bar", () => {
    // QA: gold/silver/platinum live quotes exceed the static 52W highs.
    expect(range52wVisible(2900, 2200, 2600)).toBe(false);
  });

  it("a live price below the static low HIDES the range bar", () => {
    expect(range52wVisible(1800, 2200, 2600)).toBe(false);
  });

  it("a price inside the bounds renders the bar", () => {
    expect(range52wVisible(2400, 2200, 2600)).toBe(true);
  });

  it("null price or null bounds hide the bar (post-S0G null seeds)", () => {
    expect(range52wVisible(null, 2200, 2600)).toBe(false);
    expect(range52wVisible(2400, null, 2600)).toBe(false);
    expect(range52wVisible(2400, 2200, null)).toBe(false);
  });

  it("a degenerate (low >= high) static range hides the bar", () => {
    expect(range52wVisible(2400, 2600, 2200)).toBe(false);
    expect(range52wVisible(2400, 2400, 2400)).toBe(false);
  });
});
