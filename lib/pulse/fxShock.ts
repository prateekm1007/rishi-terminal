/**
 * lib/pulse/fxShock.ts — the USD/INR shock slider (v8.1 §4.C "USD/INR shock
 * slider").
 *
 * Model inputs are exactly the published Currency Sensitivity Matrix
 * (data/economyPlus/macroData.ts CURRENCY_SENSITIVITY): a labelled
 * HEURISTIC estimate of each sector's earnings sensitivity to a 1% INR
 * move. The slider scales that per-1% figure linearly and shifts the
 * observed USD/INR level; it never invents a new sensitivity. Results
 * carry the heuristic label so they are never read as measurements.
 *
 * Pure and deterministic.
 */

export interface FxSensitivity {
  sector: string;
  inrDepreciation1pct: number;
  inrAppreciation1pct: number;
  netBias: string;
}

export interface FxSectorImpact {
  sector: string;
  /** Estimated earnings impact in percent for the shock (heuristic). */
  impactPct: number;
  direction: "tailwind" | "headwind" | "neutral";
}

export interface FxShockResult {
  /** Shock in percent; positive = rupee weaker (USD/INR up). */
  shockPct: number;
  /** Observed USD/INR base level; null when not observed. */
  baseUsdInr: number | null;
  /** base × (1 + shock/100); null when the base is not observed. */
  shockedUsdInr: number | null;
  impacts: FxSectorImpact[];
  /** Always "heuristic": the matrix is an editorial estimate, not a fitted model. */
  basis: "heuristic";
}

export const FX_SHOCK_RANGE = { min: -10, max: 15, step: 0.5 } as const;

/**
 * The v7 scenario presets beside the slider (the mockup's five). Every
 * value sits on the slider's own half-percent grid inside its range, so a
 * preset is always a position the slider can hold — the active pill follows
 * the slider (activeScenario) and a preset click moves the slider.
 */
export const FX_SCENARIO_PRESETS: ReadonlyArray<{ shockPct: number; label: string }> = [
  { shockPct: 0, label: "Base (0%)" },
  { shockPct: -3, label: "Stronger INR (−3%)" },
  { shockPct: 3, label: "Mild Drift (+3%)" },
  { shockPct: 8, label: "Stress (+8%)" },
  { shockPct: 15, label: "Tail Risk (+15%)" },
];

/** The preset equal to the (clamped) slider value, or null when the slider sits between presets. */
export function activeScenario(shockPct: number): number | null {
  const s = clampShock(shockPct);
  return FX_SCENARIO_PRESETS.find((p) => p.shockPct === s)?.shockPct ?? null;
}

export function clampShock(v: number): number {
  if (!Number.isFinite(v)) return 0;
  // Owner directive (2027-01-01, the locked mockup's slider): half-percent
  // steps across −10%…+15% — snap to the nearest 0.5 so an off-grid value
  // (e.g. 2.6) lands on the slider's own grid (2.5), never an unreachable one.
  const snapped = Math.round(v * 2) / 2;
  return Math.max(FX_SHOCK_RANGE.min, Math.min(FX_SHOCK_RANGE.max, snapped));
}

export function fxSectorImpact(s: FxSensitivity, shockPct: number): FxSectorImpact {
  const per1 = shockPct >= 0 ? s.inrDepreciation1pct : s.inrAppreciation1pct;
  const raw = per1 * Math.abs(shockPct);
  const impactPct = Math.round(raw * 100) / 100;
  return {
    sector: s.sector,
    impactPct,
    direction: impactPct > 0 ? "tailwind" : impactPct < 0 ? "headwind" : "neutral",
  };
}

export function fxShock(matrix: readonly FxSensitivity[], shockPct: number, baseUsdInr: number | null): FxShockResult {
  const s = clampShock(shockPct);
  const shocked = baseUsdInr !== null && Number.isFinite(baseUsdInr) ? Math.round(baseUsdInr * (1 + s / 100) * 10000) / 10000 : null;
  return {
    shockPct: s,
    baseUsdInr,
    shockedUsdInr: shocked,
    impacts: matrix.map((m) => fxSectorImpact(m, s)),
    basis: "heuristic",
  };
}
