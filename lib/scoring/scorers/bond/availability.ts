import type { Bond } from '../../../../data/bonds';

/** S0G-2: a bond scorer may only run on observed yield/price data.
 *  Seed rows carry null numeric fields (data/bonds.ts); scoring them
 *  would fabricate a verdict from unobserved numbers. */
export function bondPriceData(
  b: Bond,
): b is Bond & { maturityYears: number; coupon: number; ytm: number; price: number; duration: number; spread: number } {
  return (
    typeof b.maturityYears === 'number' &&
    typeof b.coupon === 'number' &&
    typeof b.ytm === 'number' &&
    typeof b.price === 'number' &&
    typeof b.duration === 'number' &&
    typeof b.spread === 'number'
  );
}
