/** AUDIT 2026-12-27: peers are the nearest same-sector market caps, not list order. */
import { describe, expect, it } from 'vitest';
import { rankPeersByMarketCap } from '@/data/stockDetails';

describe('peer ranking by market-cap closeness', () => {
  it('orders by log distance from the stock, and unknown caps last', () => {
    const cands = [
      { symbol: 'BIG', mktcap: 1300000 },
      { symbol: 'AFF', mktcap: 10200 },
      { symbol: 'NEAR', mktcap: 154000 },
      { symbol: 'UNK', mktcap: null },
      { symbol: 'MID', mktcap: 60000 },
    ];
    const ranked = rankPeersByMarketCap(cands, 132000).map((c) => c.symbol);
    expect(ranked[0]).toBe('NEAR');
    expect(ranked.indexOf('BIG')).toBeLessThan(ranked.indexOf('AFF'));
    expect(ranked[ranked.length - 1]).toBe('UNK');
  });

  it('does not reorder when the stock has no usable market cap, and never mutates input', () => {
    const cands = [{ symbol: 'A', mktcap: 5 }, { symbol: 'B', mktcap: 1 }];
    const copy = [...cands];
    const ranked = rankPeersByMarketCap(cands, null);
    expect(ranked.map((c) => c.symbol)).toEqual(['A', 'B']);
    expect(cands).toEqual(copy);
  });
});
