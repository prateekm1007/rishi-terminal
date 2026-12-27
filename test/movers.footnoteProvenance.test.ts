import { describe, it, expect } from 'vitest';
import { moversListDerivationLine, moversDerivationLine, transportPhrase } from '@/lib/movers/presentation';

// Audit 2026-12-27 gap 3: the footnote said "0 tracked symbols observed
// (Yahoo Finance transport)" under an NSE-credited header. The transport
// credit must come from the rows actually shown, never a hardcoded provider.

describe('movers footnote — provenance follows the feed object', () => {
  it('NSE-sourced rows are credited to NSE, never Yahoo', () => {
    const line = moversListDerivationLine(12, ['nse', 'nse']);
    expect(line).toContain('via NSE');
    expect(line).not.toMatch(/Yahoo/i);
  });

  it('zero observed symbols with NSE rows: the count and the credit agree', () => {
    const line = moversListDerivationLine(0, ['nse']);
    expect(line).toContain('0 tracked symbols observed');
    expect(line).toContain('via NSE');
    expect(line).not.toMatch(/Yahoo/i);
  });

  it('Yahoo-sourced rows are credited to Yahoo', () => {
    expect(moversListDerivationLine(5, ['yahoo'])).toContain('via Yahoo Finance (unofficial)');
  });

  it('no source on any row says so plainly (no invented transport)', () => {
    expect(moversListDerivationLine(null, [null, undefined])).toContain('no source on any listed row');
    expect(transportPhrase([])).toBe('no source on any listed row');
  });

  it('the derivation line uses the same row-derived credit', () => {
    expect(moversDerivationLine('computed', 3, null, ['nse'])).toContain('via NSE');
    expect(moversDerivationLine('computed', 3, null, ['nse'])).not.toMatch(/Yahoo/i);
  });

  it('mixed sources are both named, in first-seen order, once each', () => {
    expect(transportPhrase(['nse', 'yahoo', 'nse'])).toBe('via NSE and Yahoo Finance (unofficial)');
  });
});
