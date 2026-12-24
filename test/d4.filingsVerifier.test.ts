import { describe, expect, it } from "vitest";
import { FilingCache, sha256Hex, verifyQuote } from "@/lib/filings/verifier";
import type { FilingRecord } from "@/lib/filings/types";

const PAGE_TEXT = [
  "Management guidance for FY27: revenue growth of 12 to 14 percent.",
  "Promoter holding increased to 58.2 percent in the quarter.",
];

function makeRecord(overrides: Partial<FilingRecord> = {}): FilingRecord {
  const raw = PAGE_TEXT.join("\n");
  return {
    symbol: "TCS",
    kind: "concall_transcript",
    url: "https://example.invalid/filings/tcs-q4.pdf",
    sha256: sha256Hex(raw),
    publishedAt: "2026-12-01",
    pages: [
      { page: 1, text: PAGE_TEXT[0] },
      { page: 2, text: PAGE_TEXT[1] },
    ],
    ...overrides,
  };
}

describe("D4 — filings verifier (North Star: quote + hash + page, verified by code)", () => {
  it("verifies a verbatim quote on the right page with full provenance", () => {
    const record = makeRecord();
    const result = verifyQuote(record, PAGE_TEXT.join("\n"), {
      quote: "revenue growth of 12 to 14 percent",
      page: 1,
    });
    expect(result).toEqual({
      status: "verified",
      quote: "revenue growth of 12 to 14 percent",
      page: 1,
      url: record.url,
      sha256: record.sha256,
      publishedAt: "2026-12-01",
      symbol: "TCS",
      kind: "concall_transcript",
    });
  });

  it("rejects a paraphrase — verbatim only, no fuzzy matching", () => {
    const record = makeRecord();
    const result = verifyQuote(record, PAGE_TEXT.join("\n"), {
      quote: "revenue will grow by 12-14%",
      page: 1,
    });
    expect(result).toEqual({
      status: "not_found",
      reason: "quote_not_verbatim",
      claim: { quote: "revenue will grow by 12-14%", page: 1 },
    });
  });

  it("rejects a case-changed quote", () => {
    const record = makeRecord();
    const result = verifyQuote(record, PAGE_TEXT.join("\n"), {
      quote: "Revenue Growth of 12 to 14 Percent",
      page: 1,
    });
    expect(result.status).toBe("not_found");
    if (result.status === "not_found") expect(result.reason).toBe("quote_not_verbatim");
  });

  it("rejects a real quote on the wrong page", () => {
    const record = makeRecord();
    const result = verifyQuote(record, PAGE_TEXT.join("\n"), {
      quote: "Promoter holding increased to 58.2 percent",
      page: 1,
    });
    expect(result.status).toBe("not_found");
    if (result.status === "not_found") expect(result.reason).toBe("quote_not_verbatim");
  });

  it("rejects a page that does not exist in the filing", () => {
    const record = makeRecord();
    const result = verifyQuote(record, PAGE_TEXT.join("\n"), {
      quote: "revenue growth of 12 to 14 percent",
      page: 3,
    });
    expect(result.status).toBe("not_found");
    if (result.status === "not_found") expect(result.reason).toBe("page_out_of_range");
  });

  it("rejects everything when the bytes do not match the recorded hash", () => {
    const record = makeRecord();
    const result = verifyQuote(record, "tampered bytes with the same quote: revenue growth of 12 to 14 percent", {
      quote: "revenue growth of 12 to 14 percent",
      page: 1,
    });
    expect(result.status).toBe("not_found");
    if (result.status === "not_found") expect(result.reason).toBe("hash_mismatch");
  });

  it("tolerates whitespace-only differences (newlines collapse)", () => {
    const record = makeRecord({
      pages: [{ page: 1, text: "revenue growth\n  of 12\nto 14 percent" }],
    });
    const raw = "revenue growth\n  of 12\nto 14 percent";
    record.sha256 = sha256Hex(raw);
    const result = verifyQuote(record, raw, {
      quote: "revenue growth of 12 to 14 percent",
      page: 1,
    });
    expect(result.status).toBe("verified");
  });

  it("reports an empty filing as not found, never as verified", () => {
    const record = makeRecord({ pages: [{ page: 1, text: "   " }] });
    record.sha256 = sha256Hex("   ");
    const result = verifyQuote(record, "   ", { quote: "anything", page: 1 });
    expect(result.status).toBe("not_found");
    if (result.status === "not_found") expect(result.reason).toBe("empty_filing");
  });
});

describe("D4 — FilingCache ingests once per filing (keyed by SHA-256)", () => {
  it("hashes once; second ingest of the same hash is cached and does not overwrite", () => {
    const cache = new FilingCache();
    const record = makeRecord();
    const first = cache.ingest(record, PAGE_TEXT.join("\n"));
    const second = cache.ingest({ ...record, publishedAt: "2026-12-02" }, PAGE_TEXT.join("\n"));
    expect(first).toEqual({ cached: false });
    expect(second).toEqual({ cached: true });
    expect(cache.hashComputations).toBe(1);
    expect(cache.size).toBe(1);
    expect(cache.get(record.sha256)?.publishedAt).toBe("2026-12-01");
  });

  it("refuses to cache bytes whose hash does not match the record", () => {
    const cache = new FilingCache();
    const record = makeRecord();
    expect(() => cache.ingest(record, "different bytes")).toThrow();
    expect(cache.size).toBe(0);
  });
});
