/**
 * PR-O guard: the cost-basis-as-price fallback must not come back.
 *
 * This is deliberately a **source guard**, not a behaviour test, and it is
 * labelled as one. The behaviour it protects is already covered by
 * `test/portfolioNullHonesty.test.ts` against `lib/portfolio/valuation`; what
 * that suite cannot see is a component quietly re-introducing its own fallback
 * instead of calling the helper — which is exactly how the defect arrived (three
 * tabs, three hand-rolled copies, all with `?? h.avgPrice`).
 *
 * At the base commit every assertion below fails, because all four patterns are
 * present in the four components.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const SRC = join(process.cwd(), "components", "lab");
const read = (f: string) => readFileSync(join(SRC, f), "utf8");

/** Comments explain the removed fallback by quoting it; only code counts. */
const stripComments = (src: string) =>
  src
    .split("\n")
    .filter((line) => !line.trim().startsWith("//") && !line.trim().startsWith("*"))
    .join("\n");

/** A quote must never fall back to a cost basis / average buy price. */
const COST_BASIS_FALLBACKS: Array<[string, RegExp]> = [
  ["HoldingsTab", /\?\s*h\.avgPrice\s*:/],
  ["IntelligenceTab", /\?\?\s*h\.avgPrice\b/],
  ["OverviewTab", /\?\?\s*h\.avgPrice\b/],
  ["OverviewTab", /\(\s*p2\s*\?\?\s*h\.avgPrice\s*\)/],
];

describe("no component substitutes a cost basis for a price (PR-O)", () => {
  it.each(COST_BASIS_FALLBACKS)("%s has no cost-basis fallback (%s)", (file, pattern) => {
    const src = stripComments(read(`${file}.tsx`));
    expect(src, `${file}.tsx must not match ${pattern}`).not.toMatch(pattern);
  });

  it("the three valuation surfaces all route through the shared helper", () => {
    for (const f of ["HoldingsTab", "IntelligenceTab", "OverviewTab"]) {
      expect(read(`${f}.tsx`), `${f}.tsx must import valuePosition`).toContain("valuePosition");
    }
  });

  it("a missing change percentage is never defaulted to 0 in the watchlist/compare surfaces", () => {
    for (const f of ["WatchlistTab", "CompareTab"]) {
      const src = read(`${f}.tsx`);
      expect(src, `${f}.tsx must not default changePercent24h to 0`).not.toMatch(/changePercent24h\s*\?\?\s*0\b/);
      expect(src, `${f}.tsx must render through formatChangePct`).toContain("formatChangePct");
    }
  });

  it("the currency/percent formatters refuse to coerce an absent value to zero", () => {
    const helpers = readFileSync(join(process.cwd(), "components", "lab", "helpers.ts"), "utf8");
    expect(helpers).not.toMatch(/formatCurrency[\s\S]{0,120}Number\.isFinite\(n\)\s*\?\s*n\s*:\s*0/);
    expect(helpers).toMatch(/n === null \|\| n === undefined \|\| !Number\.isFinite\(n\)\) return '—'/);
  });
});
