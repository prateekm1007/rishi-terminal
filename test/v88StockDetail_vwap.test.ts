/**
 * V88 stock-detail workspace math — VWAP series + 20-day average volume
 * (C19: named formulas checked against INDEPENDENT hand-computed values;
 * fail-first for feat/be61079d-v88-full-universe-equity-detail).
 *
 * VWAP = Σ(typical price × volume) / Σ(volume), typical = (H+L+C)/3.
 *   Anchored mode never resets; session mode resets each IST session day.
 *   A zero-volume bar contributes nothing; a non-finite bar reads null and
 *   is not accumulated (the next valid bar resumes the same accumulation).
 * Average volume (20D) = mean of the LAST 20 daily volumes; fewer than
 * 20 observations, or any non-finite/negative value inside the window,
 * reads null — never the latest bar's volume dressed up as an average.
 */
import { describe, expect, it } from "vitest";
import { averageVolume20, vwapSeries, type VwapBarInput } from "@/lib/stockDetail/vwap";

const DAY1 = Date.UTC(2026, 11, 29, 18, 30); // 30 Dec 2026 00:00 IST
const DAY2 = DAY1 + 86_400_000; // 31 Dec 2026 00:00 IST
const bar = (ts: number, h: number, l: number, c: number, v: number): VwapBarInput => ({
  timestamp: ts, high: h, low: l, close: c, volume: v,
});

describe("vwapSeries anchored (independent reference values)", () => {
  // Typical prices: 9, 11, 12, 10, 13, -, 14
  const bars = [
    bar(DAY1 + 1, 10, 8, 9, 100),     // TP 9   -> 900/100        = 9
    bar(DAY1 + 2, 12, 10, 11, 100),   // TP 11  -> 2000/200       = 10
    bar(DAY1 + 3, 13, 11, 12, 200),   // TP 12  -> 4400/400       = 11
    bar(DAY1 + 4, 12, 9, 10, 0),      // TP 10, vol 0 -> unchanged = 11
    bar(DAY1 + 5, 14, 12, 13, 100),   // TP 13  -> 5700/500       = 11.4
    bar(DAY1 + 6, 15, 13, Number.NaN, 100), // non-finite close -> null, not accumulated
    bar(DAY1 + 7, 15, 13, 14, 100),   // TP 14  -> 7100/600       = 11.8333...
  ];
  it("matches the hand-computed cumulative values", () => {
    const out = vwapSeries(bars, "anchored");
    expect(out).toHaveLength(7);
    expect(out[0]).toBeCloseTo(9, 10);
    expect(out[1]).toBeCloseTo(10, 10);
    expect(out[2]).toBeCloseTo(11, 10);
    expect(out[3]).toBeCloseTo(11, 10);
    expect(out[4]).toBeCloseTo(11.4, 10);
    expect(out[5]).toBeNull();
    expect(out[6]).toBeCloseTo(7100 / 600, 10);
  });

  it("leading zero-volume bars read null until cumulative volume exists", () => {
    const out = vwapSeries([bar(DAY1, 10, 8, 9, 0), bar(DAY1 + 1, 10, 8, 9, 50)], "anchored");
    expect(out[0]).toBeNull();
    expect(out[1]).toBeCloseTo(9, 10);
  });

  it("negative volume is non-finite input: null at that bar, excluded from accumulation", () => {
    const out = vwapSeries(
      [bar(DAY1, 10, 8, 9, 100), bar(DAY1 + 1, 20, 18, 19, -50), bar(DAY1 + 2, 12, 10, 11, 100)],
      "anchored",
    );
    expect(out[0]).toBeCloseTo(9, 10);
    expect(out[1]).toBeNull();
    expect(out[2]).toBeCloseTo(10, 10); // (900 + 1100) / 200 — the bad bar never entered
  });

  it("empty input reads empty", () => {
    expect(vwapSeries([], "anchored")).toEqual([]);
    expect(vwapSeries([], "session")).toEqual([]);
  });
});

describe("vwapSeries session mode (IST day reset)", () => {
  it("resets the accumulation at the IST day boundary", () => {
    const bars = [
      bar(DAY1 + 3_600_000, 10, 8, 9, 100),   // day1: TP9 -> 9
      bar(DAY1 + 7_200_000, 12, 10, 11, 100), // day1: -> 10
      bar(DAY2 + 3_600_000, 20, 18, 19, 100), // day2: TP19 -> 19 (reset)
      bar(DAY2 + 7_200_000, 22, 20, 21, 300), // day2: (1900+6300)/400 = 20.5
    ];
    const out = vwapSeries(bars, "session");
    expect(out[0]).toBeCloseTo(9, 10);
    expect(out[1]).toBeCloseTo(10, 10);
    expect(out[2]).toBeCloseTo(19, 10);
    expect(out[3]).toBeCloseTo(20.5, 10);
  });

  it("anchored mode does NOT reset at the day boundary (contrast)", () => {
    const bars = [
      bar(DAY1 + 3_600_000, 10, 8, 9, 100),
      bar(DAY2 + 3_600_000, 20, 18, 19, 100), // (900+1900)/200 = 14
    ];
    expect(vwapSeries(bars, "anchored")[1]).toBeCloseTo(14, 10);
  });
});

describe("averageVolume20 (20 daily observations or null)", () => {
  const twenty = Array.from({ length: 20 }, (_, i) => 1000 + i * 100); // mean = 1000 + 100*9.5 = 1950
  it("means exactly the last 20 values", () => {
    expect(averageVolume20(twenty)).toBeCloseTo(1950, 10);
    const twentyOne = [123_456, ...twenty]; // the extra leading bar is outside the window
    // last 20 are 1000..2900 -> same 1950
    expect(averageVolume20(twentyOne)).toBeCloseTo(1950, 10);
  });
  it("19 observations are not an average", () => {
    expect(averageVolume20(twenty.slice(0, 19))).toBeNull();
    expect(averageVolume20([])).toBeNull();
  });
  it("a non-finite or negative value inside the window reads null", () => {
    const withNaN = [...twenty]; withNaN[7] = Number.NaN;
    const withNeg = [...twenty]; withNeg[19] = -1;
    const withInf = [...twenty]; withInf[0] = Number.POSITIVE_INFINITY;
    expect(averageVolume20(withNaN)).toBeNull();
    expect(averageVolume20(withNeg)).toBeNull();
    expect(averageVolume20(withInf)).toBeNull();
  });
  it("a bad value OUTSIDE the last 20 does not poison the window", () => {
    const vols = [Number.NaN, ...twenty];
    expect(averageVolume20(vols)).toBeCloseTo(1950, 10);
  });
});
