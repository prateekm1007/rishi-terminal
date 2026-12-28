/**
 * test/macroCommentaryGate.test.ts — the two live complaints, pinned:
 *
 *   "10-year yield, current account and FX reserves show '—', yet the text
 *    below says how each is moving."
 *   "The 'Late-Cycle' regime text, rate-cut commentary and an evidence card
 *    all assume the old picture."
 *
 * So: a card with no observation says nothing about a number; a card whose
 * observation is outside its release cycle shows the figure, labels it stale
 * and hides the commentary; a current observation may carry commentary.
 */
import { describe, expect, it } from "vitest";
import { EMPTY_LIVE_MACRO, overlayMacroIndicators, type LiveMacro } from "@/lib/macro/liveMacro";
import { MACRO_INDICATORS, MACRO_REGIME, getDailyBrief } from "@/data/economyPlus/macroData";
import type { MacroIndicator } from "@/data/economyPlus/macroData";

const cards: MacroIndicator[] = MACRO_INDICATORS.map((c) => ({
  ...c,
  description: c.description, // neutral text from the data module
}));

function live(partial: Partial<LiveMacro>): LiveMacro {
  return { ...EMPTY_LIVE_MACRO, ...partial };
}

const byLabel = (rows: MacroIndicator[], label: string) => {
  const row = rows.find((r) => r.label === label);
  if (!row) throw new Error(`missing card ${label}`);
  return row;
};

describe("no observation → no number and no commentary", () => {
  it("the three live cards stay empty AND silent when the store has nothing", () => {
    const out = overlayMacroIndicators(cards, EMPTY_LIVE_MACRO);
    for (const label of ["Forex Reserves", "Current Account", "10Y G-Sec Yield"]) {
      const row = byLabel(out, label);
      expect(row.value).toBe("—");
      expect(row.asOf).toBe("not sourced");
      expect(row.description).toBe(""); // was: text describing a movement
      expect(row.trendValue).toBe("");
    }
  });
});

describe("an observation outside its release cycle is stale and silent", () => {
  it("a 2024 annual reserves figure is labelled stale with no commentary", () => {
    const out = overlayMacroIndicators(
      cards,
      live({ reservesUsdBn: { value: 700.07, asOf: "2024" } }),
    );
    const row = byLabel(out, "Forex Reserves");
    expect(row.value).toBe("700.1");
    expect(row.asOf).toContain("stale");
    expect(row.description).toBe("");
  });

  it("a monthly 10Y print older than its cycle is stale and silent", () => {
    const out = overlayMacroIndicators(
      cards,
      live({ india10yPct: { value: 7.28, asOf: "2025-11-01" } }),
    );
    const row = byLabel(out, "10Y G-Sec Yield");
    expect(row.value).toBe("7.28");
    expect(row.asOf).toContain("stale");
    expect(row.description).toBe("");
  });
});

describe("a current observation may be shown with its commentary", () => {
  it("a recent annual reserves figure renders plainly without a stale marker", () => {
    const out = overlayMacroIndicators(
      cards,
      live({ reservesUsdBn: { value: 700.07, asOf: "2026" } }),
    );
    const row = byLabel(out, "Forex Reserves");
    expect(row.asOf).not.toContain("stale");
    expect(row.value).toBe("700.1");
  });
});

describe("the macro page no longer asserts the retired picture", () => {
  const source = JSON.stringify({ MACRO_INDICATORS, MACRO_REGIME, brief: getDailyBrief() });

  it("carries none of the wrong figures that shipped", () => {
    for (const stale of ["6.25", "4.85", "2.68", "7.08", "658", "-0.9", "85.2", "10.8"]) {
      expect(source).not.toContain(stale);
    }
  });

  it("makes no late-cycle or rate-cut claim", () => {
    for (const claim of ["Late-Cycle", "extended pause", "Cut by 25bps", "trending down"]) {
      expect(source).not.toContain(claim);
    }
  });

  it("every card is either unsourced or explicitly live-overlaid", () => {
    for (const card of MACRO_INDICATORS) {
      expect(card.value).toBe("—");
      expect(card.asOf).toBe("not sourced");
      expect(card.trendValue).toBe("");
    }
  });

  it("the regime says it is not established instead of inventing one", () => {
    expect(MACRO_REGIME.label).toContain("not established");
    expect(MACRO_REGIME.description).not.toContain("6.00 %");
    expect(MACRO_REGIME.description).not.toContain("6.17 %");
  });
});
