/**
 * D4B-E2E — wire the chat path to the filings verifier, fail-closed.
 *
 * C21 (user path): a chat answer that references a filings claim renders
 * EITHER the verified filing citation (quote + page + URL + SHA-256 +
 * publication date — only after verifyQuote passed) OR the first-class
 * "Not found in filings" state. NEVER an unverified quote. Production
 * caller: app/api/chat/route.ts (the evidence-assembly boundary feeds
 * lib/ai/router's VERIFIED CONTEXT; the router's grounding validator is
 * the render gate). The full chat route needs provider secrets; the E2E
 * run in this file therefore stops at the evidence-assembly boundary —
 * the same boundary the route's step 6 drives — and says so (C1).
 *
 * C18 (upstream down): no live filings source exists yet (ingestion is
 * BLOCKED on a verified source — D4A's NOT WIRED note). The honest state
 * at the boundary is the fail-closed stub: claim in, not_found out,
 * unless a real FilingRecord + raw bytes are supplied — then and only
 * then does verifyQuote run.
 *
 * C20 (whole payload): when a claim is not verified, every field derived
 * from the would-be citation is suppressed — the item carries NO quote,
 * NO page, NO url/sha256/publishedAt, and the events projection carries
 * no `filing` field.
 *
 * Rule 21 fail-first: on the unwired tree (commit 2370ef9) this file
 * fails at import — lib/ai/filingsClaim does not exist — which is the
 * RED proof for a new contract module (the PA1/A3 precedent).
 */
import { describe, expect, it } from "vitest";
import { sha256Hex } from "@/lib/filings/verifier";
import type { FilingRecord } from "@/lib/filings/types";
import {
  verifyChatFilingsClaim,
  renderFilingsClaimForEvidence,
  buildFilingsEvidenceItem,
  NOT_FOUND_IN_FILINGS,
} from "@/lib/ai/filingsClaim";
import {
  filingCitationOf,
  projectEvent,
  projectEvents,
  EVENT_CATEGORIES,
  type IntelligenceEvent,
} from "@/lib/intelligence/events";
import type { StateLogRow } from "@/lib/intelligence/stateLog";

// ── the fixture (deterministic; hash computed from the raw bytes) ──────────

const PAGE_TEXT = [
  "Management guidance for FY27: revenue growth of 12 to 14 percent.",
  "Promoter holding increased to 58.2 percent in the quarter.",
];
const RAW_BYTES = PAGE_TEXT.join("\n");

function makeRecord(overrides: Partial<FilingRecord> = {}): FilingRecord {
  return {
    symbol: "TCS",
    kind: "concall_transcript",
    url: "https://example.invalid/filings/tcs-q4.pdf",
    sha256: sha256Hex(RAW_BYTES),
    publishedAt: "2026-12-01",
    pages: [
      { page: 1, text: PAGE_TEXT[0] },
      { page: 2, text: PAGE_TEXT[1] },
    ],
    ...overrides,
  };
}

const VERBATIM_CLAIM = { quote: "revenue growth of 12 to 14 percent", page: 1 };

// ── the gate: verified → citation; anything else → not_found ───────────────

describe("D4B-E2E — verifyChatFilingsClaim (the chat-path filings gate)", () => {
  it("verified: a verbatim quote on the right page of hash-matching bytes carries the full citation", () => {
    const result = verifyChatFilingsClaim(
      { record: makeRecord(), rawBytes: RAW_BYTES },
      VERBATIM_CLAIM,
    );
    expect(result.status).toBe("verified");
    if (result.status !== "verified") return;
    expect(result.quote).toBe(VERBATIM_CLAIM.quote);
    expect(result.page).toBe(1);
    expect(result.url).toBe("https://example.invalid/filings/tcs-q4.pdf");
    expect(result.sha256).toBe(sha256Hex(RAW_BYTES));
    expect(result.publishedAt).toBe("2026-12-01");
    expect(result.symbol).toBe("TCS");
    expect(result.kind).toBe("concall_transcript");
  });

  it("fail-closed stub (C18/C1): no filings source supplied → not_found, the honest state", () => {
    // Ingestion does not exist: the production chat route calls the gate
    // with NO record (see app/api/chat/route.ts). The honest state is
    // not_found — never a fabricated citation, never an error thrown.
    const result = verifyChatFilingsClaim(null, VERBATIM_CLAIM);
    expect(result).toEqual({
      status: "not_found",
      reason: "no_filing_record",
      claim: VERBATIM_CLAIM,
    });
  });

  it("missing filing record (empty source map) → not_found", () => {
    const result = verifyChatFilingsClaim({}, VERBATIM_CLAIM);
    expect(result.status).toBe("not_found");
    if (result.status === "not_found") expect(result.reason).toBe("no_filing_record");
  });

  it("hash mismatch → not_found (tampered bytes prove nothing)", () => {
    const result = verifyChatFilingsClaim(
      { record: makeRecord(), rawBytes: "tampered bytes: revenue growth of 12 to 14 percent" },
      VERBATIM_CLAIM,
    );
    expect(result.status).toBe("not_found");
    if (result.status === "not_found") expect(result.reason).toBe("hash_mismatch");
  });

  it("wrong page (out of range) → not_found", () => {
    const result = verifyChatFilingsClaim(
      { record: makeRecord(), rawBytes: RAW_BYTES },
      { quote: VERBATIM_CLAIM.quote, page: 3 },
    );
    expect(result.status).toBe("not_found");
    if (result.status === "not_found") expect(result.reason).toBe("page_out_of_range");
  });

  it("real quote on the wrong existing page → not_found (page-anchored, verbatim)", () => {
    const result = verifyChatFilingsClaim(
      { record: makeRecord(), rawBytes: RAW_BYTES },
      { quote: "Promoter holding increased to 58.2 percent", page: 1 },
    );
    expect(result.status).toBe("not_found");
    if (result.status === "not_found") expect(result.reason).toBe("quote_not_verbatim");
  });

  it("non-verbatim paraphrase → not_found, never a fuzzy match", () => {
    const result = verifyChatFilingsClaim(
      { record: makeRecord(), rawBytes: RAW_BYTES },
      { quote: "revenue will grow by 12-14%", page: 1 },
    );
    expect(result.status).toBe("not_found");
    if (result.status === "not_found") expect(result.reason).toBe("quote_not_verbatim");
  });

  it("empty quote → not_found", () => {
    const result = verifyChatFilingsClaim(
      { record: makeRecord(), rawBytes: RAW_BYTES },
      { quote: "", page: 1 },
    );
    expect(result.status).toBe("not_found");
    if (result.status === "not_found") expect(result.reason).toBe("quote_not_verbatim");
  });
});

// ── the render rule (C20 whole-payload suppression) ────────────────────────

describe("D4B-E2E — renderFilingsClaimForEvidence (fail-closed render)", () => {
  it("verified → the citation line carries quote, page and provenance", () => {
    const line = renderFilingsClaimForEvidence(
      verifyChatFilingsClaim({ record: makeRecord(), rawBytes: RAW_BYTES }, VERBATIM_CLAIM),
    );
    expect(line).toContain('"revenue growth of 12 to 14 percent"');
    expect(line).toContain("page 1");
    expect(line).toContain("https://example.invalid/filings/tcs-q4.pdf");
    expect(line).toContain(sha256Hex(RAW_BYTES));
    expect(line).toContain("2026-12-01");
    expect(line).toContain("Verified filing quote");
  });

  it("NOT verified → renders exactly 'Not found in filings' — no quote, no page, no provenance", () => {
    for (const result of [
      verifyChatFilingsClaim(null, VERBATIM_CLAIM), // no source (the live route state)
      verifyChatFilingsClaim({}, VERBATIM_CLAIM), // no record
      verifyChatFilingsClaim(
        { record: makeRecord(), rawBytes: "tampered bytes with the quote inside" },
        VERBATIM_CLAIM,
      ), // hash mismatch
      verifyChatFilingsClaim(
        { record: makeRecord(), rawBytes: RAW_BYTES },
        { quote: VERBATIM_CLAIM.quote, page: 9 },
      ), // page out of range
      verifyChatFilingsClaim(
        { record: makeRecord(), rawBytes: RAW_BYTES },
        { quote: "revenue will grow by 12-14%", page: 1 },
      ), // paraphrase
      verifyChatFilingsClaim(
        { record: makeRecord(), rawBytes: RAW_BYTES },
        { quote: "", page: 1 },
      ), // empty quote
    ]) {
      const line = renderFilingsClaimForEvidence(result);
      // C20: the whole rendered payload suppresses every citation field.
      expect(line).toBe(`${NOT_FOUND_IN_FILINGS} — the claim could not be verified against any ingested filing.`);
      expect(line).not.toContain("revenue growth");
      expect(line).not.toContain("page 1");
      expect(line).not.toContain("tcs-q4.pdf");
      expect(line).not.toContain("sha256");
    }
  });
});

// ── the evidence item (the chat loop's citable surface) ────────────────────

describe("D4B-E2E — buildFilingsEvidenceItem (the VERIFIED CONTEXT item)", () => {
  it("verified → a deterministic id + the citation text; the model may cite it", () => {
    const item = buildFilingsEvidenceItem(
      "TCS",
      verifyChatFilingsClaim({ record: makeRecord(), rawBytes: RAW_BYTES }, VERBATIM_CLAIM),
    );
    expect(item.id).toBe(`filing:TCS:${sha256Hex(RAW_BYTES)}:p1`);
    expect(item.text).toContain("Verified filing quote");
    expect(item.text).toContain('"revenue growth of 12 to 14 percent"');
    // qualitative item: NO typed numeric facts (a filing quote is prose
    // evidence, never a metric fact — it must never ground a number).
    expect(item.facts).toBeUndefined();
  });

  it("NOT verified → the deterministic not-found item with NO citation fields (C20)", () => {
    const item = buildFilingsEvidenceItem(
      "TCS",
      verifyChatFilingsClaim(null, VERBATIM_CLAIM),
    );
    expect(item.id).toBe("filing:TCS:none");
    expect(item.text).toContain(NOT_FOUND_IN_FILINGS);
    expect(item.text).not.toContain("revenue growth");
    expect(item.text).not.toContain("tcs-q4.pdf");
    expect(item.facts).toBeUndefined();
  });

  it("deterministic: same verification in → byte-identical item out", () => {
    const a = buildFilingsEvidenceItem(
      "TCS",
      verifyChatFilingsClaim({ record: makeRecord(), rawBytes: RAW_BYTES }, VERBATIM_CLAIM),
    );
    const b = buildFilingsEvidenceItem(
      "TCS",
      verifyChatFilingsClaim({ record: makeRecord(), rawBytes: RAW_BYTES }, VERBATIM_CLAIM),
    );
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});

// ── the events extension (GUIDANCE/FILING may carry a verified citation) ───

const ROW = (over: Partial<StateLogRow> = {}): StateLogRow => ({
  changeId: "c".repeat(64),
  entity: "stock:TCS",
  field: "price",
  observedAt: "2026-12-23T04:07:00.000Z",
  recordedAt: "2026-12-23T04:07:12.000Z",
  source: "nse",
  unit: "inr",
  sourceState: "live",
  oldValue: 1000,
  newValue: 1060,
  ...over,
});

describe("D4B-E2E — events: the optional verified-filing citation field", () => {
  it("filingCitationOf: verified → the citation object typed from lib/filings/types", () => {
    const verified = verifyChatFilingsClaim(
      { record: makeRecord(), rawBytes: RAW_BYTES },
      VERBATIM_CLAIM,
    );
    const citation = filingCitationOf(verified);
    expect(citation).toEqual({
      url: "https://example.invalid/filings/tcs-q4.pdf",
      sha256: sha256Hex(RAW_BYTES),
      publishedAt: "2026-12-01",
      page: 1,
      quote: "revenue growth of 12 to 14 percent",
      status: "verified",
    });
  });

  it("filingCitationOf: not_found → undefined (no citation field can exist)", () => {
    expect(
      filingCitationOf(verifyChatFilingsClaim(null, VERBATIM_CLAIM)),
    ).toBeUndefined();
    expect(
      filingCitationOf(
        verifyChatFilingsClaim(
          { record: makeRecord(), rawBytes: "tampered" },
          VERBATIM_CLAIM,
        ),
      ),
    ).toBeUndefined();
  });

  it("projectEvent stays closed: no new category, no mapping added, projection unchanged for unmapped fields", () => {
    // The MINIMAL extension rule: EVENT_CATEGORIES and the field→category
    // table are untouched — GUIDANCE/FILING were already in the closed
    // vocabulary; D4B adds NO producer for them (a mapping without a
    // producer is a lie about coverage).
    expect([...EVENT_CATEGORIES]).toContain("GUIDANCE");
    expect([...EVENT_CATEGORIES]).toContain("FILING");
    expect(projectEvent(ROW({ field: "guidance" }))).toBeNull(); // still no mapping
    expect(projectEvent(ROW({ field: "filing" }))).toBeNull(); // still no mapping
  });

  it("an event with a citation carries it verbatim; the A3 exact-key-set lock is not weakened for events without one", () => {
    const citation = filingCitationOf(
      verifyChatFilingsClaim({ record: makeRecord(), rawBytes: RAW_BYTES }, VERBATIM_CLAIM),
    )!;
    const evt: IntelligenceEvent = {
      ...projectEvent(ROW())!,
      category: "FILING",
      filing: citation,
    };
    expect(evt.filing).toEqual(citation);
    // events without a citation keep the closed A3 key set (the entropy
    // lock: no smuggled magnitude semantic, no new key).
    const plain = projectEvent(ROW()) as IntelligenceEvent;
    expect(Object.keys(plain).sort()).toEqual(
      [
        "id", "category", "entity", "field", "unit", "observedAt",
        "recordedAt", "source", "sourceState", "oldValue", "newValue",
        "confidence", "evidenceRefs",
      ].sort(),
    );
  });

  it("projectEvents is unchanged: pure, deterministic, citation-free (no second event system)", () => {
    const rows = [ROW({ field: "price", changeId: "a".repeat(64) })];
    const first = JSON.stringify(projectEvents(rows));
    const second = JSON.stringify(projectEvents(rows));
    expect(first).toBe(second);
    expect(JSON.parse(first)[0].filing).toBeUndefined();
  });
});

// ── C21 E2E: the chat path end-to-end at the evidence-assembly boundary ────
//
// The full chat route needs provider secrets (CHAT_API_BASE_URL +
// CHAT_API_KEY or GEMINI_API_KEY) to run its provider loop; this E2E
// therefore drives the route's step-6 boundary exactly as the route does
// (buildAiEvidencePackage → the filings-claims deps pass → the item joins
// the package) and asserts the assembled evidence the router would
// serialize into VERIFIED CONTEXT. Labeled honestly (C1): the provider
// call itself was NOT exercised here; route-kind provider-loop coverage
// lives in test/chat.route.canonicalEvidence.test.ts.

import { buildAiEvidencePackage, createCanonicalStockState } from "@/lib/ai/evidence";
import type { EvidenceDeps } from "@/lib/ai/evidence";
import { buildFilingsClaimsEvidenceDeps } from "@/lib/ai/filingsClaim";

describe("D4B-E2E — C21 end-to-end: the filings claim rides the chat evidence package", () => {
  const deps = async (): Promise<EvidenceDeps> => ({
    getFundamentals: async () => null,
    getPrice: async () => null,
    filingsClaims: buildFilingsClaimsEvidenceDeps(),
  });

  it("the live production state (no filings source): the package carries the honest not-found item", async () => {
    const state = createCanonicalStockState(await deps());
    const pkg = await buildAiEvidencePackage("TCS", await deps(), state);
    const filingsItem = pkg!.items.find((i) => i.id.startsWith("filing:TCS:"));
    expect(filingsItem).toBeDefined();
    expect(filingsItem!.id).toBe("filing:TCS:none");
    expect(filingsItem!.text).toContain(NOT_FOUND_IN_FILINGS);
    // C20: the whole item suppresses every citation field.
    expect(filingsItem!.text).not.toContain("revenue growth");
    expect(filingsItem!.facts).toBeUndefined();
  });

  it("a verified claim (record supplied by the source): the package carries the verified citation item", async () => {
    const record = makeRecord();
    const source = buildFilingsClaimsEvidenceDeps({
      filings: [{ record, rawBytes: RAW_BYTES }],
      claims: [VERBATIM_CLAIM],
    });
    const state = createCanonicalStockState({
      getFundamentals: async () => null,
      getPrice: async () => null,
      filingsClaims: source,
    });
    const pkg = await buildAiEvidencePackage("TCS", {
      getFundamentals: async () => null,
      getPrice: async () => null,
      filingsClaims: source,
    }, state);
    const filingsItem = pkg!.items.find((i) => i.id.startsWith("filing:TCS:"));
    expect(filingsItem).toBeDefined();
    expect(filingsItem!.id).toBe(`filing:TCS:${sha256Hex(RAW_BYTES)}:p1`);
    expect(filingsItem!.text).toContain('"revenue growth of 12 to 14 percent"');
    expect(filingsItem!.text).toContain("page 1");
    expect(filingsItem!.text).toContain(record.url);
  });

  it("a mismatching claim (record supplied, claim tampered): the package suppresses the quote (C20)", async () => {
    const source = buildFilingsClaimsEvidenceDeps({
      filings: [{ record: makeRecord(), rawBytes: RAW_BYTES }],
      claims: [{ quote: "revenue will grow by 12-14%", page: 1 }], // paraphrase
    });
    const state = createCanonicalStockState({
      getFundamentals: async () => null,
      getPrice: async () => null,
      filingsClaims: source,
    });
    const pkg = await buildAiEvidencePackage("TCS", {
      getFundamentals: async () => null,
      getPrice: async () => null,
      filingsClaims: source,
    }, state);
    const filingsItem = pkg!.items.find((i) => i.id.startsWith("filing:TCS:"));
    expect(filingsItem).toBeDefined();
    expect(filingsItem!.id).toBe("filing:TCS:none");
    expect(filingsItem!.text).toContain(NOT_FOUND_IN_FILINGS);
    expect(filingsItem!.text).not.toContain("12-14%");
    expect(filingsItem!.text).not.toContain("tcs-q4.pdf");
  });
});
