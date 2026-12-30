/**
 * Phase 0 · slice v81-0.2 — Portfolio Resilience Score (portfolio.resilience.v1).
 *
 * Fixture provenance: the TCS example is the locked PDF p.4 "REPRODUCIBLE
 * PORTFOLIO.RESILIENCE FORMULA — TCS EXAMPLE" (42/100 · 5/6 = 83.33% · 85.0%
 * weight coverage) plus the p.5 "EXTREME & MISSING RULE" column. These are
 * the spec's own acceptance values, pinned here so the shared engine can be
 * re-derived by any surface without re-implementing the math.
 */
import { describe, expect, it } from "vitest";
import {
  computeResilience,
  hhiFromWeights,
  normDiversification,
  normDrawdown2008,
  normLiquidity,
  normSector,
  normSingleStock,
  normVolatility,
  RESILIENCE_METRIC,
  type ResilienceInputs,
} from "@/lib/lab/resilience";

/** The TCS seed from PDF p.4 (one stock, IT, 2008 drawdown −52%, vol unknown). */
const TCS_INPUT: ResilienceInputs = {
  illiquidWeightPct: 0,
  worstDrawdown2008Pct: -52,
  maxSectorPct: 100,
  maxHoldingPct: 100,
  hhi: 1.0,
  annualVolPct: null, // unavailable — excluded, never "0 risk"
};

describe("component normalisation formulas (each clamped to 0–100)", () => {
  it("liquidity: 100 − clamp(illiquid_pct,0,100); >100 caps at 0", () => {
    expect(normLiquidity(0)).toBe(100);
    expect(normLiquidity(40)).toBe(60);
    expect(normLiquidity(100)).toBe(0);
    expect(normLiquidity(150)).toBe(0); // capped
  });

  it("drawdown(2008): clamp(100 + dd_pct,0,100); ≤−100 → 0", () => {
    expect(normDrawdown2008(-52)).toBe(48);
    expect(normDrawdown2008(0)).toBe(100);
    expect(normDrawdown2008(-100)).toBe(0);
    expect(normDrawdown2008(-120)).toBe(0);
  });

  it("sector: clamp(100 − max_sector_pct,0,100); 100%→0, 10 equal→90", () => {
    expect(normSector(100)).toBe(0);
    expect(normSector(90)).toBe(10);
    expect(normSector(10)).toBe(90); // 10 equal sectors, max 10%
    expect(normSector(0)).toBe(100);
  });

  it("single-stock: clamp(100 − max_holding_pct,0,100); 100%→0", () => {
    expect(normSingleStock(100)).toBe(0);
    expect(normSingleStock(50)).toBe(50);
    expect(normSingleStock(0)).toBe(100);
  });

  it("diversification: (1−HHI)/0.9×100; HHI=Σw²; ≥10 equal→100", () => {
    expect(normDiversification(1.0)).toBe(0); // single holding
    expect(normDiversification(0.5)).toBe((0.5 / 0.9) * 100);
    // 10 equal holdings: HHI = 10 × (0.1)² = 0.1 → (1−0.1)/0.9 = 100
    expect(normDiversification(0.1)).toBe(100);
  });

  it("volatility: clamp(100 − (ann_vol_pct/60)×100,0,100)", () => {
    expect(normVolatility(0)).toBe(100);
    expect(normVolatility(60)).toBe(0);
    expect(normVolatility(120)).toBe(0); // clamped, never negative
  });
});

describe("TCS reproducible example — PDF p.4 acceptance fixture", () => {
  const r = computeResilience(TCS_INPUT);

  it("scores exactly 42.0 / 100 (30.0 + 12.0 + 0 + 0 + 0)", () => {
    expect(r.suppressed).toBe(false);
    expect(r.score).toBe(42.0);
  });

  it("reports 5/6 = 83.33% count AND 85.0% weight coverage (two separate numbers)", () => {
    expect(r.available).toBe(5);
    expect(r.total).toBe(6);
    expect(r.countCompletenessPct).toBe(83.33);
    expect(r.weightCoveragePct).toBe(85.0);
  });

  it("publishes the re-normalised weights the PDF shows (30/25/15/15/15)", () => {
    const by = (k: string) => r.components.find((c) => c.key === (k as never));
    expect(by("liquidity")?.reNormalizedWeightPct).toBe(30.0);
    expect(by("drawdown2008")?.reNormalizedWeightPct).toBe(25.0);
    expect(by("sector")?.reNormalizedWeightPct).toBe(15.0);
    expect(by("singleStock")?.reNormalizedWeightPct).toBe(15.0);
    expect(by("diversification")?.reNormalizedWeightPct).toBe(15.0);
  });

  it("publishes per-component contributions (30.0, 12.0, 0, 0, 0)", () => {
    const by = (k: string) => r.components.find((c) => c.key === (k as never));
    expect(by("liquidity")?.contribution).toBe(30.0);
    expect(by("drawdown2008")?.contribution).toBe(12.0);
    expect(by("sector")?.contribution).toBe(0);
    expect(by("singleStock")?.contribution).toBe(0);
    expect(by("diversification")?.contribution).toBe(0);
  });

  it("excludes volatility (not treated as 0 risk) with no contribution", () => {
    const vol = r.components.find((c) => c.key === "volatility");
    expect(vol?.excluded).toBe(true);
    expect(vol?.reNormalizedWeightPct).toBeNull();
    expect(vol?.contribution).toBeNull();
    // and the base weight register still carries it (it is not dropped):
    expect(RESILIENCE_METRIC.baseWeightsPct.volatility).toBe(15.0);
  });
});

describe("extreme & missing rules — PDF p.5", () => {
  it("all six available ⇒ full weight coverage, no re-normalisation", () => {
    const r = computeResilience({
      illiquidWeightPct: 0,
      worstDrawdown2008Pct: -20,
      maxSectorPct: 50,
      maxHoldingPct: 50,
      hhi: 0.5,
      annualVolPct: 30,
    });
    expect(r.available).toBe(6);
    expect(r.countCompletenessPct).toBe(100);
    expect(r.weightCoveragePct).toBe(100.0);
    // No re-normalisation happens (coverage is 100), so each re-normalised
    // weight rounds back to its base weight and the set still sums to 100:
    for (const c of r.components) {
      expect(c.reNormalizedWeightPct).toBeCloseTo(c.baseWeightPct, 0);
    }
    const renormSum = r.components.reduce((s, c) => s + (c.reNormalizedWeightPct ?? 0), 0);
    expect(renormSum).toBeCloseTo(100, 0);
  });

  it("only the 15% volatility leg available ⇒ coverage 15% < 60% ⇒ suppressed", () => {
    const r = computeResilience({
      illiquidWeightPct: null,
      worstDrawdown2008Pct: null,
      maxSectorPct: null,
      maxHoldingPct: null,
      hhi: null,
      annualVolPct: 20,
    });
    expect(r.suppressed).toBe(true);
    expect(r.suppressReason).toBe("INSUFFICIENT_DATA");
    expect(r.score).toBeNull();
    expect(r.weightCoveragePct).toBe(15.0);
  });

  it("3 legs totalling 59.5% (< 60) still suppress — boundary is strict '<'", () => {
    // liquidity 25.5 + drawdown 21.25 + sector 12.75 = 59.5
    const r = computeResilience({
      illiquidWeightPct: 0,
      worstDrawdown2008Pct: -10,
      maxSectorPct: 60,
      maxHoldingPct: null,
      hhi: null,
      annualVolPct: null,
    });
    expect(r.suppressed).toBe(true);
    expect(r.weightCoveragePct).toBe(59.5);
  });

  it("4 legs totalling 72.25% (≥ 60) do NOT suppress", () => {
    const r = computeResilience({
      illiquidWeightPct: 0,
      worstDrawdown2008Pct: -10,
      maxSectorPct: 60,
      maxHoldingPct: 70,
      hhi: null,
      annualVolPct: null,
    });
    expect(r.suppressed).toBe(false);
    expect(r.weightCoveragePct).toBe(72.25);
    expect(typeof r.score).toBe("number");
  });

  it("score is a convex combination of clamped norms: all norms 100 ⇒ 100, all 0 ⇒ 0", () => {
    // Every component norm at its maximum (incl. hhi 0 / 0% exposures, the
    // degenerate-but-valid clamp identities). Per-component contributions
    // round to one decimal, so their sum can overshoot (100.2) — the clamp
    // is what lands the published score exactly on 100:
    const perfect = computeResilience({
      illiquidWeightPct: 0,
      worstDrawdown2008Pct: 0,
      maxSectorPct: 0,
      maxHoldingPct: 0,
      hhi: 0,
      annualVolPct: 0,
    });
    expect(perfect.components.every((c) => c.norm === 100)).toBe(true);
    expect(perfect.score).toBe(100);
    // and the worst case is exactly 0:
    const worst = computeResilience({
      illiquidWeightPct: 100,
      worstDrawdown2008Pct: -100,
      maxSectorPct: 100,
      maxHoldingPct: 100,
      hhi: 1.0,
      annualVolPct: 60,
    });
    expect(worst.score).toBe(0);
    // A realistic GOOD book scores high but can never hit 100: it carries
    // >0 sector/stock concentration and >0 HHI by construction. Pin the
    // bound, not a fantasy value:
    const realistic = computeResilience({
      illiquidWeightPct: 0,
      worstDrawdown2008Pct: 0,
      maxSectorPct: 10,
      maxHoldingPct: 10,
      hhi: 0.1,
      annualVolPct: 0,
    });
    expect(realistic.score).toBeGreaterThan(80);
    expect(realistic.score).toBeLessThan(100);
  });
});

describe("HHI helper", () => {
  it("Σ wᵢ² over normalised weights; single holding ⇒ 1, 10 equal ⇒ 0.1", () => {
    expect(hhiFromWeights([100])).toBeCloseTo(1.0);
    expect(hhiFromWeights(Array(10).fill(10))).toBeCloseTo(0.1, 6);
    expect(hhiFromWeights([0, 0])).toBe(1); // degenerate total ⇒ 1
  });
});
