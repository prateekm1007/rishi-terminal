/**
 * PR-2 — live Economy Plus / Pulse macro wiring.
 *
 * Hardcoded stale cards (Forex Reserves $658B, Current Account -0.9%,
 * India 10Y 7.08%) are replaced by licence-safe stored observations
 * (World Bank CC-BY-4.0 + FRED CSV): missing data renders "—", never
 * the stale number. The US-yield STATIC fallback (4.42/4.28/4.42/4.68)
 * is removed: FRED live → stored observation → unavailable.
 */
import { describe, expect, it } from "vitest";
import {
  liveMacroFromRows,
  overlayMacroIndicators,
  type LiveMacroRow,
} from "@/lib/macro/liveMacro";
import { fetchStoredFredYield } from "@/lib/macro/liveMacroServer";
import type { MacroIndicator } from "@/data/economyPlus/macroData";

const row = (symbol: string, value: unknown, period = "2025"): LiveMacroRow => ({
  feed_id: "world-bank-macro",
  symbol,
  period,
  value: value as LiveMacroRow["value"],
  unit: "%",
  observed_at: `${period}-01-01`,
  fetched_at: "2026-12-25T00:00:00Z",
});

describe("PR-2: liveMacroFromRows", () => {
  it("maps WB reserves (USD→Bn) + CAD and FRED series; latest period wins", () => {
    const live = liveMacroFromRows([
      row("IN.FI.RES.TOTL.CD", 658e9, "2024"),
      row("IN.FI.RES.TOTL.CD", 700.07e9, "2025"),
      row("IN.BN.CAB.XOKA.GD.ZS", -0.52),
      { ...row("INDIRLTLT01STM", 7.28, "2026-11-01"), feed_id: "fred-csv-yields" },
      { ...row("FEDFUNDS", 3.88, "2026-11-01"), feed_id: "fred-csv-yields" },
      { ...row("CPIAUCSL", 337.196, "2026-11-01"), feed_id: "fred-csv-yields" },
      { ...row("DGS10", 4.42, "2026-12-24"), feed_id: "fred-csv-yields" },
    ]);
    expect(live.reservesUsdBn?.value).toBeCloseTo(700.07, 2);
    expect(live.reservesUsdBn?.asOf).toBe("2025");
    expect(live.currentAccountPctGdp?.value).toBe(-0.52);
    expect(live.india10yPct?.value).toBe(7.28);
    expect(live.fedFundsPct?.value).toBe(3.88);
    expect(live.usCpiIndex?.value).toBe(337.196);
    expect(live.usYields.US10Y?.value).toBe(4.42);
    expect(live.usYields.US2Y).toBeNull();
  });

  it("missing/invalid values are null — never 0, never yesterday's static number", () => {
    const live = liveMacroFromRows([
      row("IN.FI.RES.TOTL.CD", null),
      row("IN.BN.CAB.XOKA.GD.ZS", "not-a-number"),
    ]);
    expect(live.reservesUsdBn).toBeNull();
    expect(live.currentAccountPctGdp).toBeNull();
    expect(live.india10yPct).toBeNull();
    expect(live.usYields.US30Y).toBeNull();
  });
});

describe("PR-2: overlayMacroIndicators", () => {
  const base: MacroIndicator[] = [
    { label: "CPI Inflation", value: "4.85", unit: "%", trend: "down", trendValue: "", signal: "neutral", description: "", asOf: "May 2026" },
    { label: "Forex Reserves", value: "658", unit: "USD Bn", trend: "down", trendValue: "", signal: "neutral", description: "", asOf: "Jun 2026" },
    { label: "Current Account", value: "-0.9", unit: "% of GDP", trend: "up", trendValue: "", signal: "bullish", description: "", asOf: "Q2 FY25" },
    { label: "10Y G-Sec Yield", value: "7.08", unit: "%", trend: "up", trendValue: "", signal: "neutral", description: "", asOf: "Jun 2026" },
  ];

  it("live values replace the three hardcoded cards; others untouched", () => {
    const out = overlayMacroIndicators(base, {
      reservesUsdBn: { value: 700.07, asOf: "2025" },
      currentAccountPctGdp: { value: -0.52, asOf: "2025" },
      india10yPct: { value: 7.28, asOf: "2026-11-01" },
      fedFundsPct: null,
      usCpiIndex: null,
      usYields: { US2Y: null, US5Y: null, US10Y: null, US30Y: null },
    });
    expect(out[1].value).toBe("700.1");
    expect(out[1].asOf).toBe("2025");
    expect(out[2].value).toBe("-0.52");
    expect(out[3].value).toBe("7.28");
    expect(out[3].asOf).toContain("2026");
    expect(out[0]).toEqual(base[0]);
  });

  it("unavailable live data renders em dash — stale static numbers never shown", () => {
    const out = overlayMacroIndicators(base, {
      reservesUsdBn: null,
      currentAccountPctGdp: null,
      india10yPct: null,
      fedFundsPct: null,
      usCpiIndex: null,
      usYields: { US2Y: null, US5Y: null, US10Y: null, US30Y: null },
    });
    expect(out[1].value).toBe("—");
    expect(out[2].value).toBe("—");
    expect(out[3].value).toBe("—");
  });
});

describe("PR-2: stored FRED yield fallback (Supabase observations)", () => {
  const fakeDb = (rows: LiveMacroRow[] | Error) => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            order: () => ({
              limit: async () => (rows instanceof Error ? { data: null, error: rows } : { data: rows, error: null }),
            }),
          }),
        }),
      }),
    }),
  });

  it("serves the latest stored DGS10 with its observation date", async () => {
    const y = await fetchStoredFredYield(
      "DGS10",
      fakeDb([{ ...row("DGS10", 4.35, "2026-12-24"), feed_id: "fred-csv-yields", observed_at: "2026-12-24" }]) as never,
    );
    expect(y?.value).toBe(4.35);
    expect(y?.observedAt).toBe("2026-12-24");
  });

  it("DB failure or empty store → null (caller renders Unavailable, never static 4.42)", async () => {
    expect(await fetchStoredFredYield("DGS10", fakeDb(new Error("down")) as never)).toBeNull();
    expect(await fetchStoredFredYield("DGS10", fakeDb([]) as never)).toBeNull();
  });
});
