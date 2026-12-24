/**
 * lib/filings/ingest — D4B filing ingestion (byte-level, fail-closed).
 *
 * The caller fetches the raw bytes (network lives at the edge, never in
 * this module — C18: upstream-down must be testable without a socket).
 * This module turns bytes into a cached `FilingRecord` and verifies
 * quote claims against it through `lib/filings/verifier.ts`.
 *
 * NOT WIRED (C21): no fetcher, route, or store calls this yet. The fetch
 * adapter (NSE/BSE announcement source, concall transcript PDFs,
 * shareholding filings) is BLOCKED pending source verification — URLs
 * are taken as caller input, never invented here. Permission basis:
 * FILINGS_DATA_PERMISSION in lib/licensing.ts (founder-confirmed).
 */

import { isValidSha256Hex, normalizeWhitespace, sha256Hex } from "./verifier";
import type { FilingCache } from "./verifier";
import type { FilingPage, FilingRecord, QuoteClaim, QuoteVerification } from "./types";

export interface FilingFetchInput {
  symbol: string;
  kind: FilingRecord["kind"];
  /** Caller-supplied filing URL (http/https). Never invented here. */
  url: string;
  /** Filing publication date, ISO calendar date (YYYY-MM-DD). */
  publishedAt: string;
  /** Raw bytes as fetched; `null` when the upstream was down. */
  rawBytes: string | Uint8Array | null;
  pages: FilingPage[];
}

export type IngestResult =
  | { status: "ingested"; cached: boolean; record: FilingRecord }
  | { status: "refused"; reason: "upstream_down" | "invalid_input" | "empty_filing" };

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function isValidInput(input: FilingFetchInput): boolean {
  if (typeof input.symbol !== "string" || input.symbol.trim().length === 0) return false;
  if (input.kind !== "concall_transcript" && input.kind !== "shareholding") return false;
  try {
    const u = new URL(input.url);
    if (u.protocol !== "https:" && u.protocol !== "http:") return false;
  } catch {
    return false;
  }
  if (!ISO_DATE.test(input.publishedAt) || Number.isNaN(Date.parse(input.publishedAt))) return false;
  if (!Array.isArray(input.pages)) return false;
  return input.pages.every(
    (p) => Number.isInteger(p.page) && p.page >= 1 && typeof p.text === "string",
  );
}

/**
 * Ingest one filing. Upstream-down (`rawBytes: null`) refuses without
 * caching anything. Empty filings refuse without caching. A hash is
 * computed from the bytes, so the cache's hash check holds by
 * construction; re-ingesting the same hash returns `cached: true`.
 */
export function ingestFiling(cache: FilingCache, input: FilingFetchInput): IngestResult {
  if (input.rawBytes === null || input.rawBytes === undefined) {
    return { status: "refused", reason: "upstream_down" };
  }
  if (!isValidInput(input)) {
    return { status: "refused", reason: "invalid_input" };
  }
  if (input.pages.length === 0 || input.pages.every((p) => p.text.trim().length === 0)) {
    return { status: "refused", reason: "empty_filing" };
  }
  const record: FilingRecord = {
    symbol: input.symbol,
    kind: input.kind,
    url: input.url,
    sha256: sha256Hex(input.rawBytes),
    publishedAt: input.publishedAt,
    pages: [...input.pages].sort((a, b) => a.page - b.page),
  };
  const { cached } = cache.ingest(record, input.rawBytes);
  return { status: "ingested", cached, record };
}

/**
 * Verify quote claims against an ingested record's pages. Each claim is
 * independently fail-closed; `"Not found in filings"` outcomes are
 * returned as `not_found` results, never thrown. The hash gate binds the
 * raw bytes to the record; the verbatim check binds the quote to the
 * ingested page text (the authoritative copy for an ingested record).
 */
export function verifyClaims(
  record: FilingRecord,
  rawBytes: string | Uint8Array,
  claims: readonly QuoteClaim[],
): QuoteVerification[] {
  const hashOk = isValidSha256Hex(record.sha256) && sha256Hex(rawBytes) === record.sha256;
  return claims.map((claim): QuoteVerification => {
    if (!hashOk) return { status: "not_found", reason: "hash_mismatch", claim };
    const page = record.pages.find((p) => p.page === claim.page);
    if (!page || !Number.isInteger(claim.page) || claim.page < 1) {
      return { status: "not_found", reason: "page_out_of_range", claim };
    }
    const pageText = normalizeWhitespace(page.text);
    const needle = normalizeWhitespace(claim.quote);
    let idx = needle.length > 0 ? pageText.indexOf(needle) : -1;
    while (idx !== -1) {
      const before = pageText[idx - 1] ?? "";
      const after = pageText[idx + needle.length] ?? "";
      // Whole-word match only — a fragment inside a longer token (5%
      // inside 15%) is not a verbatim quote.
      if (!/[A-Za-z0-9]/.test(before) && !/[A-Za-z0-9]/.test(after)) {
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
      idx = pageText.indexOf(needle, idx + 1);
    }
    return { status: "not_found", reason: "quote_not_verbatim", claim };
  });
}
