/**
 * Token: pulse-shell-6tab. The Overview breadth face names its BASIS.
 *
 * Why (C36, C1): the "Nifty 50 breadth & mood" aside prefers the NIFTY-50
 * constituent counts (breadth.equityBreadth) and silently falls back to the
 * sector-index classification (breadth.breadth) when NSE disclosed no
 * constituent counts. A substituted basis that is not disclosed presents an
 * index ratio as a Nifty-50 ratio — the same label-truth class the founder's
 * audit closed elsewhere. The basis variable existed but was never rendered,
 * which also left an unused binding that pushed the ESLint warning ratchet
 * one over its committed baseline (218 vs 217 on the merged tree).
 *
 * Fail-first: on the pre-fix tree the component never renders a basis line,
 * so the constituent and index cases below both fail (the positive control
 * still passes, proving the aside itself rendered — B-18).
 */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { OverviewTab } from "@/components/pulse/OverviewTab";
import type { LensContext, LensKey } from "@/lib/pulse/lens";

const LENS_CONTEXT: LensContext = {
  us10yPct: null,
  us2yPct: null,
  usdinr: null,
  usdinrChangePct: null,
  moodScore: null,
  topSector: null,
  worstSector: null,
};

function render(breadth: Parameters<typeof OverviewTab>[0]["breadth"]): string {
  return renderToStaticMarkup(
    createElement(OverviewTab, {
      prices: null,
      breadth,
      blocks: null,
      mood: { label: "Neutral", score: null },
      breadthStatus: null,
      activeLens: "none" as LensKey,
      lensContext: LENS_CONTEXT,
    }),
  );
}

describe("OverviewTab breadth basis disclosure (pulse-shell-6tab)", () => {
  it("positive control: the breadth aside renders with a constituent payload", () => {
    const html = render({
      sectors: [],
      equityBreadth: { advances: 35, declines: 14, unchanged: 1 },
      generatedAt: "2027-01-01T00:00:00Z",
    });
    expect(html).toContain("Advance share");
    expect(html).toContain("Advancing 35");
  });

  it("names NIFTY-50 constituents as the basis when constituent counts exist", () => {
    const html = render({
      sectors: [],
      equityBreadth: { advances: 35, declines: 14, unchanged: 1 },
      generatedAt: "2027-01-01T00:00:00Z",
    });
    expect(html).toContain("Basis: NIFTY-50 constituents");
    expect(html).not.toContain("Basis: sector indices");
  });

  it("discloses the sector-index fallback when no constituent counts were disclosed", () => {
    const html = render({
      sectors: [],
      breadth: { advances: 9, declines: 1, unchanged: 0 },
      generatedAt: "2027-01-01T00:00:00Z",
    });
    expect(html).toContain("Basis: sector indices");
    expect(html).not.toContain("Basis: NIFTY-50 constituents");
  });

  it("claims no basis when there is no breadth payload at all", () => {
    const html = render(null);
    expect(html).not.toContain("Basis:");
  });
});
