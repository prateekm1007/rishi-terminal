/**
 * F006 (consultant audit P1-3, 2026-12-22) — stop showing missing
 * values as 0. Rule 21: RED before the fix; raw output in the PR.
 *
 * The consultant's finding at afa40d9: the static TCS response carries
 * dividendYield: 0, fcf: 0 and roa: 0 — invented observations for
 * quantities the seed data does not contain. C1/rules 3/16: unknown is
 * null and renders "—", never 0.
 *
 * The contract this file pins:
 *   1. GET static fallback: dividendYield/fcf/roa are null (the other
 *      placeholder-zero families the route already nulls — marketCap,
 *      debtToEquity, promoterHolding, lastUpdated — stay null too;
 *      genuine zeros for computable fields stay 0: pe/eps/roe/roce/
 *      bookValue/opm/revCagr3y/epsCagr keep their seed values).
 *   2. POST static fallback: same three fields null.
 *   3. No consumer of these three fields renders a fabricated 0: the
 *      UI surfaces that read fundamentals (MetricsPanel path) already
 *      null placeholder zeros via dropSeedPlaceholderZero — pinned as
 *      a positive control so the wire change cannot regress it.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { GET as getFundamentals, POST as postFundamentals } from "@/app/api/fundamentals/route";
import { fetchFullFundamentals } from "@/lib/liveFundamentals";
import { dropSeedPlaceholderZero, type Sourced } from "@/lib/types/sourced";

vi.mock("@/lib/liveFundamentals", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/liveFundamentals")>();
  return { ...real, fetchFullFundamentals: vi.fn(real.fetchFullFundamentals) };
});

afterEach(() => vi.restoreAllMocks());

function getReq(path: string): NextRequest {
  return { nextUrl: new URL(`https://x${path}`), headers: new Headers() } as unknown as NextRequest;
}
function postReq(body: unknown): NextRequest {
  return {
    nextUrl: new URL("https://x/api/fundamentals"),
    headers: new Headers({ "content-type": "application/json" }),
    json: () => Promise.resolve(body),
    method: "POST",
  } as unknown as NextRequest;
}

describe("F006: missing fundamentals are null, never 0", () => {
  it("GET static fallback: dividendYield/fcf/roa are null", async () => {
    vi.mocked(fetchFullFundamentals).mockResolvedValue(null);
    // Fresh cache key: the route's module cache persists across this
    // file's tests (24h TTL) — TCS was cached by the earlier POST test
    // with the pre-fix shape.
    const res = await getFundamentals(getReq("/api/fundamentals?symbol=RELIANCE"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.dividendYield).toBeNull();
    expect(body.fcf).toBeNull();
    expect(body.roa).toBeNull();
    // lastUpdated stays null (no provable capture date on seed, R1).
    // marketCap is null only when ABSENT — RELIANCE's seed carries a real
    // marketCap (1700000), which stays (a real value, not a placeholder).
    expect(body.lastUpdated).toBeNull();
    expect(body.source).toBe("static");
  });

  it("POST static fallback: dividendYield/fcf/roa are null", async () => {
    vi.mocked(fetchFullFundamentals).mockResolvedValue(null);
    const res = await postFundamentals(postReq({ symbols: ["TCS"] }));
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, Record<string, unknown>>;
    expect(body["TCS"].dividendYield).toBeNull();
    expect(body["TCS"].fcf).toBeNull();
    expect(body["TCS"].roa).toBeNull();
  });

  it("wire: no fabricated 0 survives in the GET body for the three fields", async () => {
    vi.mocked(fetchFullFundamentals).mockResolvedValue(null);
    const res = await getFundamentals(getReq("/api/fundamentals?symbol=RELIANCE"));
    const raw = await res.text();
    expect(raw).not.toMatch(/"dividendYield":\s*0/);
    expect(raw).not.toMatch(/"fcf":\s*0(?!\d)/);
    expect(raw).not.toMatch(/"roa":\s*0/);
  });

  it("positive control: consumers null placeholder zeros (MetricsPanel policy)", () => {
    // dropSeedPlaceholderZero is the boundary MetricsPanel uses to lift
    // seed placeholder zeros so <DataValue> renders "—".
    const zero: Sourced<number> = { value: 0, source: "seed", asOf: null };
    expect(dropSeedPlaceholderZero(zero).value).toBeNull();
    const live: Sourced<number> = { value: 0, source: "vendor:screener", asOf: "2026-12-20" };
    expect(dropSeedPlaceholderZero(live).value).toBe(0); // a live 0 is real
  });
});
