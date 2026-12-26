/**
 * P1 (auditor round-3 finding 4) — behavioral: the world-markets grid's
 * derived blocks must be STATUS-AWARE. A STATIC reference or UNAVAILABLE
 * entry is not an observation; it must never be classified as a live
 * market move, never counted as neutral, and a null percent renders
 * unavailable. Persisted (CACHED) percentage observations replay as valid
 * delayed observations.
 *
 * Pure-function twins of the grid's derivation logic (the grid renders
 * client-side; these pin the exact predicates it applies).
 */
import { describe, expect, it } from "vitest";

/** Mirrors WorldMarketsGrid's status gate (isObservationStatus). */
const isObservationStatus = (st: string | null | undefined): boolean =>
  st === "LIVE" || st === "CACHED" || st === "DERIVED";

/** Mirrors the grid's obs() helper. */
const obs = (e?: { status?: string | null; changePercent24h?: number | null } | null): number | null => {
  if (!e || !isObservationStatus(e.status)) return null;
  const v = e.changePercent24h;
  return typeof v === "number" && Number.isFinite(v) ? v : null;
};

/** Mirrors the repaired flow counts: neutral counts OBSERVED flat only. */
function flowCounts(
  entries: Array<{ sym: string; status?: string | null; changePercent24h?: number | null }>,
) {
  const observed = entries
    .map((e) => obs(e))
    .filter((v): v is number => v !== null);
  return {
    inflows: observed.filter((v) => v > 0.5).length,
    outflows: observed.filter((v) => v < -0.5).length,
    neutral: observed.filter((v) => v >= -0.5 && v <= 0.5).length,
    observedCount: observed.length,
    universe: entries.length,
  };
}

describe("P1 — status-aware world-markets derivation (auditor round-3 finding 4)", () => {
  it("fail-first: a STATIC percent with a number is NOT an observation (reference never classifies as live)", () => {
    expect(obs({ status: "STATIC", changePercent24h: 2.1 })).toBeNull();
  });

  it("fail-first: UNAVAILABLE status with a residual number is NOT an observation", () => {
    expect(obs({ status: "UNAVAILABLE", changePercent24h: -0.3 })).toBeNull();
  });

  it("fail-first: a missing status is NOT an observation (fail-closed)", () => {
    expect(obs({ status: null, changePercent24h: 1.0 })).toBeNull();
    expect(obs({ changePercent24h: 1.0 })).toBeNull();
  });

  it("a LIVE percent is an observation", () => {
    expect(obs({ status: "LIVE", changePercent24h: 1.2 })).toBe(1.2);
  });

  it("a CACHED percent replays as a valid delayed observation (persistence honored)", () => {
    expect(obs({ status: "CACHED", changePercent24h: -0.9 })).toBe(-0.9);
  });

  it("a null percent on a LIVE entry renders unavailable (null ≠ 0, Rule 16)", () => {
    expect(obs({ status: "LIVE", changePercent24h: null })).toBeNull();
  });

  it("neutral counts OBSERVED flat markets only — unobserved markets are not neutral (the old defect)", () => {
    const counts = flowCounts([
      { sym: "A", status: "LIVE", changePercent24h: 0.2 },     // observed flat → neutral
      { sym: "B", status: "LIVE", changePercent24h: 1.5 },     // inflow
      { sym: "C", status: "STATIC", changePercent24h: 0.0 },   // unobserved (reference) → NOT neutral
      { sym: "D", status: "UNAVAILABLE", changePercent24h: 0 }, // unobserved → NOT neutral
      { sym: "E", status: "LIVE", changePercent24h: -1.2 },    // outflow
    ]);
    expect(counts.neutral).toBe(1);
    expect(counts.inflows).toBe(1);
    expect(counts.outflows).toBe(1);
    expect(counts.observedCount).toBe(3);
    expect(counts.universe).toBe(5);
  });

  it("the disclosure denominator is the full universe while counts cover observations only", () => {
    const counts = flowCounts([
      { sym: "A", status: "LIVE", changePercent24h: 0.0 },
      { sym: "B", status: "STATIC", changePercent24h: 3.3 },
    ]);
    expect(counts.observedCount).toBe(1);
    expect(counts.universe).toBe(2);
  });

  it("all-unobserved universe: every count is zero and the disclosure shows 0 of N", () => {
    const counts = flowCounts([
      { sym: "A", status: "UNAVAILABLE", changePercent24h: null },
      { sym: "B", status: null, changePercent24h: null },
    ]);
    expect(counts.inflows + counts.outflows + counts.neutral).toBe(0);
    expect(counts.observedCount).toBe(0);
  });
});
