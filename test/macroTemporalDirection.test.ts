/**
 * Auditor deep-audit 2026-12-25, contradiction C8 (P2):
 *
 * Govt Debt/GDP rendered "85.2% · As of FY24 · +1.2% from FY25" — the
 * comparison base (FY25) POSTDATES the as-of date (FY24): a temporal
 * direction error. The locale datasets (bn/hi/mr) carry the same row
 * consistently ("+2.1% from FY23", asOf FY24); only EN was backwards.
 *
 * Invariant (all macroData locale files): when a row's trendValue names
 * a fiscal year AND its asOf names a fiscal year, the trend's year must
 * be STRICTLY BEFORE the as-of year — a change measured "from" a base
 * period that ends after the observation period is meaningless.
 *
 * Fail-first: pre-fix the EN Debt/GDP row (FY25 vs FY24) violates it.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";

function fyOf(s: string): number | null {
  const m = s.match(/FY(\d{2})/);
  return m ? Number(m[1]) : null;
}

describe("C8 — macro trend references never postdate their as-of", () => {
  const files = readdirSync("data/economyPlus")
    .filter((f) => /^macroData\..*\.ts$/.test(f) || f === "macroData.ts")
    .sort();

  it("sweeps every locale macro dataset", () => {
    expect(files.length).toBeGreaterThan(1);
    expect(files).toContain("macroData.ts");
  });

  for (const f of files) {
    it(`${f}: no trendValue fiscal year >= its asOf fiscal year`, () => {
      const text = readFileSync(`data/economyPlus/${f}`, "utf8");
      // Row blocks: trendValue … asOf pairs in file order (indicators only;
      // the regex spans at most one row because asOf follows trendValue).
      const pairs = [...text.matchAll(/trendValue:\s*'([^']*)'[\s\S]*?asOf:\s*'([^']*)'/g)];
      expect(pairs.length).toBeGreaterThan(0);
      let exercised = 0;
      for (const [, trend, asOf] of pairs) {
        const t = fyOf(trend);
        const a = fyOf(asOf);
        if (t !== null && a !== null) {
          exercised += 1;
          expect(t, `${f}: trend "${trend}" must precede asOf "${asOf}"`).toBeLessThan(a);
        }
      }
      // The invariant must actually bite somewhere (Debt/GDP row).
      if (f === "macroData.ts") expect(exercised).toBeGreaterThan(0);
    });
  }
});
