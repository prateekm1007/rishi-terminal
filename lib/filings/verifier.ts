/**
 * lib/filings/verifier — D4 deterministic quote + page verification.
 *
 * The verifier is pure and offline: the caller supplies the raw bytes
 * fetched from the filing URL. It performs, in order, fail-closed:
 *
 *   1. INTEGRITY — the SHA-256 of the raw bytes must equal the record's
 *      `sha256`. A mismatch refuses everything (hash_mismatch): a quote
 *      inside tampered bytes proves nothing about the filing.
 *   2. EXISTENCE — the filing must have at least one non-empty page and
 *      the claimed page must be a real page of it (page_out_of_range).
 *   3. VERBATIM — the claimed quote must appear, exactly, in that page's
 *      text. The only normalization is whitespace collapsing (runs of
 *      whitespace become one space, ends trimmed) — case, punctuation
 *      and wording must match. A paraphrase is `quote_not_verbatim`,
 *      never a fuzzy match. "Not found in filings" is a valid outcome.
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
  const nonEmptyPages = record.pages.filter((p) => normalizeWhitespace(p.text).length > 0);
  if (record.pages.length === 0 || nonEmptyPages.length === 0) {
    return { status: "not_found", reason: "empty_filing", claim };
  }
  if (!Number.isInteger(claim.page) || claim.page < 1 || claim.page > record.pages.length) {
    return { status: "not_found", reason: "page_out_of_range", claim };
  }
  const pageText = record.pages.find((p) => p.page === claim.page);
  if (!pageText) {
    return { status: "not_found", reason: "page_out_of_range", claim };
  }
  const needle = normalizeWhitespace(claim.quote);
  if (needle.length === 0 || !normalizeWhitespace(pageText.text).includes(needle)) {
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
