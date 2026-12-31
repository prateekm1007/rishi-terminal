/**
 * The forex Rishis cards carry the simulated-persona label and the roster
 * copy is typo-free (task forex-persona-badges, 2026-12-31). Live defect:
 * `/forex/rishis` rendered four macro personas with no `SIMULATED PERSONA`
 * badge (unlike `/crypto` and `/rishis`), and Druckenmiller's philosophy
 * read "Earnings dont move the overall market…".
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const PAGE = readFileSync(join(process.cwd(), 'app', 'forex', 'rishis', 'page.tsx'), 'utf8');
const ROSTER = readFileSync(join(process.cwd(), 'lib', 'forex', 'roster.ts'), 'utf8');

describe('the page', () => {
  it('bites: every card carries the SAME simulated-persona chip the crypto guru cards use', () => {
    expect(PAGE).toContain("import SimulatedPersonaChip from '@/components/shared/SimulatedPersonaChip'");
    expect(PAGE).toContain('{rishi.name}<SimulatedPersonaChip />');
  });

  it('positive control: the page still renders the ONE canonical roster', () => {
    expect(PAGE).toContain("import { FOREX_MACRO_RISHIS as FOREX_RISHIS } from '@/lib/forex/roster'");
    expect(PAGE).toMatch(/\{FOREX_RISHIS\.map/);
  });
});

describe('the roster copy', () => {
  it('bites: no uncontracted "dont" in the philosophy lines', () => {
    expect(ROSTER).not.toMatch(/\bdont\b/);
    expect(ROSTER).toContain("Earnings don’t move the overall market; the Federal Reserve does.");
  });
});
