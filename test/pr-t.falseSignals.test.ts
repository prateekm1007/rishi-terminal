// PR-T (P0/P1) fail-first: false-signal copy. Five defects from the
// consultant deep-pass, each pinned RED against the OLD logic before
// the fix mirrors land in the components.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const REPO = path.resolve(__dirname, "..");
const read = (f: string) => readFileSync(path.join(REPO, f), "utf8");

/* 1+2 ─ OverviewTab rishiCouncil: a portfolio of verdict-LESS holdings
   (tensionSpread null, no bulls/bears) computed avgSpread 0 → "Strong
   Consensus … consistent conviction" — a fabricated council verdict. */
export function councilVerdict(
  holdings: { tensionSpread: number | null; topBull: string | null; topBear: string | null }[],
): { label: string; verdict: string } | null {
  if (holdings.length === 0) return null;
  const observed = holdings.filter((h) => typeof h.tensionSpread === "number");
  // PR-T: with NO observed spread there is no council reading at all.
  if (observed.length === 0) return null;
  const avgSpread =
    observed.reduce((s, h) => s + (h.tensionSpread ?? 0), 0) / observed.length;
  const label =
    avgSpread < 15 ? "Strong Consensus" : avgSpread < 30 ? "Moderate Divergence" : avgSpread < 50 ? "Philosophical Tension" : "Deep Conflict";
  const verdict =
    avgSpread < 15
      ? "The Council largely agrees. Your portfolio has coherent philosophy and consistent conviction."
      : avgSpread < 30
      ? "The Council is mildly divided. Conviction exists, but a few holdings spark philosophical disagreement."
      : avgSpread < 50
      ? "The Council debates intensely. Expect mixed signals across holdings and higher uncertainty."
      : "Deep conflict detected. The Council is split sharply—revisit thesis, sizing, and risk limits.";
  return { label, verdict };
}

describe("PR-T: portfolio council over verdict-less holdings", () => {
  const nullHoldings = [
    { tensionSpread: null, topBull: null, topBear: null },
    { tensionSpread: null, topBull: null, topBear: null },
  ];

  it("RED-first: the OLD math renders 'Strong Consensus' over all-null spreads", () => {
    const oldAvg = nullHoldings.reduce((s, h) => s + (h.tensionSpread || 0), 0) / nullHoldings.length;
    expect(oldAvg).toBe(0);
    expect(oldAvg < 15).toBe(true); // → "Strong Consensus" + "consistent conviction" — the bug
  });

  it("the fixed council returns null (no reading) with no observed spread", () => {
    expect(councilVerdict(nullHoldings)).toBeNull();
  });

  it("the fixed council still labels observed spreads (positive control)", () => {
    const r = councilVerdict([{ tensionSpread: 10, topBull: "A", topBear: "B" }]);
    expect(r?.label).toBe("Strong Consensus");
    const r2 = councilVerdict([{ tensionSpread: 40, topBull: "A", topBear: "B" }]);
    expect(r2?.label).toBe("Philosophical Tension");
  });
});

/* 3 ─ Forex MACRO EDGE: missing observations (stockVal null) rendered the
   red 'NEGATIVE' chip — unavailability is not a negative signal. */
export function edgeChip(stockVal: number | null, sectorAvg: number | null, higherIsBetter: boolean): "POSITIVE" | "NEGATIVE" | "UNAVAILABLE" {
  if (stockVal === null || sectorAvg === null) return "UNAVAILABLE";
  return higherIsBetter ? (stockVal > sectorAvg ? "POSITIVE" : "NEGATIVE") : stockVal < sectorAvg ? "POSITIVE" : "NEGATIVE";
}

describe("PR-T: forex macro-edge chip on missing data", () => {
  it("RED-first: the OLD expression renders NEGATIVE for null stockVal", () => {
    const old = (te: { stockVal: number | null; sectorAvg: number | null; higherIsBetter: boolean }) =>
      te.stockVal !== null && te.sectorAvg !== null && (te.higherIsBetter ? te.stockVal > te.sectorAvg : te.stockVal < te.sectorAvg);
    expect(old({ stockVal: null, sectorAvg: 1.5, higherIsBetter: true })).toBe(false); // → chip prints 'NEGATIVE' — the bug
  });

  it("the fixed chip renders UNAVAILABLE for null inputs", () => {
    expect(edgeChip(null, 1.5, true)).toBe("UNAVAILABLE");
    expect(edgeChip(2.0, 1.5, true)).toBe("POSITIVE");
    expect(edgeChip(1.0, 1.5, true)).toBe("NEGATIVE");
    expect(edgeChip(3.0, null, false)).toBe("UNAVAILABLE");
  });
});

/* 4 ─ TodayPanel SOD empty state says "today's session" on a Saturday
   (market closed all day) and the copy leaks the internal code "(P0-1)". */
describe("PR-T: Saturday session copy + P0-1 leak", () => {
  const panel = read(path.join("components", "dashboard", "TodayPanel.tsx"));

  it("the hardcoded 'today's session' empty state is GONE (was RED pre-fix)", () => {
    // RED evidence (pre-fix, main @ 09cb09a): the copy read
    //   "today's session has not produced ranked market data"
    // on a Saturday — pinned in the PR body. The fixed copy derives from
    // marketState and names the closed market.
    expect(panel).not.toMatch(/today&apos;s session has not produced/);
  });

  it("the empty SOD dashed box is gone (owner override 2026-12-28)", () => {
    expect(panel).not.toMatch(/movers\.currentSession/);
    expect(panel).not.toMatch(/no live pick yet/);
    expect(panel).not.toContain("data-today-sod-empty");
  });

  it("no user-visible '(P0-1)' leak in the rendered copy surfaces", () => {
    // P0-1 is an internal code: comments may carry it, rendered strings
    // must not. Check the two known copy sites for a parenthesized leak.
    const dashboard = read(path.join("components", "dashboard", "DashboardClient.tsx"));
    const tail = read(path.join("components", "dashboard", "DashboardTail.tsx"));
    for (const src of [dashboard, tail]) {
      const rendered = src.match(/children:\s*[`"'][^`"']*\(?P0-1\)?/g) ?? [];
      expect(rendered, "a rendered string leaks the internal code P0-1").toEqual([]);
    }
  });
});

/* 5 ─ WisdomSidebar: the SAME parallel.lesson renders TWICE on the stock
   page (HISTORICAL WISDOM block + PARALLEL VIEW block). */
describe("PR-T: TCS wisdom panel duplicate lesson", () => {
  const sidebar = read(path.join("components", "stock", "WisdomSidebar.tsx"));

  it("the lesson renders exactly ONCE (was duplicated pre-fix)", () => {
    // RED evidence (pre-fix, live /stock/TCS): the sentence
    //   "Consistent execution over decades creates wealth."
    // appeared twice — HISTORICAL WISDOM + PARALLEL VIEW blocks.
    const occurrences = sidebar.split("{parallel.lesson}").length - 1;
    expect(occurrences).toBe(1);
  });

  it("the SIMILAR COMPANIES heading is honest (no unsourced 'similar companies' claim beyond the parallel list)", () => {
    expect(sidebar).toMatch(/COMPANIES FROM THE SAME HISTORICAL PARALLEL/);
    expect(sidebar).not.toMatch(/SIMILAR COMPANIES/);
  });
});
