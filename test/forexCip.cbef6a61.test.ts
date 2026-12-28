/**
 * Forex CIP forwards + FRED policy-rate fallback (live audit 2026-12-28,
 * token cbef6a61).
 *
 * /forex/USDINR tab 2 rendered "Unavailable" for every forward tenor and
 * static reference rates for the differential, because nothing derived
 * forwards and the policy-rate series were absent from the stored macro
 * surface. The fix: /api/macro/live gains a bounded keyless FRED fallback
 * (FEDFUNDS + INDIRLTLT01STM — the same licence-safe lane the Actions store
 * runs), and the client derives labelled covered-interest-parity forwards
 * from the observed spot + policy rates.
 *
 * Reference values in this file were computed independently (Python, plain
 * arithmetic) — not by the code under test (C19).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { cipForward, policyRateForCurrency, CIP_TENOR_MONTHS } from '@/lib/forex/cip';

describe('CIP forward derivation (cbef6a61)', () => {
  it('matches independently computed references (spot 93.30, USD 3.88%, INR 7.28%)', () => {
    // F = S * (1 + r_quote*t) / (1 + r_base*t); USDINR quotes INR per USD,
    // so the quote (INR) rate is the numerator.
    expect(cipForward(93.30, 3.88, 7.28, 1)).toBeCloseTo(93.5634980231, 6);
    expect(cipForward(93.30, 3.88, 7.28, 3)).toBeCloseTo(94.0854313162, 6);
    expect(cipForward(93.30, 3.88, 7.28, 6)).toBeCloseTo(94.8559152443, 6);
    expect(cipForward(93.30, 3.88, 7.28, 12)).toBeCloseTo(96.3537158260, 6);
  });

  it('matches a second independent set (spot 87.25, base 4.25%, quote 6.50%)', () => {
    expect(cipForward(87.25, 4.25, 6.5, 1)).toBeCloseTo(87.4130164002, 6);
    expect(cipForward(87.25, 4.25, 6.5, 12)).toBeCloseTo(89.1330935252, 6);
  });

  it('is null on any unobserved or degenerate input — never a fabricated number (rule 16)', () => {
    expect(cipForward(null, 3.88, 7.28, 12)).toBeNull();
    expect(cipForward(93.3, null, 7.28, 12)).toBeNull();
    expect(cipForward(93.3, 3.88, null, 12)).toBeNull();
    expect(cipForward(0, 3.88, 7.28, 12)).toBeNull();
    expect(cipForward(-93.3, 3.88, 7.28, 12)).toBeNull();
    expect(cipForward(Number.NaN, 3.88, 7.28, 12)).toBeNull();
    expect(cipForward(93.3, Number.NaN, 7.28, 12)).toBeNull();
    expect(cipForward(93.3, 3.88, Number.POSITIVE_INFINITY, 12)).toBeNull();
    expect(cipForward(93.3, 3.88, 7.28, 0)).toBeNull();
    expect(cipForward(93.3, 3.88, 7.28, -6)).toBeNull();
  });

  it('exposes exactly the four tenors tab 2 renders', () => {
    expect([...CIP_TENOR_MONTHS]).toEqual([1, 3, 6, 12]);
  });

  it('maps policy-rate observations onto pair currencies (USD/INR only; others null)', () => {
    const usd = { value: 3.88, asOf: '2026-11-01' };
    const inr = { value: 7.28, asOf: '2026-11-01' };
    expect(policyRateForCurrency('USD', usd, inr)).toEqual(usd);
    expect(policyRateForCurrency('INR', usd, inr)).toEqual(inr);
    expect(policyRateForCurrency('EUR', usd, inr)).toBeNull();
    expect(policyRateForCurrency('USD', null, inr)).toBeNull();
  });

  it('wires the forex detail client to the CIP derivation and the macro feed', () => {
    // Positive control (C10): the component exists and renders the forward
    // grid we are replacing.
    const src = readFileSync('components/forex/ForexDetailClient.tsx', 'utf8');
    expect(src).toContain('FORWARD RATES');
    expect(src).toContain('cipForward');
    expect(src).toContain('/api/macro/live');
  });
});
