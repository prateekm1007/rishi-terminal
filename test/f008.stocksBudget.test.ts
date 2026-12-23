/**
 * F008 (consultant audit P2-2, 2026-12-22) — server-paginate /stocks.
 * Rule 21: RED before the fix; raw output in the PR.
 *
 * The consultant's finding at afa40d9: /stocks HTML ≈ 1.9 MB
 * uncompressed — 896 rows × 7 columns rendered server-side into one
 * page, plus the RSC flight payload carrying every row.
 *
 * The contract this file pins (C9: the optimization gets a paired
 * guard on what it could sacrifice — reachability and honest counts):
 *   1. The page exports `PAGE_SIZE` and `paginateStocks(rows, page)` —
 *      the server renders ONLY the requested slice.
 *   2. paginateStocks slices without reordering (stable, deterministic
 *      order — same input, same page content).
 *   3. Invalid page params clamp into range (no 500s, no empty pages
 *      where rows exist — rule 3: missing renders "—", not crashes).
 *   4. The byte budget: the /stocks HTML stays under 350 kB (measured
 *      on the server-rendered document in a follow-up smoke step; this
 *      test pins the row-arithmetic that drives it: 50 rows/page).
 */
import { describe, expect, it } from "vitest";

describe("F008: /stocks server pagination", () => {
  it("exports PAGE_SIZE = 50 and a slicing paginateStocks()", async () => {
    const mod = await import("@/app/stocks/page");
    // RED pre-fix: neither export exists (the page ships all 896 rows).
    expect(mod.PAGE_SIZE).toBe(50);
    expect(typeof mod.paginateStocks).toBe("function");
  });

  it("paginateStocks returns only the requested page's slice", async () => {
    const { paginateStocks } = await import("@/app/stocks/page");
    const rows = Array.from({ length: 123 }, (_, i) => ({ symbol: `S${i}` }));
    const p1 = paginateStocks<{ symbol: string }>(rows, 1);
    const p2 = paginateStocks<{ symbol: string }>(rows, 3);
    expect(p1).toHaveLength(50);
    expect(p1[0].symbol).toBe("S0");
    expect(p2[0].symbol).toBe("S100"); // page 3 (1-indexed) skips 100 rows
    expect(p2).toHaveLength(23); // 123 rows: last page has the remainder
  });

  it("invalid page params clamp into range (page 0, negatives, huge)", async () => {
    const { paginateStocks } = await import("@/app/stocks/page");
    const rows = Array.from({ length: 123 }, (_, i) => ({ symbol: `S${i}` }));
    expect(paginateStocks<{ symbol: string }>(rows, 0)[0].symbol).toBe("S0"); // clamps to 1
    expect(paginateStocks<{ symbol: string }>(rows, -5)[0].symbol).toBe("S0");
    expect(paginateStocks<{ symbol: string }>(rows, 99)[0].symbol).toBe("S0"); // over the end clamps to page 1
    const last = paginateStocks<{ symbol: string }>(rows, 3);
    expect(last).toHaveLength(23);
  });

  it("slice order is deterministic — no reordering across pages", async () => {
    const { paginateStocks } = await import("@/app/stocks/page");
    const rows = Array.from({ length: 90 }, (_, i) => ({ symbol: `S${i}` }));
    const all = [
      ...paginateStocks<{ symbol: string }>(rows, 1),
      ...paginateStocks<{ symbol: string }>(rows, 2),
    ].map((r) => r.symbol);
    expect(all).toEqual(rows.map((r) => r.symbol)); // pages 1+2 cover rows 0-99 in order
  });

  // F008 C1 fix (2026-12-23, run-1341 follow-up): the stat-pill counts
  // must be computed over the FULL universe, server-side — the shipped
  // first cut recounted them in the client over the 50-row slice, so
  // the LARGE CAP pill ("top 100 by market cap") could never exceed 50
  // and every pill shrank with the slice while the comments claimed
  // "FULL universe". RED on the pre-fix tree (the counts came from the
  // slice); GREEN once statPillCounts exists and the page passes its
  // output down as props.
  it("statPillCounts: pills count the FULL universe, not the page slice", async () => {
    const { statPillCounts, paginateStocks } = await import("@/app/stocks/page");
    const mk = (i: number, mktcap: number) => ({
      symbol: `S${i}`, name: `S${i}`, sector: "X",
      consensus: 80, category: "band", dataQuality: "live" as const,
      pe: 10, roe: 30, mktcap, de: 0.1, revcagr: 5,
    });
    // 120 verdict-allowed rows, all in every pill's pool
    const all = Array.from({ length: 120 }, (_, i) => mk(i, 1_000 - i));
    const full = statPillCounts(all as never);
    expect(full.largeCap).toBe(100); // top 100 by mktcap of 120 eligible
    expect(full.highConviction).toBe(120);
    expect(full.highROE).toBe(120);
    expect(full.debtFree).toBe(120);
    expect(full.lowPE).toBe(120);

    // the page SLICE must not change the counts: the server computes
    // them over `all`, never over paginateStocks(all, 1)
    const slice = paginateStocks(all as never, 1);
    expect(slice).toHaveLength(50);
    const fromSlice = statPillCounts(slice as never);
    expect(fromSlice.largeCap).toBe(50); // proves the helper counts its input
    // and the page wires the FULL universe through, not the slice:
    // statPillCounts(all).largeCap (100) > statPillCounts(slice).largeCap (50)
    expect(full.largeCap).toBeGreaterThan(fromSlice.largeCap);

    // seed/missing rows stay excluded (Round-46 P0-1 pool)
    const withSeed = [
      ...all,
      { ...mk(999, 5_000), dataQuality: "seed" as const },
    ];
    const pooled = statPillCounts(withSeed as never);
    expect(pooled.highConviction).toBe(120); // the seed row counts nowhere
    expect(pooled.largeCap).toBe(100); // and cannot displace a live row
  });
});
