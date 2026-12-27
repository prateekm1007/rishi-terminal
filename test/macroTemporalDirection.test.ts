/**
 * Audit C8 (2026-12-25) — macro temporal direction must never run backwards.
 *
 * The English Govt Debt / GDP indicator read "85.2% · As of FY24 ·
 * +1.2% from FY25": the comparison year (FY25) is LATER than the
 * as-of year (FY24), so the stated movement points from the future
 * into the past. The five locale datasets already compared against
 * FY23. This suite sweeps every locale's MACRO_INDICATORS and refuses
 * any trendValue whose FY reference is not strictly earlier than the
 * indicator's as-of FY — the same broken instruction, in any language,
 * fails here first.
 */
import { describe, expect, it } from "vitest";
import { MACRO_INDICATORS as EN } from "@/data/economyPlus/macroData";
import { MACRO_INDICATORS as BN } from "@/data/economyPlus/macroData.bn";
import { MACRO_INDICATORS as HI } from "@/data/economyPlus/macroData.hi";
import { MACRO_INDICATORS as MR } from "@/data/economyPlus/macroData.mr";
import { MACRO_INDICATORS as TA } from "@/data/economyPlus/macroData.ta";
import { MACRO_INDICATORS as TE } from "@/data/economyPlus/macroData.te";

const DATASETS: Array<{ locale: string; rows: typeof EN }> = [
  { locale: "en", rows: EN },
  { locale: "bn", rows: BN },
  { locale: "hi", rows: HI },
  { locale: "mr", rows: MR },
  { locale: "ta", rows: TA },
  { locale: "te", rows: TE },
];

const fyYears = (s: string): number[] =>
  [...s.matchAll(/FY(\d{2})/g)].map((m) => Number(m[1]));

describe("C8 — macro trend references must precede the as-of year", () => {
  it("no indicator compares against its own future, in any locale", () => {
    const violations: string[] = [];
    let checkedRefs = 0;
    let checkedRows = 0;
    for (const { locale, rows } of DATASETS) {
      for (const row of rows) {
        const asOfYears = fyYears(row.asOf);
        const refs = fyYears(row.trendValue);
        if (asOfYears.length === 0 || refs.length === 0) continue;
        checkedRows += 1;
        const asOfYear = asOfYears[asOfYears.length - 1];
        for (const ref of refs) {
          checkedRefs += 1;
          if (ref >= asOfYear) {
            violations.push(
              `${locale}:${row.label} trendValue=${JSON.stringify(row.trendValue)} ` +
                `asOf=${JSON.stringify(row.asOf)} (FY${ref} is not before FY${asOfYear})`,
            );
          }
        }
      }
    }
    console.log(
      `[C8] rows-with-FY-refs=${checkedRows} refs-checked=${checkedRefs} violations=${violations.length}`,
    );
    // The live datasets no longer carry FY comparisons at all: every
    // unsourced indicator has an empty trendValue (sourcing rule 2026-12-27),
    // so `checkedRefs` is legitimately 0. A clean sweep must still not be
    // vacuous, so the DETECTOR is self-tested here instead of the data:
    // "from FY24" against an FY24 as-of is a violation, "from FY23" is not.
    expect(violations).toEqual([]); // sweep over live data
    const futureRefs = fyYears("+1.2% from FY24");
    expect(futureRefs).toContain(24);
    expect(futureRefs.some((ref) => ref >= 24)).toBe(true); // would be flagged
    const pastRefs = fyYears("+1.2% from FY23");
    expect(pastRefs.some((ref) => ref >= 24)).toBe(false); // passes
  });
});
