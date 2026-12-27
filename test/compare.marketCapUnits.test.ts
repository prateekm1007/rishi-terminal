/**
 * AUDIT 2026-12-27 (Compare): market cap and FCF are crore end to end.
 * Regression: the live value was divided by 1e7 a second time, so TCS read
 * ~0.13 Cr and FCF yield read 30,769,230.8%. TCS must read 3.08%.
 */
import { describe, expect, it } from 'vitest';
import { compareMarketCapCr, compareFcfYieldPct } from '@/components/lab/compareMatrixFormat';

describe('Compare market cap and FCF yield are in crore', () => {
  it('TCS: seed 1,300,000 Cr and FCF 40,000 Cr give a 3.08% yield, not 30,769,230.8%', () => {
    const mcap = compareMarketCapCr(null, 1300000);
    expect(mcap).toBe(1300000);
    const y = compareFcfYieldPct(40000, mcap);
    expect(y).not.toBeNull();
    expect(y!).toBeCloseTo(3.0769, 3);
    expect(y!).toBeLessThan(100);
  });

  it('a live crore value is used as-is, never divided again', () => {
    expect(compareMarketCapCr(1250000, 1300000)).toBe(1250000);
  });

  it('a non-positive live value falls back to the seed; nothing usable gives null, never 0', () => {
    expect(compareMarketCapCr(0, 1300000)).toBe(1300000);
    expect(compareMarketCapCr(null, null)).toBeNull();
    expect(compareFcfYieldPct(40000, null)).toBeNull();
    expect(compareFcfYieldPct(null, 1300000)).toBeNull();
  });
});
