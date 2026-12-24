/**
 * lib/filings/evidence — D4B (E2E wiring): the adapter between the D4A
 * verifier's results and the two consumers that must gate on them:
 *
 *   - the chat grounding loop (lib/ai/evidence AiEvidenceItem): a
 *     verified filing quote becomes a citable evidence item with a
 *     deterministic id, so the model can quote the filing and the
 *     server can validate the citation;
 *   - the intelligence event model (lib/intelligence/events.ts): the
 *     FILING event projection (B-32: GUIDANCE/FILING existed in
 *     EVENT_CATEGORIES with no producer — the producer lives in
 *     events.ts, this module supplies its input vocabulary).
 *
 * Rules embodied (CONSTITUTION C1/C2/C21):
 *   - FAIL-CLOSED: no evidence item without a VERIFIED QuoteVerification.
 *     A hash_mismatch / page_out_of_range / quote_not_verbatim result
 *     yields null — "Not found in filings", which is a VALID outcome
 *     (NOT_FOUND_IN_FILINGS), never an error and never an item.
 *   - PURE: no I/O, no clocks, no randomness — same inputs, same
 *     outputs (the verifier's own guarantee, preserved here).
 *   - NO NEW SPEND: nothing here fetches anything. The filing record
 *     must be supplied by a caller that already holds it (D4A ships no
 *     fetcher/store; until the D4 ingestion layer exists, the chat
 *     route has no filing records in scope and every filing claim is
 *     refused — the honest wiring, C21 NOT WIRED noted in the route).
 *   - a quote fact is QUALITATIVE evidence: the item carries NO typed
 *     numeric facts (facts: []). The grounding validator's numeric
 *     machinery never applies to it; a quote claim is validated by id
 *     citation plus the verifier's own result, not by number matching.
 */

import type { FilingRecord, QuoteVerification } from "./types";
import { isValidSha256Hex } from "./verifier";
import type { AiEvidenceItem } from "@/lib/ai/schemas";

/** The event field for one filing arrival: `filing:<sha256-prefix-16>`.
 *  Collision-free by construction: the prefix of a SHA-256 over distinct
 *  raw bytes (the same argument as the verifier's cache key, bounded to
 *  16 hex chars to keep the field readable). */
export const FILING_EVENT_FIELD_PREFIX = "filing:";

export function filingEventField(record: { sha256: string }): string {
  return `${FILING_EVENT_FIELD_PREFIX}${record.sha256.slice(0, 16)}`;
}

/** The deterministic event id for one filing arrival. Same shape as the
 *  A3 projection's `evt:<CATEGORY>:<changeId>` vocabulary — the filing's
 *  changeId-equivalent is its sha256 (unique per distinct raw bytes). */
export function filingEventId(record: { sha256: string }): string {
  return `evt:FILING:${record.sha256}`;
}

/**
 * The verified-quote predicate: the ONLY state that may become an event
 * or an evidence item. Narrowing helper — total over the closed
 * QuoteVerification vocabulary, never improvised.
 */
export function isVerifiedQuote(v: QuoteVerification): v is Extract<QuoteVerification, { status: "verified" }> {
  return v.status === "verified";
}

/**
 * The D4B event-input vocabulary: what a FILING producer needs from a
 * filing + its verified quote. `observedAt` is null by construction (a
 * filing carries a publication date, not an upstream observation clock
 * — the projection records it verbatim and never fabricates a time).
 */
export interface FilingEventInput {
  record: FilingRecord;
  verification: QuoteVerification;
}

/**
 * Build the citable evidence item for ONE verified filing quote, or
 * null fail-closed. The item's id is deterministic:
 *   `filing:<SYMBOL>:<sha256-prefix-16>`
 * — the model cites it like any other evidence id, and the server's
 * grounding validation accepts it exactly like the canonical stock ids.
 * The text carries the FULL North-Star provenance (url, page, quote,
 * publishedAt, sha256) so any rendered citation is self-describing.
 *
 * The item carries NO typed numeric facts: a quote is not a number, and
 * the numeric assertion machinery must not be applicable to it.
 */
export function buildFilingEvidenceItem(
  record: FilingRecord,
  verification: QuoteVerification,
): AiEvidenceItem | null {
  if (verification.status !== "verified") return null;
  if (!isValidSha256Hex(record.sha256)) return null;
  if (verification.sha256 !== record.sha256) return null;
  if (verification.symbol !== record.symbol) return null;
  return {
    id: `filing:${record.symbol}:${record.sha256.slice(0, 16)}`,
    text:
      `primary-filing quote (${record.kind}, verified verbatim): ` +
      `"${verification.quote}" — page ${verification.page} of ${record.url}, ` +
      `published ${record.publishedAt}, sha256 ${record.sha256}`,
    facts: [],
  };
}
