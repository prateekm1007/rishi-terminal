import type { CommodityData } from '../../../../data/markets';
import type { RishiScore } from '../../../types';

/** S0G-1/S0G-2: a commodity scorer may only run on observed price data.
 *  Seed rows carry null price-like fields (data/markets.ts); scoring
 *  them would fabricate a verdict from unobserved numbers. */
export function commodityPriceData(
  c: CommodityData,
): c is CommodityData & { price: number; changePct: number; high52w: number; low52w: number } {
  return (
    typeof c.price === 'number' &&
    typeof c.changePct === 'number' &&
    typeof c.high52w === 'number' &&
    typeof c.low52w === 'number'
  );
}

export function insufficientDataScore(name: string, full: string, label: string, origin: 'Commodity' | 'Forex/Macro' = 'Commodity'): RishiScore {
  return {
    name,
    full,
    label,
    score: null,
    origin,
    comps: [],
    insight: 'Insufficient Data — no live price observation.',
  };
}
