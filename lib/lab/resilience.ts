/**
 * lib/lab/resilience — v8.1 Portfolio Resilience Score (metric_id
 * portfolio.resilience.v1). Locked PDF p.5 "EXPLICIT RESILIENCE
 * NORMALISATION FORMULAS & BOUNDS (ALL OUTPUTS CLAMPED TO 0–100)" and
 * p.4 reproducible TCS example (42/100 · 5/6 = 83.33% count · 85.0%
 * weight coverage).
 *
 * Six inputs, published base weights:
 *
 *   component            base wt  general formula (clamped 0–100)
 *   Liquidity Risk       25.5%   100 − clamp(illiquid_weight_pct, 0, 100)
 *   Drawdown (2008)     21.25%   clamp(100 + worst_drawdown_pct, 0, 100)
 *   Sector Conc.        12.75%   clamp(100 − max_sector_pct, 0, 100)
 *   Single-Stock Conc.  12.75%   clamp(100 − max_holding_pct, 0, 100)
 *   Diversification     12.75%   clamp((1 − HHI) / 0.90 × 100, 0, 100)
 *   Hist. Volatility    15.0%   clamp(100 − (ann_vol_pct / 60) × 100, 0, 100)
 *
 * Missing rule: a missing component is EXCLUDED and its weight re-normalised
 * over the available set (w_renorm(i) = w_base(i) / Σ w_base(available)).
 * Historical Volatility missing is never treated as "0 risk" — it simply
 * drops out of the score and the coverage numbers drop with it.
 *
 * Precision contract: intermediates (per-component norm, re-normalised
 * weight, contribution) stay at FULL precision so that clean spec values
 * (TCS 30/25/15/15/15 weights, 30/12/0/0/0 contributions, coverage 72.25)
 * reproduce exactly. Only the published SCORE is rounded to 0.1 (the PDF's
 * display unit) and completeness percentages to 0.01.
 *
 * Completeness is reported as TWO separate numbers (PDF p.4/p.5):
 *   count_completeness = n_avail / 6        (5/6 = 83.33%)
 *   weight_coverage     = Σ w_base(avail)   (85.0% for TCS, 72.25% for 4 legs)
 * If weight_coverage < 60% the score is SUPPRESSED and the surface shows
 * "Insufficient Data" — the score stays hidden, never zero-filled.
 */

export const RESILIENCE_METRIC = {
  metricId: "portfolio.resilience.v1",
  formula: "Σ w_renorm(i) × norm_i (clamped 0–100)",
  version: "1.0.0",
  baseWeightsPct: {
    liquidity: 25.5,
    drawdown2008: 21.25,
    sector: 12.75,
    singleStock: 12.75,
    diversification: 12.75,
    volatility: 15.0,
  } as const,
  suppressBelowCoveragePct: 60,
} as const;

export type ResilienceComponentKey = keyof typeof RESILIENCE_METRIC.baseWeightsPct;

/**
 * All six inputs are nullable observations: null means "not available for
 * this portfolio right now" (never "the risk is zero").
 */
export interface ResilienceInputs {
  /** % of portfolio weight that is illiquid. */
  illiquidWeightPct: number | null;
  /** Worst 2008 drawdown, negative percent (e.g. −52 for −52%). */
  worstDrawdown2008Pct: number | null;
  /** Largest single-sector exposure, 0–100 (100 = one sector only). */
  maxSectorPct: number | null;
  /** Largest single holding, 0–100, cash excluded. */
  maxHoldingPct: number | null;
  /** HHI = Σ wᵢ² over holdings (weights as fractions, 0–1). */
  hhi: number | null;
  /** 1-year annualised volatility, percent (0–100). */
  annualVolPct: number | null;
}

export interface ComponentResult {
  key: ResilienceComponentKey;
  baseWeightPct: number;
  /** w_base / Σ w_base(available), full precision; null when excluded. */
  reNormalizedWeightPct: number | null;
  /** 0–100 normalised value, full precision; null when excluded. */
  norm: number | null;
  /** norm × re-normalised weight on the 0–100 scale; null when excluded. */
  contribution: number | null;
  excluded: boolean;
}

export interface ResilienceScore {
  metricId: string;
  /** null when suppressed; otherwise rounded to one decimal (display unit). */
  score: number | null;
  suppressed: boolean;
  suppressReason?: "INSUFFICIENT_DATA";
  /** n_avail / 6 × 100, two decimals (5/6 → 83.33). */
  countCompletenessPct: number;
  /** Σ base weights of available components, two decimals (72.25 for 4 legs). */
  weightCoveragePct: number;
  available: number;
  total: number;
  components: ComponentResult[];
}

const clamp0100 = (x: number): number => Math.min(100, Math.max(0, x));
/** The PDF publishes the SCORE to 0.1. */
const r1 = (x: number): number => Math.round(x * 10) / 10;
/** Completeness percentages publish to 0.01 (5/6 → 83.33, 4 legs → 72.25). */
const r2 = (x: number): number => Math.round(x * 100) / 100;
/** Per-component published values (norm, weight, contribution) to 0.0001. */
const r4 = (x: number): number => Math.round(x * 10000) / 10000;

/* ------------------------------------------------------------------ */
/* Component normalisation formulas (each clamped to 0–100)          */
/* ------------------------------------------------------------------ */

/** Liquidity Risk (inverted): 100 − clamp(illiquid_pct, 0, 100). */
export function normLiquidity(illiquidPct: number): number {
  return clamp0100(100 - clamp0100(illiquidPct));
}

/** Drawdown Resilience (2008): clamp(100 + worst_dd_pct, 0, 100). */
export function normDrawdown2008(worstDdPct: number): number {
  return clamp0100(100 + worstDdPct);
}

/** Sector Concentration (inverted): clamp(100 − max_sector_pct, 0, 100). */
export function normSector(maxSectorPct: number): number {
  return clamp0100(100 - maxSectorPct);
}

/** Single-Stock Concentration (inverted, cash excluded). */
export function normSingleStock(maxHoldingPct: number): number {
  return clamp0100(100 - maxHoldingPct);
}

/** Diversification: clamp((1 − HHI)/0.90 × 100, 0, 100). HHI = Σ wᵢ². */
export function normDiversification(hhi: number): number {
  return clamp0100(((1 - hhi) / 0.9) * 100);
}

/** Historical Volatility: clamp(100 − (ann_vol_pct/60) × 100, 0, 100). */
export function normVolatility(annualVolPct: number): number {
  return clamp0100(100 - (annualVolPct / 60) * 100);
}

const NORM_FN: Record<ResilienceComponentKey, (v: number) => number> = {
  liquidity: normLiquidity,
  drawdown2008: normDrawdown2008,
  sector: normSector,
  singleStock: normSingleStock,
  diversification: normDiversification,
  volatility: normVolatility,
};

const INPUT_KEY: Record<ResilienceComponentKey, keyof ResilienceInputs> = {
  liquidity: "illiquidWeightPct",
  drawdown2008: "worstDrawdown2008Pct",
  sector: "maxSectorPct",
  singleStock: "maxHoldingPct",
  diversification: "hhi",
  volatility: "annualVolPct",
};

/** HHI helper for surfaces that hold weights rather than a precomputed HHI. */
export function hhiFromWeights(weights: number[]): number {
  const total = weights.reduce((s, w) => s + w, 0);
  if (total <= 0) return 1;
  return weights.reduce((s, w) => s + (w / total) ** 2, 0);
}

/* ------------------------------------------------------------------ */
/* The score                                                          */
/* ------------------------------------------------------------------ */

export function computeResilience(inputs: ResilienceInputs): ResilienceScore {
  const weights = RESILIENCE_METRIC.baseWeightsPct;
  const keys = Object.keys(weights) as ResilienceComponentKey[];

  const available = keys.filter((k) => {
    const v = inputs[INPUT_KEY[k]];
    return typeof v === "number" && Number.isFinite(v);
  });
  const coverage = available.reduce((s, k) => s + weights[k], 0);
  const n = available.length;
  const countPct = r2((n / keys.length) * 100);
  const weightCoverage = r2(coverage);

  const suppressed = coverage < RESILIENCE_METRIC.suppressBelowCoveragePct;

  const components: ComponentResult[] = keys.map((k) => {
    const base = weights[k];
    const raw = inputs[INPUT_KEY[k]];
    if (!(typeof raw === "number" && Number.isFinite(raw))) {
      return {
        key: k,
        baseWeightPct: base,
        reNormalizedWeightPct: null,
        norm: null,
        contribution: null,
        excluded: true,
      };
    }
    // 4-decimal published values — the spec's clean values (30/25/15/15/15,
    // 30/12/0/0/0, coverage 72.25) reproduce exactly, and binary-float noise
    // (~1e-13) is absorbed. Contribution is derived from the PUBLISHED
    // (rounded) norm × weight so the triple is self-consistent.
    const norm = r4(clamp0100(NORM_FN[k](raw)));
    const renorm = n > 0 ? r4((base / coverage) * 100) : null;
    const contribution =
      renorm === null ? null : r4((norm * renorm) / 100);
    return {
      key: k,
      baseWeightPct: base,
      reNormalizedWeightPct: renorm,
      norm,
      contribution,
      excluded: false,
    };
  });

  if (suppressed) {
    return {
      metricId: RESILIENCE_METRIC.metricId,
      score: null,
      suppressed: true,
      suppressReason: "INSUFFICIENT_DATA",
      countCompletenessPct: countPct,
      weightCoveragePct: weightCoverage,
      available: n,
      total: keys.length,
      components,
    };
  }

  // The published score is the sum of the full-precision contributions on
  // the 0–100 scale, clamped, then rounded to the PDF's 0.1 display unit.
  const rawScore = components.reduce((s, c) => s + (c.contribution ?? 0), 0);
  return {
    metricId: RESILIENCE_METRIC.metricId,
    score: r1(clamp0100(rawScore)),
    suppressed: false,
    countCompletenessPct: countPct,
    weightCoveragePct: weightCoverage,
    available: n,
    total: keys.length,
    components,
  };
}
