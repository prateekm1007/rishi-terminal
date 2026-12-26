/**
 * lib/lab/prWFace — pure faces for the PR-W blind-spot residuals in the
 * Portfolio Lab (audit directions #536–#539, Step 2). One owner for each
 * classification the lab renders, so the UI text and the tests read the
 * same code (C4).
 */

/** Stress-test move label by SIGN: a positive projected move is a Gain,
 *  never rendered under the word "Loss" (USDINR +10% → +4.0% gain). */
export function stressMoveLabel(amount: number): "Gain" | "Loss" | "No change" {
  if (!Number.isFinite(amount) || amount === 0) return "No change";
  return amount > 0 ? "Gain" : "Loss";
}

/**
 * Best/worst performer of the rankable holdings. With a single rankable
 * holding the same stock is trivially both — rendering ▲ TCS and ▼ TCS
 * side by side claims a spread that does not exist, so worst is null
 * (and with zero rankable holdings, both are null).
 */
export function bestWorstOf<T extends { plPct: number | null }>(
  rows: readonly T[],
): { best: T | null; worst: T | null } {
  const rankable = rows.filter((r) => r.plPct !== null);
  if (rankable.length === 0) return { best: null, worst: null };
  const sorted = [...rankable].sort((a, b) => (b.plPct as number) - (a.plPct as number));
  const best = sorted[0];
  const worst = sorted.length > 1 ? sorted[sorted.length - 1] : null;
  return { best, worst };
}

const CYCLICAL_SECTORS = new Set([
  "Energy", "Infra", "Metals", "Auto", "Realty", "Banking", "Capital Goods", "Industrials",
]);
const DEFENSIVE_SECTORS = new Set(["Pharma", "FMCG", "Utilities", "Healthcare", "Staples"]);

/**
 * Macro-regime sector bucket. IT is deliberately NEITHER: export-led IT
 * services earnings are pro-cyclical to global tech spending, so a
 * one-stock TCS book previously read "100% Defensive" — a classification
 * the audit flagged as false (PR-W).
 */
export function sectorRegimeBucket(sector: string): "cyclical" | "defensive" | "neutral" {
  if (CYCLICAL_SECTORS.has(sector)) return "cyclical";
  if (DEFENSIVE_SECTORS.has(sector)) return "defensive";
  return "neutral";
}
