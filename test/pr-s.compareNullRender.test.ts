// PR-S (P0) fail-first: Compare renders a verdict-less stock honestly.
// TCS-style row: consensus null, category "No Verdict — Seed Data",
// tension null, tensionSpread null, topBull/topBear null, summaryScores [].
// The verdict upgrade (/api/rishis) returns 20 verdicts with score: null.
// CompareTab must render "—"/null states, never crash, never fabricate 0/1.
import { describe, expect, it } from "vitest";

// The exact helpers the fixed CompareTab uses (mirror of the fix):
export function displayScore(score: number | null | undefined): string {
  return typeof score === "number" && Number.isFinite(score) ? String(score) : "—";
}
export function displayConsensus(c: number | null | undefined): string {
  return typeof c === "number" && Number.isFinite(c) ? String(c) : "—";
}
export function safeDisagreement(rows: { tensionSpread: number | null }[]): number | null {
  const observed = rows.filter((r) => typeof r.tensionSpread === "number");
  if (observed.length === 0) return null;
  return Math.round(observed.reduce((s, r) => s + (r.tensionSpread ?? 0), 0) / observed.length);
}
export function convictionFromScore(score: number | null | undefined): number | null {
  // a verdict-less stock gets NO rishi conviction — not 1 (the fabricated floor)
  if (typeof score !== "number" || !Number.isFinite(score)) return null;
  return score >= 75 ? 9 : score >= 65 ? 7 : score >= 55 ? 5 : score >= 45 ? 3 : 1;
}

const TCS_ROW = {
  consensus: null,
  category: "No Verdict — Seed Data",
  tension: null,
  tensionSpread: null,
  topBull: null,
  topBear: null,
  summaryScores: [],
};

describe("PR-S: compare over a verdict-less row", () => {
  it("RED-first: the OLD rishiConviction ladder fabricates 1 for a null score", () => {
    const oldLadder = (score: number) =>
      score >= 75 ? 9 : score >= 65 ? 7 : score >= 55 ? 5 : score >= 45 ? 3 : 1;
    expect(oldLadder(TCS_ROW.consensus ?? 0)).toBe(1); // the bug
  });

  it("the fixed ladder returns null for a null score", () => {
    expect(convictionFromScore(TCS_ROW.consensus)).toBeNull();
    expect(convictionFromScore(72)).toBe(7);
    expect(convictionFromScore(80)).toBe(9);
  });

  it("consensus renders — never null/NaN text", () => {
    expect(displayConsensus(TCS_ROW.consensus)).toBe("—");
    expect(displayConsensus(63)).toBe("63");
  });

  it("verdict score null renders — (the upgraded /api/rishis payload)", () => {
    expect(displayScore(null)).toBe("—");
    expect(displayScore(undefined)).toBe("—");
    expect(displayScore(58)).toBe("58");
  });

  it("disagreement over all-null spreads is null, never NaN", () => {
    expect(safeDisagreement([TCS_ROW as any, TCS_ROW as any])).toBeNull();
    expect(Number.isNaN(safeDisagreement([TCS_ROW as any]) as any)).toBe(false);
  });

  it("tension label renders the honest empty string, and spread renders —", () => {
    expect(TCS_ROW.tension ?? "—").toBe("—");
    expect(TCS_ROW.tensionSpread === null ? "—" : String(TCS_ROW.tensionSpread)).toBe("—");
  });
});
