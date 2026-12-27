/**
 * F007 (consultant audit P2-1, 2026-12-22) — seed-data verdict
 * consistency. Rule 21: RED before the fix; raw output in the PR.
 *
 * The consultant's finding at afa40d9: /api/rishis/TCS gives no
 * consensus because the data is seed data, yet still reports
 * "Moderate Disagreement" with a spread of 50 — derived judgements
 * surviving on data whose verdicts are suppressed.
 *
 * The contract this file pins (C1/rules 3/4): when the verdict gate
 * suppresses the consensus (dataQuality seed/missing on the resolved
 * path, or seed placeholder on the bare path), EVERY derived
 * judgement is suppressed too:
 *   - consensus null, category "No Verdict — <quality>" (existing),
 *   - tension renders "—" (null semantics on the wire: null),
 *   - tensionSpread null (never a computed spread on suppressed data),
 *   - dispersion null,
 *   - topBull/topBear scores null.
 * Positive control: on data where verdicts are allowed, tension and
 * spread still compute (the fix must not break the live path).
 */
import { afterEach, describe, expect, it } from "vitest";
import { freezeLiveClock, restoreLiveClock, LIVE_AS_OF } from "./fixtures/liveClock";
import { getStockScore } from "@/lib/scoring";
import { sanitizeConsensus } from "@/lib/consensus/sanitize";
import { STOCKS } from "@/data/stocks";

afterEach(() => {
  // FROZEN-CLOCK: the positive control freezes `Date`; restore it for
  // every other test in this file (and the next file in the worker).
  restoreLiveClock();
});

describe("F007: derived judgements die with the suppressed consensus", () => {
  it("TCS (seed): no verdict → tension/spread/dispersion/topBull-topBear suppressed", () => {
    const tcs = STOCKS["TCS"];
    expect(tcs).toBeTruthy();
    const report = getStockScore(tcs);
    // The gate: seed data → no verdict (this is the existing behavior the
    // consultant observed).
    expect(report.consensus).toBeNull();
    expect(report.dataQuality).toBe("seed");
    // RED pre-fix: these survive today.
    expect(report.tension).toBeNull();
    expect(report.tensionSpread).toBeNull();
    expect(report.dispersion).toBeNull();
    // D1 (Round 61) extends the contract: the attributions are
    // suppressed ENTIRELY — null on the wire, not objects with null
    // scores (F007's original assertion was scores-only).
    expect(report.topBull).toBeNull();
    expect(report.topBear).toBeNull();
  });

  it("the API sanitizer serves the suppressed shape honestly (wire contract)", () => {
    const tcs = STOCKS["TCS"];
    const sanitized = sanitizeConsensus(getStockScore(tcs));
    expect(sanitized.consensus).toBeNull();
    expect(sanitized.tension).toBeNull();
    expect(sanitized.tensionSpread).toBeNull();
    expect(sanitized.dispersion).toBeNull();
  });

  it("positive control: verdict-allowed data still computes tension and spread", () => {
    // FROZEN-CLOCK (2026-12-27): this control pins what the gate does with
    // a FRESH, fully-live observation. A hardcoded fixture date ages out of
    // lib/dataQuality's 7-day budget against the real wall clock, which is
    // exactly how this test turned into `expected 'delayed' to be 'live'`.
    // Freeze the clock at the fixture's own day; keep the assertion strict.
    freezeLiveClock();
    // A resolved-metrics input whose fields are live-sourced with fresh
    // asOf (verdicts allowed) must still carry the full judgement set.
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
    expect(report.tension).not.toBeNull();
    expect(report.tensionSpread).not.toBeNull();
  });
});
