import { describe, expect, it } from "vitest";
import { STOCKS } from "@/data/stocks";
import { registrySlice } from "@/lib/verdicts/registrySlice";

describe("D2B — registrySlice (deterministic, honest seed-registry slice)", () => {
  it("orders by descending mktcap, ties by ascending symbol", () => {
    const entries = [
      { symbol: "BBB", mktcap: 100 },
      { symbol: "AAA", mktcap: 100 },
      { symbol: "CCC", mktcap: 200 },
      { symbol: "DDD", mktcap: 50 },
    ];
    expect(registrySlice(entries, 3)).toEqual(["CCC", "AAA", "BBB"]);
  });

  it("skips null, non-finite, zero and negative mktcap — never coerces null to 0", () => {
    const entries = [
      { symbol: "NULLCAP", mktcap: null },
      { symbol: "NANCAP", mktcap: Number.NaN },
      { symbol: "INFCAP", mktcap: Number.POSITIVE_INFINITY },
      { symbol: "ZEROCAP", mktcap: 0 },
      { symbol: "NEGCAP", mktcap: -10 },
      { symbol: "OK", mktcap: 1 },
    ];
    expect(registrySlice(entries, 50)).toEqual(["OK"]);
  });

  it("returns at most n symbols, and [] for non-positive n", () => {
    const entries = [
      { symbol: "A", mktcap: 3 },
      { symbol: "B", mktcap: 2 },
      { symbol: "C", mktcap: 1 },
    ];
    expect(registrySlice(entries, 2)).toEqual(["A", "B"]);
    expect(registrySlice(entries, 0)).toEqual([]);
    expect(registrySlice(entries, -1)).toEqual([]);
    expect(registrySlice(entries, 99)).toEqual(["A", "B", "C"]);
  });

  it("is deterministic and does not mutate the input", () => {
    const entries = [
      { symbol: "Z", mktcap: 5 },
      { symbol: "Y", mktcap: 9 },
    ];
    const before = [...entries];
    expect(registrySlice(entries, 50)).toEqual(["Y", "Z"]);
    expect(registrySlice(entries, 50)).toEqual(["Y", "Z"]);
    expect(entries).toEqual(before);
  });

  it("on the real seed registry: 50 unique symbols, strictly non-increasing mktcap", () => {
    const slice = registrySlice(
      Object.values(STOCKS).map((s) => ({ symbol: s.symbol, mktcap: s.mktcap })),
      50,
    );
    expect(slice).toHaveLength(50);
    expect(new Set(slice).size).toBe(50);
    const caps = slice.map((sym) => STOCKS[sym].mktcap);
    expect(caps.every((c) => Number.isFinite(c) && c > 0)).toBe(true);
    expect([...caps].sort((a, b) => b - a)).toEqual(caps);
  });
});
