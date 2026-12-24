/**
 * lib/filings/types — D4 filing record and quote-verification vocabulary.
 *
 * North Star (CONSTITUTION.md): every claim quotes its filing — document
 * URL, hash, publication date, exact quote and page, verified by code.
 * Otherwise the UI says "Not found in filings".
 *
 * This module is types only. NOT WIRED (C21): no ingestion, no route and
 * no live source reads these types yet. The first reader is the D4
 * ingestion layer, which does not exist until a transcript/shareholding
 * source is verified and the NSE/BSE letter is archived (see
 * FILINGS_DATA_PERMISSION in lib/licensing.ts — "Founder-confirmed;
 * letter pending archive", recorded in #468).
 */

/** What kind of primary filing a record describes. */
export type FilingKind = "concall_transcript" | "shareholding";

/**
 * One ingested filing, identified by provenance, never by a bare URL.
 * `sha256` is the lowercase hex digest of the raw bytes as fetched;
 * `publishedAt` is the filing's publication date (ISO calendar date).
 */
export interface FilingRecord {
  symbol: string;
  kind: FilingKind;
  url: string;
  sha256: string;
  publishedAt: string;
  /** Page texts in page order. `pages[i]` is page `i + 1`. */
  pages: FilingPage[];
}

export interface FilingPage {
  /** 1-based page number. */
  page: number;
  text: string;
}

/** A claim to verify: an exact quote allegedly on an exact page. */
export interface QuoteClaim {
  quote: string;
  page: number;
}

/** Why a quote was not verified. All are honest "not found" states. */
export type QuoteNotFoundReason =
  | "hash_mismatch"
  | "empty_filing"
  | "page_out_of_range"
  | "quote_not_verbatim"
  /** C31: the hashed bytes are a PDF and this tree has no PDF text
   *  extractor — page text is never invented (C1 honest unavailable). */
  | "pdf_text_extraction_unavailable";

export type QuoteVerification =
  | {
      status: "verified";
      /** The quote as claimed, verbatim in the filing page. */
      quote: string;
      /** 1-based page the quote was found on. */
      page: number;
      url: string;
      sha256: string;
      publishedAt: string;
      symbol: string;
      kind: FilingKind;
    }
  | {
      status: "not_found";
      reason: QuoteNotFoundReason;
      /** The claim that failed, echoed back for disclosure. */
      claim: QuoteClaim;
    };

export const NOT_FOUND_IN_FILINGS = "Not found in filings" as const;
