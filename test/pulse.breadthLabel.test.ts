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
 * The donut's METRIC is honest and stays — the ring is a share and the
 * center number matches it. The NAME was the lie: a share of movers
 * advancing is an "advancing share", never an "A/D ratio". A/D ratio
 * (advances ÷ declines) keeps its one meaning everywhere.
 *
 * Also pinned: the Overview tile now rides the ONE face
 * (breadthCountsFace) like the Breadth tab does — the old raw
 * truthy-checked String( ) render printed "10" where the tab printed
 * "10.00", and a real observed 0.00 (every index declining) was
 * truthy-filtered to "—". Rule 14: one face, both tabs.
 *
 * Fail-first (C5): the label/face pins are RED on main 9a7babda; the
 * breadthCountsFace zero case is a positive control proving the face
 * already handled 0 correctly — the Overview tile just never used it.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { breadthCountsFace } from "@/lib/pulse/mood";

const page = readFileSync("app/pulse/page.tsx", "utf8");
const donut = readFileSync("components/pulse/BreadthDonut.tsx", "utf8");

describe("pulse breadth — one formula per label (P0-1, 2027-01-01)", () => {
  it("the donut no longer calls a proportion an A/D ratio", () => {
    // the RENDERED strings are banned (the doc comment may name the
    // history — comments are internal, like S2-03 in lib/verdicts/*)
    expect(donut).not.toContain("A/D ratio = advances");
    expect(donut).not.toContain(">A / D<");
  });

  it("the donut's metric keeps its formula and gains its honest name", () => {
    // positive control: the proportion itself is UNCHANGED — only the label moves
    expect(donut).toContain("source.c.advances / (source.c.advances + source.c.declines)");
    expect(donut).toContain("Advancing share = advances ÷ (advances + declines)");
    expect(donut).toContain("ADV SHARE");
  });

  it("the Overview tile rides the ONE face — no raw truthy-checked String render", () => {
    expect(page).not.toContain("advanceDeclineRatio ? String(");
    // 2027-01-01 (locked 6-tab redesign): the page computes the face ONCE
    // (`const face = breadthCountsFace(breadth?.breadth)`) and passes it as
    // a prop to BOTH the Overview and Sectors tabs — one derivation, zero
    // drift surface (stronger than the two call sites this pin used to
    // require). The components consume face.adRatio, never a raw ratio.
    expect(page).toContain("breadthCountsFace(breadth?.breadth)");
    expect(readFileSync("components/pulse/sixTab/PulseOverview.tsx", "utf8")).toContain("face.adRatio");
    expect(readFileSync("components/pulse/sixTab/PulseSectors.tsx", "utf8")).toContain("face.adRatio");
  });

  it("the A/D Ratio KPI names its universe and its formula", () => {
    // the formula label rides the Overview aside + the Sectors KPI strip
    const overview = readFileSync("components/pulse/sixTab/PulseOverview.tsx", "utf8");
    const sectors = readFileSync("components/pulse/sixTab/PulseSectors.tsx", "utf8");
    expect(overview).toContain("advances / declines");
    expect(sectors).toContain("advancing ÷ {face.declines} declining");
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
