import { describe, expect, it } from "vitest";
import {
  applyInvalidation,
  evaluateTripwires,
  validateTripwire,
  type ThesisTripwire,
  type VerifiedFact,
} from "@/lib/filings/tripwires";

const HASH = "a".repeat(64);

function fact(over: Partial<VerifiedFact> = {}): VerifiedFact {
  return {
    symbol: "TCS",
    field: "promoter_holding_pct",
    value: 58.2,
    quote: "Promoter holding increased to 58.2 percent.",
    page: 2,
    url: "https://example.invalid/filings/tcs-q4.pdf",
    sha256: HASH,
    publishedAt: "2026-12-01",
    ...over,
  };
}

function tripwire(over: Partial<ThesisTripwire> = {}): ThesisTripwire {
  return {
    id: "tw-1",
    symbol: "TCS",
    wording: "Promoter holding falls below 55 percent",
    condition: { type: "fact_below", field: "promoter_holding_pct", threshold: 55 },
    confirmedBy: "founder",
    confirmedAt: "2026-12-23",
    ...over,
  };
}

describe("D4B — Thesis Tripwires (user-confirmed, factual, verified facts only)", () => {
  it("fires on a verified fact below threshold", () => {
    const fires = evaluateTripwires([tripwire()], [fact({ value: 54.1 })]);
    expect(fires).toHaveLength(1);
    expect(fires[0]).toMatchObject({ tripwireId: "tw-1", observedValue: 54.1, threshold: 55 });
  });

  it("does not fire when the fact is above threshold, or when unconfirmed", () => {
    expect(evaluateTripwires([tripwire()], [fact({ value: 58.2 })])).toEqual([]);
    expect(evaluateTripwires([tripwire({ confirmedBy: "" })], [fact({ value: 54.1 })])).toEqual([]);
  });

  it("rejects advice wording and requires confirmation", () => {
    expect(validateTripwire(tripwire({ wording: "Buy TCS below 55 percent promoter holding" }))).toContainEqual(
      expect.stringContaining("factual"),
    );
    expect(validateTripwire(tripwire({ wording: "Set a target price if holding falls" }))).not.toEqual([]);
    expect(validateTripwire(tripwire({ confirmedBy: "" }))).toContainEqual(expect.stringContaining("confirmedBy"));
  });

  it("ignores facts without provenance (no hash / URL) — fail-closed", () => {
    expect(evaluateTripwires([tripwire()], [fact({ value: 40, sha256: "not-a-hash" })])).toEqual([]);
    expect(evaluateTripwires([tripwire()], [fact({ value: 40, url: "" })])).toEqual([]);
  });

  it("invalidation: a later-published fact supersedes the earlier one", () => {
    const facts = [fact({ value: 40, publishedAt: "2026-11-01" }), fact({ value: 58.2, publishedAt: "2026-12-01" })];
    expect(applyInvalidation(facts)).toEqual([fact({ value: 58.2, publishedAt: "2026-12-01" })]);
    expect(evaluateTripwires([tripwire()], facts)).toEqual([]);
  });
});
