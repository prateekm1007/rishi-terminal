/**
 * Audit (2026-12-25 follow-up) — the forex detail chart heading must not
 * claim LIVE over a cached/static/unavailable observation.
 *
 * Pre-fix: components/forex/ForexDetailClient.tsx hard-coded the text
 * "LIVE PRICE CHART" above the chart unconditionally — the same defect
 * class as the audit's C1 LIVE-chip (a cached replay or an unavailable
 * feed rendered under a LIVE heading; the spot value likewise rendered
 * bare, with no provenance chip, while /forex chips every row).
 *
 * The contract now: the heading derives from presentationState(live
 * entry) via the ONE owner in lib/pricePresentation (priceChartHeading),
 * and the header spot carries a ProvenanceChip like /forex does.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

import { priceChartHeading } from "@/lib/pricePresentation";

describe("priceChartHeading — chart labels follow the observation state", () => {
  it("live → LIVE, cached → LAST OBSERVED, everything else never claims live", () => {
    expect(priceChartHeading("live")).toBe("LIVE PRICE CHART");
    expect(priceChartHeading("cached")).toBe("LAST OBSERVED PRICE CHART");
    expect(priceChartHeading("unavailable")).toBe("PRICE CHART — UNAVAILABLE");
    expect(priceChartHeading("static")).toBe("PRICE CHART");
    expect(priceChartHeading("derived")).toBe("PRICE CHART");
    expect(priceChartHeading("loading")).toBe("PRICE CHART");
    // While the first observation is in flight the heading stays neutral.
    expect(priceChartHeading("live", true)).toBe("PRICE CHART");
    expect(priceChartHeading("unavailable", true)).toBe("PRICE CHART");
  });
});

describe("ForexDetailClient — no unconditional LIVE chart heading", () => {
  const src = readFileSync(
    path.join(process.cwd(), "components/forex/ForexDetailClient.tsx"),
    "utf8",
  );

  it("derives the heading from presentationState via priceChartHeading", () => {
    expect(src).toContain("priceChartHeading");
    expect(src).toContain("presentationState");
    // The hard-coded LIVE heading is gone from the component.
    expect(src).not.toContain("LIVE PRICE CHART");
  });

  it("chips the header spot like /forex does (cached/static never bare)", () => {
    expect(src).toContain("ProvenanceChip");
    expect(src).toContain("chipStateForPresentation");
  });
});
