/**
 * PR-W2 (2026-12-26) — signed-percent rendering with sub-0.1% precision.
 *
 * The live audit caught JPY/INR showing "+0.08%" for a +0.070% move: the
 * card rendered a 2-decimal `toFixed(2)` over a small FX move. Small moves
 * (|pct| < 0.1) now render three decimals; a genuine zero renders "0.00%"
 * with no sign (a measured zero is not a negative one — no "-0.00%"), and
 * a missing observation renders an em dash with no numeric claim.
 */
export function formatSignedPctSmart(pct: number | null | undefined): string {
  if (typeof pct !== 'number' || !Number.isFinite(pct)) return '—';
  const abs = Math.abs(pct);
  if (abs === 0) return '0.00%';
  let dp = abs < 0.1 ? 3 : 2;
  // A tiny move must never round into a SIGNED zero ("-0.000%") — widen
  // the precision until the rendered magnitude is non-zero.
  while (dp < 6 && Number(abs.toFixed(dp)) === 0) dp += 1;
  return (pct > 0 ? '+' : '-') + abs.toFixed(dp) + '%';
}
