/**
 * W2.3 (master brief PR-W2) — the Sector Rotation forward bias.
 *
 * The rotation table carried a hand-authored `forwardBias` per sector, so two
 * sectors with the SAME consensus could read opposite biases in the same
 * column (live audit: Auto 65 = "Supportive" beside FMCG 65 = "Neutral";
 * Metals 49 = "Critical" beside Realty 48 = "Neutral"). A derived column may
 * not disagree with the number it sits next to.
 *
 * The bias is therefore a pure function of the consensus, with monotone
 * thresholds — one source of truth for the label, its colour and the order of
 * the bands. The typed `forwardBias` fields in the localised datasets stay as
 * authored reference input; the render always uses this function.
 */

export type ForwardBias = 'Strongly Supportive' | 'Supportive' | 'Neutral' | 'Opposed' | 'Critical' | 'Unavailable';

export interface SectorBias {
  bias: ForwardBias;
  color: string;
  /** The lowest consensus that earns this band — auditable, monotone. */
  min: number | null;
}

/** Bands, highest first. Monotone by construction: min decreases downward. */
export const SECTOR_BIAS_BANDS: ReadonlyArray<{ min: number; bias: ForwardBias; color: string }> = [
  { min: 75, bias: 'Strongly Supportive', color: '#10B981' },
  { min: 65, bias: 'Supportive', color: '#34D399' },
  { min: 50, bias: 'Neutral', color: '#F59E0B' },
  { min: 40, bias: 'Opposed', color: '#F97316' },
  { min: 0, bias: 'Critical', color: '#EF4444' },
];

/** A missing consensus is missing data — never a bias claim. */
export function sectorBiasOf(consensus: number | null | undefined): SectorBias {
  if (typeof consensus !== 'number' || !Number.isFinite(consensus)) {
    return { bias: 'Unavailable', color: 'var(--text-muted)', min: null };
  }
  for (const band of SECTOR_BIAS_BANDS) {
    if (consensus >= band.min) return { bias: band.bias, color: band.color, min: band.min };
  }
  return { bias: 'Critical', color: '#EF4444', min: 0 };
}
