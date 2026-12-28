/**
 * P0-1 (live audit 2026-12-28, token cbef6a61): verdict pipeline parity.
 *
 * The defect: /stocks scores every symbol through the live-fundamentals
 * overlay (slimIndexWithFundamentals), while /stock/[symbol] and
 * /api/rishis/[symbol] scored the raw SEED record — TCS rendered a live
 * consensus on the table and "No Verdict — Seed Data" on its own page.
 *
 * This suite pins the fix three ways:
 *   1. wiring — both detail surfaces import the ONE overlay verdict resolver;
 *   2. parity — the slim row and the overlay verdict agree EXACTLY for the
 *      same overlay snapshot (single source of truth, rule 14);
 *   3. behavior — an overlay entry flips the report off the seed gate while
 *      an empty overlay keeps the seed report (fail-closed both ways).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { STOCKS } from '@/data/stocks';
import { getStockScore } from '@/lib/scoring';
import { slimIndexWithFundamentals } from '@/lib/scoring/slimIndex';
import { overlayVerdict } from '@/lib/screener/overlayVerdict';
import type { FullFundamentals } from '@/lib/liveFundamentals';

/** A live screener-shaped observation with sane admissible values — all
 *  ten QUALITY_FIELDS covered, so the record genuinely leaves the seed gate
 *  (partial coverage stays 'seed' by design: verdicts wait for full
 *  coverage, and the parity test must exercise the LIVE path). */
function liveEntry(symbol: string, pe: number, roe: number, marketCap: number): FullFundamentals {
  return {
    symbol,
    pe,
    eps: pe > 0 ? 100 : null,
    marketCap,
    roe,
    roce: roe * 0.85,
    bookValue: 112.4,
    dividendYield: 1.2,
    faceValue: 1,
    debtToEquity: 0.08,
    opm: 24.8,
    revCagr3y: 8.5,
    epsCagr: 9.2,
    promoterHolding: 71.8,
    fcf: 4500,
    roa: 22.1,
    lastUpdated: '2026-12-20T00:00:00.000Z',
    source: 'screener',
  };
}

const OVERLAY = new Map<string, FullFundamentals>([
  ['TCS', liveEntry('TCS', 24.2, 51.3, 1_320_000)],
  ['DRREDDY', liveEntry('DRREDDY', 16.8, 24.1, 103_000)],
]);

describe('P0-1 verdict parity (cbef6a61)', () => {
  it('wires the detail page and the rishis route through the shared overlay verdict resolver', () => {
    // Positive control (C10): the files exist and contain the seed scorer we
    // are layering over — a moved file fails here loudly, not silently.
    const pageSrc = readFileSync('app/stock/[symbol]/page.tsx', 'utf8');
    expect(pageSrc).toContain('getStockScore');
    expect(pageSrc).toContain('overlayVerdict');

    const routeSrc = readFileSync('app/api/rishis/[symbol]/route.ts', 'utf8');
    expect(routeSrc).toContain('sanitizeConsensus');
    expect(routeSrc).toContain('overlayVerdict');
  });

  it('the slim /stocks row and the overlay verdict agree exactly (TCS + DRREDDY)', () => {
    for (const symbol of ['TCS', 'DRREDDY'] as const) {
      const stock = STOCKS[symbol];
      expect(stock).toBeTruthy();
      const slim = slimIndexWithFundamentals(OVERLAY).find((r) => r.symbol === symbol);
      const verdict = overlayVerdict(stock, OVERLAY);
      expect(slim).toBeTruthy();
      expect(slim!.consensus).toBe(verdict.report.consensus);
      expect(slim!.dataQuality).toBe(verdict.report.dataQuality);
    }
  });

  it('an overlay entry lifts the report off the seed gate; an empty overlay keeps the seed report', () => {
    const tcs = STOCKS.TCS;
    const live = overlayVerdict(tcs, OVERLAY);
    expect(live.report.dataQuality).not.toBe('seed');
    expect(live.report.consensus).not.toBeNull();
    expect(live.resolved).not.toBeNull();
    // The merged stock carries the live fundamentals, not the seed row.
    expect(live.resolved!.stock.pe).toBe(24.2);

    const seed = overlayVerdict(tcs, new Map());
    expect(seed.report.consensus).toBe(getStockScore(tcs).consensus);
    expect(seed.resolved).toBeNull();
  });
});
