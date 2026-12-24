/**
 * lib/filings/verifier — D4 deterministic quote + page verification.
 *
 * The verifier is pure and offline: the caller supplies the raw bytes
 * fetched from the filing URL. It performs, in order, fail-closed:
 *
 *   1. INTEGRITY — the SHA-256 of the raw bytes must equal the record's
 *      `sha256`. A mismatch refuses everything (hash_mismatch): a quote
 *      inside tampered bytes proves nothing about the filing.
 *   2. EXTRACTION (C31) — the page text used for matching is EXTRACTED
 *      FROM THE HASHED BYTES BY THIS MODULE, never taken from the
 *      caller-supplied `record.pages`. PDF bytes yield no pages (the
 *      honest `pdf_text_extraction_unavailable` state, C1 — this
 *      dependency tree has no PDF text extractor, and pretending to
 *      extract would fabricate page text).
 *   3. EXISTENCE — the filing must have at least one non-empty page and
 *      the claimed page must be a real page of it (page_out_of_range).
 *   4. VERBATIM — the claimed quote must appear, exactly, in that page's
 *      text, and SPAN WHOLE CLAUSES (C31): the match must start at a
 *      clause start and end at a clause end, so a negation, qualifier
 *      or digit cannot be cut away (B-35). The only normalization is
 *      whitespace collapsing (runs of whitespace become one space,
 *      ends trimmed) — case, punctuation and wording must match. A
 *      paraphrase is `quote_not_verbatim`, never a fuzzy match. "Not
 *      found in filings" is a valid outcome.
 *
 * Bytes → page text (C31, rule 14 — the ONE implementation, no second
 * extractor anywhere): `decodeFilingPages` splits form-feed-separated
 * stored text (one page per `\f`, the multi-page storage format), else
 * strips HTML via `extractHtmlPages` (moved here from bseFetcher.ts in
 * this PR — the fetcher imports it from here now), else refuses PDFs.
 *
 * `FilingCache` ingests once per filing, keyed by SHA-256: re-ingesting
 * the same hash returns the cached filing without re-hashing, so a
 * filing is fetched/parsed once. A different hash under the same URL is
 * a different filing and is ingested separately.
 *
 * NOT WIRED (C21): nothing fetches, stores or renders through this
 * module yet. It is the gate the D4 ingestion layer must call before
 * any quote may be displayed.
 */

import { createHash } from "node:crypto";
import type {
  FilingPage,
  FilingRecord,
  QuoteClaim,
  QuoteVerification,
} from "./types";

/** Lowercase hex SHA-256 of raw bytes. */
export function sha256Hex(bytes: string | Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** Whitespace-only normalization. Deterministic; preserves case and wording. */
export function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

export function isValidSha256Hex(value: string): boolean {
  return /^[0-9a-f]{64}$/.test(value);
}

/** Clause terminators: a quote must start at or right after one, and end
 *  at or right before one. `;` and `:` keep list items and labelling
 *  clauses ("guidance for FY27: revenue growth ...") quotable. */
const CLAUSE_TERMINATORS = new Set([".", "!", "?", ";", ":"]);

/** The PDF magic bytes at the head of the payload. Shared with the
 *  fetcher (rule 14 — one implementation of the check). */
export function looksLikePdf(bytes: Uint8Array): boolean {
  const head = new TextDecoder().decode(bytes.slice(0, 5));
  return head === "%PDF-";
}

/** Decode raw bytes to a string once (whitespace preserved). */
function decodeRaw(bytes: string | Uint8Array): string {
  return typeof bytes === "string" ? bytes : new TextDecoder().decode(bytes);
}

/**
 * Deterministic HTML → page text: tags stripped, script/style/head
 * dropped, block-end tags become a space between sentences, entities
 * decoded, whitespace collapsed. Moved here from bseFetcher.ts (C31):
 * the verifier owns the ONE extraction implementation; the fetcher
 * imports it from here (rule 14 — no second extractor).
 */
export function extractHtmlPages(html: string): FilingPage[] {
  const withoutNonText = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, " ")
    .replace(/<head\b[^>]*>[\s\S]*?<\/head\s*>/gi, " ")
    .replace(/<\/(p|div|br|li|tr|h[1-6])\s*>/gi, " ") // block ends → a space between sentences
    .replace(/<[^>]+>/g, " ");
  const text = normalizeWhitespace(
    withoutNonText
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'"),
  );
  return text.length > 0 ? [{ page: 1, text }] : [];
}

/**
 * The ONE deterministic bytes → page-text extraction (C31, rule 14).
 * Form-feed-separated stored text yields one page per `\f`; HTML bytes
 * are stripped by `extractHtmlPages`; PDF bytes yield NO pages — the
 * honest unavailable state (C1), never a fabricated page text.
 */
export function decodeFilingPages(rawBytes: string | Uint8Array): FilingPage[] {
  const text = decodeRaw(rawBytes);
  if (text.includes("\f")) {
    return text
      .split("\f")
      .map((t, i) => ({ page: i + 1, text: t }))
      .filter((p) => normalizeWhitespace(p.text).length > 0);
  }
  if (typeof rawBytes !== "string" && looksLikePdf(rawBytes)) {
    return [];
  }
  return extractHtmlPages(text);
}

/** True when a match `[start, end)` in `pageText` spans whole clauses
 *  (C31): it starts at a clause start — the page's first character, or
 *  right after a terminator — and ends at a clause end — the page's
 *  last character, on a terminator itself, or right before one. A
 *  word-fragment match (5% inside 15%, profitable inside unprofitable,
 *  a negation cut away) starts or ends mid-clause and is refused. */
function isWholeClauseMatch(pageText: string, start: number, end: number): boolean {
  // A clause start is the page's first character, a terminator directly
  // before the match, or the SPACE after a terminator ("FY27: revenue"
  // starts a clause — the space is the separator, the colon the boundary).
  const prev = pageText[start - 1] ?? "";
  const prev2 = pageText[start - 2] ?? "";
  const startsAtClause =
    start === 0 ||
    CLAUSE_TERMINATORS.has(prev) ||
    (prev === " " && CLAUSE_TERMINATORS.has(prev2));
  // A clause end is the page's end, a terminator right after the match,
  // or the match's own trailing terminator.
  const endsAtClause =
    end === pageText.length ||
    CLAUSE_TERMINATORS.has(pageText[end] ?? "") ||
    CLAUSE_TERMINATORS.has(pageText[end - 1] ?? "");
  return startsAtClause && endsAtClause;
}

/** All indices where `needle` occurs in `haystack`. */
function allIndicesOf(haystack: string, needle: string): number[] {
  const out: number[] = [];
  let i = haystack.indexOf(needle);
  while (i !== -1) {
    out.push(i);
    i = haystack.indexOf(needle, i + 1);
  }
  return out;
}

/**
 * Verify a quote claim against a filing, given the raw bytes as fetched.
 * Returns `verified` only when hash, page and verbatim quote all hold.
 */
export function verifyQuote(
  record: FilingRecord,
  rawBytes: string | Uint8Array,
  claim: QuoteClaim,
): QuoteVerification {
  if (!isValidSha256Hex(record.sha256) || sha256Hex(rawBytes) !== record.sha256) {
    return { status: "not_found", reason: "hash_mismatch", claim };
  }
  const extractedPages = decodeFilingPages(rawBytes);
  if (extractedPages.length === 0) {
    // No pages from real bytes: a PDF we cannot extract (honest
    // unavailable, C1) or bytes with no text at all (empty filing).
    const isPdf =
      typeof rawBytes === "string"
        ? rawBytes.startsWith("%PDF-")
        : looksLikePdf(rawBytes);
    return {
      status: "not_found",
      reason: isPdf ? "pdf_text_extraction_unavailable" : "empty_filing",
      claim,
    };
  }
  if (!Number.isInteger(claim.page) || claim.page < 1 || claim.page > extractedPages.length) {
    return { status: "not_found", reason: "page_out_of_range", claim };
  }
  const pageText = extractedPages.find((p) => p.page === claim.page);
  if (!pageText) {
    return { status: "not_found", reason: "page_out_of_range", claim };
  }
  const pageStr = normalizeWhitespace(pageText.text);
  const needle = normalizeWhitespace(claim.quote);
  if (needle.length === 0) {
    return { status: "not_found", reason: "quote_not_verbatim", claim };
  }
  const verifiedAt = allIndicesOf(pageStr, needle).find((start) =>
    isWholeClauseMatch(pageStr, start, start + needle.length),
  );
  if (verifiedAt === undefined) {
    return { status: "not_found", reason: "quote_not_verbatim", claim };
  }
  return {
    status: "verified",
    quote: claim.quote,
    page: claim.page,
    url: record.url,
    sha256: record.sha256,
    publishedAt: record.publishedAt,
    symbol: record.symbol,
    kind: record.kind,
  };
}

/**
 * Once-per-filing ingestion cache, keyed by SHA-256. `hashComputations`
 * counts real digest computations so cache-once is provable in tests.
 */
export class FilingCache {
  private readonly byHash = new Map<string, FilingRecord>();
  hashComputations = 0;

  get(sha256: string): FilingRecord | undefined {
    return this.byHash.get(sha256);
  }

  has(sha256: string): boolean {
    return this.byHash.has(sha256);
  }

  get size(): number {
    return this.byHash.size;
  }

  /**
   * Ingest a filing: hash the raw bytes, verify against the record, and
   * store once. Returns `{ cached: true }` when the hash was already
   * ingested (no re-hash, no overwrite — first filing stands).
   */
  ingest(record: FilingRecord, rawBytes: string | Uint8Array): { cached: boolean } {
    if (this.byHash.has(record.sha256)) {
      return { cached: true };
    }
    this.hashComputations += 1;
    if (sha256Hex(rawBytes) !== record.sha256) {
      // Fail closed: never cache bytes whose hash does not match.
      throw new Error("filings: raw bytes do not match the record sha256");
    }
    this.byHash.set(record.sha256, record);
    return { cached: false };
  }
}
