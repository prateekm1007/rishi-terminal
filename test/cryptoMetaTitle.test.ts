/**
 * The /crypto/[symbol] metadata states no Rishi count (task
 * crypto-meta-title, 2026-12-31). Live defect: the tab title read "3 crypto
 * Rishi consensus" while the page heading read "2 CRYPTO RISHI CONSENSUS" —
 * the heading's count is runtime verdict data (rishiScores.length), which
 * metadata cannot know.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const PAGE = readFileSync(join(process.cwd(), 'app', 'crypto', '[symbol]', 'page.tsx'), 'utf8');
const CLIENT = readFileSync(join(process.cwd(), 'components', 'crypto', 'CryptoDetailClient.tsx'), 'utf8');

describe('crypto metadata title', () => {
  it('bites: no hardcoded Rishi count in the metadata title or description', () => {
    expect(PAGE).not.toContain('— 3 crypto Rishi consensus');
    expect(PAGE).not.toContain('three crypto Rishi lenses');
    expect(PAGE).not.toMatch(/— \d+ crypto Rishi consensus/);
    // positive control: the metadata still exists and names the asset
    expect(PAGE).toContain('— crypto Rishi consensus | Rishi Terminal`');
  });

  it('the heading keeps the live count from the verdicts (unchanged behaviour)', () => {
    expect(CLIENT).toContain('{rishiScores.length} CRYPTO RISHI CONSENSUS');
  });
});
