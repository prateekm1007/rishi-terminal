import { describe, it, expect } from 'vitest';
import {
  tensionWord,
  rishiShortName,
  spreadLabel,
} from '@/components/lab/compareMatrixFormat';

// Regression guard for audit 2026-12-27 Task 2: adding a single stock (TCS)
// to the Compare arena used to crash the tab with
// "TypeError: Cannot read properties of null (reading 'split')" because the
// verdict gate suppresses derived judgements on seed data, so `tension` /
// `topBull` / `topBear` arrive as null. These formatters must never throw on
// null and must render the honest "—" placeholder.

describe('compare matrix formatters — null-safe (TCS crash guard)', () => {
  it('tensionWord returns "—" for null without throwing', () => {
    expect(tensionWord(null)).toBe('—');
    expect(tensionWord(undefined)).toBe('—');
    expect(tensionWord('')).toBe('—');
  });

  it('tensionWord keeps the first word of a real tension label', () => {
    expect(tensionWord('Strong Consensus')).toBe('Strong');
    expect(tensionWord('Philosophical Tension')).toBe('Philosophical');
  });

  it('rishiShortName returns "—" for null without throwing', () => {
    expect(rishiShortName(null)).toBe('—');
    expect(rishiShortName(undefined)).toBe('—');
  });

  it('rishiShortName keeps the surname of a real Rishi', () => {
    expect(rishiShortName('Warren Buffett')).toBe('Warren');
    expect(rishiShortName('George Soros')).toBe('George');
  });

  it('spreadLabel returns "—" for an unobserved spread', () => {
    expect(spreadLabel(null)).toBe('—');
    expect(spreadLabel(undefined)).toBe('—');
    expect(spreadLabel(NaN)).toBe('—');
  });

  it('spreadLabel renders the numeric spread when observed', () => {
    expect(spreadLabel(12)).toBe('12');
    expect(spreadLabel(47.5)).toBe('47.5');
  });
});
