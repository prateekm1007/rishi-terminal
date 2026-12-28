/**
 * DRREDDY peers (live audit 2026-12-28, token cbef6a61): curated peer groups
 * rank by the founder's master list, not by the literal group order.
 *
 * The defect: the PHARMA group literal put ZYDUSLIFE ahead of AUROPHARMA, so
 * /stock/DRREDDY compared Dr Reddy's against ZYDUSLIFE — while the founder's
 * master list (data/stocks/master-list.ts) orders the large-cap pharma set
 * SUNPHARMA, DRREDDY, CIPLA, DIVISLAB, AUROPHARMA, LUPIN, BIOCON, ZYDUSLIFE.
 * The founder's pinned expectation: DRREDDY peers = SUNPHARMA, CIPLA,
 * DIVISLAB, AUROPHARMA, LUPIN.
 */
import { describe, expect, it } from 'vitest';
import { STOCKS } from '@/data/stocks';
import { MASTER_STOCK_LIST } from '@/data/stocks/master-list';
import { generateStockDetail } from '@/data/stockDetails';

describe('peers rank by the master list (cbef6a61)', () => {
  it('DRREDDY peers are the founder-pinned large-cap pharma set in master-list order', () => {
    const drreddy = STOCKS.DRREDDY;
    expect(drreddy).toBeTruthy();
    const { peers } = generateStockDetail(drreddy);
    expect(peers.map((p) => p.symbol)).toEqual(['SUNPHARMA', 'CIPLA', 'DIVISLAB', 'AUROPHARMA', 'LUPIN']);
  });

  it('TCS peers follow master-list rank inside the curated IT group (LTIM precedes the line-7 names)', () => {
    const tcs = STOCKS.TCS;
    expect(tcs).toBeTruthy();
    const { peers } = generateStockDetail(tcs);
    expect(peers.map((p) => p.symbol)).toEqual(['LTIM', 'INFY', 'HCLTECH', 'WIPRO', 'TECHM']);
  });

  it('positive control: the master list itself ranks AUROPHARMA before ZYDUSLIFE', () => {
    const rank = new Map(MASTER_STOCK_LIST.map((s, i) => [s, i]));
    expect(rank.get('AUROPHARMA')!).toBeLessThan(rank.get('ZYDUSLIFE')!);
    expect(rank.get('LTIM')!).toBeLessThan(rank.get('TCS')!);
  });

  it('a non-curated sector keeps the market-cap fallback (same sector, never self)', () => {
    // RELIANCE is not in the curated groups — the fallback path must stay
    // sector-filtered, self-excluding and bounded at five.
    const reliance = STOCKS.RELIANCE;
    expect(reliance).toBeTruthy();
    const { peers } = generateStockDetail(reliance);
    expect(peers.length).toBeLessThanOrEqual(5);
    expect(peers.length).toBeGreaterThan(0);
    for (const p of peers) {
      expect(p.symbol).not.toBe('RELIANCE');
      expect(STOCKS[p.symbol]?.sector).toBe(reliance.sector);
    }
  });
});
