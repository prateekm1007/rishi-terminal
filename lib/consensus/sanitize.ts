import 'server-only';

import type { ConsensusResult, RishiScore } from './types';
import type { DataQuality } from '../dataQuality';

/**
 * Remediation R3 + Commit M3: server-side sanitization of per-Rishi
 * verdicts before they cross any network/RSC boundary.
 *
 * The FULL ConsensusResult (every Rishi's score, score components and
 * narrative insight) is computed server-side and sanitized here — the
 * client receives RESULTS, never the engine (N1). Under the free-access
 * product (founder decision 2026-10-02) there is NO visibility slice:
 * every caller receives the full verdict set. The historical tier-slice parameter
 * was removed; if a surface needs a bounded LIST summary for payload
 * budget, it slices its own display rows (lib/scoring/slimIndex.ts) and
 * says so — that is a transport decision, never an entitlement.
 *
 * This module is server-only: importing it from client code is a build
 * error, which keeps the sanitization decision physically on the server.
 */

/** Verdict attribution safe to show as part of the free consensus view. */
export interface TrimmedVerdict {
  name: string;
  full: string;
  label: string;
  /** null = insufficient data (T11) — rendered as an em dash. */
  score: number | null;
}

export interface SanitizedConsensus {
  /** THE free consensus number. null also when the record is
   *  verdict-blocked (P0-1: seed/missing data produce no verdict). */
  consensus: number | null;
  category: string;
  /** The closed P0-1 vocabulary (live | delayed | seed | missing) — the
   *  badge reads THIS. */
  dataQuality: DataQuality;
  /** F007: null when the verdicts are suppressed (rendered "—"). */
  tension: string | null;
  tensionSpread: number | null;
  /** S2-06: the disagreement metric — population σ of the valid verdicts
   *  (docs/methodology/dispersion.md). null when fewer than 2 verdicts
   *  are valid. */
  dispersion: number | null;
  weightedBy: string;
  /** How many Rishi verdicts exist in total. */
  scoresCount: number;
  /** D1 (Round 61): null when the verdicts are suppressed — the
   *  attribution (name, narrative, score) is suppressed ENTIRELY with
   *  the consensus, never an object with a null score. */
  topBull: TrimmedVerdict | null;
  topBear: TrimmedVerdict | null;
  /** Per-Rishi verdicts — ALL of them (free access: no visibility slice). */
  verdicts: RishiScore[];
}

const trim = (r: RishiScore): TrimmedVerdict => ({
  name: r.name,
  full: r.full,
  label: r.label,
  score: r.score,
});

export function sanitizeConsensus(consensus: ConsensusResult): SanitizedConsensus {
  return {
    consensus: consensus.consensus,
    category: consensus.category,
    dataQuality: consensus.dataQuality,
    tension: consensus.tension,
    tensionSpread: consensus.tensionSpread,
    dispersion: consensus.dispersion,
    weightedBy: consensus.weightedBy,
    scoresCount: consensus.scores.length,
    // D1: null passes through — a suppressed panel has no top anything.
    topBull: consensus.topBull ? trim(consensus.topBull) : null,
    topBear: consensus.topBear ? trim(consensus.topBear) : null,
    // Free access: the full verdict set crosses — there is no hidden remainder.
    verdicts: consensus.scores,
  };
}
