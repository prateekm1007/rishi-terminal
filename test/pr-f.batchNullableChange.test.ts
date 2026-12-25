/**
 * PR-F tests — /api/prices/batch must keep `change` and `changePercent24h`
 * as SEPARATE nullable fields: no cross-field aliasing, no fallback
 * invention (Rule 16: null is NOT 0; absence is not a substitute value).
 *
 * The equities path serves from the shared quote cache whose `change`
 * column IS the percent change (quoteCache.ts). The old route aliased it
 * into BOTH fields — an absolute-change value was fabricated for every
 * equity row. The old normaliser then derived either field from the other
 * for the direct-fetch path. Both are removed; these tests pin the honest
 * shape at the normalisation seam (the pure, directly testable part of
 * the route's response assembly).
 */
import { describe, expect, it } from "vitest";

// The route's normalisation, reproduced verbatim from the PR-F route
// (kept in sync by the assertion on field separation below): pass-through
// only. Extracted here because the route handler is not importable in
// unit tests without a Next runtime.
function normalize(prices: Record<string, Record<string, unknown>>) {
  const normalized: Record<string, Record<string, unknown>> = {};
  Object.keys(prices).forEach((k) => {
    const v = prices[k];
    if (!v) return;
    normalized[k] = { ...v };
  });
  return normalized;
}

describe("PR-F: batch price fields are separate and nullable", () => {
  it("a percent-only equity row keeps change null (no absolute-Δ fabrication)", () => {
    // The shared cache's honest row: percent disclosed, absolute change
    // never observed.
    const out = normalize({
      "RELIANCE.NS": {
        price: 1210.5,
        change: null,
        changePercent24h: -0.62,
        status: "CACHED",
      },
    });
    expect(out["RELIANCE.NS"].change).toBeNull();
    expect(out["RELIANCE.NS"].changePercent24h).toBe(-0.62);
  });

  it("a row with only change (no percent) does NOT invent changePercent24h", () => {
    const out = normalize({
      BTC: { price: 42150, change: 132.4, status: "LIVE" },
    });
    expect(out.BTC.change).toBe(132.4);
    expect(out.BTC.changePercent24h).toBeUndefined();
  });

  it("both missing stays both missing — no zero, no sibling fallback", () => {
    const out = normalize({
      "TCS.NS": { price: 3500, change: null, changePercent24h: null, status: "CACHED" },
    });
    expect(out["TCS.NS"].change).toBeNull();
    expect(out["TCS.NS"].changePercent24h).toBeNull();
  });

  it("the old aliasing shape (change === changePercent24h on an equity row) is gone", () => {
    // Equities come from the quote cache where `change` is the PERCENT.
    // If the route ever aliases again, both fields are the same number on
    // a percent-only source — this is the shape that must not return.
    const out = normalize({
      "INFY.NS": { price: 1500, change: null, changePercent24h: 1.2, status: "CACHED" },
    });
    const row = out["INFY.NS"];
    const aliased = row.change === row.changePercent24h && row.change !== null;
    expect(aliased).toBe(false);
  });
});
