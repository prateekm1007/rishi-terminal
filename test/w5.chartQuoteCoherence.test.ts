// test/w5.chartQuoteCoherence.test.ts
// PR-W5 continuation (auditor round 2026-12-26, session `2c5ff2df`).
//
// `test/priceChartCoherence.test.ts` already pins the FIRST slice: the stock
// chart header comes from the fetched series, never the seed price, and the
// axis reads IST. This file pins the part still open on the audited live
// site — the header tile and the chart are DIFFERENT observations, and the
// page must say so:
//
//   /stock/360ONE  header ₹1,187.70 (▼ -1.68%, Mon 23 Nov)
//                  chart       1,233.7  (1D ▼ 1.61%)
//   /stock/TCS     header ₹2,453.70 (▲ +3.26%)
//                  chart       2,474.9  (1D ▼ 0.85%)   ← opposite sign
//   /crypto/BTC    header $48,924 (0 dec) vs chart 48,937.25 (2 dec)
//   /forex/USDINR  list 92.93 (LIVE) / detail 92.9300 (CACHED) / chart 92.93
//
// Plus the cross-asset chart (`/crypto/*`, `/forex/*`, `/commodities/*`,
// `/bonds/*`), which still flashed `asset.price` while its series loaded and
// still printed the internal code `AO` in its footer.
'use strict';

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  chartQuoteCoherence,
  formatInstrumentPrice,
  formatIstClock,
  formatIstDate,
  formatSignedPercent,
  groupFixed,
  PRICE_CONTRACT,
  seriesSummary,
} from '@/lib/priceChartContract';

const REPO = join(__dirname, '..');
const read = (p: string) => readFileSync(join(REPO, p), 'utf8');
const STOCK_CHART = read('components/stock/PriceChart.tsx');
const ASSET_CHART = read('components/terminal/AssetPriceChart.tsx');
const QUOTE_TILE = read('components/stock/LivePriceWidget.tsx');

describe('W5 formatting: one currency and one precision per instrument class', () => {
  it('INR equities: ₹ + exactly 2 decimals, en-IN grouping', () => {
    expect(formatInstrumentPrice(1187.7, 'inr-equity')?.text).toBe('\u20B91,187.70');
    expect(formatInstrumentPrice(2453.7, 'inr-equity')?.text).toBe('\u20B92,453.70');
    expect(formatInstrumentPrice(1234567.891, 'inr-equity')?.text).toBe('\u20B912,34,567.89');
  });

  it('USD crypto: a stable 2 decimals (the audit saw a 0-decimal header)', () => {
    expect(formatInstrumentPrice(48924, 'usd-crypto')?.text).toBe('$48,924.00');
    expect(formatInstrumentPrice(48937.25, 'usd-crypto')?.text).toBe('$48,937.25');
  });

  it('FX rates: 4 decimals, no symbol — list == detail == chart', () => {
    expect(formatInstrumentPrice(92.93, 'fx-rate')?.text).toBe('92.9300');
    expect(formatInstrumentPrice(92.93001, 'fx-rate')?.text).toBe('92.9300');
  });

  it('unit-quoted instruments (gold $/oz, bond price): 2 decimals, no symbol', () => {
    expect(formatInstrumentPrice(3646.7, 'numeric')?.text).toBe('3,646.70');
    expect(PRICE_CONTRACT.numeric.symbol).toBe('');
  });

  it('fail-closed: unknown/absent/non-finite/negative is null, never ₹0.00', () => {
    for (const v of [null, undefined, Number.NaN, Number.POSITIVE_INFINITY, -1]) {
      expect(formatInstrumentPrice(v as number | null | undefined, 'inr-equity')).toBeNull();
    }
  });

  it('groupFixed: en-IN 2-2-3 vs en-US 3-3-3', () => {
    expect(groupFixed(985, 2, 'en-IN')).toBe('985.00');
    expect(groupFixed(3600, 2, 'en-IN')).toBe('3,600.00');
    expect(groupFixed(123456789, 0, 'en-IN')).toBe('12,34,56,789');
    expect(groupFixed(123456789, 0, 'en-US')).toBe('123,456,789');
  });

  it('signed percent: fixed 2 decimals, direction stated, null when unmeasured', () => {
    expect(formatSignedPercent(3.256)).toBe('\u25B2 +3.26%');
    expect(formatSignedPercent(-1.684)).toBe('\u25BC -1.68%');
    expect(formatSignedPercent(0)).toBe('0.00%');
    expect(formatSignedPercent(null)).toBeNull();
  });

  it('IST date/clock are arithmetic, not locale-dependent', () => {
    expect(formatIstDate(Date.parse('2026-11-23T10:00:00.000Z'))).toBe('23 Nov 2026');
    expect(formatIstClock(Date.parse('2026-12-24T04:00:00.000Z'))).toBe('09:30');
    // 19:00Z is the NEXT IST day.
    expect(formatIstDate(Date.parse('2026-12-24T19:00:00.000Z'))).toBe('25 Dec 2026');
  });
});

describe('W5 coherence: header quote vs chart series', () => {
  const series = (lastT: number, last: number) => seriesSummary([{ t: lastT - 3_600_000, v: last - 1 }, { t: lastT, v: last }]);

  it('aligned: same IST session and prices within tolerance → no banner text', () => {
    const r = chartQuoteCoherence({
      quote: { price: 2453.7, observedAt: '2026-12-24T10:00:00.000Z', status: 'CACHED' },
      series: series(Date.parse('2026-12-24T10:05:00.000Z'), 2454.0),
    });
    expect(r.state).toBe('aligned');
    expect(r.sameSessionDate).toBe(true);
    expect(r.message).toBeNull();
  });

  it('divergent (dates): the 360ONE case states BOTH dates and the source', () => {
    const r = chartQuoteCoherence({
      quote: { price: 1187.7, observedAt: '2026-11-23T10:00:00.000Z', status: 'CACHED', source: 'yahoo' },
      series: series(Date.parse('2026-11-21T10:00:00.000Z'), 1233.7),
    });
    expect(r.state).toBe('divergent');
    expect(r.message).toContain('Chart series ends 21 Nov 2026');
    expect(r.message).toContain('header quote as of 23 Nov 2026');
    expect(r.message).toContain('CACHED');
    expect(r.message).toContain('yahoo');
  });

  it('divergent (price): the TCS same-day gap is reported with both numbers', () => {
    const r = chartQuoteCoherence({
      quote: { price: 2453.7, observedAt: '2026-12-24T10:00:00.000Z', status: 'LIVE' },
      series: series(Date.parse('2026-12-24T10:00:00.000Z'), 2474.9),
    });
    expect(r.state).toBe('divergent');
    expect(r.sameSessionDate).toBe(true);
    expect(r.priceDeltaPct).toBeCloseTo(0.864, 2);
    expect(r.message).toContain('2,474.90');
    expect(r.message).toContain('0.86%');
  });

  it('unknown: no quote, no series, or an unmeasured series implies nothing', () => {
    expect(chartQuoteCoherence({ quote: null, series: series(1_000_000, 10) }).state).toBe('unknown');
    expect(chartQuoteCoherence({ quote: { price: 10 }, series: null }).state).toBe('unknown');
    expect(chartQuoteCoherence({ quote: { price: 10 }, series: seriesSummary([]) }).state).toBe('unknown');
  });

  it('a quote without an observation time never claims a same-session match', () => {
    const r = chartQuoteCoherence({ quote: { price: 10 }, series: series(Date.parse('2026-12-24T10:00:00.000Z'), 10) });
    expect(r.sameSessionDate).toBeNull();
    expect(r.state).toBe('aligned');
  });
});

describe('W5 source pins: the rendered surfaces consume the one contract', () => {
  it('the stock chart renders the divergence banner only in the divergent state', () => {
    expect(STOCK_CHART).toContain('chartQuoteCoherence');
    expect(STOCK_CHART).toContain("coherence.state === 'divergent'");
    expect(STOCK_CHART).toContain('data-testid="chart-quote-divergence"');
    // Positive control: it is the real price chart card.
    expect(STOCK_CHART).toContain('usePriceHistory');
    expect(STOCK_CHART).toContain('chart.priceChart');
  });

  it('the cross-asset chart no longer flashes the seed price while loading', () => {
    expect(ASSET_CHART).not.toMatch(/loading\s*\?\s*asset\.price/);
    expect(ASSET_CHART).not.toMatch(/\?\?\s*asset\.price/);
    expect(ASSET_CHART).toContain('seriesSummary');
    expect(ASSET_CHART).toContain('data-testid="asset-chart-series-price"');
  });

  it('the cross-asset chart prints the contract currency, IST ticks and the banner', () => {
    expect(ASSET_CHART).toContain('formatInstrumentPrice');
    expect(ASSET_CHART).toContain('formatIstClock');
    expect(ASSET_CHART).toContain('data-testid="asset-chart-quote-divergence"');
    // No viewer-timezone date formatting in the chart (Rule 18 determinism).
    expect(ASSET_CHART).not.toContain('toLocaleDateString');
  });

  it('the internal code "AO" is gone from every cross-asset chart footer', () => {
    expect(ASSET_CHART).not.toContain('AO · Not investment advice');
    expect(ASSET_CHART).toContain('Not investment advice');
  });

  it('the header quote tile prints the contract currency symbol', () => {
    expect(QUOTE_TILE).toContain("formatInstrumentPrice(displayPrice, 'inr-equity')");
  });
});
