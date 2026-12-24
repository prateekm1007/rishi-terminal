// lib/ai/filingsClaim.ts (D4B-E2E) — THE chat-path filings gate.
//
// North Star (CONSTITUTION.md): "every claim quotes its filing — document
// URL, hash, publication date, exact quote and page, verified by code.
// Otherwise the UI says 'Not found in filings'."
//
// This module wires the EXISTING chat evidence assembly (lib/ai/evidence)
// to the D4 verifier core (lib/filings/verifier — verifyQuote), so a chat
// answer that references a filings claim can only ever render:
//
//   verified  → the citation (quote + page + URL + SHA-256 + publishedAt),
//               emitted as an evidence item the model may cite;
//   otherwise → "Not found in filings" — the first-class honest state.
//
// FAIL-CLOSED (C2/C20): no verified filing → no quote rendered, no
// fallback to unverified text. Every field derived from a would-be
// citation is suppressed together. "Not found in filings" is a VALID
// outcome, never an error.
//
// C18/C1 — the fail-closed stub at the boundary, labeled honestly: NO
// live filings source exists yet (D4 ingestion is blocked on a verified
// transcript/shareholding source and the NSE/BSE letter — D4A's NOT WIRED
// note; see FILINGS_DATA_PERMISSION in lib/licensing.ts). The production
// chat route therefore calls `buildFilingsClaimsEvidenceDeps()` with NO
// arguments: that returns the deps source whose verification outcome is
// ALWAYS `{ status: "not_found", reason: "no_filing_record" }` — the
// honest state, not a fabricated citation and not a thrown error. When a
// real ingestion layer exists it passes `{ filings, claims }`; only then
// does verifyQuote run. Nothing here fetches, stores or invents a filing.
//
// Purity: every function is pure — no I/O, no clocks, no randomness. The
// verifier (SHA-256 via node:crypto on caller-supplied bytes) is the only
// dependency and is itself deterministic. `buildFilingsClaimsEvidenceDeps`
// is a synchronous factory (no fetch), so the chat path adds zero latency
// and zero new failure modes; the deps slot is async-shaped only because
// EvidenceDeps passes it through the same await as news.

import { verifyQuote } from "@/lib/filings/verifier";
import type { FilingRecord, QuoteClaim, QuoteVerification } from "@/lib/filings/types";
import { NOT_FOUND_IN_FILINGS } from "@/lib/filings/types";
import type { AiEvidenceItem } from "@/lib/ai/schemas";

export { NOT_FOUND_IN_FILINGS };

/** One ingested filing plus the raw bytes as fetched (the verifier's
 *  integrity input — SHA-256 must equal `record.sha256`). */
export interface FilingsClaimSource {
  record: FilingRecord;
  rawBytes: string | Uint8Array;
}

/**
 * The gate's input contract: a full ingested source, OR the honest
 * absence of one (null, an empty object, a source with no record or no
 * bytes — all are the `no_filing_record` state, never a crash at this
 * trust boundary; rule 9/22: the ugly path is typed, not assumed away).
 */
export type FilingsClaimSourceInput = Partial<FilingsClaimSource> | null;

/** The result of gating one claim through the filings verifier:
 *  exactly `QuoteVerification`, extended with the no-source reason the
 *  chat boundary can produce (the live production state). */
export type ChatFilingsClaimResult =
  | { status: "not_found"; reason: "no_filing_record"; claim: QuoteClaim }
  | QuoteVerification;

/**
 * Verify one filings claim through the D4 gate. Fail-closed in order:
 *   1. no source, no record or no raw bytes (no ingestion exists — the
 *      live production state) → `not_found` / `no_filing_record`;
 *   2. otherwise the D4A verifier decides: hash_mismatch / empty_filing /
 *      page_out_of_range / quote_not_verbatim / verified.
 * Pure: same inputs → same result, always. A missing record is the
 * honest no-record state — never a crash, never a fabricated citation.
 */
export function verifyChatFilingsClaim(
  source: FilingsClaimSourceInput,
  claim: QuoteClaim,
): ChatFilingsClaimResult {
  if (!source?.record || source.rawBytes == null) {
    return { status: "not_found", reason: "no_filing_record", claim };
  }
  return verifyQuote(source.record, source.rawBytes, claim);
}

/**
 * The render rule (C20): the user-visible line for one gated claim.
 * Verified → the citation line. NOT verified → exactly the
 * "Not found in filings" sentence — no quote, no page, no URL, no hash,
 * no date. There is no third wording and no fallback to unverified text.
 * Pure and total over the result vocabulary.
 */
export function renderFilingsClaimForEvidence(result: ChatFilingsClaimResult): string {
  if (result.status === "verified") {
    return (
      `Verified filing quote: "${result.quote}" (page ${result.page} of the ` +
      `${result.kind.replace("_", " ")} published ${result.publishedAt}; ` +
      `document ${result.url}; integrity SHA-256 ${result.sha256}). ` +
      `Cite this item to quote the filing; copy the quote verbatim.`
    );
  }
  return `${NOT_FOUND_IN_FILINGS} — the claim could not be verified against any ingested filing.`;
}

/**
 * The evidence item for one gated claim — the ONLY surface through which
 * a filings quote may enter the chat loop's VERIFIED CONTEXT (the router
 * serializes evidence items; the grounding validator is the render gate
 * that rejects any number without a typed fact).
 *
 * Id contract (deterministic — same verification, same id):
 *   verified    → `filing:<symbol>:<sha256>:p<page>` (provenance-bearing,
 *                 the filing's identity IS the hash + page)
 *   not verified → `filing:<symbol>:none` (the honest absence state)
 *
 * The item carries NO typed numeric facts by design: a filing quote is
 * prose evidence, never a metric fact — it must never ground a number,
 * and a claim citing it stays qualitative (G3 context-only) unless the
 * number also matches a typed fact elsewhere in the package.
 */
export function buildFilingsEvidenceItem(
  symbol: string,
  result: ChatFilingsClaimResult,
): AiEvidenceItem {
  const sym = symbol.trim().toUpperCase();
  if (result.status === "verified") {
    return {
      id: `filing:${sym}:${result.sha256}:p${result.page}`,
      text: renderFilingsClaimForEvidence(result),
    };
  }
  return {
    id: `filing:${sym}:none`,
    text: renderFilingsClaimForEvidence(result),
  };
}

/** The deps shape consumed by lib/ai/evidence's `filingsClaims` slot. */
export interface FilingsClaimsEvidenceDeps {
  /** Ingested filings available to this request, each with its raw bytes.
   *  Empty/absent in production today (no ingestion — C18/C1 above). */
  filings: FilingsClaimSource[];
  /** The claims the chat path wants to reference, verified BEFORE they
   *  may be shown. */
  claims: QuoteClaim[];
}

/**
 * Build the per-request filings-claims pass for the evidence assembler.
 *
 * Production (the chat route) calls this with NO arguments: the honest
 * no-source state — every claim verifies to `not_found` /
 * `no_filing_record` and renders "Not found in filings". A future
 * ingestion layer supplies `{ filings, claims }`; the function stays
 * pure either way (it captures the inputs and verifies on demand).
 */
export function buildFilingsClaimsEvidenceDeps(
  source?: FilingsClaimsEvidenceDeps,
): (symbol: string) => AiEvidenceItem[] {
  const filings = source?.filings ?? [];
  const claims = source?.claims ?? [];
  return (symbol: string): AiEvidenceItem[] => {
    const sym = symbol.trim().toUpperCase();
    // No claims to reference: the symbol-level honest state, mirroring the
    // news:<symbol>:unavailable precedent — the package tells the model no
    // verified filing quote exists, so it can never invent one. This is
    // the LIVE production state (no ingestion, no claims pass).
    if (claims.length === 0) {
      return [buildFilingsEvidenceItem(sym, { status: "not_found", reason: "no_filing_record", claim: { quote: "", page: 0 } })];
    }
    // The first record whose symbol matches; a claim about a symbol with
    // no supplied record is not_found (never verified across symbols).
    const record = filings.find((f) => f.record.symbol.trim().toUpperCase() === sym) ?? null;
    return claims.map((claim) =>
      buildFilingsEvidenceItem(sym, verifyChatFilingsClaim(record, claim)),
    );
  };
}
