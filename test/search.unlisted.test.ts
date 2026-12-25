/**
 * Audit (2026-12-25) — an unlisted subsidiary must not surface as a
 * tradable stock in search.
 *
 * RRVL (Reliance Retail Ventures Ltd) is an unlisted Reliance Industries
 * subsidiary: it has no NSE/BSE listing and no live quote can ever exist
 * for it, yet /api/search returned it as a stock (category "stock",
 * url /stock/RRVL) beside genuinely listed names.
 *
 * The search route now excludes unlisted-subsidiary symbols from its
 * candidates. (The seed registry row and the 896-row universe count are
 * owned by other lanes — #358/#430 — and are untouched here; this pins
 * only the search surface the audit flagged.)
 */
import { describe, it, expect } from "vitest";

const req = (url: string) =>
  ({ url, headers: { get: () => null } }) as never;

async function searchSymbols(q: string): Promise<Array<{ symbol: string; category: string; url: string }>> {
  const { GET } = await import("@/app/api/search/route");
  const res = await GET(req(`http://localhost:3000/api/search?q=${encodeURIComponent(q)}`));
  const body = await res.json();
  return body.results ?? [];
}

describe("search — unlisted subsidiaries are not offered as tradable stocks", () => {
  it("RRVL returns no stock result", async () => {
    const hits = await searchSymbols("RRVL");
    expect(hits.some((h) => h.symbol === "RRVL")).toBe(false);
  });

  it("a Reliance name search surfaces the listed parent, never RRVL", async () => {
    const hits = await searchSymbols("Reliance");
    expect(hits.some((h) => h.symbol === "RELIANCE" && h.category === "stock")).toBe(true);
    expect(hits.some((h) => h.symbol === "RRVL")).toBe(false);
  });
});
