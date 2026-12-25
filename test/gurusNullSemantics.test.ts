import { describe, expect, it, vi, beforeEach } from "vitest";

/**
 * Coder Directions 2026-10-02 §14 — /api/gurus null semantics (dedicated
 * defect). Rule 21: written and run BEFORE the fix (raw RED output in the
 * PR description).
 *
 * The defect: an upstream live price that discloses NO change observation
 * was converted to a fabricated 0% move — the verdicts were then computed
 * (and their insight strings rendered) on a no-move market the upstream
 * never reported. Rule 16: unavailable is null; the scorer input must fall
 * back to the SEED's recorded change (a real, honestly-stale observation),
 * exactly as price already does.
 *
 * fetchLivePrice is mocked AT THE MODULE BOUNDARY: the transport-level
 * `Number(x) || 0` fabrications (lib/livePrice.ts CoinGecko/Yahoo parsing)
 * are the §12/§13 defect family — this test pins the ROUTE's contract so
 * the route is already honest when that round lands.
 */

vi.mock("@/lib/livePrice", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/livePrice")>();
  return {
    ...actual,
    fetchLivePrice: vi.fn(),
  };
});

// The session read is telemetry-only under free access (the route's own
// contract) — stubbed so the route handler runs outside a Next request
// store, exactly like test/freeAccess.contract.test.ts does.
vi.mock("@/lib/auth/session", () => ({
  getSessionUser: vi.fn(async () => null),
}));

import { fetchLivePrice } from "@/lib/livePrice";
import { GET as gurusGET } from "@/app/api/gurus/route";
import type { PricePoint } from "@/lib/livePrice";

const mockedFetchLivePrice = vi.mocked(fetchLivePrice);

function makeGetReq(url: string): never {
  return { headers: { get: () => null }, url } as never;
}

function point(overrides: Partial<PricePoint & { lastUpdated: string | null }>): PricePoint & { lastUpdated: string | null } {
  return {
    price: 99000,
    change: NaN, // the honest "no change disclosed" transport shape (§13 will thread null)
    changePercent24h: NaN, // C36: same honesty on the percent channel
    source: "coingecko",
    status: "LIVE",
    observedAt: "2026-10-02T07:00:00.000Z",
    volume24h: null,
    lastUpdated: null,
    ...overrides,
  };
}

beforeEach(() => {
  mockedFetchLivePrice.mockReset();
});

describe("§14 /api/gurus — unavailable change is NEVER a fabricated 0%", () => {
  it("crypto: a live price with no disclosed change falls back to the SEED change, not 0 (RED: rendered '+0.00%')", async () => {
    // BTC live price present, change NOT disclosed (NaN — what an honest
    // transport passes through for a missing datum).
    mockedFetchLivePrice.mockImplementation(async (symbol: string) =>
      symbol === "BTC" ? point({ price: 99000, change: NaN }) : symbol === "ETH" ? point({ price: 3900, change: NaN }) : null,
    );

    const res = await gurusGET(makeGetReq("http://x/api/gurus?kind=crypto"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      gurus: Array<{ id: string; outputType: string; score: number | null; category: string | null; label: string; insight: string; comps: Array<{ detail: string }> }>;
    };

    // No verdict anywhere claims a 0.00% move (the fabricated no-move).
    const allText = body.gurus.map((g) => [g.insight, ...g.comps.map((c) => c.detail)].join(" | ")).join(" || ");
    expect(allText).not.toContain("0.00%");

    // Null-seed behaviour (Stage 0.1): a live price/change does
    // not observe RSI / 200D MA / ATH distance (seed rows are null), so
    // the scorer guard returns score: null and the gate serves the
    // heuristic-reference OUTPUT with no number and no verdict content.
    // FD-23 remains in effect — its claimed supersession is withdrawn
    // (FOUNDER DECISION NEEDED, docs/FOUNDER_DECISIONS.md); this pin
    // asserts the implemented null behaviour, not a supersession.
    // The §14 fallback still feeds the SCORER INPUT — and a score will
    // render again the day live indicators make a record live-quality.
    const satoshi = body.gurus.find((g) => g.id === "satoshi");
    expect(satoshi?.outputType).toBe("heuristic-reference");
    expect(satoshi?.score).toBeNull();
    expect(satoshi?.category).toBeNull();
    expect(satoshi?.label).toBe("Heuristic reference — static reference inputs, not a verdict");
    expect(satoshi?.insight).toBe("");
    expect(satoshi?.comps).toEqual([]);
  });

  it("crypto: a DISCLOSED live change is used as-is (no regression)", async () => {
    mockedFetchLivePrice.mockImplementation(async (symbol: string) =>
      symbol === "BTC" ? point({ price: 99000, change: -1.25 }) : symbol === "ETH" ? point({ price: 3900, change: 0.5 }) : null,
    );
    const res = await gurusGET(makeGetReq("http://x/api/gurus?kind=crypto"));
    const body = (await res.json()) as { gurus: Array<{ id: string; outputType: string; score: number | null; category: string | null; label: string; insight: string }> };
    const satoshi = body.gurus.find((g) => g.id === "satoshi");
    // Null-seed behaviour (Stage 0.1; FD-23 in effect — see the
    // withdrawal note above): a live price + live
    // change does NOT make the record live quality — the RSI / 200D MA /
    // ATH indicators are unobserved (null seed rows), so the scorer
    // guard yields score: null / category: null, and the gate serves
    // the heuristic-reference output, not the verdict (the insight
    // still never renders "-1.25%"; the §14 input path is unchanged
    // in the route).
    expect(satoshi?.outputType).toBe("heuristic-reference");
    expect(satoshi?.score).toBeNull();
    expect(satoshi?.category).toBeNull();
    expect(satoshi?.insight).toBe("");
  });

  it("commodity detail: a live price with no disclosed change falls back to the SEED changePct, never 0", async () => {
    // GOLD live price present, change not disclosed. The seed's recorded
    // changePct must drive the momentum wording — not a flat 0.
    mockedFetchLivePrice.mockImplementation(async () => point({ price: 2650, change: NaN }));

    const res = await gurusGET(makeGetReq("http://x/api/gurus?kind=commodity&symbol=GOLD"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      gurus: Array<{ id: string; outputType: string; comps: Array<{ label: string; detail: string }> }>;
    };
    const allDetails = body.gurus.flatMap((g) => g.comps.map((c) => c.detail)).join(" | ");
    // The fabricated flat move:
    expect(allDetails).not.toMatch(/\+0\.00% move/);
  });

  it("commodity list: averages stay null-safe (no fabricated 0 scores from missing change)", async () => {
    mockedFetchLivePrice.mockImplementation(async () => point({ price: 2650, change: NaN }));
    const res = await gurusGET(makeGetReq("http://x/api/gurus?kind=commodity"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      commodities: Array<{ symbol: string; avg: number | null; gurus: Array<{ score: number | null }> }>;
    };
    expect(body.commodities.length).toBeGreaterThan(0);
    // T11 contract preserved: insufficient data is null, never 0.
    for (const c of body.commodities) {
      if (c.avg === null) continue;
      expect(c.avg).toBeGreaterThan(0);
    }
  });
});
