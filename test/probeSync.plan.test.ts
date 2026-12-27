// Pure planner for the missing-only Vercel secret sync
// (scripts/probeProviderKeys.ts): existing (name,target) pairs are
// never re-created or overwritten; only verified candidates in the
// caller-provided list are planned.
import { describe, expect, it } from "vitest";
import { planVercelCreations } from "../scripts/probeProviderKeys";

describe("planVercelCreations", () => {
  it("plans production+preview for names with nothing present", () => {
    expect(planVercelCreations([], ["FMP_API_KEY"])).toEqual([
      { key: "FMP_API_KEY", target: "production" },
      { key: "FMP_API_KEY", target: "preview" },
    ]);
  });

  it("never plans over an existing (name,target) pair", () => {
    const existing = [{ key: "CMC_API_KEY", target: "production" }];
    expect(planVercelCreations(existing, ["CMC_API_KEY"])).toEqual([
      { key: "CMC_API_KEY", target: "preview" },
    ]);
  });

  it("plans nothing for an empty candidate list", () => {
    expect(planVercelCreations([], [])).toEqual([]);
  });
});
