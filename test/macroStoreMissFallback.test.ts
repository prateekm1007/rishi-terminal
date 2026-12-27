/**
 * test/macroStoreMissFallback.test.ts — a card must not read "—" while a
 * licensed live source can answer.
 *
 * Live QA 2026-12-27: `/api/macro/live` returned null for reserves, current
 * account, India 10Y, fed funds and US CPI because the ingest had not run
 * since before #571 (last pipeline 2026-12-26T02:19Z) — while
 * `/api/macro/worldbank` answered the SAME server, at the same moment, with
 * reserves 700.07 USD Bn and current account −0.52 % GDP from the licensed
 * World Bank lane. Two dead cards, one working source.
 *
 * THE RULE: when the store has no observation for a World Bank series, the
 * overlay falls back to the live World Bank read (same lane, same
 * attribution, annual period), and keeps null when that also fails. It never
 * invents a number and never resurrects the retired static editorial values.
 */
import { describe, expect, it } from "vitest";
import { EMPTY_LIVE_MACRO, mergeWorldBankFallback } from "@/lib/macro/liveMacro";

const wbRows = [
  { symbol: "IN.FI.RES.TOTL.CD", period: "2025", value: 700073798240.7011 },
  { symbol: "IN.BN.CAB.XOKA.GD.ZS", period: "2025", value: -0.517469460281285 },
  { symbol: "IN.NY.GDP.MKTP.KD.ZG", period: "2025", value: 7.81882437165595 },
];

describe("store miss → live World Bank fallback", () => {
  it("fills reserves (scaled to USD Bn) and current account with the annual period", () => {
    const merged = mergeWorldBankFallback(EMPTY_LIVE_MACRO, wbRows);
    expect(merged.reservesUsdBn).not.toBeNull();
    expect(merged.reservesUsdBn!.value).toBeCloseTo(700.07, 2);
    expect(merged.reservesUsdBn!.asOf).toBe("2025");
    expect(merged.currentAccountPctGdp!.value).toBeCloseTo(-0.517, 3);
    expect(merged.currentAccountPctGdp!.asOf).toBe("2025");
  });

  it("never overwrites a stored observation", () => {
    const withStore = {
      ...EMPTY_LIVE_MACRO,
      reservesUsdBn: { value: 701.2, asOf: "2026-01-31" },
    };
    const merged = mergeWorldBankFallback(withStore, wbRows);
    expect(merged.reservesUsdBn).toEqual({ value: 701.2, asOf: "2026-01-31" });
    // The series the store did not have is still filled.
    expect(merged.currentAccountPctGdp!.value).toBeCloseTo(-0.517, 3);
  });

  it("leaves the fields null when the upstream has nothing usable", () => {
    const merged = mergeWorldBankFallback(EMPTY_LIVE_MACRO, []);
    expect(merged.reservesUsdBn).toBeNull();
    expect(merged.currentAccountPctGdp).toBeNull();
    // Untouched series stay exactly as they were (no resurrection of statics).
    expect(merged.india10yPct).toBeNull();
    expect(merged.fedFundsPct).toBeNull();
    expect(merged.usCpiIndex).toBeNull();
  });

  it("ignores non-numeric and non-positive garbage instead of coercing 0", () => {
    const merged = mergeWorldBankFallback(EMPTY_LIVE_MACRO, [
      { symbol: "IN.FI.RES.TOTL.CD", period: "2025", value: "n/a" },
      { symbol: "IN.BN.CAB.XOKA.GD.ZS", period: "2025", value: null },
    ]);
    expect(merged.reservesUsdBn).toBeNull();
    expect(merged.currentAccountPctGdp).toBeNull();
  });
});
