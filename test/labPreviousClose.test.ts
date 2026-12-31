/**
 * Previous close from a quote uses the ABSOLUTE change, never the percent
 * (task lab-daily-pnl, 2026-12-31). Live defect at `5794bfb2`: Lab showed
 * `Daily P&L (prev close) Exact +₹28.80` for TCS ×10 while Today showed
 * `+₹701.00` — OverviewTab computed `price − change` where `change` is the
 * percentage (2.88) and `changeAbs` is the rupee change (70.1).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { previousCloseFromQuote } from '../lib/lab/previousClose';
import { dailyPnl } from '../lib/lab/money';

/** The batch-route shape for TCS as observed live on 2026-12-31. */
const TCS = { price: 2503.5, change: 2.88, changePercent24h: 2.88, changeAbs: 70.1 };

describe('previousCloseFromQuote', () => {
  it('fail-first: the percent field is not the rupee change — the old arithmetic gives the wrong close', () => {
    const oldPrev = TCS.price - TCS.change; // OverviewTab before the fix: price − change (a percent)
    const fixed = previousCloseFromQuote(TCS);
    expect(oldPrev).toBeCloseTo(2500.62, 2); // 2433.4 is the truth — the old value is off by ~67 rupees
    expect(fixed).toBeCloseTo(2433.4, 2);
    // the Today card's figure: 10 × (2503.5 − 2433.4) = 701.0
    expect(dailyPnl({ qty: 10, ltp: TCS.price, prevClose: fixed }).paise).toBe(70100);
    // the Lab's wrong figure before the fix: 10 × (2503.5 − 2500.62) = 28.8
    expect(dailyPnl({ qty: 10, ltp: TCS.price, prevClose: oldPrev }).paise).toBe(2880);
  });

  it('prefers the absolute change when disclosed', () => {
    expect(previousCloseFromQuote({ price: 100, changeAbs: 2.5, changePercent24h: 2.5 })).toBeCloseTo(97.5, 10);
    expect(previousCloseFromQuote({ price: 100, changeAbs: -3, changePercent24h: -3 })).toBeCloseTo(103, 10);
  });

  it('falls back to the implied close from the percent', () => {
    expect(previousCloseFromQuote({ price: 102, changePercent24h: 2 })).toBeCloseTo(100, 10);
    expect(previousCloseFromQuote({ price: 99, changePercent24h: -1 })).toBeCloseTo(100, 10);
    expect(previousCloseFromQuote({ price: 100, changeAbs: null, changePercent24h: 0 })).toBeCloseTo(100, 10);
  });

  it('bites: no usable change or no usable price → null (the day is UNAVAILABLE, never a measured zero)', () => {
    expect(previousCloseFromQuote({ price: 100 })).toBeNull();
    expect(previousCloseFromQuote({ price: 100, changeAbs: null, changePercent24h: null })).toBeNull();
    expect(previousCloseFromQuote({ price: 100, changeAbs: Number.NaN, changePercent24h: Number.NaN })).toBeNull();
    expect(previousCloseFromQuote({ price: 100, changePercent24h: -100 })).toBeNull();
    expect(previousCloseFromQuote({ price: null, changeAbs: 5 })).toBeNull();
    expect(previousCloseFromQuote({ price: 0, changeAbs: 5 })).toBeNull();
    expect(previousCloseFromQuote({})).toBeNull();
  });
});

describe('OverviewTab uses the helper', () => {
  const PAGE = readFileSync(join(process.cwd(), 'components', 'lab', 'OverviewTab.tsx'), 'utf8');

  it('bites: the percent-as-rupees arithmetic is gone', () => {
    expect(PAGE).not.toContain('prices[sym]?.change;');
    expect(PAGE).not.toContain('prevPrice = livePrice - change');
    // positive control: the previous-close fields are still produced for the KPI
    expect(PAGE).toContain('prevClose: prevPrice');
    expect(PAGE).toContain('prevValue,');
  });

  it('imports and uses previousCloseFromQuote', () => {
    expect(PAGE).toContain("from '@/lib/lab/previousClose'");
    expect(PAGE).toContain('previousCloseFromQuote(');
  });
});
