/**
 * test/macroFreshness.test.ts — the freshness rule the founder asked for:
 * "any macro figure older than its release cycle shows as stale, and its
 * commentary is hidden."
 *
 * The live Economy Plus page asserted repo 6.25 %, CPI 4.85 %, WPI 2.68 % and
 * GDP 6.7 % with `asOf` dates months outside their own cadence, and narrated
 * rate cuts on top of them. This pins the arithmetic and the gate.
 */
import { describe, expect, it } from "vitest";
import {
  RELEASE_CYCLES,
  ageDays,
  assessFreshness,
  commentaryVisible,
  freshnessLabel,
  parseAsOf,
} from "@/lib/macro/freshness";

const NOW = new Date("2026-12-27T12:00:00Z");

describe("parseAsOf — the shapes the product actually uses", () => {
  it("month + year resolves to the last day of that month", () => {
    expect(parseAsOf("May 2026")!.toISOString().slice(0, 10)).toBe("2026-05-31");
    expect(parseAsOf("Jun 2026")!.toISOString().slice(0, 10)).toBe("2026-06-30");
  });

  it("year only resolves to year end", () => {
    expect(parseAsOf("2025")!.toISOString().slice(0, 10)).toBe("2025-12-31");
  });

  it("ISO date and ISO month both resolve", () => {
    expect(parseAsOf("2026-11-01")!.toISOString().slice(0, 10)).toBe("2026-11-01");
    expect(parseAsOf("2026-11")!.toISOString().slice(0, 10)).toBe("2026-11-30");
  });

  it("an undatable label is unsourced — never assumed fresh", () => {
    expect(parseAsOf("Q2 FY25")).toBeNull();
    expect(parseAsOf("not sourced")).toBeNull();
    expect(parseAsOf("")).toBeNull();
  });
});

describe("assessFreshness — cadence, not fetch time", () => {
  it("Nov 2026 CPI is fresh inside the monthly cycle", () => {
    expect(assessFreshness("2026-11-01", "monthlyInflation", NOW)).toBe("fresh");
  });

  it("May 2026 CPI is stale by December", () => {
    expect(assessFreshness("May 2026", "monthlyInflation", NOW)).toBe("stale");
  });

  it("the card that shipped (Jun 2026 repo rate, 6.25 %) is stale by December", () => {
    expect(assessFreshness("Jun 2026", "policyRate", NOW)).toBe("stale");
  });

  it("an annual World Bank series is fresh at 362 days, a monthly one is not", () => {
    expect(ageDays("2025-12-31", NOW)).toBe(361);
    expect(assessFreshness("2025", "annual", NOW)).toBe("fresh");
    expect(assessFreshness("2025", "monthlySeries", NOW)).toBe("stale");
  });

  it("a daily market series goes stale after a long weekend", () => {
    expect(assessFreshness("2026-12-22", "dailyMarket", NOW)).toBe("stale");
    expect(assessFreshness("2026-12-26", "dailyMarket", NOW)).toBe("fresh");
  });

  it("a future date is not evidence of freshness", () => {
    expect(assessFreshness("2027-06-30", "monthlyInflation", NOW)).toBe("unsourced");
  });

  it("an unparseable asOf is unsourced", () => {
    expect(assessFreshness("Q2 FY25", "quarterlyGrowth", NOW)).toBe("unsourced");
  });
});

describe("commentary is visible only while the figure is current", () => {
  it("fresh → visible, stale → hidden, unsourced → hidden", () => {
    expect(commentaryVisible("fresh")).toBe(true);
    expect(commentaryVisible("stale")).toBe(false);
    expect(commentaryVisible("unsourced")).toBe(false);
  });

  it("labels are EN and say what is wrong", () => {
    expect(freshnessLabel("fresh")).toBe("current");
    expect(freshnessLabel("stale")).toContain("release cycle");
    expect(freshnessLabel("unsourced")).toBe("not sourced");
  });

  it("the cycle table matches publisher cadence", () => {
    expect(RELEASE_CYCLES.policyRate).toBeLessThanOrEqual(45);
    expect(RELEASE_CYCLES.monthlyInflation).toBeLessThanOrEqual(60);
    expect(RELEASE_CYCLES.annual).toBeGreaterThan(365);
  });
});
