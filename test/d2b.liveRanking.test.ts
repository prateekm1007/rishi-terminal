import { describe, expect, it } from "vitest";
import { fetchLiveMarketCapRanking, rankByLiveMarketCap } from "@/lib/verdicts/liveRanking";
import type { FullFundamentals } from "@/lib/liveFundamentals";

describe("D2B — live market-cap ranking (sourced values only, never seed)", () => {
  it("ranks descending, ties by symbol, excludes null / non-positive", () => {
    const ranked = rankByLiveMarketCap(
      [
        { symbol: "BBB", marketCap: 100, source: "screener" },
        { symbol: "AAA", marketCap: 100, source: "screener" },
        { symbol: "CCC", marketCap: 200, source: "yahoo+nse" },
        { symbol: "NULL", marketCap: null, source: "screener" },
        { symbol: "ZERO", marketCap: 0, source: "screener" },
      ],
      50,
    );
    expect(ranked.map((r) => r.symbol)).toEqual(["CCC", "AAA", "BBB"]);
    expect(ranked[0].marketCap).toBe(200);
  });

  it("fetch: per-symbol failure is disclosed, never ranked at 0; concurrency is bounded", async () => {
    const calls: string[] = [];
    let inFlight = 0;
    let maxInFlight = 0;
    const fetcher = async (symbol: string): Promise<FullFundamentals | null> => {
      calls.push(symbol);
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((r) => setTimeout(r, 5));
      inFlight -= 1;
      if (symbol === "BAD") throw new Error("upstream 500");
      if (symbol === "NULLCAP") return { marketCap: null } as unknown as FullFundamentals;
      const caps: Record<string, number> = { BIG: 5000, SMALL: 10, MID: 100 };
      return { marketCap: caps[symbol], source: "screener" } as unknown as FullFundamentals;
    };
    const result = await fetchLiveMarketCapRanking(["BIG", "SMALL", "BAD", "NULLCAP", "MID"], fetcher, {
      concurrency: 2,
    });
    expect(result.ranked.map((r) => r.symbol)).toEqual(["BIG", "MID", "SMALL"]);
    expect(result.failures.sort()).toEqual(["BAD", "NULLCAP"]);
    expect(maxInFlight).toBeLessThanOrEqual(2);
    expect(calls).toHaveLength(5);
  });
});
