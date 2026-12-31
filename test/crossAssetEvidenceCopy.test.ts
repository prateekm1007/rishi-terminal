/**
 * test/crossAssetEvidenceCopy.test.ts — the cross-asset live copy/evidence
 * defects (task cross-asset-evidence-and-copy, audit 2027-01-01).
 *
 *  1. Metric-level Evidence Drawer triggers exist on /bonds/[symbol] and
 *     /forex/[pair] — the stock detail's [data-evidence] convention — with
 *     the SAME 9-field record shape (source, observation age, freshness,
 *     limitations) built from what the bond/forex wires ACTUALLY observed.
 *     Fields without upstream data render Unavailable, never an invented
 *     observation (C36). The new module is imported lazily so the RED run
 *     reports each section's own failure (a missing export fails its tests,
 *     not the whole file).
 *  2. The forex pair page header renders the pair ONCE: the storybook title
 *     slot carried the same pair string as the symbol slot ("EUR/INR ·
 *     EUR/INR" — a template concatenation bug). The second slot now carries
 *     the base/quote long names.
 *  3. The forex quote-legs card discloses its honest state when Bid/Ask
 *     render — while the rate prints: the wire carries a single rate, not
 *     a two-sided quote — the legs are simply unavailable (checked against
 *     lib/livePrice's forex transports, which never observe legs).
 *  4. /crypto's 24H VOLUME distinguishes the global market total from the
 *     tracked-universe subtotal, with counts (C36: a partial aggregate is
 *     never presented as a complete total).
 *  5. "1 incomplete bars dropped" is count-aware grammar ("1 incomplete
 *     bar dropped" / "N incomplete bars dropped").
 *  6. The /pulse heading and the home-page card read Markets (the shell's
 *     vocabulary, lib/shell/nav.ts), not the legacy "Economy Plus" name —
 *     in every locale that carries the key.
 *  7. The crypto Story comparative note derives from the ACTIVE asset: BTC
 *     vs ETH stays byte-identical on the BTC page and the ETH page reads
 *     "ETH vs BTC" (C34 — no page renders another instrument's copy).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

import * as assetConfig from '@/lib/storybook/assetConfig';
import { fetchOhlcvSeries, type PriceSeries } from '@/lib/stockDetail/ohlcv';
import type { StockEvidenceRecord } from '@/lib/stockDetail/evidence';
import type * as EvidenceModule from '@/lib/assetsDetail/evidence';

const read = (p: string) => readFileSync(p, 'utf8');
const messageFiles = () =>
  ['en', 'hi', 'bn', 'mr', 'ta', 'te', 'pseudo'].map((loc) => ({
    loc,
    d: JSON.parse(read(`messages/${loc}.json`)) as {
      pulse?: { title?: string };
      nav?: Record<string, string>;
    },
  }));

/** The audit clock — 2027-01-01 (the defects were reported on that date). */
const NOW = Date.UTC(2027, 0, 1);

/** The new module under test, loaded lazily (fail-first: the pre-fix branch
 *  does not export it, and each test reports its own failure). */
const evidenceModule = (): Promise<typeof EvidenceModule> => import('@/lib/assetsDetail/evidence');
type Ev = typeof EvidenceModule;

describe('1 — bond evidence records (the 9-field shape, from what the wire observed)', () => {
  it('a CACHED FRED replay older than its release cycle is STALE with its own observation time and source', async () => {
    const ev: Ev = await evidenceModule();
    // The live /bonds/IN10YS shape: the stored 2026-08-01 FRED monthly row.
    const records: StockEvidenceRecord[] = ev.bondQuoteEvidenceRecords({
      symbol: 'IN10YS',
      entry: { price: 6.84, change: null, changePercent24h: null, lastUpdated: '2026-08-01T00:00:00.000Z', source: 'fred-csv', status: 'CACHED' },
      nowMs: NOW,
    });
    const yieldRecord = records.find((r) => r.metric_id === 'bond.yield');
    expect(yieldRecord).toBeDefined();
    expect(yieldRecord!.status).toBe('STALE'); // C35 — never CACHED at that age
    expect(yieldRecord!.value).toBe(6.84);
    expect(yieldRecord!.observationAge).toBe('2026-08-01T00:00:00.000Z');
    expect(yieldRecord!.provenance).toBe('fred-csv');
    expect(yieldRecord!.freshness).toBe('cached');
    expect(yieldRecord!.valueType).toBe('observed');
    expect(yieldRecord!.derivation.kind).toBe('DIRECT');
    // the disclosure the STALE badge promises
    expect(yieldRecord!.limitations.some((l: string) => /older than its release cycle/.test(l))).toBe(true);
    // the YTM block shows the SAME observation — one yield per bond
    const ytm = records.find((r) => r.metric_id === 'bond.ytm');
    expect(ytm!.status).toBe('STALE');
    expect(ytm!.observationAge).toBe('2026-08-01T00:00:00.000Z');
    expect(ytm!.limitations.some((l: string) => /same .*yield observation/.test(l))).toBe(true);
  });

  it('a live observation is LIVE; the expiry bound is the monthly release cycle (the sanctioned budget)', async () => {
    const ev: Ev = await evidenceModule();
    const records: StockEvidenceRecord[] = ev.bondQuoteEvidenceRecords({
      symbol: 'US10Y',
      entry: { price: 4.51, change: -0.02, changePercent24h: null, lastUpdated: '2026-12-31T00:00:00.000Z', source: 'fred-csv', status: 'LIVE' },
      nowMs: NOW,
    });
    const y = records.find((r) => r.metric_id === 'bond.yield')!;
    expect(y.status).toBe('LIVE');
    expect(y.expiry).toBe(60 * 86_400_000); // lib/macro/freshness RELEASE_CYCLES.monthlySeries
    const change = records.find((r) => r.metric_id === 'bond.change_1d')!;
    expect(change.value).toBe(-0.02);
    expect(change.unit).toBe('pp');
    expect(change.status).toBe('LIVE');
  });

  it('no entry at all: every metric is UNAVAILABLE — no invented observation, no zeros (C36)', async () => {
    const ev: Ev = await evidenceModule();
    const records: StockEvidenceRecord[] = ev.bondQuoteEvidenceRecords({ symbol: 'IN10YS', entry: null, nowMs: NOW });
    expect(records.length).toBeGreaterThan(0);
    for (const r of records) {
      expect(r.status).toBe('UNAVAILABLE');
      expect(r.value).toBeNull();
      expect(r.observationAge).toBe(''); // the sentinel — no upstream observation time
      expect(r.expiry).toBeNull();
      expect(r.valueType).toBe('unavailable');
    }
    // the analytics the page renders as em dashes carry their per-field why
    const clean = records.find((r) => r.metric_id === 'bond.clean_price')!;
    expect(clean.limitations.some((l) => /no observed clean price/.test(l))).toBe(true);
    const duration = records.find((r) => r.metric_id === 'bond.modified_duration')!;
    expect(duration.limitations.some((l) => /no observed modified duration/.test(l))).toBe(true);
    const coupon = records.find((r) => r.metric_id === 'bond.coupon')!;
    expect(coupon.limitations.some((l) => /no observed coupon/.test(l))).toBe(true);
    const spread = records.find((r) => r.metric_id === 'bond.spread')!;
    expect(spread.limitations.some((l) => /no observed spread/.test(l))).toBe(true);
    // an unobserved day change is unavailability, never 0
    const change = records.find((r) => r.metric_id === 'bond.change_1d')!;
    expect(change.limitations.some((l) => /never 0/.test(l))).toBe(true);
  });

  it('every record is bound to the requested instrument (C34)', async () => {
    const ev: Ev = await evidenceModule();
    const records: StockEvidenceRecord[] = ev.bondQuoteEvidenceRecords({
      symbol: 'IN10YS',
      entry: { price: 6.84, change: null, changePercent24h: null, lastUpdated: '2026-12-01T00:00:00.000Z', source: 'fred-csv', status: 'CACHED' },
      nowMs: NOW,
    });
    expect(records.every((r) => r.symbol === 'IN10YS')).toBe(true);
  });
});

describe('2 — forex evidence records (the same 9-field shape)', () => {
  it('an observed spot is one DIRECT observation with the pair as its unit; no legs ride it', async () => {
    const ev: Ev = await evidenceModule();
    const records: StockEvidenceRecord[] = ev.forexQuoteEvidenceRecords({
      symbol: 'EUR/INR',
      baseCurrency: 'EUR',
      quoteCurrency: 'INR',
      bid: null,
      ask: null,
      spread: null,
      entry: { price: 98.52, change: null, changePercent24h: 0.31, lastUpdated: '2026-12-31T05:00:00.000Z', source: 'yahoo', status: 'LIVE' },
    });
    const spot = records.find((r) => r.metric_id === 'forex.spot_rate')!;
    expect(spot.status).toBe('LIVE');
    expect(spot.value).toBe(98.52);
    expect(spot.unit).toBe('INR per 1 EUR');
    expect(spot.observationAge).toBe('2026-12-31T05:00:00.000Z');
    expect(spot.derivation.kind).toBe('DIRECT');
    const change = records.find((r) => r.metric_id === 'forex.change_24h')!;
    expect(change.value).toBe(0.31);
    expect(change.unit).toBe('%');
  });

  it('the quote legs are honestly UNAVAILABLE — the wire carries a single rate, and the mid is a derived-with-missing-inputs null (C36)', async () => {
    const ev: Ev = await evidenceModule();
    const records: StockEvidenceRecord[] = ev.forexQuoteEvidenceRecords({
      symbol: 'EUR/INR',
      baseCurrency: 'EUR',
      quoteCurrency: 'INR',
      bid: null,
      ask: null,
      spread: null,
      entry: { price: 98.52, change: null, changePercent24h: null, lastUpdated: '2026-12-31T05:00:00.000Z', source: 'yahoo', status: 'LIVE' },
    });
    for (const id of ['forex.bid', 'forex.ask', 'forex.spread', 'forex.mid']) {
      const r = records.find((x) => x.metric_id === id)!;
      expect(r.status).toBe('UNAVAILABLE');
      expect(r.value).toBeNull();
    }
    const bid = records.find((r) => r.metric_id === 'forex.bid')!;
    expect(bid.limitations.some((l) => /no observed quote leg/.test(l))).toBe(true);
    const mid = records.find((r) => r.metric_id === 'forex.mid')!;
    expect(mid.derivation.kind).toBe('DERIVED');
    expect(mid.derivation.lineage).toMatch(/mid = \(bid \+ ask\) \/ 2/);
    expect(mid.limitations.some((l) => /neither is observed/.test(l))).toBe(true);
    // an unobserved 24h change is unavailability, never 0%
    const change = records.find((r) => r.metric_id === 'forex.change_24h')!;
    expect(change.status).toBe('UNAVAILABLE');
    expect(change.limitations.some((l) => /never 0/.test(l))).toBe(true);
  });

  it('no entry at all: every forex record is UNAVAILABLE with the em-dash value (C36)', async () => {
    const ev: Ev = await evidenceModule();
    const records: StockEvidenceRecord[] = ev.forexQuoteEvidenceRecords({
      symbol: 'EUR/INR', baseCurrency: 'EUR', quoteCurrency: 'INR',
      bid: null, ask: null, spread: null, entry: null,
    });
    expect(records.every((r) => r.status === 'UNAVAILABLE' && r.value === null && r.observationAge === '')).toBe(true);
  });
});

describe('3 — the [data-evidence] triggers and the drawer are wired on both pages', () => {
  it('the trigger tables name every headline metric the pages expose', async () => {
    const ev: Ev = await evidenceModule();
    expect(Object.keys(ev.BOND_EVIDENCE_TRIGGERS).sort()).toEqual([
      'bond.clean_price', 'bond.coupon', 'bond.modified_duration', 'bond.spread', 'bond.yield', 'bond.ytm',
    ]);
    expect(Object.keys(ev.FOREX_EVIDENCE_TRIGGERS).sort()).toEqual(['forex.quote_legs', 'forex.spot_rate']);
  });

  it('evidenceRecordsForTrigger filters to the trigger\u2019s records and fails closed on an unknown key', async () => {
    const ev: Ev = await evidenceModule();
    const all: StockEvidenceRecord[] = ev.bondQuoteEvidenceRecords({ symbol: 'IN10YS', entry: null, nowMs: NOW });
    const opened = ev.evidenceRecordsForTrigger(all, 'bond.yield');
    expect(opened!.title).toBe(ev.BOND_EVIDENCE_TRIGGERS['bond.yield']!.title);
    expect(opened!.records.map((r: StockEvidenceRecord) => r.metric_id)).toEqual(['bond.yield', 'bond.change_1d']);
    expect(ev.evidenceRecordsForTrigger(all, 'not-a-key')).toBeNull();
  });

  it('the bond page carries [data-evidence] triggers and the shared EvidenceDrawer', () => {
    const src = read('components/bonds/BondDetailClient.tsx');
    // the hero yield block and the YTM block carry literal triggers
    expect(src).toContain('data-evidence="bond.yield"');
    expect(src).toContain('data-evidence="bond.ytm"');
    // the metric-grid tiles open through the tile map (the bond-yield-label
    // round pins the grid's array-map form — not disturbed here)
    expect(src).toContain('data-evidence={BOND_TILE_EVIDENCE[label]}');
    expect(src).toContain("'Clean Price': 'bond.clean_price'");
    expect(src).toContain("'Modified Duration': 'bond.modified_duration'");
    expect(src).toContain("'Coupon': 'bond.coupon'");
    expect(src).toContain("'Spread': 'bond.spread'");
    expect(src).toContain('EvidenceDrawer');
    expect(src).toContain('bondQuoteEvidenceRecords');
  });

  it('the forex page carries [data-evidence] triggers and the shared EvidenceDrawer', () => {
    const src = read('components/forex/ForexDetailClient.tsx');
    expect(src).toContain('data-evidence="forex.spot_rate"');
    expect(src).toContain('data-evidence="forex.quote_legs"');
    expect(src).toContain('EvidenceDrawer');
    expect(src).toContain('forexQuoteEvidenceRecords');
  });
});

describe('4 — the forex header renders the pair once (no "EUR/INR · EUR/INR")', () => {
  it('the storybook title slot carries the base/quote long names, not the pair string again', () => {
    const src = read('app/forex/[pair]/page.tsx');
    // the pre-fix defect: name={`${forexPair.baseCurrency}/${forexPair.quoteCurrency}`}
    // duplicated the symbol slot's pair string.
    expect(src).not.toContain('name={`${forexPair.baseCurrency}/${forexPair.quoteCurrency}`}');
    expect(src).toContain('name={forexPair.name}');
  });

  it('the pair registry carries the long name the title slot now reads (positive control)', () => {
    const data = read('data/forex.ts');
    expect(data).toContain("'Euro / Indian Rupee'");
  });
});

describe('5 — the forex quote-legs disclosure (a single observed rate, not a two-sided quote)', () => {
  it('the BID/ASK/SPREAD card prints the one-line honest disclosure beside the em-dash legs', () => {
    const src = read('components/forex/ForexDetailClient.tsx');
    // the wire (lib/livePrice getForexRate) carries ONE rate — no legs —
    // so the note says the legs are simply unavailable, not that a mid came
    // from a separate observation.
    expect(src).toContain('Bid and ask are not observed');
    expect(src).toContain('single observed rate');
    expect(src).not.toContain('separate observation');
  });
});

describe('6 — /crypto 24H VOLUME distinguishes the global total from the tracked subtotal', () => {
  it('the KPI card carries the honest disambiguation with counts', () => {
    const src = read('app/crypto/page.tsx');
    // C36: a global total beside a 17-asset list needs the two figures
    // distinguished — global total vs tracked-universe subtotal, with counts.
    expect(src).toContain('Global total');
    expect(src).toContain('tracked');
    expect(src).toMatch(/CRYPTO_ASSETS\.length/);
    expect(src).toMatch(/liveVolumes\.length/);
  });

  it('the tracked universe exists to be counted (positive control)', () => {
    const data = read('data/crypto.ts');
    expect(data).toContain("symbol: 'BTC'");
    expect(data).toContain("symbol: 'ETH'");
  });
});

describe('7 — "1 incomplete bar dropped" is count-aware', () => {
  it('the data-quality note pluralises with the count', async () => {
    const { incompleteBarsDroppedNote } = await import('@/lib/stockDetail/ohlcv');
    expect(incompleteBarsDroppedNote(1)).toContain('1 incomplete bar dropped');
    expect(incompleteBarsDroppedNote(1)).not.toContain('1 incomplete bars dropped');
    expect(incompleteBarsDroppedNote(3)).toContain('3 incomplete bars dropped');
  });

  // ── the integration arm: the note the Evidence Drawer's records carry ──
  interface Tuple { ts: number; o: number; h: number; l: number; c: number; v: number }
  const NOW2 = Date.UTC(2026, 11, 30, 5, 30);
  function tuples(n: number, intervalSec: number, endSec: number): Tuple[] {
    let s = 88;
    return Array.from({ length: n }, (_, k) => {
      s = (Math.imul(1103515245, s) + 12345) >>> 0;
      const o = 100 + k + (s % 7) * 0.1;
      return { ts: endSec - (n - 1 - k) * intervalSec, o, h: o + 2, l: o - 2, c: o + 1, v: 1000 + k };
    });
  }
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  function yahooPayload(bars: Tuple[], nullAt: number[]) {
    const col = (pick: (b: Tuple) => number, apply: boolean) =>
      bars.map((b, i) => (apply && nullAt.includes(i) ? null : pick(b)));
    return {
      chart: {
        result: [{
          meta: {
            symbol: 'TCS.NS', regularMarketPrice: bars[bars.length - 1]!.c, chartPreviousClose: bars[0]!.o - 1,
            exchangeName: 'NSI', fullExchangeName: 'NSE', instrumentType: 'EQUITY', gmtoffset: 19800,
            exchangeTimezoneName: 'Asia/Kolkata', regularMarketTime: Math.floor(NOW2 / 1000) - 300, currency: 'INR',
          },
          timestamp: bars.map((b) => b.ts),
          indicators: { quote: [{ open: col((b) => b.o, true), high: col((b) => b.h, true), low: col((b) => b.l, true), close: col((b) => b.c, false), volume: col((b) => b.v, true) }] },
        }],
        error: null,
      },
    };
  }

  it('a payload that drops exactly ONE bar discloses the singular, not "1 incomplete bars dropped"', async () => {
    fetchMock.mockImplementation(async () => ({
      ok: true, status: 200, json: async () => yahooPayload(tuples(60, 86_400, Math.floor(NOW2 / 1000) - 86_400), [7]),
    }) as Response);
    const s: PriceSeries = await fetchOhlcvSeries({ symbol: 'TCS', yahooSymbol: 'TCS.NS', nowMs: NOW2, timeframe: '1M' });
    expect(s.bars_dropped).toBe(1);
    expect(s.limitations.some((l) => l.includes('1 incomplete bar dropped'))).toBe(true);
    expect(s.limitations.some((l) => l.includes('1 incomplete bars dropped'))).toBe(false);
  });
});

describe('8 — the Economy Plus legacy name is gone from the customer surfaces', () => {
  it('the /pulse heading and the home card read the shell\u2019s Markets vocabulary in every locale that carries the key', () => {
    for (const { loc, d } of messageFiles()) {
      if (d.pulse?.title === undefined && d.nav?.economyPlus === undefined) continue; // gu falls back to en
      // the heading equals the locale\u2019s own Markets word (nav.marketsSection — the shell nav item)
      expect(d.pulse?.title, `${loc} pulse.title`).toBe(d.nav?.marketsSection);
      expect(d.nav?.economyPlus, `${loc} nav.economyPlus`).toBe(d.nav?.marketsSection);
    }
  });

  it('the /pulse h1 still renders the catalog title (positive control — the rename is wording, not a deleted heading)', () => {
    expect(read('app/pulse/page.tsx')).toContain("t('pulse.title')");
  });

  it('the home card no longer carries the legacy label', () => {
    const tail = read('components/dashboard/DashboardTail.tsx');
    expect(tail).not.toContain("label: 'Economy Plus'");
    expect(tail).toContain("label: 'Markets'");
  });

  it('the Playwright smoke spec pins the renamed heading', () => {
    const spec = read('test/smoke/v81-pulse.spec.ts');
    expect(spec).toContain('toContainText("Markets")');
    expect(spec).not.toContain('toContainText("Economy Plus")');
  });

  it('the shell nav is the Markets vocabulary (positive control — the target terminology)', () => {
    const nav = read('lib/shell/nav.ts');
    expect(nav).toContain('label: "Markets"');
    expect(nav).toContain('labelKey: "nav.marketsSection"');
  });
});

describe('9 — the crypto comparative derives from the ACTIVE asset (C34)', () => {
  const { COMPARATIVE, comparativeFor, expandComparativeNote } = assetConfig;

  it('COMPARATIVE.crypto carries the {name} template — the ACTIVE asset goes into the note', () => {
    expect(COMPARATIVE.crypto.note).toBe('{name} vs ETH (the asset vs ETH)');
  });

  it('the ETH page reads "ETH vs BTC" — the comparative flips to the OTHER major, never itself', () => {
    expect(comparativeFor('crypto', 'ETH')).toEqual({
      label: 'BTC', symbol: 'BTC', note: 'ETH vs BTC (the asset vs BTC)',
    });
  });

  it('the BTC page stays byte-identical (positive control — no regression on the fixed page)', () => {
    expect(comparativeFor('crypto', 'BTC')).toEqual(COMPARATIVE.crypto);
  });

  it('expandComparativeNote puts the ACTIVE symbol in the note; notes without a template pass through', () => {
    expect(expandComparativeNote('{name} vs ETH (the asset vs ETH)', 'BNB')).toBe('BNB vs ETH (the asset vs ETH)');
    expect(expandComparativeNote('pair vs GBP/USD', 'EUR/INR')).toBe('pair vs GBP/USD');
  });

  it('the shell passes the expanded note for the active symbol', () => {
    const shell = read('components/storybook/StorybookShell.tsx');
    expect(shell).toContain('expandComparativeNote(comparative.note, symbol)');
  });
});
