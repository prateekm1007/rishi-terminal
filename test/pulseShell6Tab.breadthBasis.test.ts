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
import { readFileSync } from "node:fs";
import path from "node:path";

const PAGE = readFileSync(path.join(process.cwd(), "app/pulse/page.tsx"), "utf8");

const LENS_CONTEXT: LensContext = {
  us10yPct: null,
  us2yPct: null,
  usdinr: null,
  usdinrChangePct: null,
  moodScore: null,
  topSector: null,
  worstSector: null,
};

function render(
  breadth: Parameters<typeof OverviewTab>[0]["breadth"],
  prices: Parameters<typeof OverviewTab>[0]["prices"] = null,
): string {
  return renderToStaticMarkup(
    createElement(OverviewTab, {
      prices,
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

  it("renders no design-brief copy; the dateline carries an IST stamp from the newest tape observation", () => {
    const html = render(
      { sectors: [], equityBreadth: { advances: 35, declines: 14, unchanged: 1 } },
      {
        NIFTY50: { price: 25309.9, changePercent24h: 0.92, observedAt: "2026-12-31T10:11:41Z" },
        SPX: { price: 7265.61, changePercent24h: -0.9, observedAt: "2026-12-31T21:45:00Z" },
      },
    );
    // Positive control: the dateline itself rendered.
    expect(html).toContain("Market Pulse · Overview");
    expect(html).toContain("Single Snapshot");
    expect(html).not.toContain("Default landing route");
    // 2026-12-31T21:45:00Z is 2027-01-01 03:15 IST — the newest observation on the tape.
    expect(html).toContain("Friday, 1 January 2027 · 03:15 IST");
  });

  it("renders the dateline stamp as an em dash when no observation carries a timestamp", () => {
    const html = render({ sectors: [] }, { NIFTY50: { price: 1, changePercent24h: 0 } });
    expect(html).toContain("Market Pulse · Overview");
    expect(html).not.toContain(" IST");
  });

  it("renders no sector count when there is no breadth payload (null is not 0)", () => {
    const html = render(null);
    expect(html).toContain("Sectors: —");
    expect(html).not.toContain("0 up");
    expect(html).not.toContain("0 down");
  });

  it("counts sector rows when the payload carries them, naming any unobserved row", () => {
    const html = render({
      sectors: [
        { sector: "NIFTY 50", changePct: 0.9 },
        { sector: "Metal", changePct: 2.15 },
        { sector: "Pharma", changePct: -1.05 },
        { sector: "Energy", changePct: null },
      ],
    });
    expect(html).toContain("1 up");
    expect(html).toContain("1 down");
    expect(html).toContain("1 unobserved");
  });

  it("the page derives the snapshot badge from the payload and never prints a literal cache claim", () => {
    // Source pins on app/pulse/page.tsx (a client page; the badge logic is inline):
    // no breadth payload -> no freshness claim at all.
    expect(PAGE).toContain("if (!breadth) return null;");
    expect(PAGE).not.toContain("CACHED · Mood");
    // Positive control: the badge is still rendered from the derived status
    // (pulse-remove-legacy-board: the masthead's single badge carries the
    // status alone — the mood reads in the Overview's breadth aside).
    expect(PAGE).toContain("{breadthStatus ?? 'UNAVAILABLE'}");
  });
});
