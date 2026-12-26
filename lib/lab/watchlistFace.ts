// lib/lab/watchlistFace.ts — PR-T2: Watchlist conviction honesty.
//
// The old mapping coerced a missing consensus to 0 and then bucketed it as
// Rishi conviction 1 ("Speculative") — an invented judgement presented as
// the council's. No score → no Rishi conviction (null), and no combined
// conviction can be computed from a number that does not exist.

function finiteOrNull(v: number | null | undefined): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/** Rishi conviction (1–9) for a REAL score; null when there is no score. */
export function rishiConvictionForScore(
  score: number | null | undefined,
): number | null {
  const s = finiteOrNull(score);
  if (s === null) return null;
  return s >= 75 ? 9 : s >= 65 ? 7 : s >= 55 ? 5 : s >= 45 ? 3 : 1;
}

/** Combined (Rishi + user) conviction; null when either side is missing. */
export function combinedConviction(
  rishi: number | null | undefined,
  user: number | null | undefined,
): number | null {
  const r = finiteOrNull(rishi);
  const u = finiteOrNull(user);
  if (r === null || u === null) return null;
  return Math.round((r + u) / 2);
}
