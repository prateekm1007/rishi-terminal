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
});
