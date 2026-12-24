/**
 * lib/filings/claimGate — D4B (E2E wiring): the FAIL-CLOSED filings-claim
 * gate for the chat path (app/api/chat/route.ts).
 *
 * The North Star (CONSTITUTION.md): every claim about a filing quotes its
 * filing — document URL, hash, publication date, exact quote and page,
 * VERIFIED BY CODE. Otherwise the UI says "Not found in filings".
 *
 * Where this sits in the loop: AFTER the AI router produced its answer
 * (claims already grounded against the evidence package by
 * lib/ai/evidence.validateGrounding), the chat route runs this gate over
 * the answer's claims. A claim that cites a FILING evidence id
 * (`filing:<SYMBOL>:<sha256-prefix-16>`, built by
 * lib/filings/evidence.buildFilingEvidenceItem) is a filing-derived
 * claim: the gate demands the D4A verifier's VERIFIED result for that
 * filing, keyed by the very id the claim cites. Anything less refuses
 * the claim: it is dropped from the validated set and disclosed with
 * the exact North-Star refusal — "Not found in filings" — which is a
 * VALID outcome, never an error (C1/C2). The reply itself still
 * succeeds honestly: a refused claim downgrades the answer exactly like
 * a grounding validation failure does (atomic claims, U6 precedent).
 *
 * "No filings data source wired yet" is the honest steady state (C21):
 * D4A shipped the pure verifier with no fetcher and no store, so
 * collectFilingsInScope (lib/filings/scope.ts) returns [] and the
 * verification map is empty — every filing-derived claim is refused
 * fail-closed. No filing record is ever fabricated to make the path
 * look alive.
 *
 * Pure and offline: no I/O, no clocks, no randomness, no network — the
 * verifier (lib/filings/verifier) is pure too, so this gate adds ZERO
 * spend and ZERO new request-path calls. Spend/quota/rate-limit paths
 * are untouched by construction (this module never imports them).
 */

import { NOT_FOUND_IN_FILINGS } from "./types";
import type { QuoteVerification } from "./types";
import type { AiClaim } from "@/lib/ai/schemas";

/** The evidence-id prefix of a filing-derived item
 *  (lib/filings/evidence.buildFilingEvidenceItem). */
export const FILING_EVIDENCE_ID_PREFIX = "filing:";

/** The verified branch of the D4A verifier's closed result vocabulary. */
export type VerifiedFilingQuote = Extract<QuoteVerification, { status: "verified" }>;

/** A filing claim refused by this gate — disclosed to the user, never
 *  displayed as verified, never an error. */
export interface RefusedFilingClaim {
  claim: string;
  evidenceId: string;
  /** The honest refusal — exactly NOT_FOUND_IN_FILINGS. */
  refusal: typeof NOT_FOUND_IN_FILINGS;
}

export interface FilingsGateResult {
  /** Claims that may be displayed as validated. Filing-derived claims
   *  appear here ONLY with their verification attached (filingsQuote);
   *  every other claim passes through untouched (this gate is
   *  filings-only — numeric grounding already happened in
   *  validateGrounding). Input claims are never mutated. */
  claims: AiClaim[];
  /** Filing-derived claims refused by this gate (disclosed, dropped). */
  refused: RefusedFilingClaim[];
  /** True when at least one claim was refused — the caller must
   *  downgrade the answer's verified state (atomic honesty). */
  anyRefused: boolean;
}

/** Does this evidence id cite a filing item? (closed prefix check) */
export function isFilingEvidenceId(id: string): boolean {
  return id.startsWith(FILING_EVIDENCE_ID_PREFIX);
}

/**
 * Run the filings claim gate over the answer's claims.
 *
 * `filingsByKey` maps the filing evidence id (the id the claim cites) to
 * the VERIFIED quote result for that filing — the SAME verifications the
 * route's evidence package was built from (a verified item enters the
 * package and its result enters this map together, or neither does). A
 * missing entry, or any entry that is not status "verified", refuses the
 * claim: only the verifier's verified result ever passes.
 *
 * Deterministic and total: same inputs → same outputs; never throws;
 * never mutates the input array or its claims (fresh objects out).
 */
export function gateFilingsClaims(
  claims: readonly AiClaim[],
  filingsByKey?: ReadonlyMap<string, VerifiedFilingQuote>,
): FilingsGateResult {
  const byKey = filingsByKey ?? new Map<string, VerifiedFilingQuote>();
  const out: AiClaim[] = [];
  const refused: RefusedFilingClaim[] = [];
  for (const claim of claims) {
    const filingIds = claim.evidenceIds.filter(isFilingEvidenceId);
    if (filingIds.length === 0) {
      out.push(claim); // not a filing claim — untouched, pure pass-through
      continue;
    }
    // A filing-derived claim: EVERY filing id it cites must carry a
    // VERIFIED result. One missing/unverified id refuses the whole
    // claim (atomic claims — the same rule validateGrounding applies).
    let firstVerified: VerifiedFilingQuote | null = null;
    for (const id of filingIds) {
      const v = byKey.get(id);
      if (!v || v.status !== "verified") {
        firstVerified = null;
        break;
      }
      if (!firstVerified) firstVerified = v;
    }
    if (!firstVerified) {
      refused.push({
        claim: claim.claim,
        evidenceId: filingIds[0],
        refusal: NOT_FOUND_IN_FILINGS,
      });
      continue;
    }
    // Verified: the claim passes WITH the verification attached — the
    // North-Star provenance (quote, page, url, sha256, publishedAt,
    // symbol, kind) rides the claim to the UI. Fresh object; the model
    // can never populate this field (it is not in the model's output
    // schema — StructuredModelOutputSchema — only the gate sets it).
    out.push({
      ...claim,
      filingsQuote: {
        quote: firstVerified.quote,
        page: firstVerified.page,
        url: firstVerified.url,
        sha256: firstVerified.sha256,
        publishedAt: firstVerified.publishedAt,
        symbol: firstVerified.symbol,
        kind: firstVerified.kind,
      },
    });
  }
  return { claims: out, refused, anyRefused: refused.length > 0 };
}

// ── the user-facing disclosures (the wire's groundingRejections) ───────────

/** The disclosure for a claim THIS gate refused. Deterministic wording. */
export function filingRefusalDisclosure(r: RefusedFilingClaim): string {
  return (
    `filings verification: ${JSON.stringify(r.claim)} cites ${r.evidenceId} — ` +
    `${NOT_FOUND_IN_FILINGS} (the claim was refused and is not displayed as verified)`
  );
}

/**
 * The closed-prefix scanner for filing ids inside the grounding
 * validator's rejection strings. The only route-visible trace of a model
 * citation that grounding refused as an UNKNOWN id (no verified filing
 * quote was in scope) is the rejection text itself; the id charset is
 * the canonical symbol charset plus the hex sha prefix. Fail-closed
 * direction: a missed scan only leaves the validator's own rejection
 * visible; an over-match only adds an honest "Not found in filings" for
 * a filing-shaped id that is indeed not in scope.
 */
const FILING_ID_IN_TEXT_RE = /filing:[A-Za-z0-9&_/=-]+(?::[A-Za-z0-9&_/=-]+)*/g;

export function filingIdsInRejections(rejections: readonly string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const r of rejections) {
    for (const m of r.matchAll(FILING_ID_IN_TEXT_RE)) {
      if (!seen.has(m[0])) {
        seen.add(m[0]);
        out.push(m[0]);
      }
    }
  }
  return out;
}

/** The disclosure for a filing id the model cited that no verified
 *  filing quote in scope backs (grounding refused it as unknown). */
export function unknownFilingIdDisclosure(id: string): string {
  return (
    `filings verification: ${id} — ${NOT_FOUND_IN_FILINGS} ` +
    `(no verified filing quote was in scope for this request)`
  );
}
