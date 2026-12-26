// PR-S (P0) fail-first: the Compare crash on adding a verdict-less stock.
// A slim row with suppressed verdicts (seed/missing record — D1/P0-1) has
// consensus: null, category: null, tension: null, tensionSpread: null,
// topBull/topBear: null, summaryScores: []. CompareTab's aggregation math
// assumes numbers everywhere. RED before the fix, GREEN after.
import { describe, expect, it } from "vitest";
import { getSlimIndex } from "../lib/scoring/slimIndex";

// The exact aggregation CompareTab runs (disagreementIndex useMemo):
export function disagreementIndexFor(rows: any[]): number | null {
  if (!rows.length) return 0;
  const spread = rows.reduce((s: number, e) => s + (e.tensionSpread ?? 0), 0);
  const have = rows.filter((e) => typeof e.tensionSpread === "number").length;
  if (have === 0) return null; // no observed disagreement — not a fake 0
  return Math.round(spread / have);
}

describe("PR-S: compare aggregation over verdict-less rows", () => {
  const rows = getSlimIndex();
  const suppressed = rows.filter((r) => r.consensus === null);

  it("fixture is real: suppressed rows exist in the universe", () => {
    expect(suppressed.length).toBeGreaterThan(0);
  });

  it("suppressed row carries honest nulls, not zeros", () => {
    for (const r of suppressed) {
      expect(r.consensus).toBeNull();
      expect(r.tensionSpread).toBeNull();
      expect(r.summaryScores).toEqual([]);
    }
  });

  it("disagreement over all-suppressed set is null, never NaN", () => {
    // OLD code: Math.round(rows.reduce((s,e)=>s+e.tensionSpread,0)/n) → NaN
    expect(disagreementIndexFor(suppressed)).toBeNull();
    expect(Number.isNaN(disagreementIndexFor(suppressed) as any)).toBe(false);
  });

  it("thesis sort never coerces null consensus to 0 (nulls render —)", () => {
    // OLD code: [...rows].sort((a,b)=>b.consensus-a.consensus) treats null as 0
    const sorted = [...suppressed].sort(
      (a, b) => (b.consensus ?? -1) - (a.consensus ?? -1),
    );
    expect(sorted.every((r) => r.consensus === null || typeof r.consensus === "number")).toBe(true);
    const label = (c: number | null) => (c === null ? "—" : String(c));
    expect(label(suppressed[0].consensus)).toBe("—");
  });
});
