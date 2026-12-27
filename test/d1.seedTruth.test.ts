/**
 * D1 (consultant P0 "Data Truth", Round 61) — the seed EPS is unknown.
 * Rule 21: RED before the fix; raw output in the PR.
 *
 * The consultant's finding: GET /api/fundamentals' static fallback DERIVES
 * eps from seed np/sh (Math.round((np / sh) * 100) / 100) and serves it as
 * an observation, and that derivation disagrees with the record's own
 * price/pe by >10% in the overwhelming majority of complete records (the
 * np/sh units are not reconcilable with price — the derivation invents a
 * number, it does not recover one). The POST batch path is worse: it
 * hardcodes eps: 0 — an observation of exactly zero profit per share that
 * nobody observed. There is NO sourced EPS reference for the seed (the
 * founder has not provided one), so Rule 3/16's sanctioned option is null
 * ("—" in UI).
 *
 * The contract this file pins:
 *   1. GET static fallback: eps === null (not 0, not the np/sh-derived
 *      number).
 *   2. POST static fallback: eps === null (not the hardcoded 0).
 *   3. F007 extension: when the verdict gate suppresses the consensus
 *      (seed-quality data → verdictsAllowed false), topBull/topBear are
 *      suppressed ENTIRELY — null on the wire (names, narratives and
 *      scores), not objects with null scores. A suppressed panel has no
 *      "top" anything: ranking rishis on data whose verdicts were
 *      suppressed is a derived judgement, and F007 already established
 *      that derived judgements die with the suppressed consensus.
 *   4. Positive control: on verdict-allowed data the topBull/topBear
 *      summaries still ship (the live path is untouched).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { freezeLiveClock, restoreLiveClock, LIVE_AS_OF } from "./fixtures/liveClock";
import type { NextRequest } from "next/server";
import { GET as getFundamentals, POST as postFundamentals } from "@/app/api/fundamentals/route";
import { fetchFullFundamentals } from "@/lib/liveFundamentals";
import { getStockScore } from "@/lib/scoring";
import { sanitizeConsensus } from "@/lib/consensus/sanitize";
import { STOCKS } from "@/data/stocks";

vi.mock("@/lib/liveFundamentals", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/liveFundamentals")>();
  return { ...real, fetchFullFundamentals: vi.fn(real.fetchFullFundamentals) };
});

afterEach(() => {
  vi.restoreAllMocks();
  // FROZEN-CLOCK: the positive control below freezes `Date`; every other
  // test in this file runs on the real clock.
  restoreLiveClock();
});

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

describe("D1: the seed EPS is unknown — null on the wire, never derived", () => {
  it("GET static fallback: eps is null (not the np/sh derivation, not 0)", async () => {
    vi.mocked(fetchFullFundamentals).mockResolvedValue(null);
    // Fresh cache key (the module cache persists 24h across this file) —
    // use a symbol the other tests do not touch.
    const res = await getFundamentals(getReq("/api/fundamentals?symbol=TITAN"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.source).toBe("static");
    expect(body.eps).toBeNull();
  });

  it("GET static fallback: no derived eps number survives on the raw wire", async () => {
    vi.mocked(fetchFullFundamentals).mockResolvedValue(null);
    const res = await getFundamentals(getReq("/api/fundamentals?symbol=TATAELXSI"));
    const raw = await res.text();
    expect(raw).toMatch(/"eps":\s*null/);
  });

  it("POST static fallback: eps is null (not the hardcoded 0)", async () => {
    vi.mocked(fetchFullFundamentals).mockResolvedValue(null);
    const res = await postFundamentals(postReq({ symbols: ["TATAINVEST"] }));
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, Record<string, unknown>>;
    expect(body["TATAINVEST"].source).toBe("static");
    expect(body["TATAINVEST"].eps).toBeNull();
  });
});

describe("D1/C20: the whole seed dataset — no EPS may be derived from irreconcilable units", () => {
  it("no record's np/sh ratio agrees with its own price/pe well enough to source an EPS (the >1.5x consultant finding)", () => {
    // C20: cross-field invariants run over EVERY record, not a sample.
    // B-31: 809 of 828 records with the four fields had price/PE
    // differing from np/sh by more than 1.5x — the units are
    // irreconcilable, so the route must not derive EPS from np/sh for
    // ANY record. This pins the dataset fact the fix rests on: if a
    // future seed import ever makes the fields reconcilable, this test
    // goes red and the derivation question reopens.
    let complete = 0;
    let reconcilable = 0;
    for (const s of Object.values(STOCKS)) {
      // B4: s.price is number|null — null fails the >0 test and is skipped.
      if (!(s.np > 0) || !(s.sh > 0) || !s.pe || !(s.price !== null && s.price > 0)) continue;
      complete += 1;
      const derived = s.np / s.sh;
      const implied = (s.price as number) / s.pe; // guarded >0 above
      const ratio = Math.max(derived, implied) / Math.min(derived, implied);
      if (ratio <= 1.5) reconcilable += 1;
    }
    // The consultant's count: 828 complete records, 809 beyond 1.5x
    // (98%+ irreconcilable). Assert the SAME shape with tolerance for
    // seed churn: ≥800 complete, ≤5% reconcilable — if the seed ever
    // becomes honest, this red line forces a look.
    expect(complete).toBeGreaterThanOrEqual(800);
    expect(reconcilable / complete).toBeLessThanOrEqual(0.05);
  });

  it("every seed record's static fundamentals response serves eps null (whole-dataset wire check)", async () => {
    // C20's second clause: assert the WHOLE response, over every record.
    // The route's per-IP rate limit fails open when Supabase is
    // unconfigured (as in this test env), so the fan-out below stays on
    // the static path; the shared module cache is bypassed per-symbol by
    // the live-mock returning null. A record whose response escapes
    // (non-static, e.g. a cached live shape from a prior test) is
    // skipped here — the contract under test is the STATIC fallback's
    // eps, and the three targeted tests above already pin single-symbol
    // wire shapes; this sweep pins that no symbol's static shape
    // differs.
    vi.mocked(fetchFullFundamentals).mockResolvedValue(null);
    const symbols = Object.keys(STOCKS);
    expect(symbols.length).toBeGreaterThanOrEqual(800);
    let checked = 0;
    for (const sym of symbols) {
      // searchParams.set — URL-safe for registry symbols containing '&'
      // (M&M) which a raw `?symbol=${sym}` interpolation would split.
      const url = new URL("https://x/api/fundamentals");
      url.searchParams.set("symbol", sym);
      const res = await getFundamentals({ nextUrl: url, headers: new Headers() } as unknown as NextRequest);
      // Registry-gated route: every seed symbol passes (verified —
      // normalizeSymbolInput resolves all 898 keys to themselves).
      expect(res.status).toBeLessThan(400);
      if (res.status !== 200) continue;
      const raw = await res.text();
      if (raw.includes('"source":"static"')) {
        checked += 1;
        expect(raw).toMatch(/"eps":\s*null/);
      }
    }
    // The sweep must have actually exercised the static path for the
    // bulk of the dataset, or it proves nothing (C20: whole dataset).
    expect(checked).toBeGreaterThanOrEqual(symbols.length * 0.95);
  });
});

describe("D1: topBull/topBear are suppressed ENTIRELY with the consensus", () => {
  it("the suppressed report (seed data): topBull/topBear are null, not objects", () => {
    const tcs = STOCKS["TCS"];
    expect(tcs).toBeTruthy();
    const report = getStockScore(tcs);
    // The gate: seed data → no verdict (existing F007 behavior).
    expect(report.consensus).toBeNull();
    expect(report.dataQuality).toBe("seed");
    // RED pre-fix: the names/narratives survive today (only the scores
    // are nulled by F007's suppressDerivedJudgements).
    expect(report.topBull).toBeNull();
    expect(report.topBear).toBeNull();
  });

  it("the API sanitizer serves the suppressed shape honestly (wire contract)", () => {
    const tcs = STOCKS["TCS"];
    const sanitized = sanitizeConsensus(getStockScore(tcs));
    expect(sanitized.consensus).toBeNull();
    // Not { name, full, label, score: null } — null on the wire, so no
    // surface can render a suppressed bull/bear attribution.
    expect(sanitized.topBull).toBeNull();
    expect(sanitized.topBear).toBeNull();
  });

  it("positive control: verdict-allowed data still ships the summaries", () => {
    // FROZEN-CLOCK (2026-12-27): this control pins what the gate does with
    // a FRESH, fully-live observation. A hardcoded fixture date ages out of
    // lib/dataQuality's 7-day budget against the real wall clock, which is
    // exactly how this test turned into `expected 'delayed' to be 'live'`.
    // Freeze the clock at the fixture's own day and keep the assertion
    // strict — "delayed" is NOT an accepted outcome here.
    freezeLiveClock();
    // A resolved-metrics input whose fields are live-sourced with fresh
    // asOf (verdicts allowed) must still carry the full summary set —
    // the fix must not break the live path.
    const live = {
      symbol: "TCS",
      seed: STOCKS["TCS"],
      fields: {
        pe:        { value: 25,   source: "live", asOf: LIVE_AS_OF },
        roe:       { value: 25,   source: "live", asOf: LIVE_AS_OF },
        roce:      { value: 30,   source: "live", asOf: LIVE_AS_OF },
        de:        { value: 0.5,  source: "live", asOf: LIVE_AS_OF },
        opm:       { value: 24,   source: "live", asOf: LIVE_AS_OF },
        revcagr:   { value: 10,   source: "live", asOf: LIVE_AS_OF },
        epscagr:   { value: 12,   source: "live", asOf: LIVE_AS_OF },
        mktcap:    { value: 1200000, source: "live", asOf: LIVE_AS_OF },
        bvps:      { value: 100,  source: "live", asOf: LIVE_AS_OF },
        promo:     { value: 71,   source: "live", asOf: LIVE_AS_OF },
        pb:        { value: 3.5,  source: "live", asOf: LIVE_AS_OF },
        fcfMargin: { value: 18,   source: "live", asOf: LIVE_AS_OF },
      },
      stock: STOCKS["TCS"],
      seedStatus: "live",
      seedCapturedAt: LIVE_AS_OF,
      pbPriceBasis: "displayed",
    } as unknown as Parameters<typeof getStockScore>[0];
    const report = getStockScore(live);
    expect(report.dataQuality).toBe("live");
    expect(report.consensus).not.toBeNull();
    expect(report.topBull).not.toBeNull();
    expect(report.topBear).not.toBeNull();
    expect(report.topBull?.score).not.toBeNull();
  });
});
