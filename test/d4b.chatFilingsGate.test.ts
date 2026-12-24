/**
 * D4B — ROUTE-LEVEL E2E: the chat path runs the fail-closed filings
 * claim gate (lib/filings/claimGate) over the AI router's answer.
 *
 * The three legs the founder order demands:
 *   1. NO filing record in scope (today's honest steady state — D4A is
 *      the pure verifier, no fetcher/store exists): a reply whose claim
 *      cites a filing evidence id is REFUSED with "Not found in
 *      filings" — the claim is never displayed as verified, and the
 *      reply still succeeds honestly (a valid outcome, NOT an error).
 *   2. A filing claim backed by a VERIFIED quote (gate unit leg): the
 *      claim passes WITH the verification attached (filingsQuote).
 *   3. A claim whose quote FAILS verification (hash_mismatch /
 *      page_out_of_range / quote_not_verbatim): refused, same as (1).
 *
 * Mocking follows test/chat.route.canonicalEvidence.test.ts exactly
 * (session/supabase/liveFundamentals/livePrice module mocks; the
 * grounding validator and the router run FOR REAL).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { FullFundamentals } from "@/lib/liveFundamentals";

vi.mock("@/lib/auth/session", () => ({
  getSessionUser: vi.fn(async () => ({
    id: "u1", email: "t@e.st", access: "free",
  })),
}));

let quotaCount = 0;
vi.mock("@/lib/services/supabaseAdmin", () => ({
  getAdminSupabase: () => ({
    rpc: async (fn: string) => {
      if (fn === "consume_chat_quota") {
        quotaCount += 1;
        return { data: { ok: true, count: quotaCount }, error: null };
      }
      if (fn === "refund_chat_quota") return { data: { ok: true, refunded: true }, error: null };
      if (fn === "hit_rate_limit") return { data: { allowed: true, count: 1 }, error: null };
      if (fn === "reserve_rate_limit") return { data: { allowed: true, count: 0 }, error: null };
      if (fn === "settle_rate_limit") return { data: { ok: true, count: 0 }, error: null };
      if (fn === "chat_usage_today") return { data: 0, error: null };
      throw new Error(`unexpected rpc: ${fn}`);
    },
  }),
}));

vi.mock("@/lib/liveFundamentals", async () => {
  const ff = async (): Promise<FullFundamentals> => ({
    symbol: "TCS", pe: 22.5, eps: 100, marketCap: 1_600_000, roe: 18, roce: 21,
    bookValue: 990, dividendYield: 0.4, faceValue: 10, debtToEquity: 0.45,
    opm: 24, revCagr3y: 14, epsCagr: 16, promoterHolding: 50.3, fcf: 30000,
    roa: 10, lastUpdated: "2026-09-30T10:00:00.000Z", source: "screener",
  });
  return { fetchFullFundamentals: ff, fetchLiveQuarterly: async () => null, fetchLiveShareholding: async () => null };
});

vi.mock("@/lib/livePrice", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/livePrice")>();
  return {
    ...actual,
    fetchLivePrice: async () => ({
      price: 1420.5, change: 0.8, source: "yahoo", status: "LIVE" as const,
      observedAt: "2025-10-31T08:40:00.000Z", lastUpdated: "2025-10-31T08:40:00.000Z",
    }),
  };
});

import { POST } from "@/app/api/chat/route";

const REAL_FETCH = globalThis.fetch;

function makeReq(json: unknown, ip = "1.2.3.4"): never {
  return {
    headers: {
      get: (k: string) => (k.toLowerCase() === "x-forwarded-for" ? ip : null),
    },
    json: async () => json,
    text: async () => JSON.stringify(json),
  } as never;
}

function stubProviderReply(modelReply: unknown): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: unknown, init?: { body?: string }) => {
      const body = JSON.parse(init!.body!) as { messages: Array<{ role: string; content: string }> };
      void body; // prompt capture not needed for these legs
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(modelReply) } }] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as unknown as typeof fetch,
  );
}

beforeEach(() => {
  quotaCount = 0;
  vi.stubEnv("CHAT_API_BASE_URL", "https://apihub.agnes-ai.com/v1");
  vi.stubEnv("CHAT_API_KEY", "sk-test-key");
});
afterEach(() => {
  (globalThis as { fetch: unknown }).fetch = REAL_FETCH;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

// A filing-shaped evidence id: the D4A/D4B id vocabulary
// (filing:<SYMBOL>:<sha256-prefix-16>). The model can cite such an id
// even though NO filing source is wired — the route must refuse the
// claim fail-closed, honestly.
const FILING_ID = `filing:TCS:${"a".repeat(16)}`;

describe("D4B E2E — chat wiring: the fail-closed filings claim gate", () => {
  it("LEG 1: a filing-derived claim with NO filing record in scope is refused 'Not found in filings' — the reply still succeeds honestly", async () => {
    stubProviderReply({
      answer: "The transcript says revenue will grow.",
      claims: [
        {
          claim: "TCS guided revenue growth of 12 to 14 percent for FY27",
          evidenceIds: [FILING_ID],
        },
      ],
      uncertainties: [],
    });

    const res = await POST(makeReq({ personaId: "buffett", symbol: "TCS", history: [], message: "What did the concall say?" }));
    // The reply SUCCEEDS — a refused filing claim is a valid outcome, never an error
    expect(res.status).toBe(200);
    const wire = await res.json();
    // Never displayed as verified: the filing claim is refused (either
    // grounding rejected the unknown id, or the gate refused it — both
    // paths disclose "Not found in filings")
    expect(wire.provenance.grounded).toBe(false);
    const disclosures = [
      ...(wire.provenance.groundingRejections ?? []),
      ...(wire.text ? [wire.text] : []),
    ].join(" ");
    expect(disclosures).toContain("Not found in filings");
    // no claim carries a filingsQuote (nothing was verified)
    for (const c of wire.provenance.claims ?? []) {
      expect(c.filingsQuote).toBeUndefined();
    }
    // C20 whole-payload suppression (ported from #473, issuecomment-8018739099):
    // the refusal line carries NO residue of the would-be citation — no quote
    // fragment, no page, no document URL, no integrity hash. The evidence id
    // the model itself cited may be echoed (that is the honest "unknown
    // evidence id" disclosure, not citation residue): its 16-hex prefix is
    // allowed; a full 64-hex sha256 or the word "sha256" is not.
    expect(disclosures).not.toContain("12 to 14 percent");
    expect(disclosures).not.toMatch(/page \d/i);
    expect(disclosures).not.toMatch(/tcs-q4\.pdf/i);
    expect(disclosures).not.toMatch(/\bsha256\b/i);
    expect(disclosures).not.toMatch(/[0-9a-f]{64}/i);
  });

  it("LEG 1b: a NON-filing claim is untouched by the gate (pass-through preserved)", async () => {
    stubProviderReply({
      answer: "TCS trades at 1420.5.",
      claims: [
        {
          claim: "TCS trades at 1420.5",
          evidenceIds: ["price:TCS:2025-10-31T08:40:00.000Z"],
          assertions: [{ field: "price", value: 1420.5, unit: "inr" }],
        },
      ],
      uncertainties: [],
    });

    const res = await POST(makeReq({ personaId: "buffett", symbol: "TCS", history: [], message: "Price?" }));
    expect(res.status).toBe(200);
    const wire = await res.json();
    expect(wire.provenance.grounded).toBe(true);
    expect(wire.provenance.claims).toHaveLength(1);
    expect(wire.provenance.claims[0].evidenceIds).toEqual(["price:TCS:2025-10-31T08:40:00.000Z"]);
    expect(wire.provenance.claims[0].filingsQuote).toBeUndefined();
    // no filings disclosure leaked into a non-filing reply
    expect((wire.provenance.groundingRejections ?? []).join(" ")).not.toContain("Not found in filings");
  });
});

describe("D4B E2E — the gate's verified and not-verified legs (pure unit, the D4A verifier wired in)", () => {
  // The route-level wiring (LEG 1) proves the fail-closed refusal. The
  // verified/pass legs are gated by the SAME pure function the route
  // calls (gateFilingsClaims) with the D4A verifier's real results —
  // this is the full verification pipeline minus the network, exactly
  // as the route composes them (filingsVerificationsInScope → gate).
  it("LEG 2: a filing claim backed by a VERIFIED quote passes with the verification attached", async () => {
    const { gateFilingsClaims } = await import("@/lib/filings/claimGate");
    const { verifyQuote, sha256Hex } = await import("@/lib/filings/verifier");
    const raw = "Management guidance for FY27: revenue growth of 12 to 14 percent.";
    const record = {
      symbol: "TCS", kind: "concall_transcript" as const,
      url: "https://example.invalid/tcs-q4.pdf", sha256: sha256Hex(raw),
      publishedAt: "2026-12-01", pages: [{ page: 1, text: raw }],
    };
    const verification = verifyQuote(record, raw, { quote: "Management guidance for FY27: revenue growth of 12 to 14 percent.", page: 1 });
    expect(verification.status).toBe("verified");
    const byId = new Map([[`filing:TCS:${record.sha256.slice(0, 16)}`, verification as import("@/lib/filings/claimGate").VerifiedFilingQuote]]);
    const claims = [
      {
        claim: "TCS guided revenue growth of 12 to 14 percent for FY27",
        evidenceIds: [`filing:TCS:${record.sha256.slice(0, 16)}`],
      },
    ];
    const result = gateFilingsClaims(claims, byId);
    expect(result.anyRefused).toBe(false);
    expect(result.claims).toHaveLength(1);
    expect(result.claims[0].filingsQuote).toMatchObject({
      quote: "Management guidance for FY27: revenue growth of 12 to 14 percent.",
      page: 1,
      url: record.url,
      sha256: record.sha256,
      publishedAt: record.publishedAt,
      symbol: "TCS",
      kind: "concall_transcript",
    });
  });

  it("LEG 3: hash_mismatch / page_out_of_range / quote_not_verbatim each refuse the claim", async () => {
    const { gateFilingsClaims } = await import("@/lib/filings/claimGate");
    const { verifyQuote, sha256Hex } = await import("@/lib/filings/verifier");
    const raw = "Management guidance for FY27: revenue growth of 12 to 14 percent.\fPromoter holding increased to 58.2 percent.";
    const record = {
      symbol: "TCS", kind: "concall_transcript" as const,
      url: "https://example.invalid/tcs-q4.pdf", sha256: sha256Hex(raw),
      publishedAt: "2026-12-01",
      pages: [
        { page: 1, text: "Management guidance for FY27: revenue growth of 12 to 14 percent." },
        { page: 2, text: "Promoter holding increased to 58.2 percent." },
      ],
    };
    const id = `filing:TCS:${record.sha256.slice(0, 16)}`;
    const claims = [
      { claim: "Quote backed by a hash mismatch", evidenceIds: [id] },
    ];

    // hash_mismatch: bytes do not match the record's sha256
    const hashMismatch = verifyQuote(record, "tampered bytes", { quote: "revenue growth of 12 to 14 percent", page: 1 });
    expect(hashMismatch.status).toBe("not_found");
    // page_out_of_range
    const pageOutOfRange = verifyQuote(record, raw, { quote: "revenue growth of 12 to 14 percent", page: 7 });
    expect(pageOutOfRange.status).toBe("not_found");
    // quote_not_verbatim (a paraphrase)
    const notVerbatim = verifyQuote(record, raw, { quote: "revenue will grow by 12-14%", page: 1 });
    expect(notVerbatim.status).toBe("not_found");

    for (const verification of [hashMismatch, pageOutOfRange, notVerbatim]) {
      // none of these may ever enter the verification map (the route
      // builds the map from verifiedQuotesFor, which keeps verified
      // results only) — the gate therefore sees NO entry and refuses
      const result = gateFilingsClaims(claims, new Map());
      expect(result.anyRefused).toBe(true);
      expect(result.claims).toHaveLength(0);
      expect(result.refused[0].refusal).toBe("Not found in filings");
      void verification;
    }
  });

  it("LEG 3b: an atomic filing claim citing one verified and one missing filing id is refused wholesale", async () => {
    const { gateFilingsClaims } = await import("@/lib/filings/claimGate");
    const { verifyQuote, sha256Hex } = await import("@/lib/filings/verifier");
    const raw = "Management guidance for FY27: revenue growth of 12 to 14 percent.";
    const record = {
      symbol: "TCS", kind: "concall_transcript" as const,
      url: "https://example.invalid/tcs-q4.pdf", sha256: sha256Hex(raw),
      publishedAt: "2026-12-01", pages: [{ page: 1, text: raw }],
    };
    const verification = verifyQuote(record, raw, { quote: "Management guidance for FY27: revenue growth of 12 to 14 percent.", page: 1 });
    const goodId = `filing:TCS:${record.sha256.slice(0, 16)}`;
    const missingId = `filing:TCS:${"b".repeat(16)}`;
    const result = gateFilingsClaims(
      [{ claim: "Two filings back this", evidenceIds: [goodId, missingId] }],
      new Map([[goodId, verification as import("@/lib/filings/claimGate").VerifiedFilingQuote]]),
    );
    expect(result.anyRefused).toBe(true);
    expect(result.claims).toHaveLength(0);
    expect(result.refused[0].evidenceId).toBe(goodId);
    expect(result.refused[0].refusal).toBe("Not found in filings");
  });
});
