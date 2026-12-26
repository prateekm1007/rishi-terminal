/**
 * PR-W6 (master brief) — cross-asset honesty pins.
 *
 * Live audit findings held down here:
 *  - /forex/GBPUSD "Knowledge Graph → MACRO EDGE" badged NEGATIVE on rows
 *    with no observation on either side (Carry, PPP deviation, Volatility,
 *    the rate differential all read as bearish signals);
 *  - the matured instrument IN182DTB carried a MATURED badge on the list
 *    and nothing on its own detail page;
 *  - the crypto consensus card hardcoded "3 CRYPTO RISHI CONSENSUS" while
 *    the roster covers Bitcoin (two lenses) and Ethereum (one), so the
 *    heading contradicted the number of cards rendered;
 *  - a sub-$100M volume rendered as "$0B".
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { formatUsdCompact } from '@/lib/format';
import { bondMaturityState } from '@/lib/bonds/maturity';

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');

describe('W6.2 — missing forex observations are UNAVAILABLE, not NEGATIVE', () => {
  const src = read('components/forex/ForexDetailClient.tsx');

  it('splits the badge into three states', () => {
    expect(src).toContain("label: 'UNAVAILABLE'");
    expect(src).toContain('No observation on this pair — no directional claim is made.');
  });

  it('requires BOTH sides before calling a row positive or negative', () => {
    expect(src).toContain('const observed = te.stockVal !== null && te.sectorAvg !== null;');
    expect(src).toContain('const good = observed &&');
  });
});

describe('W6.4 — a matured instrument is labelled on its own page', () => {
  const src = read('components/bonds/BondDetailClient.tsx');

  it('derives the state from the recorded date (no stored flag, no invented replacement)', () => {
    expect(src).toContain('bondMaturityState(bond.maturityDate)');
  });

  it('renders the MATURED banner with the date it matured', () => {
    expect(src).toContain('data-bond-matured');
    expect(src).toContain('reached its recorded');
    expect(src).toContain('no replacement date is asserted here');
  });

  it('the pure state helper flips on the maturity date itself', () => {
    const day = new Date(Date.UTC(2026, 11, 26));
    expect(bondMaturityState('2026-11-15', day)).toBe('matured');
    expect(bondMaturityState('2026-12-26', day)).toBe('matured');
    expect(bondMaturityState('2027-06-01', day)).toBe('active');
    // an unparseable date is not relabelled
    expect(bondMaturityState('not-a-date', day)).toBe('active');
  });
});

describe('W6.1 — the crypto consensus heading matches the cards rendered', () => {
  const src = read('components/crypto/CryptoDetailClient.tsx');

  it('no longer hardcodes a three-rishi claim', () => {
    expect(src).not.toContain('3 CRYPTO RISHI CONSENSUS');
  });

  it('states the count that actually served, and explains roster coverage', () => {
    expect(src).toContain('CRYPTO ${rishiScores.length === 1 ?');
    expect(src).toContain('Bitcoin (Satoshi Bodhi, Michael Saylor)');
    expect(src).toContain('no rishi verdict');
  });

  it('the aggregate volume is a PARTIAL derived total, never a LIVE claim', () => {
    const page = read('app/crypto/page.tsx');
    expect(page).not.toContain("totalVolume24h === null ? 'unavailable' : 'live'");
    expect(page).toContain("totalVolume24h === null ? 'unavailable' : 'derived'");
    expect(page).toContain('partial total');
  });
});

describe('W6.1 — $0B on an observed volume is gone', () => {
  it('scales the unit to the magnitude', () => {
    expect(formatUsdCompact(39_700_000_000)).toBe('$39.7B');
    expect(formatUsdCompact(940_000_000)).toBe('$940M');
    expect(formatUsdCompact(12_000_000)).toBe('$12M');
    expect(formatUsdCompact(400_000)).toBe('$400K');
    expect(formatUsdCompact(950)).toBe('$950');
  });

  it('keeps the honest unavailable state', () => {
    expect(formatUsdCompact(null)).toBe('—');
    expect(formatUsdCompact(Number.NaN)).toBe('—');
    expect(formatUsdCompact(-1)).toBe('—');
  });
});

describe('W6.5 — a commodity price carries its unit, and ONE badge owns the state', () => {
  const list = read('app/commodities/page.tsx');

  it('renders the instrument unit beside the price (per ounce / barrel / MMBtu)', () => {
    expect(list).toContain('{stat.data.unit}');
    expect(list).toContain('{commodity.unit}');
  });

  it('the static units exist in the data, so the label is not invented in the view', () => {
    const data = read('data/markets.ts');
    expect(data).toContain("unit: '$/oz'");
    expect(data).toContain("unit: '$/bbl'");
  });

  it('no hardcoded "⚡ LIVE" beside the provenance chip (the duplicate badge)', () => {
    expect(list).not.toContain('⚡ LIVE');
    expect(list).toContain('<ProvenanceChip');
  });
});

describe('W6.3 — crypto coverage is a claim only when the read succeeded', () => {
  const src = read('components/crypto/CryptoDetailClient.tsx');

  it('a pending/failed verdict read never renders "NO CRYPTO RISHI COVERS THIS ASSET"', () => {
    expect(src).toContain("'CHECKING CRYPTO RISHI COVERAGE · HEURISTIC REFERENCE'");
    expect(src).toContain('CRYPTO RISHI VERDICTS DID NOT LOAD');
    // The no-coverage sentence survives ONLY as the resolved-empty branch.
    const noCoverIdx = src.indexOf("'NO CRYPTO RISHI COVERS THIS ASSET · HEURISTIC REFERENCE'");
    const failedIdx = src.indexOf('CRYPTO RISHI VERDICTS DID NOT LOAD');
    expect(failedIdx).toBeGreaterThan(-1);
    expect(noCoverIdx).toBeGreaterThan(failedIdx);
  });

  it('tracks the load outcome rather than inferring it from an empty array', () => {
    expect(src).toContain("useState<'pending' | 'ok' | 'failed'>('pending')");
    expect(src).toContain('setVerdictLoad(\'failed\')');
    expect(src).toContain('setVerdictLoad(\'ok\')');
  });
});

describe('W6.6 — the bond aggregates do not call unarrived data unavailable', () => {
  const page = read('app/bonds/page.tsx');

  it('the avg-YTM chip says CHECKING while the sweep is in flight', () => {
    expect(page).toContain("chip: loading ? 'CHECKING' : liveYtms.length > 0");
    expect(page).toContain("title: loading ? 'Waiting for the quote sweep'");
  });

  it('the duration chip is loading-aware too', () => {
    expect(page).toContain("chip: loading ? 'CHECKING' : 'UNAVAILABLE'");
  });
});
