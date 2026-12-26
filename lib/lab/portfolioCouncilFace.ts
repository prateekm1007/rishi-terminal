// lib/lab/portfolioCouncilFace.ts — PR-T1 (cherry-picked from #538 into
// PR-W 1d821355): portfolio score/council honesty.
//
// OverviewTab and IntelligenceTab coerced a missing consensus to 0 and a
// missing tensionSpread to 0, then labelled the average spread 0 as
// "Strong Consensus … consistent conviction" — a confident verdict over
// portfolios whose holdings have no verdicts at all. These pure helpers
// are the one owner of the null-safe aggregation: no scored holding →
// no score (null), no measured spread → no council label.

export interface CouncilRow {
  consensus: number | null | undefined;
  tensionSpread: number | null | undefined;
  topBull?: string | null | undefined;
  topBear?: string | null | undefined;
}

function finiteOrNull(v: number | null | undefined): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/**
 * Value-weighted portfolio score over holdings that are BOTH priced and
 * scored. Null when no holding qualifies — never a 0/100 over unknowns.
 */
export function portfolioScoreFace(
  rows: Array<{
    score: number | null | undefined;
    current: number | null | undefined;
  }>,
): number | null {
  let weighted = 0;
  let total = 0;
  for (const r of rows) {
    const score = finiteOrNull(r.score);
    const current = finiteOrNull(r.current);
    if (score === null || current === null || current <= 0) continue;
    weighted += score * current;
    total += current;
  }
  if (total <= 0) return null;
  return Math.round(weighted / total);
}

export interface CouncilFace {
  hasVerdict: boolean;
  /** Rounded mean spread over scored holdings; null = unmeasured. */
  avgSpread: number | null;
  label: string;
  verdict: string;
  portfolioBull: string;
  portfolioBear: string;
}

const NO_VERDICT: Omit<CouncilFace, "portfolioBull" | "portfolioBear"> = {
  hasVerdict: false,
  avgSpread: null,
  label: "No verdict available",
  verdict:
    "No council verdict is available — the holdings have no verdict data, so no consensus is inferred.",
};

/** The Rishi Council face for a holdings set (Overview + Intelligence). */
export function councilFace(rows: readonly CouncilRow[]): CouncilFace {
  const bullCount: Record<string, number> = {};
  const bearCount: Record<string, number> = {};
  const spreads: number[] = [];
  let scored = 0;

  for (const h of rows) {
    if (finiteOrNull(h.consensus) === null) continue;
    scored += 1;
    const spread = finiteOrNull(h.tensionSpread);
    if (spread !== null) spreads.push(spread);
    if (h.topBull && h.topBull !== "—") bullCount[h.topBull] = (bullCount[h.topBull] ?? 0) + 1;
    if (h.topBear && h.topBear !== "—") bearCount[h.topBear] = (bearCount[h.topBear] ?? 0) + 1;
  }

  const portfolioBull = Object.entries(bullCount).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "—";
  const portfolioBear = Object.entries(bearCount).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "—";

  if (scored === 0 || spreads.length === 0) {
    return { ...NO_VERDICT, portfolioBull, portfolioBear };
  }

  const avgSpread = Math.round(
    spreads.reduce((s, v) => s + v, 0) / spreads.length,
  );
  const label =
    avgSpread < 15
      ? "Strong Consensus"
      : avgSpread < 30
        ? "Moderate Divergence"
        : avgSpread < 50
          ? "Philosophical Tension"
          : "Deep Conflict";
  const verdict =
    avgSpread < 15
      ? "The Council largely agrees. Your portfolio has coherent philosophy and consistent conviction."
      : avgSpread < 30
        ? "The Council is mildly divided. Conviction exists, but a few holdings spark philosophical disagreement."
        : avgSpread < 50
          ? "The Council debates intensely. Expect mixed signals across holdings and higher uncertainty."
          : "Deep conflict detected. The Council is split sharply—revisit thesis, sizing, and risk limits.";

  return { hasVerdict: true, avgSpread, label, verdict, portfolioBull, portfolioBear };
}
