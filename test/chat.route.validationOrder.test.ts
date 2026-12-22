/**
 * Audit 2026-12 (P0) — /api/chat fails closed BEFORE consuming rate-limit
 * tokens (production-ugly-path-matrix.json remediation).
 *
 * The matrix capture (2026-10-01) showed 4 of 8 `disciple`-tier checks
 * returning HTTP 429 instead of their target codes ("chat allowed persona
 * (soros)", display-name 'Jim Chanos', oversized 200k-char message,
 * malformed JSON body). Root cause: the per-IP burst limiter ran BEFORE
 * the JSON parse / size / persona validation region, so the invalid rows
 * filled the same 60s counter the valid rows then tripped.
 *
 * Contract pinned here (ordering fix: auth → 400 → 413 → 403-region → 429):
 *   malformed JSON (400)        -> no rate-limit hit, no quota, no provider
 *   oversized message (413)     -> no rate-limit hit, no quota, no provider
 *   oversized history (413)     -> no rate-limit hit, no quota, no provider
 *   unknown persona (400)       -> no rate-limit hit, no quota, no provider
 *   display-name 'Jim Chanos'   -> 200 (Commit M3 free access: display names
 *                                  resolve canonically; NO tier-based 403
 *                                  path exists on this route anymore — the
 *                                  matrix's 403 expectation was pre-M3 and is
 *                                  superseded, pinned in
 *                                  test/freeAccess.contract.test.ts)
 *   valid request               -> the counter IS decremented (hit recorded)
 *   burst exhausted             -> 429 even for a fully valid request
 *
 * The brief's "403 persona forgery does not decrement the counter" row maps
 * onto the two live forgery shapes under the pinned contract: unknown persona
 * (400) and display-name alias (200, entitled — the alias must not bypass
 * validation, it must resolve to the canonical id).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("@/lib/auth/session", () => ({
  getSessionUser: vi.fn(),
}));

// ── RPC-backed fakes that RECORD rate-limit hits (the assertion target) ──
const rateHits: Record<string, number> = {};
let burstRefusal = false;
const quotaCalls: string[] = [];

vi.mock("@/lib/services/supabaseAdmin", () => ({
  getAdminSupabase: () => ({
    rpc: async (fn: string) => {
      if (fn === "consume_chat_quota") {
        quotaCalls.push(fn);
        return { data: { ok: true, count: 1 }, error: null };
      }
      if (fn === "refund_chat_quota") return { data: { ok: true, refunded: true }, error: null };
      // hit_rate_limit is tracked through the checkRateLimit mock below;
      // keep the rpc shape fail-open in case a direct call slips through.
      if (fn === "hit_rate_limit") return { data: { allowed: true, count: 1 }, error: null };
      // W3 closure: global spend caps (reserve/settle) — allowed by default here.
      if (fn === "reserve_rate_limit") return { data: { allowed: true, count: 0 }, error: null };
      if (fn === "settle_rate_limit") return { data: { ok: true, count: 0 }, error: null };
      throw new Error(`unexpected rpc: ${fn}`);
    },
  }),
}));

// Track hit_rate_limit KEYS in the limiter itself so "no decrement" is a
// per-key assertion on WHICH requests decremented the counter.
vi.mock("@/lib/rateLimit", () => ({
  checkRateLimit: async (key: string, _limit: number, _window: number) => {
    rateHits[key] = (rateHits[key] ?? 0) + 1;
    if (burstRefusal) return { allowed: false, count: 0 };
    return { allowed: true, count: rateHits[key] };
  },
}));

import { POST } from "@/app/api/chat/route";
import { getSessionUser } from "@/lib/auth/session";

const REAL_FETCH = globalThis.fetch;
let providerCalls = 0;

function stubProvider(): void {
  providerCalls = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      providerCalls += 1;
      return new Response(
        JSON.stringify({ choices: [{ message: { content: JSON.stringify({ answer: "ok", claims: [], uncertainties: [] }) } }] }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }) as unknown as typeof fetch,
  );
}

function makeReq(json: unknown, ip = "4.4.4.4"): never {
  return {
    headers: { get: (k: string) => (k.toLowerCase() === "x-forwarded-for" ? ip : null) },
    json: async () => json,
    text: async () => JSON.stringify(json),
  } as never;
}

function makeBadJsonReq(ip = "4.4.4.4"): never {
  return {
    headers: { get: (k: string) => (k.toLowerCase() === "x-forwarded-for" ? ip : null) },
    json: async () => {
      throw new SyntaxError("Unexpected token");
    },
    text: async () => "{not json",
  } as never;
}

function asUser(): void {
  vi.mocked(getSessionUser).mockResolvedValue({
    id: "u-disciple",
    email: "t@e.st",
    tier: "disciple",
    tierExpiresAt: null,
  } as never);
}

function ipKey(ip: string): string {
  return `chat:ip:${ip}`;
}

beforeEach(() => {
  for (const k of Object.keys(rateHits)) delete rateHits[k];
  burstRefusal = false;
  quotaCalls.length = 0;
  stubProvider();
  asUser();
  vi.stubEnv("CHAT_API_BASE_URL", "https://apihub.agnes-ai.com/v1");
  vi.stubEnv("CHAT_API_KEY", "sk-test-key");
});

afterEach(() => {
  (globalThis as { fetch: unknown }).fetch = REAL_FETCH;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("audit 2026-12 P0 — invalid requests never decrement the rate-limit counter", () => {
  it("malformed JSON body -> 400 with NO hit_rate_limit, NO quota, NO provider call", async () => {
    const res = await POST(makeBadJsonReq());
    expect(res.status).toBe(400);
    expect(Object.keys(rateHits)).toEqual([]);
    expect(quotaCalls).not.toContain("consume_chat_quota");
    expect(providerCalls).toBe(0);
  });

  it("200k-char oversized message -> 413 with NO rate-limit decrement", async () => {
    const res = await POST(makeReq({ personaId: "soros", history: [], message: "x".repeat(200_000) }));
    expect(res.status).toBe(413);
    expect(Object.keys(rateHits)).toEqual([]);
    expect(quotaCalls).not.toContain("consume_chat_quota");
    expect(providerCalls).toBe(0);
  });

  it("500-turn oversized history -> 413 with NO rate-limit decrement", async () => {
    const history = Array.from({ length: 500 }, (_, i) =>
      i % 2 === 0 ? { role: "user", content: "x" } : { role: "assistant", content: "y" },
    );
    const res = await POST(makeReq({ personaId: "soros", history, message: "hi" }));
    expect(res.status).toBe(413);
    expect(Object.keys(rateHits)).toEqual([]);
    expect(quotaCalls).not.toContain("consume_chat_quota");
    expect(providerCalls).toBe(0);
  });

  it("unknown persona (forgery failure) -> 400 with NO rate-limit decrement", async () => {
    const res = await POST(makeReq({ personaId: "not-a-rishi", history: [], message: "hi" }));
    expect(res.status).toBe(400);
    expect(Object.keys(rateHits)).toEqual([]);
    expect(quotaCalls).not.toContain("consume_chat_quota");
    expect(providerCalls).toBe(0);
  });
});

describe("audit 2026-12 P0 — the matrix's four 429 rows now land on their target codes", () => {
  it("'chat allowed persona (soros)' -> 200 and the counter IS decremented once", async () => {
    const res = await POST(makeReq({ personaId: "soros", history: [], message: "hi" }, "6.6.6.6"));
    expect(res.status).toBe(200);
    expect(rateHits[ipKey("6.6.6.6")]).toBe(1);
    expect(providerCalls).toBe(1);
  });

  it("display-name forgery 'Jim Chanos' -> 200 (M3: resolves canonically, entitled — no 403 left on this route)", async () => {
    const res = await POST(makeReq({ personaId: "Jim Chanos", history: [], message: "Short ideas?" }, "7.7.7.7"));
    expect(res.status).toBe(200);
    // The alias resolved to the canonical persona: the burst token WAS spent.
    expect(rateHits[ipKey("7.7.7.7")]).toBe(1);
    expect(providerCalls).toBe(1);
  });

  it("a burst of valid requests decrements once per VALID request only", async () => {
    for (let i = 0; i < 3; i++) {
      const res = await POST(makeReq({ personaId: "buffett", history: [], message: "hi" }, "8.8.8.8"));
      expect(res.status).toBe(200);
    }
    // Invalid rows interleaved — they must not add to the counter:
    expect((await POST(makeBadJsonReq("8.8.8.8"))).status).toBe(400);
    expect((await POST(makeReq({ personaId: "buffett", history: [], message: "x".repeat(20_001) }, "8.8.8.8"))).status).toBe(413);
    expect(rateHits[ipKey("8.8.8.8")]).toBe(3);
  });

  it("burst exhaustion still 429s a fully VALID request (limiter not removed, only re-ordered)", async () => {
    burstRefusal = true;
    const res = await POST(makeReq({ personaId: "soros", history: [], message: "hi" }, "9.9.9.9"));
    expect(res.status).toBe(429);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe("Too many requests");
    // 429 must not consume the daily quota unit or reach the provider:
    expect(quotaCalls).not.toContain("consume_chat_quota");
    expect(providerCalls).toBe(0);
  });
});
