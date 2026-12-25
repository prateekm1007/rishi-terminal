/**
 * PR-K tests — crypto coherence invariants (live QA 2026-12-25).
 *
 * Pins the observed defects as fail-first invariants:
 *   1. SKY carries NO 200-day average (the MKR-era $2,400 figure was a
 *      different denomination — ~60,000x wrong against a $0.04 token).
 *   2. A crypto scorer with a null 200D MA returns score: null
 *      (Insufficient Data), never a NaN-derived fabrication.
 *   3. The total-market-cap derivation is all-or-nothing: any unobserved
 *      asset → null (Unavailable), never a partial sum that can sit
 *      below a single asset's cap.
 *   4. formatUsdCompact never renders "$0.0B" for a sub-$1B value.
 */
import { describe, expect, it } from "vitest";
import { CRYPTO_ASSETS } from "@/data/crypto";
import { scoreSatoshiBodhi } from "@/lib/scoring/scorers/crypto/satoshibodhi";
import { scoreVitalikVeda } from "@/lib/scoring/scorers/crypto/vitalikVeda";
import { scoreMichaelSaylor } from "@/lib/scoring/scorers/crypto/michaelsaylor";
import { formatUsdCompact } from "@/lib/format";

describe("PR-K: SKY's stale MKR-era average is gone", () => {
  it("SKY carries a null 200D MA (no post-redenomination average exists)", () => {
    const sky = CRYPTO_ASSETS.find(a => a.symbol === "SKY");
    expect(sky).toBeDefined();
    expect(sky!.moving200d).toBeNull();
  });

  it("every non-SKY asset keeps its numeric 200D MA", () => {
    for (const a of CRYPTO_ASSETS) {
      if (a.symbol === "SKY") continue;
      expect(typeof a.moving200d).toBe("number");
      expect(Number.isFinite(a.moving200d)).toBe(true);
    }
  });
});

describe("PR-K: scorers fail closed on a null 200D MA", () => {
  const scorers = [
    ["satoshi", scoreSatoshiBodhi],
    ["vitalik", scoreVitalikVeda],
    ["saylor", scoreMichaelSaylor],
  ] as const;

  it.each(scorers)("%s returns score null (Insufficient Data) for SKY", (_name, fn) => {
    const sky = CRYPTO_ASSETS.find(a => a.symbol === "SKY")!;
    const r = fn(sky);
    expect(r.score).toBeNull();
    expect(r.comps).toEqual([]);
  });

  it.each(scorers)("%s still scores BTC (numeric 200D MA present)", (_name, fn) => {
    const btc = CRYPTO_ASSETS.find(a => a.symbol === "BTC")!;
    const r = fn(btc);
    expect(typeof r.score).toBe("number");
  });
});

describe("PR-K: total market cap is all-or-nothing", () => {
  // Reproduces the page's derivation (app/crypto/page.tsx) as the
  // invariant: a partial observation set yields null, never a sum.
  function deriveTotal(prices: Record<string, { price: number | null }>): number | null {
    const observed = CRYPTO_ASSETS.map(asset => {
      const livePrice = prices[asset.symbol];
      const ok = livePrice && typeof livePrice.price === "number" && asset.price > 0;
      return ok ? (livePrice!.price as number) * (asset.marketCap / asset.price) : null;
    });
    return observed.every(v => v !== null) ? (observed as number[]).reduce((s, v) => s + v, 0) : null;
  }

  it("a total below the single largest cap is impossible: BTC-only observation → null", () => {
    // Live QA saw TOTAL $1.29T < BTC $1.95T. With only BTC observed the
    // old code summed BTC alone; the new contract returns null.
    const btc = CRYPTO_ASSETS.find(a => a.symbol === "BTC")!;
    const partial: Record<string, { price: number }> = { BTC: { price: btc.price * 0.66 } };
    const total = deriveTotal(partial);
    expect(total).toBeNull();
  });

  it("every asset observed → the sum is at least the largest single cap", () => {
    const all: Record<string, { price: number }> = {};
    for (const a of CRYPTO_ASSETS) all[a.symbol] = { price: a.price };
    const total = deriveTotal(all);
    expect(total).not.toBeNull();
    const maxCap = Math.max(...CRYPTO_ASSETS.map(a => a.marketCap));
    expect(total!).toBeGreaterThanOrEqual(maxCap);
  });
});

describe("PR-K: formatUsdCompact never says $0.0B", () => {
  it("sub-$1B values render in millions", () => {
    expect(formatUsdCompact(265_000_000)).toBe("$265.0M");
    expect(formatUsdCompact(880_000_000)).toBe("$880.0M");
  });

  it("the billions and trillions tiers are unchanged", () => {
    expect(formatUsdCompact(8_800_000_000)).toBe("$8.8B");
    expect(formatUsdCompact(1_950_000_000_000)).toBe("$1.95T");
  });
});
