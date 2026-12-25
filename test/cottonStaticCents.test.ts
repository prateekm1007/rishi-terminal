/**
 * fix(COTTON-STATIC): the static cotton reference served ¢/lb as $/lb.
 *
 * Live QA 2026-12-25 (AUDIT-13 STEP 2b): COMMODITY_STATIC_USD.COTTON = 68
 * carries the comment "USD per pound (cents)" — the ICE Cotton No.2
 * contract quotes US CENTS per pound (ICE spec: tick 1/100 cent = one
 * "point"). The static fallback serves price: 68 and every surface renders
 * it against the seed row's "$/lb" unit → "$68.00/lb" on production
 * (~77× the real ~$0.88/lb). Same defect class as the copper ¢/lb→$/ton
 * mismatch (PR-J), but on the STATIC path.
 *
 * Fix: the table stores DOLLARS (the unit its name declares), so cotton
 * enters as 0.68 $/lb — the number now matches the declared unit. The
 * MENTHAOIL/CARDAMOM rows stay (INR/kg — a different table's naming
 * wart, rendered with ₹ by PR-J's presentation layer, not $).
 */
import { describe, it, expect } from 'vitest';
// Fail-first: on main this returns 68 and the test fails; after the fix 0.68.
import { COMMODITY_STATIC_USD } from '@/lib/livePrice';

describe('COTTON-STATIC: static reference values are in the units the table name declares', () => {
  it('cotton is 0.68 dollars per pound, never 68 (the ICE quote is 68 cents/lb)', () => {
    expect(COMMODITY_STATIC_USD.COTTON).toBe(0.68);
  });

  it('positive control: the other USD rows are dollar-magnitude per their units', () => {
    // Brent ~$65/bbl, platinum ~$980/oz, palladium ~$980/oz — sanity that
    // the 0.68 fix did not disturb the dollar-denominated rows.
    expect(COMMODITY_STATIC_USD.BRENTCRUDE).toBeGreaterThan(10);
    expect(COMMODITY_STATIC_USD.BRENTCRUDE).toBeLessThan(500);
    expect(COMMODITY_STATIC_USD.PLATINUM).toBeGreaterThan(100);
  });

  it('the served static price renders < $2 against the seed unit $/lb (cotton market reality)', () => {
    // The boundary condition that made 68 absurd: cotton has never traded
    // anywhere near $68/lb; the honest reference is cents-scale in dollars.
    expect(COMMODITY_STATIC_USD.COTTON).toBeLessThan(2);
  });
});
