import { describe, expect, it } from "vitest";
import { summarizePriceHistory } from "@/hooks/usePriceHistory";

const point = (v: number, t = 0) => ({ t, v });

describe("price-history presentation", () => {
  it("does not invent a change from zero or one observation", () => {
    expect(summarizePriceHistory([])).toEqual({ last: null, change: null });
    expect(summarizePriceHistory([point(100)])).toEqual({ last: null, change: null });
  });

  it("uses the first and last observations for a real change", () => {
    expect(summarizePriceHistory([point(100, 1), point(125, 2)])).toEqual({
      last: 125,
      change: 25,
    });
  });

  it("preserves a genuine flat observation instead of treating it as missing", () => {
    expect(summarizePriceHistory([point(100, 1), point(100, 2)])).toEqual({
      last: 100,
      change: 0,
    });
  });

  it("refuses to derive a percentage from an unusable starting price", () => {
    expect(summarizePriceHistory([point(0, 1), point(100, 2)])).toEqual({
      last: null,
      change: null,
    });
  });
});
