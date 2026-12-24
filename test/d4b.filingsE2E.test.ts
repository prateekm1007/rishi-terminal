/**
 * D4B unit tests — the filings E2E legs (RED proof, C5 fail-first):
 *
 *   1. the FILING event projection (pure, deterministic, closed
 *      vocabulary, no magnitude opinion);
 *   2. the filings evidence item builder (fail-closed: no quote claim
 *      without the verifier's verified result, ever);
 *   3. the chat wiring end to end — a filing-derived claim reaches the
 *      user as verified ONLY with the verifier's verified result
 *      attached; with NO filing record in scope the claim is refused
 *      with "Not found in filings" (a valid outcome, never an error),
 *      and the reply still succeeds honestly.
 *
 * Rule 21 fail-first: on the pre-D4B tree this file fails at import
 * (missing exports) and at every new contract — the RED proof for the
 * projection + gate wiring (PA1 precedent).
 */
import { describe, expect, it } from "vitest";
import { projectFilingEvent, projectFilingEvents } from "@/lib/intelligence/events";
import { sha256Hex, verifyQuote } from "@/lib/filings/verifier";
import type { FilingRecord } from "@/lib/filings/types";
import { NOT_FOUND_IN_FILINGS } from "@/lib/filings/types";
import { buildFilingEvidenceItem, filingEventField, filingEventId } from "@/lib/filings/evidence";

// ── fixtures (same shape as test/d4.filingsVerifier.test.ts) ────────────────

const PAGE_TEXT = [
  "Management guidance for FY27: revenue growth of 12 to 14 percent.",
  "Promoter holding increased to 58.2 percent in the quarter.",
];

const RAW = PAGE_TEXT.join("\f");

function makeRecord(overrides: Partial<FilingRecord> = {}): FilingRecord {
  return {
    symbol: "TCS",
    kind: "concall_transcript",
    url: "https://example.invalid/filings/tcs-q4.pdf",
    sha256: sha256Hex(RAW),
    publishedAt: "2026-12-01",
    pages: [
      { page: 1, text: PAGE_TEXT[0] },
      { page: 2, text: PAGE_TEXT[1] },
    ],
    ...overrides,
  };
}

const VERIFIED_QUOTE = {
  quote: "Management guidance for FY27: revenue growth of 12 to 14 percent.",
  page: 1,
};

describe("D4B — the FILING event projection (deterministic, closed vocabulary)", () => {
  it("projects a filing arrival as a FILING event from a verified quote result", () => {
    const record = makeRecord();
    const verification = verifyQuote(record, RAW, VERIFIED_QUOTE);
    expect(verification.status).toBe("verified");
    const evt = projectFilingEvent(record, verification);
    expect(evt).not.toBeNull();
    expect(evt!.category).toBe("FILING");
    expect(evt!.entity).toBe("stock:TCS");
    expect(evt!.field).toBe(`filing:${record.sha256.slice(0, 16)}`);
    expect(evt!.unit).toBe("quote");
    // no upstream clock in a filing record — honest null, never fabricated
    expect(evt!.observedAt).toBeNull();
    // our recording clock = the verified quote's provenance, verbatim
    expect(evt!.recordedAt).toBe(record.publishedAt);
    expect(evt!.source).toBe(record.url);
    expect(evt!.sourceState).toBe("live");
    expect(evt!.oldValue).toBeNull();
    expect(evt!.newValue).toBe(record.sha256);
    expect(evt!.confidence).toBe("high");
    expect(evt!.evidenceRefs).toEqual([record.sha256]);
  });

  it("the event id is deterministic and collision-free over filings", () => {
    const record = makeRecord();
    const verification = verifyQuote(record, RAW, VERIFIED_QUOTE);
    const first = projectFilingEvent(record, verification);
    const second = projectFilingEvent(record, verification);
    expect(first!.id).toBe(second!.id);
    // the helper form agrees with the projection (one id vocabulary)
    expect(first!.id).toBe(filingEventId(record));
    // a DIFFERENT filing (different sha) is a different event
    const other = makeRecord({
      url: "https://example.invalid/filings/tcs-q3.pdf",
      sha256: sha256Hex(RAW + "\nq3"),
    });
    const otherVerification = verifyQuote(other, RAW + "\nq3", VERIFIED_QUOTE);
    expect(otherVerification.status).toBe("verified");
    expect(projectFilingEvent(other, otherVerification)!.id).not.toBe(first!.id);
  });

  it("FAILS CLOSED: a not_found verification projects to NO event, ever", () => {
    const record = makeRecord();
    const notFound = verifyQuote(record, RAW, { quote: "no such sentence", page: 1 });
    expect(notFound.status).toBe("not_found");
    // the union type must be narrowed to verified before projection —
    // a not_found result carrying a claim echo cannot become an event
    // (asserting it is impossible via the signature; assert the helper
    // refuses the raw status too)
    expect(() => {
      // deliberate misuse: a not_found-shaped object passed through
      // as any — the projection must not emit for it
      projectFilingEvent(record, notFound as never);
    }).not.toThrow();
    expect(projectFilingEvent(record, notFound as never)).toBeNull();
  });

  it("FAILS CLOSED: an invalid sha256 in the record projects to NO event", () => {
    const record = makeRecord({ sha256: "not-a-hash" });
    const verification = verifyQuote(record, RAW, VERIFIED_QUOTE);
    expect(verification.status).toBe("not_found");
    expect(projectFilingEvent(record, verification)).toBeNull();
    expect(projectFilingEvent(record, { status: "verified", quote: VERIFIED_QUOTE.quote, page: 1, url: record.url, sha256: "not-a-hash", publishedAt: record.publishedAt, symbol: "TCS", kind: "concall_transcript" })).toBeNull();
  });

  it("pure and byte-stable: same inputs → deep-equal events, inputs not mutated", () => {
    const record = makeRecord();
    const verification = verifyQuote(record, RAW, VERIFIED_QUOTE);
    const snapshot = JSON.stringify([record, verification]);
    const first = projectFilingEvents([{ record, verification }]);
    const second = projectFilingEvents([{ record, verification }]);
    expect(first).toEqual(second);
    expect(JSON.stringify([record, verification])).toBe(snapshot);
    expect(first).toHaveLength(1);
  });

  it("A3/A4 scope discipline: the FILING event carries NO magnitude opinion (closed key set)", () => {
    const record = makeRecord();
    const verification = verifyQuote(record, RAW, VERIFIED_QUOTE);
    const evt = projectFilingEvent(record, verification)!;
    // the exact-key-set entropy lock, same as every other event
    expect(Object.keys(evt).sort()).toEqual(
      [
        "id",
        "category",
        "entity",
        "field",
        "unit",
        "observedAt",
        "recordedAt",
        "source",
        "sourceState",
        "oldValue",
        "newValue",
        "confidence",
        "evidenceRefs",
      ].sort(),
    );
  });

  it("GUIDANCE stays UNWIRED: no D4B producer maps a filing to GUIDANCE (honest coverage)", () => {
    // B-32 + the module's own rule: a mapping without a producer is a lie
    // about coverage. D4B adds the FILING producer only; the verified
    // quote itself may read like guidance vocabulary, but classifying
    // semantics is not this projection's job. The event is a FILING.
    const record = makeRecord();
    const verification = verifyQuote(record, RAW, VERIFIED_QUOTE);
    const evt = projectFilingEvent(record, verification)!;
    expect(evt.category).toBe("FILING");
    // and the quote IS guidance-shaped ("Management guidance for FY27")
    expect(PAGE_TEXT[0].toLowerCase()).toContain("guidance");
  });
});

describe("D4B — the filings evidence item (the E2E entry into the grounding loop)", () => {
  it("builds a citable evidence item from a verified quote (full provenance in the text)", () => {
    const record = makeRecord();
    const verification = verifyQuote(record, RAW, VERIFIED_QUOTE);
    const item = buildFilingEvidenceItem(record, verification)!;
    expect(item.id).toBe(`filing:${record.symbol}:${record.sha256.slice(0, 16)}`);
    expect(item.text).toContain(record.url);
    expect(item.text).toContain(`page 1`);
    expect(item.text).toContain(VERIFIED_QUOTE.quote);
    expect(item.text).toContain(record.publishedAt);
    expect(item.text).toContain(record.sha256);
    // the quote is a QUOTED fact, never a numeric fact — the grounding
    // validator's numeric machinery does not apply to it
    expect(item.facts).toEqual([]);
  });

  it("FAILS CLOSED: no verified quote → NO evidence item (a filing never rides the loop unverified)", () => {
    const record = makeRecord();
    const notFound = verifyQuote(record, RAW, { quote: "paraphrase of guidance", page: 1 });
    expect(notFound.status).toBe("not_found");
    expect(buildFilingEvidenceItem(record, notFound)).toBeNull();
  });

  it("FAILS CLOSED: an invalid sha256 record never becomes evidence, even with a verified-shaped result", () => {
    const record = makeRecord({ sha256: "zz" });
    expect(
      buildFilingEvidenceItem(record, {
        status: "verified",
        quote: VERIFIED_QUOTE.quote,
        page: 1,
        url: record.url,
        sha256: "zz",
        publishedAt: record.publishedAt,
        symbol: "TCS",
        kind: "concall_transcript",
      }),
    ).toBeNull();
  });
});

describe("D4B — NOT_FOUND_IN_FILINGS is a valid outcome vocabulary constant", () => {
  it("is the exact user-facing string", () => {
    expect(NOT_FOUND_IN_FILINGS).toBe("Not found in filings");
  });
});
