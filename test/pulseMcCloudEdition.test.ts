/**
 * PULSE McCLOUD EDITION (founder v7 pass, token: pulse-v7-mccloud-edition):
 * the 3-panel visual storyboard on every locked tab, act-break pacing in
 * Macro & Brief (Act I → Act II → Act III — the designer file's
 * Act I → Act III → Act II ordering is corrected here), and the pure
 * hairline micro-diagrams.
 *
 * Live-data rule: every panel's statistic and sentence are computed by
 * lib/pulse/storyboardPanels.ts from the same observed snapshot the tab
 * renders — the designer file's exemplar figures are never typed into the
 * source; an unobserved input withholds its clause.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");

const TAB_COMPONENTS: Array<[string, string]> = [
  ["components/pulse/OverviewTab.tsx", "overview"],
  ["components/pulse/GlobalTab.tsx", "global"],
  ["components/pulse/SectorsTab.tsx", "sectors"],
  ["components/pulse/MacroBriefTab.tsx", "macro"],
  ["components/pulse/DealsTab.tsx", "deals"],
  ["components/pulse/EvidenceTab.tsx", "evidence"],
];

describe("pulse McCloud edition — the 3-panel storyboard on every locked tab", () => {
  for (const [file, tab] of TAB_COMPONENTS) {
    it(`?tab=${tab} renders exactly one storyboard-3 strip`, () => {
      const src = read(file);
      const strips = src.match(/<Storyboard3 /g) ?? [];
      expect(strips.length, `${tab} must render exactly one Storyboard3`).toBe(1);
    });
  }

  it("the storyboard is fed by the panel derivation library — never inline exemplars", () => {
    const lib = read("lib/pulse/storyboardPanels.ts");
    for (const builder of ["overviewPanels", "globalPanels", "sectorsPanels", "macroPanels", "dealsPanels", "evidencePanels"]) {
      expect(lib).toContain(`export function ${builder}`);
    }
    // the exemplar figures of the designer file never enter the source
    const all = TAB_COMPONENTS.map(([f]) => read(f)).join("\n") + lib;
    for (const exemplar of ["2.15%", "5.59%", "133.75", "36 advancing vs. 14 declining"]) {
      expect(all).not.toContain(exemplar);
    }
  });

  it("the micro-diagram components are pure, clamped, and aria-hidden", () => {
    const src = read("components/pulse/micro/MicroDiagrams.tsx");
    expect(src).toContain('aria-hidden="true"');
    expect(src).toMatch(/Math\.max\(0, Math\.min\(100, v\)\)/);
    for (const comp of ["export function MicroSplit", "export function MicroZero", "export function MicroRange"]) {
      expect(src).toContain(comp);
    }
  });

  it("unobserved inputs withhold — the builders never fabricate a default read", () => {
    const lib = read("lib/pulse/storyboardPanels.ts");
    expect(lib).toContain("not observed");
    expect(lib).toContain("nothing is estimated");
  });
});

describe("pulse McCloud edition — Macro & Brief act pacing (Act I → Act II → Act III)", () => {
  const src = read("components/pulse/MacroBriefTab.tsx");

  it("the three act gutters render in reading order I → II → III", () => {
    const i1 = src.indexOf('pb-act-label">Act I</span>');
    const i2 = src.indexOf('pb-act-label">Act II</span>');
    const i3 = src.indexOf('pb-act-label">Act III</span>');
    expect(i1).toBeGreaterThan(-1);
    expect(i2).toBeGreaterThan(i1);
    expect(i3).toBeGreaterThan(i2);
    // the founder-flagged defect: the designer file ordered I → III → II
    expect(src).toContain("What&rsquo;s Firm");
    expect(src).toContain("What&rsquo;s Tense");
    expect(src).toContain("What Flips the Read");
  });

  it("Act III is the steelman pair + the personal trigger checklist — derived, never advice", () => {
    expect(src).toContain("DERIVED SNAPSHOT");
    expect(src).toContain("informational, not investment advice");
    expect(src).toContain("Constructive Case (Observed Evidence)");
    expect(src).toContain("Cautious Case &amp; Flip Triggers");
    expect(src).toContain("rishi_pulse_falsify_v1");
    // the checklist reads observed levels, not invented ones
    expect(src).toMatch(/USD\/INR breaks above its observed base/);
    // the PULSE-ADVICE vocabulary stays absent (C10 scan bite lives in
    // test/pulse.adviceVocabulary.test.ts)
  });
});
