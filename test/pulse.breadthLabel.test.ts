/**
 * P0-1 (live audit 2027-01-01): "/pulse Breadth A/D 10.00 vs 0.72".
 *
 * Two surfaces on one page both said "A/D". The Breadth tab's A/D RATIO
 * Kpi printed 10.00 — sector indices, advances ÷ declines. The donut
 * beside it printed 0.72 in its center with the caption "A/D ratio =
 * advances ÷ (advances + declines)" — NIFTY-50 constituents, a
 * PROPORTION. Two formulas, two universes, one label; no reader could
 * reconcile them. (Live values at capture: breadth.breadth = 10/1/0 →
 * ratio 10; equityBreadth = 36/14 → share 0.72.)
 *
 * The donut's METRIC was honest — the ring was a share and the center
 * number matched it. The NAME was the lie: a share of movers advancing is
 * an "advancing share", never an "A/D ratio". A/D ratio (advances ÷
 * declines) keeps its one meaning everywhere.
 *
 * pulse-global-sectors (PR 2, 2027-01-01): the Breadth pane merged into
 * the Sectors tab KPI strip per the locked mockup; the donut and the
 * sector-indices A/D tile left the page with it. The invariant this file
 * guards is unchanged and now pins the successor: the merged strip
 * carries the two truths as SEPARATE labeled metrics off the ONE
 * constituent face — "Nifty-50 A/D Ratio" (advances ÷ declines) and
 * "Advance Share" (advances ÷ total) — and the sector counts exclude the
 * NIFTY 50 benchmark.
 *
 * Fail-first (C5): the label/face pins are RED on main 9a7babda; the
 * breadthCountsFace zero case is a positive control proving the face
 * already handled 0 correctly — the Overview tile just never used it.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { breadthCountsFace } from "@/lib/pulse/mood";

const page = readFileSync("app/pulse/page.tsx", "utf8");
const sectorsTab = readFileSync("components/pulse/SectorsTab.tsx", "utf8");
const overviewTab = readFileSync("components/pulse/OverviewTab.tsx", "utf8");

describe("pulse breadth — one formula per label (P0-1, 2027-01-01)", () => {
  it("the merged Sectors strip never calls a proportion an A/D ratio", () => {
    // the RENDERED strings are banned (the doc comment may name the
    // history — comments are internal, like S2-03 in lib/verdicts/*)
    expect(sectorsTab).not.toContain("A/D ratio = advances");
    expect(sectorsTab).not.toContain(">A / D<");
  });

  it("both truths ride the ONE constituent face, each with its own label and formula", () => {
    // positive control: the metrics themselves are the same two formulas
    // the old surfaces carried — only the presentation moved.
    expect(sectorsTab).toContain("constituentBreadthFace(breadth?.equityBreadth) ?? constituentBreadthFace(breadth?.breadth)");
    expect(sectorsTab).toContain("Nifty-50 A/D Ratio");
    expect(sectorsTab).toContain("Advance Share");
    // A/D is advances ÷ declines; the share is advances ÷ total — the
    // sub lines state each formula next to its own number.
    expect(sectorsTab).toContain("advancing ÷");
    expect(sectorsTab).toContain("÷");
    expect(sectorsTab).toContain("constituents");
  });

  it("the Overview tab reads the same face — one face, both tabs", () => {
    expect(page).not.toContain("advanceDeclineRatio ? String(");
    expect(overviewTab).toContain("constituentBreadthFace(breadth?.equityBreadth) ?? constituentBreadthFace(breadth?.breadth)");
    expect(overviewTab).toContain("A/D ratio");
    expect(overviewTab).toContain("Advance share");
  });

  it("the sector counts exclude the benchmark — the universes are named, never mixed", () => {
    expect(sectorsTab).toContain("sectorBreadthCounts");
    expect(sectorsTab).toContain("NIFTY 50 benchmark excluded");
  });

  it("positive control: the face renders a real 0.00, never a truthy dash", () => {
    const face = breadthCountsFace({
      advances: 0,
      declines: 5,
      unchanged: 0,
      unknown: 6,
      advanceDeclineRatio: 0,
    });
    expect(face.adRatio).toBe("0.00");
    expect(Number(face.adRatio)).toBeCloseTo(0 / 5, 10);
  });
});
