// lib/stockDetail/client/verdict.ts — v88 Stock Detail workspace (PURE, client-safe).
//
// Zone C's "Verdict" card: TWO separate things, named separately (spec §07):
//   · the Stock Screening Verdict — the screener's own row value for this symbol
//     (`consensus.consensus`; verdict parity pins list value == detail value);
//   · the 20-framework persona mean — the arithmetic mean of the displayed
//     per-Rishi scores (lib/lab/frameworkRows averageScore).
// They are not the same number and neither is derived from the other. Both are
// withheld when the record's dataQuality does not allow verdicts (P0-1: seed rows
// show no verdict) — then the card says so and carries no number.
// The card's Evidence records are built by the lazy drawer
// (verdictRecords in lib/stockDetail/client/evidence) from this summary.

import { averageScore } from "@/lib/lab/frameworkRows";
import type { SanitizedConsensus } from "@/lib/consensus/sanitize";

export interface VerdictSummary {
  /** Whether the record's dataQuality allows verdict content (P0-1 gate). */
  allowed: boolean;
  /** The screener's screening verdict, or null when withheld / not computed. */
  screening: number | null;
  /** Mean of the displayed persona scores; null when withheld or when no score is numeric. */
  personaMean: number | null;
  /** How many persona scores are numeric (the mean's denominator, shown beside it). */
  scoresCount: number;
  /** The consensus' own closed state word (live | delayed | seed | missing). */
  dataQuality: SanitizedConsensus["dataQuality"];
  category: string;
}

export function verdictSummary(consensus: SanitizedConsensus, allowed: boolean): VerdictSummary {
  const scores = consensus.verdicts.map((v) => v.score).filter((s): s is number => typeof s === "number" && Number.isFinite(s));
  return {
    allowed,
    screening: allowed ? consensus.consensus : null,
    personaMean: allowed ? averageScore(scores) : null,
    scoresCount: scores.length,
    dataQuality: consensus.dataQuality,
    category: consensus.category,
  };
}
