// test/w5.quoteChartContract.test.ts
// PR-W5 (auditor round 2026-12-26) — the shared quote ⇄ chart contract.
//
// The live defects this pins (audit §PR-W5):
//   • /stock/360ONE: header 1,187.70 (▼ -1.68%, Mon 23 Nov) vs chart 1,233.7
//     (1D ▼ 1.61%) — two sources, two dates, one screen, no disclosure.
//   • /stock/TCS: header 2,453.70 (▲ +3.26%) vs chart 2,474.9 (1D ▼ 0.85%) —
//     OPPOSITE SIGN, because the chart's change is first→last over the
//     series while the header's is the cached 24h percent.
//   • /crypto/BTC: header $48,924 (0 dec) vs chart 48,937.25 (2 dec).
//   • /forex/USDINR: list 92.93 (LIVE) vs detail 92.9300 (CACHED) vs chart
//     92.93 — precision split.
//   • Hardcoded loading-flash prices: 985 (360ONE), 3,600 (TCS) — the seed
//     `stock.price` printed by PriceChart while the series was in flight.
//   • 1D x-axis printed UTC (04:00–10:00) for a 09:15–15:30 IST session;
//     the 1Y axis clipped its last label; the footer leaked the internal
//     code "AO".
'use strict';

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  chartQuoteCoherence,
  dailyAxisTick,
  formatInstrumentPrice,
  formatIstClock,
  formatIstDate,
  formatSignedPercent,
  groupFixed,
  intradayAxisTick,
  priceFormatSpec,
  summariseSeries,
} from '../lib/quoteChartContract';

const REPO = join(__dirname, '..');
const CHART_SHELL = readFileSync(join(REPO, 'components/stock/PriceChart.tsx'), 'utf8');
const CHART_ADAPTER = readFileSync(join(REPO, 'components/stock/LwcSeriesChart.tsx'), 'utf8');
const QUOTE_TILE = readFileSync(join(REPO, 'components/stock/LivePriceWidget.tsx'), 'utf8');

describe('W5 formatting contract: one currency, one precision per instrument class', () => {
  it('formats INR equities with ₹ and exactly 2 decimals (en-IN grouping)', () => {
    expect(formatInstrumentPrice(1187.7, 'inr-equity')?.text).toBe('\u20B91,187.70');
    expect(formatInstrumentPrice(2453.7, 'inr-equity')?.text).toBe('\u20B92,453.70');
    // 1234567.891 -> 12,34,567.89 (Indian 2-2-3 grouping, not 3-3-3)
    expect(formatInstrumentPrice(1234567.891, 'inr-equity')?.text).toBe('\u20B912,34,567.89');
  });

  it('formats crypto in USD with a stable 2 decimals (no 0-decimal header)', () => {
    expect(formatInstrumentPrice(48924, 'usd-crypto')?.text).toBe('$48,924.00');
    expect(formatInstrumentPrice(48937.25, 'usd-crypto')?.text).toBe('$48,937.25');
  });

  it('formats an FX rate with 4 decimals and no symbol (list == detail == chart)', () => {
    expect(formatInstrumentPrice(92.93, 'fx-rate')?.text).toBe('92.9300');
    expect(formatInstrumentPrice(92.93001, 'fx-rate')?.text).toBe('92.9300');
  });

  it('fail-closed: unknown/absent/non-finite prices are null, never ₹0.00', () => {
    expect(formatInstrumentPrice(null, 'inr-equity')).toBeNull();
    expect(formatInstrumentPrice(undefined, 'inr-equity')).toBeNull();
    expect(formatInstrumentPrice(Number.NaN, 'inr-equity')).toBeNull();
    expect(formatInstrumentPrice(-1, 'inr-equity')).toBeNull();
  });

  it('groupFixed handles the en-IN 2-2-3 and en-US 3-3-3 shapes', () => {
    expect(groupFixed(985, 2, 'en-IN')).toBe('985.00');
    expect(groupFixed(3600, 2, 'en-IN')).toBe('3,600.00');
    expect(groupFixed(123456789, 0, 'en-IN')).toBe('12,34,56,789');
    expect(groupFixed(123456789, 0, 'en-US')).toBe('123,456,789');
  });

  it('signed percent: fixed 2 decimals with an explicit direction, null when missing', () => {
    expect(formatSignedPercent(3.256)).toBe('\u25B2 +3.26%');
    expect(formatSignedPercent(-1.684)).toBe('\u25BC -1.68%');
    expect(formatSignedPercent(0)).toBe('0.00%');
    expect(formatSignedPercent(null)).toBeNull();
  });

  it('priceFormatSpec mirrors the contract decimals (axis/crosshair/header agree)', () => {
    expect(priceFormatSpec('inr-equity').precision).toBe(2);
    expect(priceFormatSpec('fx-rate').precision).toBe(4);
    expect(priceFormatSpec('fx-rate').minMove).toBe(0.0001);
  });
});

describe('W5 series summary: honest first→last, never a single-point move', () => {
  it('returns null for an empty, single-point, or unusable series', () => {
    expect(summariseSeries([])).toBeNull();
    expect(summariseSeries(null)).toBeNull();
    expect(summariseSeries([{ t: 1, v: 100 }])).toBeNull();
    expect(summariseSeries([{ t: 2, v: 0 }, { t: 1, v: Number.NaN }])).toBeNull();
  });

  it('sorts by time and computes the first→last percent', () => {
    const s = summariseSeries([
      { t: 3000, v: 110 },
      { t: 1000, v: 100 },
      { t: 2000, v: 105 },
    ]);
    expect(s).not.toBeNull();
    expect(s!.first).toBe(100);
    expect(s!.last).toBe(110);
    expect(s!.startedAtMs).toBe(1000);
    expect(s!.endedAtMs).toBe(3000);
    expect(s!.count).toBe(3);
    expect(s!.changePct).toBeCloseTo(10, 10);
  });
});

describe('W5 coherence: header quote vs chart series', () => {
  const seriesEnding = (iso: string, last: number) => ({
    first: last - 1,
    last,
    startedAtMs: Date.parse(iso) - 3600_000,
    endedAtMs: Date.parse(iso),
    count: 2,
    changePct: 1,
  });

  it('aligned: same IST session date and prices within tolerance → no banner text', () => {
    const r = chartQuoteCoherence({
      quote: { price: 2453.7, observedAt: '2026-12-24T10:00:00.000Z', status: 'CACHED' },
      series: seriesEnding('2026-12-24T10:05:00.000Z', 2454.0),
    });
    expect(r.state).toBe('aligned');
    expect(r.sameSessionDate).toBe(true);
    expect(r.message).toBeNull();
  });

  it('divergent (dates): a series ending 23 Nov vs a 25 Dec quote states BOTH dates', () => {
    // The 360ONE defect: chart 1,233.7 from the Nov series, header 1,187.70.
    const r = chartQuoteCoherence({
      quote: { price: 1187.7, observedAt: '2026-11-23T10:00:00.000Z', status: 'CACHED', source: 'yahoo' },
      series: seriesEnding('2026-11-21T10:00:00.000Z', 1233.7),
    });
    expect(r.state).toBe('divergent');
    expect(r.message).toContain('Chart series ends 21 Nov 2026');
    expect(r.message).toContain('header quote as of 23 Nov 2026');
    expect(r.message).toContain('CACHED');
    expect(r.message).toContain('yahoo');
    expect(r.message).toContain('different observations');
  });

  it('divergent (price): the TCS opposite-sign case is reported, not hidden', () => {
    const r = chartQuoteCoherence({
      quote: { price: 2453.7, observedAt: '2026-12-24T10:00:00.000Z', status: 'LIVE' },
      series: seriesEnding('2026-12-24T10:00:00.000Z', 2474.9),
    });
    expect(r.state).toBe('divergent');
    expect(r.sameSessionDate).toBe(true);
    expect(r.priceDeltaPct).toBeCloseTo(0.864, 2);
    expect(r.message).toContain('2,474.90');
    expect(r.message).toContain('0.86%');
  });

  it('unknown: no quote, or no series, implies nothing (state=unknown, no message)', () => {
    expect(chartQuoteCoherence({ quote: null, series: seriesEnding('2026-12-24T10:00:00Z', 10) }).state).toBe('unknown');
    expect(chartQuoteCoherence({ quote: { price: 10 }, series: null }).state).toBe('unknown');
    expect(
      chartQuoteCoherence({ quote: { price: 10, observedAt: 'not-a-date' }, series: seriesEnding('2026-12-24T10:00:00Z', 10) })
        .state,
    ).toBe('aligned');
  });

  it('a quote without an observation time never claims a same-session match', () => {
    const r = chartQuoteCoherence({ quote: { price: 10 }, series: seriesEnding('2026-12-24T10:00:00Z', 10) });
    expect(r.sameSessionDate).toBeNull();
  });
});

describe('W5 IST axis contract: the 1D axis prints IST, not UTC', () => {
  it('an NSE 09:30 IST tick (04:00 UTC) labels as 09:30', () => {
    const t = Date.parse('2026-12-24T04:00:00.000Z') / 1000;
    expect(intradayAxisTick(t)).toBe('09:30');
    expect(intradayAxisTick(Date.parse('2026-12-24T10:00:00.000Z') / 1000)).toBe('15:30');
  });

  it('day labels are IST dates (a 19:00Z tick is the NEXT day in IST)', () => {
    expect(dailyAxisTick(Date.parse('2026-12-24T19:00:00.000Z') / 1000)).toBe('25 Dec');
    expect(formatIstDate(Date.parse('2026-12-24T19:00:00.000Z'))).toBe('25 Dec 2026');
    expect(formatIstClock(Date.parse('2026-12-24T03:45:00.000Z'))).toBe('09:15');
  });
});

describe('W5 source pins (the rendered surfaces use the contract)', () => {
  it('the chart card never renders the seed price — no stock.price in the display path', () => {
    expect(CHART_SHELL).not.toMatch(/stock\.price/);
    expect(CHART_SHELL).not.toMatch(/loading\s*\?\s*stock/);
    // Positive control: it IS the price chart card.
    expect(CHART_SHELL).toContain('usePriceHistory');
    expect(CHART_SHELL).toContain('chart.priceChart');
    // The neutral skeleton for an unloaded series.
    expect(CHART_SHELL).toContain('\\u2014');
  });

  it('the chart card consumes the coherence contract and renders the banner only when divergent', () => {
    expect(CHART_SHELL).toContain('chartQuoteCoherence');
    expect(CHART_SHELL).toContain("coherence.state === 'divergent'");
    expect(CHART_SHELL).toContain('data-testid="chart-quote-divergence"');
  });

  it('the chart footer drops the internal code "AO"', () => {
    expect(CHART_SHELL).not.toContain('AO · Not investment advice');
    expect(CHART_SHELL).toContain('Not investment advice');
  });

  it('the axis adapter formats intraday ticks in IST and keeps the last label unclipped', () => {
    expect(CHART_ADAPTER).toContain('intradayAxisTick');
    expect(CHART_ADAPTER).toContain('rightOffset');
    expect(CHART_ADAPTER).toContain('tickMarkFormatter');
  });

  it('the header quote tile prints the contract currency symbol', () => {
    expect(QUOTE_TILE).toContain("formatInstrumentPrice(displayPrice, 'inr-equity')");
  });
});
