import { describe, expect, it } from "vitest";
import { FilingCache, sha256Hex, verifyQuote } from "@/lib/filings/verifier";
import type { FilingRecord } from "@/lib/filings/types";

const PAGE_TEXT = [
  "Management guidance for FY27: revenue growth of 12 to 14 percent.",
  "Promoter holding increased to 58.2 percent in the quarter.",
];

function makeRecord(overrides: Partial<FilingRecord> = {}): FilingRecord {
  const raw = PAGE_TEXT.join("\f");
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
    const result = verifyQuote(record, PAGE_TEXT.join("\f"), {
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
    const result = verifyQuote(record, PAGE_TEXT.join("\f"), {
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
    const result = verifyQuote(record, PAGE_TEXT.join("\f"), {
      quote: "Revenue Growth of 12 to 14 Percent",
      page: 1,
    });
    expect(result.status).toBe("not_found");
    if (result.status === "not_found") expect(result.reason).toBe("quote_not_verbatim");
  });

  it("rejects a real quote on the wrong page", () => {
    const record = makeRecord();
    const result = verifyQuote(record, PAGE_TEXT.join("\f"), {
      quote: "Promoter holding increased to 58.2 percent",
      page: 1,
    });
    expect(result.status).toBe("not_found");
    if (result.status === "not_found") expect(result.reason).toBe("quote_not_verbatim");
  });

  it("rejects a page that does not exist in the filing", () => {
    const record = makeRecord();
    const result = verifyQuote(record, PAGE_TEXT.join("\f"), {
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
    const first = cache.ingest(record, PAGE_TEXT.join("\f"));
    const second = cache.ingest({ ...record, publishedAt: "2026-12-02" }, PAGE_TEXT.join("\f"));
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

// ── C31/C32 — verify against the evidence itself; attack every gate ────────
// B-35: at 1cedbbe the verifier returned `verified` for invented page text
// under a real hash, a dropped negation, `5%` cut from `15%`, and
// `profitable` cut from `unprofitable`. These tests try to make the fixed
// verifier say yes wrongly, one per false claim, plus the C32 guards.

import { decodeFilingPages, extractHtmlPages } from "@/lib/filings/verifier";

describe("D4 — C31: text comes from the hashed bytes, never the caller", () => {
  const ATTACK_HTML =
    "<html><body><p>Management guidance for FY27: revenue growth of 12 to 14 percent.</p>" +
    "<p>Promoter holding increased to 58.2 percent in the quarter.</p></body></html>";
  const REAL_RAW = "Management guidance for FY27: revenue growth of 12 to 14 percent.";

  it("refuses invented page text under a real file hash (B-35 attack 1)", () => {
    // The record's pages claim text the hashed bytes never said.
    const record = {
      symbol: "TCS",
      kind: "concall_transcript" as const,
      url: "https://example.invalid/tcs.pdf",
      sha256: sha256Hex(REAL_RAW),
      publishedAt: "2026-12-01",
      pages: [{ page: 1, text: "We promise 100 percent growth, guaranteed." }],
    };
    const result = verifyQuote(record, REAL_RAW, {
      quote: "We promise 100 percent growth, guaranteed",
      page: 1,
    });
    expect(result.status).toBe("not_found");
    if (result.status === "not_found") expect(result.reason).toBe("quote_not_verbatim");
  });

  it("extracts page text from the hashed bytes itself — HTML rawBytes", () => {
    const record = {
      ...{ symbol: "TCS", kind: "concall_transcript" as const, url: "https://example.invalid/tcs.pdf", sha256: sha256Hex(ATTACK_HTML), publishedAt: "2026-12-01" },
      pages: extractHtmlPages(ATTACK_HTML),
    };
    const result = verifyQuote(record, ATTACK_HTML, {
      quote: "revenue growth of 12 to 14 percent",
      page: 1,
    });
    expect(result.status).toBe("verified");
  });

  it("extracts page text from the hashed bytes itself — form-feed pages", () => {
    const raw = "Page one says this.\fPage two says that.";
    const record = {
      symbol: "TCS", kind: "concall_transcript" as const,
      url: "https://example.invalid/tcs.pdf", sha256: sha256Hex(raw),
      publishedAt: "2026-12-01",
      pages: decodeFilingPages(raw),
    };
    const p1 = verifyQuote(record, raw, { quote: "Page one says this.", page: 1 });
    expect(p1.status).toBe("verified");
    const p2 = verifyQuote(record, raw, { quote: "Page two says that.", page: 2 });
    expect(p2.status).toBe("verified");
    const wrongPage = verifyQuote(record, raw, { quote: "Page one says this.", page: 2 });
    expect(wrongPage.status).toBe("not_found");
    if (wrongPage.status === "not_found") expect(wrongPage.reason).toBe("quote_not_verbatim");
  });

  it("refuses PDF bytes honestly — pdf_text_extraction_unavailable, never fabricated text", () => {
    const raw = new TextEncoder().encode("%PDF-1.7 fake but hash-matched bytes");
    const record = {
      symbol: "TCS", kind: "concall_transcript" as const,
      url: "https://example.invalid/tcs.pdf", sha256: sha256Hex(raw),
      publishedAt: "2026-12-01",
      pages: [{ page: 1, text: "Invented text that is not in the PDF." }],
    };
    const result = verifyQuote(record, raw, { quote: "Invented text that is not in the PDF.", page: 1 });
    expect(result.status).toBe("not_found");
    if (result.status === "not_found") expect(result.reason).toBe("pdf_text_extraction_unavailable");
  });
});

describe("D4 — C31: quotes span whole clauses (B-35 attacks 2–4)", () => {
  const RAW =
    "The company is not profitable this quarter. " +
    "Revenue grew 15% year over year. " +
    "We will not pursue the acquisition.";

  function makeRec(): FilingRecord {
    return {
      symbol: "TCS", kind: "concall_transcript",
      url: "https://example.invalid/tcs.pdf", sha256: sha256Hex(RAW),
      publishedAt: "2026-12-01", pages: decodeFilingPages(RAW),
    };
  }

  it("refuses a quote whose negation was cut away (B-35 attack 2)", () => {
    const result = verifyQuote(makeRec(), RAW, { quote: "profitable this quarter", page: 1 });
    expect(result.status).toBe("not_found");
    if (result.status === "not_found") expect(result.reason).toBe("quote_not_verbatim");
  });

  it("refuses a truncated number: 5% cut from 15% (B-35 attack 3)", () => {
    const result = verifyQuote(makeRec(), RAW, { quote: "Revenue grew 5%", page: 1 });
    expect(result.status).toBe("not_found");
    if (result.status === "not_found") expect(result.reason).toBe("quote_not_verbatim");
  });

  it("refuses a word fragment: profitable cut from unprofitable (B-35 attack 4)", () => {
    const result = verifyQuote(makeRec(), RAW, { quote: "The company is profitable", page: 1 });
    expect(result.status).toBe("not_found");
    if (result.status === "not_found") expect(result.reason).toBe("quote_not_verbatim");
  });

  it("still verifies the honest full-clause quotes the attacks were cut from", () => {
    const ok1 = verifyQuote(makeRec(), RAW, { quote: "The company is not profitable this quarter.", page: 1 });
    expect(ok1.status).toBe("verified");
    const ok2 = verifyQuote(makeRec(), RAW, { quote: "Revenue grew 15% year over year.", page: 1 });
    expect(ok2.status).toBe("verified");
    const ok3 = verifyQuote(makeRec(), RAW, { quote: "We will not pursue the acquisition.", page: 1 });
    expect(ok3.status).toBe("verified");
  });
});
