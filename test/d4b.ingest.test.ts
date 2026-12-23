import { describe, expect, it } from "vitest";
import { FilingCache } from "@/lib/filings/verifier";
import { ingestFiling, verifyClaims } from "@/lib/filings/ingest";

const RAW = "Page one intro.\nRevenue growth of 12 to 14 percent for the year.";

function input(over: Record<string, unknown> = {}) {
  return {
    symbol: "TCS",
    kind: "concall_transcript" as const,
    url: "https://example.invalid/filings/tcs-q4.pdf",
    publishedAt: "2026-12-01",
    rawBytes: RAW,
    pages: [
      { page: 1, text: "Page one intro." },
      { page: 2, text: "Revenue growth of 12 to 14 percent for the year." },
    ],
    ...over,
  };
}

describe("D4B — filing ingestion (fail-closed, once-per-filing)", () => {
  it("ingests valid bytes, hashes them, and verifies claims", () => {
    const cache = new FilingCache();
    const res = ingestFiling(cache, input());
    expect(res.status).toBe("ingested");
    if (res.status === "ingested") {
      expect(res.cached).toBe(false);
      const [r] = verifyClaims(res.record, RAW, [{ quote: "Revenue growth of 12 to 14 percent", page: 2 }]);
      expect(r.status).toBe("verified");
      const [bad] = verifyClaims(res.record, RAW, [{ quote: "Revenue growth of 12-14%", page: 2 }]);
      expect(bad.status).toBe("not_found");
    }
  });

  it("upstream down refuses and caches nothing", () => {
    const cache = new FilingCache();
    expect(ingestFiling(cache, input({ rawBytes: null }))).toEqual({
      status: "refused",
      reason: "upstream_down",
    });
    expect(cache.size).toBe(0);
  });

  it("refuses invalid URLs, dates and empty filings without caching", () => {
    const cache = new FilingCache();
    expect(ingestFiling(cache, input({ url: "ftp://example.invalid/x" }))).toMatchObject({ reason: "invalid_input" });
    expect(ingestFiling(cache, input({ publishedAt: "01/12/2026" }))).toMatchObject({ reason: "invalid_input" });
    expect(ingestFiling(cache, input({ pages: [] }))).toMatchObject({ reason: "empty_filing" });
    expect(cache.size).toBe(0);
  });

  it("second ingest of the same filing is cached, hash computed once", () => {
    const cache = new FilingCache();
    expect(ingestFiling(cache, input()).status).toBe("ingested");
    const again = ingestFiling(cache, input());
    expect(again).toMatchObject({ status: "ingested", cached: true });
    expect(cache.hashComputations).toBe(1);
  });
});
