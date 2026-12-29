// P2-STORYBOOK-DOCK: the "Simulate US 10Y Shock" maths — PURE. A parallel
// shift of every tenor by the shock (bps/100 points), labelled "simulated"
// wherever rendered. Bounds are −100…+100 bps; a missing yield stays missing
// (never a shifted 0); the shock itself is clamped before it touches a curve.
export const SHOCK_MIN_BPS = -100;
export const SHOCK_MAX_BPS = 100;
export const SHOCK_STEP_BPS = 5;

export interface CurvePoint { tenor: string; years: number | null; yieldPct: number | null }
export type Curve = ReadonlyArray<CurvePoint>;

export function clampShockBps(bps: number): number {
  if (!Number.isFinite(bps)) return 0;
  return Math.min(SHOCK_MAX_BPS, Math.max(SHOCK_MIN_BPS, Math.round(bps)));
}
export function shiftYield(yieldPct: number | null | undefined, shockBps: number): number | null {
  if (yieldPct === null || yieldPct === undefined || !Number.isFinite(yieldPct)) return null;
  return Number((yieldPct + clampShockBps(shockBps) / 100).toFixed(4));
}
export function shiftYieldCurve(curve: Curve, shockBps: number): CurvePoint[] {
  return curve.map((p) => ({ ...p, yieldPct: shiftYield(p.yieldPct, shockBps) }));
}
/** Long tenor minus short tenor, points; null when either is missing. */
export function curveSlope(curve: Curve, longTenor: string, shortTenor: string): number | null {
  const at = (tenor: string) => curve.find((p) => p.tenor === tenor)?.yieldPct ?? null;
  const a = at(longTenor), b = at(shortTenor);
  return a === null || b === null ? null : Number((a - b).toFixed(4));
}
