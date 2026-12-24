/**
 * lib/filings/scope — D4B: what verified filing quotes a chat request
 * holds.
 *
 * The chat route needs exactly ONE thing from the filings domain: for
 * each filing record in scope for the current request, the D4A
 * verifier's VERIFIED quote results — the same results that build the
 * citable evidence items (lib/filings/evidence.buildFilingEvidenceItem).
 * This module is that ONE seam.
 *
 * NOT WIRED (C21, honest steady state): D4A shipped the pure verifier
 * (lib/filings/verifier — hash/page/verbatim, fail-closed) with NO
 * fetcher and NO store, and no raw bytes ride a request today. The D4
 * ingestion layer does not exist yet (the NSE/BSE letter is pending
 * archive — FILINGS_DATA_PERMISSION in lib/licensing.ts, recorded in
 * #468). Until it does, EVERY request holds zero verified filing
 * quotes and this returns [] — the claim gate
 * (lib/filings/claimGate.gateFilingsClaims) then refuses every
 * filing-derived claim with "Not found in filings" (a VALID outcome,
 * never an error). No filing record, no raw bytes and no quote claim is
 * ever fabricated here to make the path look alive.
 *
 * Pure and offline: no I/O, no clocks, no randomness, no network — zero
 * spend, zero quota interaction. When the ingestion layer lands, it
 * supplies (record, rawBytes, quoteClaims) through verifyQuote HERE;
 * the evidence items, the verification map, the gate and the wire shape
 * all stay as they are.
 */

import type { FilingRecord, QuoteVerification } from "./types";
import { verifyQuote } from "./verifier";
import type { VerifiedFilingQuote } from "./claimGate";

/** One filing in scope: the record plus the raw bytes it was fetched as
 *  (the verifier's integrity input) and the quote claims extracted from
 *  it. All three come from the SAME source — a future ingestion layer
 *  that actually holds fetched filings. Nothing here fetches. */
export interface FilingInScope {
  record: FilingRecord;
  rawBytes: string | Uint8Array;
  quoteClaims: ReadonlyArray<{ quote: string; page: number }>;
}

/**
 * The verified quotes for the filings in scope for one chat request.
 * Deterministic, offline, fail-closed: a filing contributes its VERIFIED
 * results only (the D4A verifier decides — hash first, then page, then
 * verbatim); a hash_mismatch / empty_filing / page_out_of_range /
 * quote_not_verbatim result contributes NOTHING ("Not found in filings"
 * is the honest outcome, never an error).
 */
export function verifiedQuotesFor(filings: readonly FilingInScope[]): VerifiedFilingQuote[] {
  const out: VerifiedFilingQuote[] = [];
  for (const { record, rawBytes, quoteClaims } of filings) {
    for (const claim of quoteClaims) {
      const v: QuoteVerification = verifyQuote(record, rawBytes, claim);
      if (v.status === "verified") out.push(v);
    }
  }
  return out;
}

/**
 * The filing records in scope for one chat request. NOT WIRED (C21):
 * returns [] until a real filings source exists — the steady state is
 * the empty scope, and the claim gate refuses fail-closed on it.
 */
export function collectFilingsInScope(): FilingInScope[] {
  return [];
}
