/**
 * COMPARE WINNER + HEATMAP ZERO INTEGRITY — founder fix queue 2026-12-31
 * (/lab audit P0). Fail-first: both helpers are missing from
 * components/lab/compareMatrixFormat.ts on main beb60e93, so this REDs as
 * "does not provide an export" — the defect is named by the missing export —
 * then the extraction lands and the file goes GREEN (raw output in
 * docs/evidence/round-lab-compare-integrity/red-green.txt).
 *
 *   P0  Winner default: with every Rishi score suppressed (seed data), the
 *       philosophy row's winner cell did `row.find(r => r.score === maxScore)`
 *       with maxScore null — which finds the FIRST row — so every empty row
 *       declared the first arena symbol (TCS) the WINNER, including the
 *       RISHI CONSENSUS row. An unobserved contest has NO winner.
 *   P0  Heatmap falsy-zero: the heatmap's `c.val > 0` test rendered a REAL
 *       0.00 D/E (zero-debt company) as "—" while the matrix view beside it
 *       showed 0.00 — the module's own rule says D/E 0 is a real value.
 *   P2  Chip close glyphs: the arena chips' ✕ (U+2715) renders as an empty
 *       box (□) on the page's fonts; × (U+00D7) is the font-safe form.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  winnerSymbol,
  heatmapCellObserved,
} from "../components/lab/compareMatrixFormat";

type Cell = { sym: string; score: number | null };

describe("winnerSymbol — an unobserved contest has NO winner", () => {
  it("all scores null -> null (never the first symbol by accident)", () => {
    const row: Cell[] = [
      { sym: "TCS", score: null },
      { sym: "360ONE", score: null },
    ];
    expect(winnerSymbol(row)).toBeNull();
  });

  it("one observed score -> that symbol wins, even from the second seat", () => {
    const row: Cell[] = [
      { sym: "TCS", score: null },
      { sym: "360ONE", score: 61 },
    ];
    expect(winnerSymbol(row)).toBe("360ONE");
  });

  it("the max observed score wins; ties go to the first bearer", () => {
    const row: Cell[] = [
      { sym: "TCS", score: 55 },
      { sym: "360ONE", score: 61 },
      { sym: "RELIANCE", score: 61 },
    ];
    expect(winnerSymbol(row)).toBe("360ONE");
  });

  it("an empty arena wins nothing", () => {
    expect(winnerSymbol([])).toBeNull();
  });

  it("bites: the pre-fix shape (Math.max over nothing -> null compared by ===) must NOT come back", () => {
    // The old inline logic found the first row when maxScore was null:
    // [{sym:'TCS',score:null}] -> winner 'TCS'. The helper must not.
    const row: Cell[] = [{ sym: "TCS", score: null }];
    expect(winnerSymbol(row)).not.toBe("TCS");
  });
});

describe("heatmapCellObserved — a real zero is observed for D/E, unobserved elsewhere", () => {
  it("D/E 0.00 is OBSERVED (zero-debt is the best D/E, not missing data)", () => {
    expect(heatmapCellObserved(0, { explicit: true })).toBe(true);
  });

  it("P/E 0 is NOT observed (the module's positiveOrNull rule)", () => {
    expect(heatmapCellObserved(0)).toBe(false);
  });

  it("positive values are observed either way; null/NaN never are", () => {
    expect(heatmapCellObserved(12.5)).toBe(true);
    expect(heatmapCellObserved(0.4, { explicit: true })).toBe(true);
    expect(heatmapCellObserved(null)).toBe(false);
    expect(heatmapCellObserved(Number.NaN)).toBe(false);
  });
});

describe("CompareTab wiring (source pins)", () => {
  const src = readFileSync("components/lab/CompareTab.tsx", "utf8");

  it("the philosophy row and the consensus row both decide through winnerSymbol", () => {
    expect(src).toContain("winnerSymbol(row)");
    expect(src).toContain("winnerSymbol(enriched.map");
  });

  it("the heatmap marks D/E as an explicit-zero cell", () => {
    expect(src).toMatch(/\{ val: e\.de, lo: 0, hi: 1, inv: true, explicit: true \}/);
  });

  it("the arena chips close with the font-safe ×, not the box-rendering ✕", () => {
    // the chip buttons (both the symbol chips and the add-row) use ×; the
    // audit saw empty rectangles on the page's fonts for U+2715.
    expect(src.match(/×/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(src).not.toMatch(/✕/);
  });
});
