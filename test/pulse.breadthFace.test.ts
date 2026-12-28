/**
 * P0-7 (live audit 2026-12-28): the Pulse breadth card printed
 * ADVANCING 6 / DECLINING 4 / UNCHANGED 0 beside A/D RATIO 1.75 —
 * irreproducible, because the COUNTS were recounted over the 11 sector
 * rows while the RATIO came from the API's 12-index classification.
 * The face now derives every figure from the ONE classified set, so
 * ratio ≡ advances/declines by construction.
 */
import { describe, expect, it } from "vitest";
import { breadthCountsFace } from "@/lib/pulse/mood";

describe("breadthCountsFace — one classified set (P0-7)", () => {
  it("the audited pair is self-consistent: 6/4 renders 1.50, never 1.75", () => {
    const face = breadthCountsFace({
      advances: 6,
      declines: 4,
      unchanged: 0,
      unknown: 2,
      advanceDeclineRatio: 1.5,
    });
    expect(face.advances).toBe("6");
    expect(face.declines).toBe("4");
    expect(face.unchanged).toBe("0");
    expect(face.unknown).toBe(2);
    expect(face.adRatio).toBe("1.50");
    expect(Number(face.adRatio)).toBeCloseTo(6 / 4, 10);
  });

  it("7/4 renders 1.75 from the same counts the card prints", () => {
    const face = breadthCountsFace({
      advances: 7,
      declines: 4,
      unchanged: 1,
      unknown: 0,
      advanceDeclineRatio: 1.75,
    });
    expect(face.adRatio).toBe("1.75");
    expect(Number(face.adRatio)).toBeCloseTo(7 / 4, 10);
  });

  it("missing payload renders dashes, never a recount or a zero", () => {
    const face = breadthCountsFace(null);
    expect(face).toEqual({
      advances: "—",
      declines: "—",
      unchanged: "—",
      unknown: 0,
      adRatio: "—",
    });
    expect(breadthCountsFace(undefined).adRatio).toBe("—");
    expect(breadthCountsFace({}).advances).toBe("—");
  });

  it("a null ratio (no declines) keeps the counts and dashes the ratio", () => {
    const face = breadthCountsFace({
      advances: 12,
      declines: 0,
      unchanged: 0,
      unknown: 0,
      advanceDeclineRatio: null,
    });
    expect(face.advances).toBe("12");
    expect(face.declines).toBe("0");
    expect(face.adRatio).toBe("—");
  });

  it("non-finite counts fail closed to dashes", () => {
    const face = breadthCountsFace({
      advances: Number.NaN,
      declines: Number.POSITIVE_INFINITY,
      unchanged: "3",
      unknown: undefined,
      advanceDeclineRatio: Number.NaN,
    });
    expect(face.advances).toBe("—");
    expect(face.declines).toBe("—");
    expect(face.unchanged).toBe("—");
    expect(face.adRatio).toBe("—");
  });
});
