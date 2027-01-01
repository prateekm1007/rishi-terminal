/**
 * The forex forwards unavailability copy names the currency that is
 * actually missing (task forex-base-copy, 2026-12-31). Live defect:
 * `/forex/EURINR`'s forwards note read "FRED FEDFUNDS + India 10Y G-Sec"
 * as the pair's policy rates — FEDFUNDS is a USD series, presented as
 * the EUR base. The observed series cover USD and INR only; the copy now
 * names the missing currency.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { missingPolicyRateCurrencies, policyRateForCurrency } from '../lib/forex/cip';

const USD = { value: 3.88, asOf: '2026-12-30' };
const INR = { value: 6.84, asOf: '2026-12-30' };

describe('missingPolicyRateCurrencies', () => {
  it('fail-first: on EUR/INR the missing currency is EUR — never a USD series presented as the base', () => {
    expect(policyRateForCurrency('EUR', USD, INR)).toBeNull();
    expect(missingPolicyRateCurrencies('EUR', 'INR', USD, INR)).toEqual(['EUR']);
  });

  it('a USD/INR pair is fully covered', () => {
    expect(missingPolicyRateCurrencies('USD', 'INR', USD, INR)).toEqual([]);
  });

  it('bites: unobserved series leave their currency named, in pair order, deduped', () => {
    expect(missingPolicyRateCurrencies('JPY', 'CHF', USD, INR)).toEqual(['JPY', 'CHF']);
    expect(missingPolicyRateCurrencies('INR', 'INR', null, null)).toEqual(['INR']);
    expect(missingPolicyRateCurrencies('INR', 'INR', null, INR)).toEqual([]);
  });
});

describe('the page copy names the missing currency', () => {
  const PAGE = readFileSync(join(process.cwd(), 'components', 'forex', 'ForexDetailClient.tsx'), 'utf8');

  it('bites: the fixed "(FRED FEDFUNDS + India 10Y G-Sec)" parenthetical is gone from the unavailability copy', () => {
    expect(PAGE).not.toContain('Forwards need an observed policy-rate pair for both currencies (FRED FEDFUNDS + India 10Y G-Sec)');
    expect(PAGE).toContain('missingPolicyRateCurrencies(livePair.baseCurrency');
    expect(PAGE).toContain('No policy-rate series on record for');
  });

  it('the observed-rate disclosure (hasPolicyPair branch) still names the series per currency', () => {
    expect(PAGE).toContain('${livePair.baseCurrency}: FRED FEDFUNDS');
    expect(PAGE).toContain('${livePair.quoteCurrency}: India 10Y G-Sec, FRED INDIRLTLT01STM');
  });
});
