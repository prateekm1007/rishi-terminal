import { describe, expect, it } from "vitest";
import { buildSyntheticEvalCases, scoreEval } from "@/lib/filings/eval";

describe("D4B — eval harness (wrong AND missed extractions)", () => {
  it("scores 50 deterministic synthetic cases with zero errors both ways", () => {
    const cases = buildSyntheticEvalCases(50);
    expect(cases).toHaveLength(50);
    expect(new Set(cases.map((c) => c.id)).size).toBe(50);
    const score = scoreEval(cases);
    expect(score.total).toBe(50);
    expect(score.correct).toBe(50);
    expect(score.wrongExtractions).toBe(0);
    expect(score.missedExtractions).toBe(0);
  });

  it("the fixture set actually contains both verified and not-found expectations", () => {
    const cases = buildSyntheticEvalCases(50);
    expect(cases.filter((c) => c.expected === "verified")).toHaveLength(13);
    expect(cases.filter((c) => c.expected === "not_found")).toHaveLength(37);
  });
});
