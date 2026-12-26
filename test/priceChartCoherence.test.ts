/**
 * PR-W5 slice: stock price-chart coherence.
 *
 * Auditor live finding (2026-12-26): /stock/360ONE and /stock/TCS flashed
 * their SEED prices (985 / 3600 — data/stocks seed values) while the
 * series loaded, then swapped to a different series-end price with an
 * opposite-sign % and no as-of date to explain the divergence from the
 * page header. The 1D axis rendered UTC hours (04:00–10:00) instead of
 * the IST session (09:30–15:30).
 *
 * Contract under test:
 *  - no seed/`stock.price` fallback anywhere in the chart shell;
 *  - series summary is null (rendered —) until a real series exists;
 *  - chart timestamps are shifted so the axis reads IST wall time;
 *  - as-of (series end, IST) is displayed; internal code `AO` is gone.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  seriesSummary,
  formatIstDateTime,
  toChartTimestamp,
  fromChartTimestamp,
} from "@/lib/priceChartContract";

const REPO = join(__dirname, "..");
const shell = () => readFileSync(join(REPO, "components/stock/PriceChart.tsx"), "utf8");
const adapter = () => readFileSync(join(REPO, "components/stock/LwcSeriesChart.tsx"), "utf8");

describe("PR-W5 — chart series summary never invents a price", () => {
  it("empty / single-point series: no price, no change (renders —, not seed)", () => {
    expect(seriesSummary([])).toEqual({ last: null, lastT: null, changePct: null, positive: false });
    expect(seriesSummary([{ t: 1000, v: 985 }]).last).toBeNull();
  });

  it("two-point series: last value and within-series change", () => {
    const s = seriesSummary([
      { t: 1000, v: 1000 },
      { t: 2000, v: 1100 },
    ]);
    expect(s.last).toBe(1100);
    expect(s.lastT).toBe(2000);
    expect(s.changePct).toBeCloseTo(10);
    expect(s.positive).toBe(true);
  });

  it("non-finite points are excluded, never rendered as prices", () => {
    const s = seriesSummary([
      { t: 1000, v: 100 },
      { t: 2000, v: Number.NaN },
      { t: 3000, v: 90 },
    ]);
    expect(s.last).toBe(90);
    expect(s.changePct).toBeCloseTo(-10);
    expect(s.positive).toBe(false);
  });
});

describe("PR-W5 — IST axis + as-of formatting", () => {
  // 2026-11-23 15:30 IST == 10:00 UTC.
  const istClose = Date.UTC(2026, 10, 23, 10, 0, 0);

  it("formats the observation in IST wall time, not UTC", () => {
    const label = formatIstDateTime(istClose);
    expect(label).toContain("15:30");
    expect(label).toContain("23 Nov");
    expect(label).toContain("IST");
  });

  it("chart timestamp shift round-trips through UTC+05:30", () => {
    const shifted = toChartTimestamp(istClose);
    expect(shifted).toBe(Math.floor(istClose / 1000) + 19800);
    expect(fromChartTimestamp(shifted)).toBe(istClose);
  });
});

describe("PR-W5 — source pins (no seed flash, no internal codes)", () => {
  it("positive control: this is the real fetched-series chart shell", () => {
    expect(shell()).toContain("usePriceHistory");
    expect(shell()).toContain("chart.priceChart");
  });

  it("shell never falls back to stock.price (the 985/3600 flash)", () => {
    const src = shell();
    expect(src).not.toContain("?? stock.price");
    expect(src).not.toContain("loading ? stock.price");
    expect(src).not.toContain("stock.price.toLocaleString");
  });

  it("shell drops the internal AO code and shows series as-of", () => {
    const src = shell();
    expect(src).not.toContain("AO ·");
    expect(src).toContain("As of");
    expect(src).toContain("seriesSummary");
  });

  it("adapter shifts timestamps to IST and back", () => {
    const src = adapter();
    expect(src).toContain("toChartTimestamp");
    expect(src).toContain("fromChartTimestamp");
  });
});
