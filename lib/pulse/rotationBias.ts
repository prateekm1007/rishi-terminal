// PR-W2: ONE monotonic threshold function for the Sector Rotation bias badge.
// Every locale of SECTOR_ROTATION used to carry hand-written `forwardBias`
// strings that were not monotonic in `consensus` (e.g. Auto 65 = Supportive but
// FMCG 65 = Neutral; Metals 49 = Critical but Realty 48 = Neutral).
// The badge is now derived from the consensus score at render time —
// a higher score can never map to a weaker bias than a lower score.
export type RotationBiasLabel =
  | 'Strongly Supportive'
  | 'Supportive'
  | 'Neutral'
  | 'Critical'
  | 'Opposed';

export interface RotationBias {
  label: RotationBiasLabel;
  color: string;
}

export function rotationBiasFor(consensus: number): RotationBias {
  if (!Number.isFinite(consensus)) return { label: 'Neutral', color: '#F59E0B' };
  if (consensus >= 67) return { label: 'Strongly Supportive', color: '#10B981' };
  if (consensus >= 60) return { label: 'Supportive', color: '#34D399' };
  if (consensus >= 50) return { label: 'Neutral', color: '#F59E0B' };
  if (consensus >= 40) return { label: 'Critical', color: '#F97316' };
  return { label: 'Opposed', color: '#EF4444' };
}
