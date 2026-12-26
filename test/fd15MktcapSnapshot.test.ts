/**
 * salvage(FD15-MKTCAP): the CoinGecko market cap comes from the SAME
 * simple/price payload as the price (include_market_cap=true) — the
 * founder order FD-15 (recorded 2026-10-11, salvaged from #361's
 * lib/livePrice.ts core after that PR went 285 commits stale).
 *
 * The contract: dominance/totals derive from ONE provider snapshot;
 * a live price times a seed cap mixes snapshots and is refused.
 */
import { describe, it, expect } from 'vitest';
import { coinGeckoEntryFromPayload } from '@/lib/livePrice';

describe('FD15-MKTCAP: same-snapshot market cap (salvaged from #361)', () => {
  it('a disclosed cap parses as an observation (same payload as price)', () => {
    const e = coinGeckoEntryFromPayload({ usd: 3000.5, usd_market_cap: 592_000_000_000, usd_24h_change: -2.75, usd_24h_vol: 8_000_000 });
    expect(e.marketCap).toBe(592_000_000_000);
    expect(e.price).toBe(3000.5);
  });

  it('a zero/negative/non-finite cap is NOT an observation (null, never a seed cap)', () => {
    for (const bad of [0, -5, 'abc', null, undefined]) {
      const e = coinGeckoEntryFromPayload({ usd: 10, usd_market_cap: bad });
      expect(e.marketCap).toBeNull();
    }
  });

  it('a missing cap field parses null (never coerced)', () => {
    const e = coinGeckoEntryFromPayload({ usd: 10 });
    expect(e.marketCap).toBeNull();
  });

  it('the fetch URL requests include_market_cap (the same-snapshot requirement)', async () => {
    // Pin the wire contract: read the source for the URL construction.
    const src = await import('node:fs').then(fs => fs.readFileSync('lib/livePrice.ts', 'utf8'));
    expect(src).toContain('include_market_cap=true');
  });
});
