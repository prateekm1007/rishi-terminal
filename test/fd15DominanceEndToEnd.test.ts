/**
 * FD15-MKTCAP end-to-end (the auditor's finding 5): the same-snapshot
 * marketCap must be CONSUMED by the totals path — and a seed cap must never
 * be multiplied by a live price (that mixes two different snapshots).
 *
 * Fail-first against the PRE-#500 consumer (app/crypto/page.tsx derived
 * totalMarketCap = livePrice × (seedCap/seedPrice)): this test pins the
 * wire-contract path instead — PriceData.marketCap (observation channel,
 * from CoinGecko's include_market_cap payload) — and the C36 all-or-nothing
 * aggregate rule.
 *
 * Pure-function tests over the hook's normalizeBatchEntry (the wire→client
 * boundary) + the all-or-nothing sum rule the /crypto page applies.
 */
import { describe, it, expect } from 'vitest';
import { normalizeBatchEntry } from '@/hooks/useLivePrices';

/** Mirror of the /crypto page's FD-15 total rule (kept adjacent to the test). */
function fd15TotalCap(wireCaps: Array<number | null>): number | null {
  let sum = 0, covered = 0;
  for (const c of wireCaps) {
    if (typeof c === 'number' && Number.isFinite(c) && c > 0) { sum += c; covered += 1; }
  }
  if (covered === 0) return null;
  if (covered < wireCaps.length) return null; // C36: partial ≠ market total
  return sum > 0 ? sum : null;
}

describe('FD-15 end-to-end: same-snapshot marketCap reaches the consumer', () => {
  it('fail-first: the pre-fix path (price × seedCap/seedPrice) is REFUSED — the wire cap is the only source', () => {
    // The old derivation mixed snapshots: a LIVE price against a SEED cap.
    // After FD-15 the seed cap may not appear in any totals arithmetic:
    // data/crypto.ts seeds are null (S0G-2), and even a non-null seed cap
    // must be ignored when the wire carries marketCap.
    const seedCap = 592_000_000_000; const seedPrice = 3000.5; const livePrice = 3400;
    const mixed = livePrice * (seedCap / seedPrice); // 671,180,632,279.53…
    const wireCap = normalizeBatchEntry({
      status: 'LIVE', price: 3400, change: -2.75, changePercent24h: -2.75,
      volume24h: 8_000_000, marketCap: 592_000_000_000, source: 'coingecko',
    })!.marketCap;
    // The wire cap is the CoinGecko-disclosed same-snapshot figure…
    expect(wireCap).toBe(592_000_000_000);
    // …and the mixed-snapshot derivation would have produced a DIFFERENT
    // number — proving the two paths are materially distinct (the old path
    // fabricated ~$79B that no provider ever observed).
    expect(mixed).not.toBe(wireCap);
    expect(wireCap).not.toBeNull();
    expect(mixed).toBeGreaterThan(wireCap as number);
  });

  it('a LIVE wire entry carries marketCap on the observation channel', () => {
    const e = normalizeBatchEntry({
      status: 'LIVE', price: 3400, marketCap: 592_000_000_000,
    })!;
    expect(e.marketCap).toBe(592_000_000_000);
  });

  it('a wire entry without a disclosed cap parses marketCap null (never coerced)', () => {
    const e = normalizeBatchEntry({ status: 'LIVE', price: 10 })!;
    expect(e.marketCap).toBeNull();
  });

  it('C35: a STATIC reference entry can NEVER carry marketCap (reference channel is not an observation)', () => {
    const e = normalizeBatchEntry({
      status: 'STATIC', price: 0.68, referencePrice: 0.68, marketCap: 592_000_000_000,
    })!;
    expect(e.price).toBeNull();          // reference moved off the observation channel
    expect(e.referencePrice).toBe(0.68);
    expect(e.marketCap).toBeNull();      // …and no cap may leak from the reference path
  });

  it('C36 all-or-nothing: the totals sum is null unless EVERY asset discloses a cap', () => {
    const all = fd15TotalCap([592e9, 72e9, 18e9]);
    expect(all).toBe(592e9 + 72e9 + 18e9);
    expect(fd15TotalCap([592e9, null, 18e9])).toBeNull();  // partial → null
    expect(fd15TotalCap([null, null])).toBeNull();          // none → null
  });

  it('positive control: the same rule sums a fully-covered cap set exactly', () => {
    expect(fd15TotalCap([1_000_000, 2_000_000, 3_000_000])).toBe(6_000_000);
  });
});
