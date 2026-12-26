/**
 * PR-W2 (master brief) — /pulse integrity pins.
 *
 * Each assertion names a live audit finding from the 26 Dec 2026
 * cross-check. The rule behind them is Constitution C1/C4: one observed
 * number per surface, and a missing observation is never dressed as a
 * verdict (NEUTRAL / NEGATIVE / "match" / "-0.00%").
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { classifyRegime, classifyRegion, REGIME_BANDS } from '@/lib/markets/regime';
import { evaluateRegimeCondition } from '@/lib/pulse/regimeCondition';

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');

const PULSE = read('app/pulse/page.tsx');
const MARKETS = read('components/markets/WorldMarketsGrid.tsx');
const BREADTH_ROUTE = read('app/api/pulse/breadth/route.ts');

describe('W2.5 — one regime classifier for the cards AND the region map', () => {
  it('a Defensive move is Defensive in both places (the audit mismatch)', () => {
    // India: Nifty 50 and Sensex both about -0.8% — the card table called
    // this Defensive while the map called it Neutral.
    const india = classifyRegion([-0.85, -0.75]);
    expect(india.reading.regime).toBe('Defensive');
    expect(classifyRegime(-0.85).regime).toBe('Defensive');
    expect(classifyRegime(-0.75).flow).toBe('Moderate Out');
  });

  it('a missing observation is Unavailable, never Neutral', () => {
    expect(classifyRegime(null).regime).toBe('Unavailable');
    expect(classifyRegime(undefined).regime).toBe('Unavailable');
    expect(classifyRegime(Number.NaN).regime).toBe('Unavailable');
    const region = classifyRegion([null, undefined]);
    expect(region.reading.regime).toBe('Unavailable');
    expect(region.observed).toBe(0);
    expect(region.avgChange).toBeNull();
  });

  it('discloses how many members reported', () => {
    const region = classifyRegion([0.9, null, 0.3]);
    expect(region.observed).toBe(2);
    expect(region.total).toBe(3);
    expect(region.avgChange).toBeCloseTo(0.6, 5);
    expect(region.reading.regime).toBe('Cautious');
    // the band boundary is exclusive: an average of exactly 0.5 is Neutral
    expect(classifyRegion([0.9, 0.1]).reading.regime).toBe('Neutral');
  });

  it('bands are monotone: a better move never yields a worse regime', () => {
    const order = ['Risk-Off', 'Defensive', 'Neutral', 'Cautious', 'Risk-On'];
    let last = -1;
    for (const change of [-4, -2, -1.4, -0.1, 0.6, 2, 5]) {
      const idx = order.indexOf(classifyRegime(change).regime);
      expect(idx, `change ${change}`).toBeGreaterThanOrEqual(last);
      last = idx;
    }
    // positive-to-negative band thresholds are strictly decreasing
    for (let i = 1; i < REGIME_BANDS.length; i++) {
      expect(REGIME_BANDS[i]!.atLeast).toBeLessThan(REGIME_BANDS[i - 1]!.atLeast);
    }
  });

  it('the component uses the shared classifier (no second band table)', () => {
    expect(MARKETS).toContain("from '@/lib/markets/regime'");
    expect(MARKETS).toContain('classifyRegime(');
    expect(MARKETS).toContain('classifyRegion(');
    // the old inline three-bucket rule
    expect(MARKETS).not.toMatch(/avgChange\s*>\s*1\b/);
  });

  it('never labels an equity index move "24h" (a session close is not 24h)', () => {
    expect(MARKETS).not.toContain('>24h<');
    expect(MARKETS).toContain('last session');
  });

  it('counts flow over OBSERVED markets only', () => {
    expect(MARKETS).not.toMatch(/changePercent24h\s*\?\?\s*0\)\s*[<>]/);
    expect(MARKETS).toContain('unobserved');
  });
});

describe('W2.4 — the Evidence regime badge is computed, never stored', () => {
  const indicators = [
    { label: 'CPI Inflation', value: '4.85' },
    { label: 'RBI Repo Rate', value: '6.25' },
    { label: 'GDP Growth', value: '6.7' },
  ];

  it('CPI > 5% is NOT met by a 4.85% print (the live defect)', () => {
    const e = evaluateRegimeCondition('CPI above 5% with RBI on extended pause (3+ meetings)', indicators);
    expect(e.verdict).toBe('mismatch');
    expect(e.note).toContain('4.85');
    expect(e.checked[0]).toMatchObject({ metric: 'CPI Inflation', actual: 4.85, threshold: 5 });
  });

  it('a satisfied numeric leg still cannot claim a multi-period pattern', () => {
    const e = evaluateRegimeCondition('Repo rate unchanged for 4+ consecutive MPC meetings', indicators);
    expect(e.verdict).toBe('unverifiable');
  });

  it('a satisfied, fully checkable condition is a match', () => {
    const e = evaluateRegimeCondition('CPI above 3%', indicators);
    expect(e.verdict).toBe('match');
    expect(e.checked.length).toBe(1);
  });

  it('prose with no readable comparison claims nothing', () => {
    const e = evaluateRegimeCondition('GDP decelerates with sticky inflation', indicators);
    expect(e.verdict).toBe('unverifiable');
  });

  it('the page ignores the stored `regimeMatch` boolean', () => {
    expect(PULSE).toContain('evaluateRegimeCondition(c.condition');
    expect(PULSE).not.toContain('{c.regimeMatch && (');
    expect(PULSE).toContain('condition not met today');
    expect(PULSE).toContain('condition unverified');
  });

  it('the card labels the authored win-rate figures as estimates', () => {
    expect(PULSE).toContain('Authored reference estimate');
  });
});

describe('W2.2 — no fabricated "-0.00%" and no colour from a missing change', () => {
  it('the percent string reads the OBSERVED change only', () => {
    expect(PULSE).toContain('const p = getPctObserved(live(k));');
    expect(PULSE).toContain('if (p === null) return');
    // an exact zero carries no minus sign
    expect(PULSE).toContain('Math.abs(p) < 0.005');
  });

  it('the stat boxes take their colour from the observation', () => {
    expect(PULSE).toContain("pctColor('NIFTY50')");
    expect(PULSE).not.toMatch(/color=\{getPct\(live\('NIFTY50'\)\) >= 0/);
  });
});

describe('W2.1 — pending is not unavailable (no flash of a verdict)', () => {
  it('gates the mood card while the first fetches are in flight', () => {
    expect(PULSE).toContain('const quotesPending =');
    expect(PULSE).toContain('const consensusPending =');
    expect(PULSE).toContain('no verdict until they settle');
    expect(PULSE).toContain('— reading live inputs');
  });
});

describe('W2.6 — a currency row with no exposure has no modelled impact', () => {
  it('gates the numeric FX impact on a real revenue/cost channel', () => {
    expect(PULSE).toContain('const modelled =');
    expect(PULSE).toContain('not modelled');
    expect(PULSE).toContain('FX channel:');
  });
});

describe('W2.9 — breadth counts the rows it renders', () => {
  it('the bucket pool excludes NIFTY 50 (not a sector row)', () => {
    expect(BREADTH_ROUTE).toContain('sectorIndices');
    expect(BREADTH_ROUTE).toContain('total: sectorIndices.length');
    // positive control: the index still travels separately
    expect(BREADTH_ROUTE).toContain('nifty: nifty ?');
  });
});

describe('W2.7/W2.8 — the standing brief and the block-deal feed say what they are', () => {
  it('the daily brief names its snapshot, not today\'s date', () => {
    expect(PULSE).toContain('STANDING READOUT');
    expect(PULSE).toContain('Not a dated news briefing');
  });

  it('block deals render the provider disclosure stamp', () => {
    expect(PULSE).toContain('Provider disclosure stamp');
    expect(PULSE).toContain('disclosed no timestamp');
  });
});
