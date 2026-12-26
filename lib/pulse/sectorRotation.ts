/**
 * PR-W2 (2026-12-26) — the ONE monotonic threshold function for the
 * /pulse Sector Rotation forward-bias label.
 *
 * The live audit caught the hand-set labels contradicting each other:
 * Auto 65 rendered "Supportive" while FMCG 65 rendered "Neutral";
 * Energy 62 outranked FMCG 65; Metals 49 was "Critical" while Realty 48
 * was "Neutral". A label must be a pure function of the consensus score —
 * equal scores get equal labels and a higher score can never carry a
 * lower-rated label. Every locale data file derives its stored
 * forwardBias/biasColor through this module so the hand-set drift is
 * structurally impossible.
 *
 * Monotonic bands on the consensus score (0..100):
 *   >= 75  Strongly Supportive
 *   >= 60  Supportive
 *   >= 50  Neutral
 *   >= 40  Critical
 *   <  40  Opposed
 *
 * Descriptive vocabulary only (PULSE-ADVICE founder direction, 2026-10-10):
 * these are lens labels on static reference stances, never positioning
 * advice.
 */

export type RotationBias =
  | 'Strongly Supportive'
  | 'Supportive'
  | 'Neutral'
  | 'Critical'
  | 'Opposed';

export const ROTATION_BIAS_COLORS: Record<RotationBias, string> = {
  'Strongly Supportive': '#10B981',
  'Supportive': '#10B981',
  'Neutral': '#F59E0B',
  'Critical': '#F97316',
  'Opposed': '#EF4444',
};

export const ROTATION_BIAS_RANK: Record<RotationBias, number> = {
  'Opposed': 0,
  'Critical': 1,
  'Neutral': 2,
  'Supportive': 3,
  'Strongly Supportive': 4,
};

export function forwardBiasFromConsensus(score: number): RotationBias {
  if (!Number.isFinite(score)) return 'Neutral';
  if (score >= 75) return 'Strongly Supportive';
  if (score >= 60) return 'Supportive';
  if (score >= 50) return 'Neutral';
  if (score >= 40) return 'Critical';
  return 'Opposed';
}

export function biasColorFor(score: number): string {
  return ROTATION_BIAS_COLORS[forwardBiasFromConsensus(score)];
}

export function biasRank(score: number): number {
  return ROTATION_BIAS_RANK[forwardBiasFromConsensus(score)];
}
