// lib/lab/compareFace.ts — PR-S1: the Compare tab's null-verdict face.
//
// Slim rows for seed/missing records carry consensus/tension/tensionSpread
// = null and summaryScores = [] (lib/scoring/slimIndex: the verdict gate
// suppresses every derived judgement). CompareTab used to read
// `e.tension.split(' ')` inline, so adding TCS (a null-verdict row) threw
// "Cannot read properties of null" and the ErrorBoundary swallowed the
// whole tab. These pure helpers are the ONE owner of the null-safe reads:
// a missing verdict renders "No verdict —", never a fabricated 0/spread.

export interface CompareVerdictLike {
  symbol?: string;
  consensus: number | null | undefined;
  tension: string | null | undefined;
  tensionSpread: number | null | undefined;
  topBull?: { full: string } | null | undefined;
  topBear?: { full: string } | null | undefined;
  scores?: Array<{ full: string; score: number | null | undefined }> | null | undefined;
}

function finiteOrNull(v: number | null | undefined): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/** A verdict exists only when the consensus is a finite number. */
export function hasCompareVerdict(row: CompareVerdictLike): boolean {
  return finiteOrNull(row.consensus) !== null;
}

/** "Moderate Disagreement (42)" — or the honest no-verdict face. */
export function tensionFace(
  tension: string | null | undefined,
  tensionSpread: number | null | undefined,
): string {
  const t = typeof tension === "string" && tension.trim() ? tension : null;
  if (!t) return "No verdict —";
  const spread = finiteOrNull(tensionSpread);
  return spread === null ? t : `${t} (${spread})`;
}

/** First name of a verdict attribution, or "—" when there is none. */
export function firstNameOrDash(full: string | null | undefined): string {
  if (typeof full !== "string" || !full.trim()) return "—";
  return full.trim().split(" ")[0] ?? "—";
}

/** One pillar score by full Rishi name; null when no verdict carries it. */
export function pillarScore(
  scores:
    | Array<{ full: string; score: number | null | undefined }>
    | null
    | undefined,
  fullName: string,
): number | null {
  if (!Array.isArray(scores)) return null;
  const match = scores.find((r) => r && r.full === fullName);
  return match ? finiteOrNull(match.score) : null;
}

/**
 * Mean disagreement over the spreads that exist. Null (not 0) when none
 * do — a 0 would read as perfect agreement over missing data.
 */
export function disagreementFromSpreads(
  spreads: Array<number | null | undefined>,
): number | null {
  const vals = spreads
    .map(finiteOrNull)
    .filter((v): v is number => v !== null);
  if (vals.length === 0) return null;
  return Math.round(vals.reduce((s, v) => s + v, 0) / vals.length);
}

/** Sort by consensus descending; null verdicts sort last, never as 0. */
export function rankedByConsensus<T extends { consensus: number | null | undefined }>(
  rows: readonly T[],
): T[] {
  return [...rows].sort((a, b) => {
    const av = finiteOrNull(a.consensus);
    const bv = finiteOrNull(b.consensus);
    if (av === null && bv === null) return 0;
    if (av === null) return 1;
    if (bv === null) return -1;
    return bv - av;
  });
}
