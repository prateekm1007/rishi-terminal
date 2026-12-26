/**
 * fix(COPPER-UNIT): the COPPER seed row is labelled "$/ton", but the live
 * source is COMEX HG=F, which quotes US$ per POUND (~$5.5/lb). The surfaces
 * render the value against the row's unit, so the page reads "5.51 $/ton"
 * (~2,204x too small versus $/ton of ~12,000). Fix: label the unit $/lb.
 * Fail-first: on main the unit is "$/ton" and this test fails.
 */
import { describe, it, expect } from 'vitest';
import { COMMODITIES } from '@/data/markets';
import { COMMODITY_NSE_SYMBOLS } from '@/lib/livePrice';

describe('COPPER-UNIT: COMEX copper is labelled in the unit the feed quotes', () => {
  it('COPPER seed row unit is $/lb (HG=F quotes per pound), not $/ton', () => {
    const row = COMMODITIES.find((m) => m.symbol === 'COPPER');
    expect(row).toBeDefined();
    expect(row!.unit).toBe('$/lb');
  });

  it('no seed row mislabels the HG=F COMEX copper series as $/ton', () => {
    const row = COMMODITIES.find((m) => m.symbol === 'COPPER');
    expect(row!.unit).not.toBe('$/ton');
  });

  it('the NSE routing for COPPER is unaffected by the COMEX unit fix', () => {
    expect(COMMODITY_NSE_SYMBOLS.COPPER).toBe('COPPER');
  });
});
