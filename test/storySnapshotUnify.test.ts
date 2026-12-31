/**
 * Story snapshot unify (task story-snapshot, 2026-12-31) — v8.8.4: ONE canonical
 * instrument snapshot per page. The header, the chart panel, the metrics, the
 * Evidence table and the Story mode must show the SAME price, freshness state and
 * 52-week range.
 *
 * Defect at `5794bfb2` (read-only audit): the Storybook built its hero / beats /
 * brief from a SECOND price path — `/api/prices/batch` for the quote and the
 * min/max of the 1Y `/api/history` series for the "52-week" range — so it
 * disagreed with the page's own bundle:
 *
 *   /stock/TCS        Story `2,502.30 +2.87% · yahoo-bulk`, range `₹2,069.00–₹3,250.70`
 *                     (weekly CLOSES) vs chart panel `1,976.80 / 3,350.00` (the
 *                     bundle's `range.low_52w/high_52w`, daily HIGH/LOW).
 *   /commodities/GOLD Story `3,572 · +0.22%` (batch `regular_market_price`) vs the
 *                     bundle's `quote.ltp` `3,533.60 · −30.60 (−0.86%)`; 52W shown
 *                     three ways.
 *
 * The fix routes the two classes that own a detail bundle — stocks
 * (`GET /api/stock-detail/<SYMBOL>`) and commodities (`GET /api/commodity-detail/
 * <SYMBOL>`) — through pure helpers that read THAT bundle's `quote` + `range`
 * (equities) / `quote` + `range_52w` (commodities), and nothing else. The three
 * classes without a bundle (crypto, forex, bonds) keep the batch quote and the 1Y
 * window — there is no second path for them to disagree with.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  storyBundleFromQuoteFace,
  storyBundleSource,
  storyQuoteFromBundle,
  storyRangeFromBundle,
  storySnapshot,
  windowFacts,
  type StoryBundle,
} from '../lib/storybook/facts';
import { buildHero } from '../lib/storybook/hero';
import { statusLabel } from '../lib/pricePresentation';

const read = (...p: string[]) => readFileSync(join(process.cwd(), ...p), 'utf8');
const en = JSON.parse(read('messages', 'en.json')) as Record<string, unknown>;
/** The shell's own `tr`: `storybook.<key>` resolved against messages/en.json. */
const T = (key: string, params: Record<string, string> = {}): string => {
  let o: unknown = en.storybook;
  for (const k of key.split('.')) o = (o as Record<string, unknown> | null)?.[k];
  return String(o ?? key).replace(/\{(\w+)\}/g, (_m, k: string) => params[k] ?? '');
};
const honest = (strings: string[]) => strings.forEach((s) => expect(s).not.toMatch(/NaN|undefined|\bnull\b|Infinity/));
/** What the Story shows for an instrument with no observed quote. */
const notObserved = { price: null, changePct: null, changeAbs: null, observedAt: null, source: null, state: 'unavailable' };

// ── fixtures: the audit's two instruments ─────────────────────────────────────
const TCS_OBSERVED_MS = Date.parse('2026-12-30T10:12:33Z');

/** The batch entry the Story USED to print (the `/api/prices/batch` path). */
const TCS_BATCH = {
  price: 2502.30, change: 2.87, changePercent24h: 2.87, changeAbs: 69.85, volume24h: null,
  lastUpdated: '2026-12-31T10:01:02Z', status: 'DELAYED', source: 'yahoo-bulk',
};

/** The 1Y `/api/history` weekly CLOSES the Story USED to reduce to min/max. */
const TCS_1Y_CLOSES = [
  { t: 1, v: 3250.70 }, { t: 2, v: 2900 }, { t: 3, v: 2069.0 }, { t: 4, v: 2502.80 }, { t: 5, v: 2502.30 },
];

/** `GET /api/stock-detail/TCS` — the page's canonical snapshot (chart panel numbers). */
const TCS_BUNDLE = {
  symbol: 'TCS',
  quote: {
    symbol: 'TCS', status: 'DELAYED', source: 'yahoo', observed_at: TCS_OBSERVED_MS,
    ltp: 2498.55, previous_close: 2571.95, absolute_change: -73.4, percentage_change: -2.86, limitations: [],
  },
  range: {
    symbol: 'TCS', status: 'DELAYED', low_52w: 1976.8, high_52w: 3350.0, as_of: TCS_OBSERVED_MS, bars_used: 251,
    adjustment_basis: 'unadjusted', range_position_pct: 37.99343804842707, limitations: [],
  },
};

const GOLD_OBSERVED_MS = Date.parse('2026-12-30T21:00:00Z');
const GOLD_BATCH = {
  price: 3572, change: 0.22, changePercent24h: 0.22, changeAbs: 7.8, volume24h: null,
  lastUpdated: '2026-12-31T10:01:02Z', status: 'DELAYED', source: 'yahoo',
};
const GOLD_1Y_CLOSES = [{ t: 1, v: 5247.9 }, { t: 2, v: 4300 }, { t: 3, v: 3515.4 }, { t: 4, v: 3533.6 }];
/** `GET /api/commodity-detail/GOLD` — the commodity bundle names its range `range_52w`
 *  and its quote carries NO `source` (the provider is on `price_series.source`). */
const GOLD_BUNDLE = {
  symbol: 'GOLD',
  quote: {
    symbol: 'GOLD', status: 'DELAYED', value_type: 'observed', observed_at: GOLD_OBSERVED_MS,
    ltp: 3533.6, previous_close: 3564.2, absolute_change: -30.6, percentage_change: -0.86,
    unit: 'USD/oz', currency: 'USD', derivation: null, limitations: [],
  },
  price_series: { symbol: 'GOLD', source: 'yahoo', timeframe: '1M' },
  range_52w: {
    symbol: 'GOLD', status: 'DELAYED', low_52w: 3425.2, high_52w: 5586.2, as_of: GOLD_OBSERVED_MS,
    bars_used: 252, range_position_pct: 5.04189497788077, limitations: [],
  },
};

/** The 503 "reason carrier" both bundles serve on an upstream failure: every
 *  dependent block an explicit UNAVAILABLE state, no numbers. */
const unavailableQuote = (symbol: string) => ({
  symbol, status: 'UNAVAILABLE', value_type: 'unavailable', observed_at: null, ltp: null, previous_close: null,
  absolute_change: null, percentage_change: null, source: null, limitations: ['unavailable: upstream 503'],
});

describe('story-snapshot — equities read GET /api/stock-detail/<SYMBOL>', () => {
  it('fail-first: the old 52-week derivation (min/max of the 1Y closes) is NOT the bundle\'s daily high/low range', () => {
    // What the Story printed at 5794bfb2 (₹2,069.00–₹3,250.70) and what the chart
    // panel printed from the same page's bundle (1,976.80 / 3,350.00).
    expect(windowFacts(TCS_1Y_CLOSES)).toMatchObject({ low: 2069, high: 3250.7 });
    expect(storyRangeFromBundle(TCS_BUNDLE)).toMatchObject({ low: 1976.8, high: 3350 });
  });

  it('the quote is the bundle quote — price, both changes, source, observation time, state', () => {
    const q = storyQuoteFromBundle(TCS_BUNDLE);
    expect(q).not.toBeNull();
    expect(q).toMatchObject({
      price: 2498.55,
      changeAbs: -73.4,
      changePct: -2.86,
      source: 'yahoo',
      observedAt: '2026-12-30T10:12:33.000Z', // the bundle's epoch-ms observation instant, as ISO
      state: 'delayed',
    });
    // …and NOT the batch entry the Story used to print.
    expect(q?.price).not.toBe(TCS_BATCH.price);
    expect(q?.changePct).not.toBe(TCS_BATCH.changePercent24h);
    expect(q?.source).not.toBe(TCS_BATCH.source);
  });

  it('the range is the bundle range — daily low/high, the bundle\'s own position (1 dp), its as_of and bar count', () => {
    const r = storyRangeFromBundle(TCS_BUNDLE);
    expect(r).toMatchObject({ low: 1976.8, high: 3350, last: 2498.55, positionPct: 38, lastT: TCS_OBSERVED_MS, count: 251 });
    // The bundle discloses only the window's newest bar time — nothing is invented for the first.
    expect(r?.firstT).toBeNull();
    // The position is the bundle's raw figure, not one recomputed here from low/high.
    expect(r?.positionPct).toBe(Math.round(TCS_BUNDLE.range.range_position_pct * 10) / 10);
  });

  it('the hero prints the bundle\'s numbers and never the batch price or the 1Y extremes', () => {
    const { quote, range } = storySnapshot('stocks', { symbol: 'TCS', bundle: TCS_BUNDLE, entry: TCS_BATCH, points: TCS_1Y_CLOSES });
    const h = buildHero('stocks', { name: 'Tata Consultancy Services', symbol: 'TCS', quote, window: range }, T);
    expect(h.headline).toContain('₹2,498.55');
    expect(h.headline).toContain('-2.86%');
    expect(h.headline).toContain('Wed 30 Dec, 15:42 IST');
    expect(h.clauses.join(' | ')).toContain('₹1,976.80–₹3,350.00');
    const all = [h.headline, ...h.clauses].join(' | ');
    expect(all).not.toContain('2,502.30');
    expect(all).not.toContain('2,502.80');
    expect(all).not.toContain('2,069.00');
    expect(all).not.toContain('3,250.70');
    expect(all).not.toContain('yahoo-bulk');
    honest([h.headline, ...h.clauses]);
  });

  it('the freshness state is the presentation owner\'s — the header\'s own state word for a Yahoo observation', () => {
    const { quote } = storySnapshot('stocks', { symbol: 'TCS', bundle: TCS_BUNDLE, entry: null, points: [] });
    expect(quote.state).toBe('delayed');
    expect(statusLabel(quote.state, quote.source)).toBe('DELAYED · Yahoo Finance');
  });
});

describe('story-snapshot — commodities read GET /api/commodity-detail/<SYMBOL>', () => {
  it('the quote is the bundle quote (last daily close), not the batch regular-market price', () => {
    const q = storyQuoteFromBundle(GOLD_BUNDLE);
    expect(q).toMatchObject({ price: 3533.6, changeAbs: -30.6, changePct: -0.86, observedAt: '2026-12-30T21:00:00.000Z', state: 'delayed' });
    // The commodity quote block carries no `source`; the bundle names the provider once, on the series.
    expect(q?.source).toBe('yahoo');
    expect(q?.price).not.toBe(GOLD_BATCH.price);
    expect(q?.changePct).not.toBe(GOLD_BATCH.changePercent24h);
  });

  it('the range is `range_52w` (daily low/high), not the 1Y closes\' extremes', () => {
    expect(windowFacts(GOLD_1Y_CLOSES)).toMatchObject({ low: 3515.4, high: 5247.9 });
    expect(storyRangeFromBundle(GOLD_BUNDLE)).toMatchObject({ low: 3425.2, high: 5586.2, positionPct: 5, lastT: GOLD_OBSERVED_MS, count: 252 });
  });

  it('through the router: the GOLD hero shows 3,533.60 (−0.86%) over 3,425.20–5,586.20', () => {
    const { quote, range } = storySnapshot('commodities', { symbol: 'GOLD', bundle: GOLD_BUNDLE, entry: GOLD_BATCH, points: GOLD_1Y_CLOSES });
    const h = buildHero('commodities', { name: 'Gold', symbol: 'GOLD', quote, window: range }, T);
    expect(h.headline).toContain('3,533.60');
    expect(h.headline).toContain('-0.86%');
    expect(h.clauses.join(' | ')).toContain('3,425.20–5,586.20');
    const all = [h.headline, ...h.clauses].join(' | ');
    expect(all).not.toContain('3,572.00');
    expect(all).not.toContain('+0.22%');
    expect(all).not.toContain('3,515.40');
    honest([h.headline, ...h.clauses]);
  });
});

describe('story-snapshot — honest states (C4/C18/C35: null is a real value)', () => {

  it('no bundle (not landed, network failure, 503) → not observed; the batch entry and the 1Y series are NOT consulted', () => {
    for (const asset of ['stocks', 'commodities'] as const) {
      const entry = asset === 'stocks' ? TCS_BATCH : GOLD_BATCH;
      const points = asset === 'stocks' ? TCS_1Y_CLOSES : GOLD_1Y_CLOSES;
      for (const bundle of [null, undefined]) {
        const s = storySnapshot(asset, { symbol: 'X', bundle, entry, points });
        expect(s.quote, `${asset} bundle=${String(bundle)}`).toEqual(notObserved);
        expect(s.range, `${asset} bundle=${String(bundle)}`).toBeNull();
      }
    }
    // The honest headline, with no fabricated number.
    const { quote, range } = storySnapshot('stocks', { symbol: 'TCS', bundle: null, entry: TCS_BATCH, points: TCS_1Y_CLOSES });
    const h = buildHero('stocks', { name: 'Tata Consultancy Services', symbol: 'TCS', quote, window: range }, T);
    expect(h.headline).toBe(T('c.noQuote', { name: 'Tata Consultancy Services' }));
    expect(h.clauses).toHaveLength(0);
    expect(h.observedAt).toBeNull();
  });

  it('an UNAVAILABLE quote block carries no price — the 503 reason carrier, a null/non-finite/zero ltp', () => {
    expect(storyQuoteFromBundle(null)).toBeNull();
    expect(storyQuoteFromBundle({ symbol: 'TCS' })).toBeNull(); // no quote block
    expect(storyQuoteFromBundle({} as unknown as StoryBundle)).toBeNull(); // a malformed body
    expect(storyQuoteFromBundle({ symbol: 'TCS', quote: unavailableQuote('TCS'), range: null })).toBeNull();
    for (const ltp of [null, Number.NaN, Number.POSITIVE_INFINITY, 0, -5]) {
      expect(storyQuoteFromBundle({ symbol: 'TCS', quote: { ...TCS_BUNDLE.quote, ltp } }), `ltp=${String(ltp)}`).toBeNull();
    }
  });

  it('never a seed or a reference: a bundle whose quote is UNAVAILABLE yields nothing even when other blocks carry numbers', () => {
    const carrier = {
      ...GOLD_BUNDLE,
      quote: unavailableQuote('GOLD'),
      // Numbers elsewhere in the same body are NOT this instrument's observed quote.
      instrument: { symbol: 'GOLD', reference_price: 3572 },
      price_series: { ...GOLD_BUNDLE.price_series, close: [3572, 3580] },
    };
    const s = storySnapshot('commodities', { symbol: 'GOLD', bundle: carrier, entry: GOLD_BATCH, points: GOLD_1Y_CLOSES });
    expect(s.quote).toEqual(notObserved);
    expect(s.range).toBeNull();
  });

  it('an UNAVAILABLE range is no range, even with low/high numbers present', () => {
    expect(storyRangeFromBundle({ symbol: 'TCS', quote: TCS_BUNDLE.quote, range: { ...TCS_BUNDLE.range, status: 'UNAVAILABLE' } })).toBeNull();
    expect(storyRangeFromBundle({ symbol: 'TCS', quote: TCS_BUNDLE.quote, range: null })).toBeNull();
    expect(storyRangeFromBundle({ symbol: 'GOLD', quote: GOLD_BUNDLE.quote, range_52w: { ...GOLD_BUNDLE.range_52w, status: 'UNAVAILABLE' } })).toBeNull();
  });

  it('a range without a position, a quote, or its as_of is not shown (the Story prints a range only with its position)', () => {
    expect(storyRangeFromBundle({ ...TCS_BUNDLE, range: { ...TCS_BUNDLE.range, range_position_pct: null } })).toBeNull();
    expect(storyRangeFromBundle({ ...TCS_BUNDLE, range: { ...TCS_BUNDLE.range, as_of: null } })).toBeNull();
    expect(storyRangeFromBundle({ ...TCS_BUNDLE, range: { ...TCS_BUNDLE.range, low_52w: null, high_52w: 3350 } })).toBeNull();
    expect(storyRangeFromBundle({ ...TCS_BUNDLE, range: { ...TCS_BUNDLE.range, low_52w: 4000, high_52w: 3350 } })).toBeNull(); // inverted
    expect(storyRangeFromBundle({ ...TCS_BUNDLE, quote: unavailableQuote('TCS') })).toBeNull();
  });

  it('C36: the absolute and the percentage change stay separate fields — neither is derived from the other', () => {
    const q = storyQuoteFromBundle({ symbol: 'TCS', quote: { ...TCS_BUNDLE.quote, absolute_change: null } });
    expect(q).toMatchObject({ price: 2498.55, changePct: -2.86, changeAbs: null });
    const p = storyQuoteFromBundle({ symbol: 'TCS', quote: { ...TCS_BUNDLE.quote, percentage_change: null } });
    expect(p).toMatchObject({ price: 2498.55, changePct: null, changeAbs: -73.4 });
    // A genuine zero is an observation.
    expect(storyQuoteFromBundle({ symbol: 'TCS', quote: { ...TCS_BUNDLE.quote, absolute_change: 0, percentage_change: 0 } })).toMatchObject({ changeAbs: 0, changePct: 0 });
  });

  it('the position is never clamped here (the bundle keeps it raw; clamping is a render concern)', () => {
    const r = storyRangeFromBundle({ ...TCS_BUNDLE, range: { ...TCS_BUNDLE.range, range_position_pct: 103.456 } });
    expect(r?.positionPct).toBe(103.5);
  });

  it('STALE is an aged observation: the price stays and the state word is the owner\'s "delayed" — never hidden, never "unavailable" beside a price', () => {
    const stale = storyQuoteFromBundle({ symbol: 'TCS', quote: { ...TCS_BUNDLE.quote, status: 'STALE' } });
    expect(stale).toMatchObject({ price: 2498.55, state: 'delayed' });
    expect(storyQuoteFromBundle({ symbol: 'TCS', quote: { ...TCS_BUNDLE.quote, status: 'CACHED' } })).toMatchObject({ price: 2498.55, state: 'cached' });
    expect(storyQuoteFromBundle({ symbol: 'TCS', quote: { ...TCS_BUNDLE.quote, status: 'LIVE' } })).toMatchObject({ price: 2498.55, state: 'live' });
    // A status the owner does not recognise fails closed.
    for (const status of ['REFERENCE', 'SIMULATED', 'UNAVAILABLE', '', null, undefined]) {
      expect(storyQuoteFromBundle({ symbol: 'TCS', quote: { ...TCS_BUNDLE.quote, status } }), `status=${String(status)}`).toBeNull();
    }
  });

  it('a bundle bound to another symbol is not this instrument\'s snapshot (C34 backstop)', () => {
    const s = storySnapshot('stocks', { symbol: 'INFY', bundle: TCS_BUNDLE, entry: null, points: [] });
    expect(s.quote).toEqual(notObserved);
    expect(s.range).toBeNull();
  });

  it('a quote without an observation instant still shows its price and discloses no time', () => {
    expect(storyQuoteFromBundle({ symbol: 'TCS', quote: { ...TCS_BUNDLE.quote, observed_at: null } })).toMatchObject({ price: 2498.55, observedAt: null });
    expect(storyQuoteFromBundle({ symbol: 'TCS', quote: { ...TCS_BUNDLE.quote, observed_at: 1e20 } })).toMatchObject({ price: 2498.55, observedAt: null }); // out of Date range
  });
});

describe('story-snapshot — the bundle comes from the page; the shell never fetches twice', () => {
  it('fail-first: a page that hands down the prop (null included) means NO request of the shell\'s own; an absent prop is the fallback', () => {
    // Present — an object, or null when the page HAS no bundle at SSR: both mean "do not fetch".
    expect(storyBundleSource('commodities', null)).toBe('prop');
    expect(storyBundleSource('commodities', GOLD_BUNDLE)).toBe('prop');
    expect(storyBundleSource('stocks', { symbol: 'TCS', quote: null, range: null })).toBe('prop');
    // Absent — a mount or a test without the prop keeps the shell's own fetch.
    expect(storyBundleSource('stocks', undefined)).toBe('fetch');
    expect(storyBundleSource('commodities', undefined)).toBe('fetch');
    for (const asset of ['crypto', 'forex', 'bonds'] as const) {
      expect(storyBundleSource(asset, undefined), asset).toBe('none');
      expect(storyBundleSource(asset, null), asset).toBe('none');
    }
  });

  it('the commodity page holds no observation at SSR (its registry rows carry none) and passes null → honestly not observed, no batch fallback', () => {
    const s = storySnapshot('commodities', { symbol: 'GOLD', bundle: null, entry: GOLD_BATCH, points: GOLD_1Y_CLOSES });
    expect(s.quote).toEqual(notObserved);
    expect(s.range).toBeNull();
  });

  it('the stock page hands down its SSR quote face as the quote block and NO range (it has no 52-week observation at SSR)', () => {
    const face = { price: 2498.55, changePct: -2.86, changeAbs: -73.4, source: 'yahoo', status: 'DELAYED', observedAt: '2026-12-30T10:12:33Z' };
    const bundle = storyBundleFromQuoteFace('TCS', face);
    expect(bundle).toEqual({
      symbol: 'TCS',
      quote: { status: 'DELAYED', source: 'yahoo', ltp: 2498.55, absolute_change: -73.4, percentage_change: -2.86, observed_at: TCS_OBSERVED_MS },
      range: null,
    });
    const s = storySnapshot('stocks', { symbol: 'TCS', bundle, entry: null, points: TCS_1Y_CLOSES });
    expect(s.quote).toMatchObject({ price: 2498.55, changePct: -2.86, changeAbs: -73.4, source: 'yahoo', observedAt: '2026-12-30T10:12:33.000Z', state: 'delayed' });
    expect(s.range).toBeNull(); // the 1Y closes are not consulted in its place
    const h = buildHero('stocks', { name: 'Tata Consultancy Services', symbol: 'TCS', quote: s.quote, window: s.range }, T);
    expect(h.headline).toContain('₹2,498.55');
    expect(h.clauses).toHaveLength(0); // no 52-week clause is invented
    honest([h.headline]);
  });

  it('the face goes through the same rules as a fetched quote: STATIC is a reference (no price), a missing time stays null, percent never lands in the absolute field', () => {
    const reference = { price: 2500, changePct: 1, changeAbs: 25, source: 'static', status: 'STATIC', observedAt: null };
    expect(storyQuoteFromBundle(storyBundleFromQuoteFace('TCS', reference))).toBeNull();
    expect(storyBundleFromQuoteFace('TCS', { price: 1, changePct: 2, changeAbs: 3, source: null, status: 'LIVE', observedAt: 'not a date' }).quote?.observed_at).toBeNull();
    expect(storyBundleFromQuoteFace('TCS', { price: 1, changePct: 2, changeAbs: null, source: null, status: 'LIVE', observedAt: null }).quote).toMatchObject({ absolute_change: null, percentage_change: 2 });
  });
});

describe('story-snapshot — the three classes without a bundle keep their source', () => {
  it('crypto / forex / bonds: the batch quote and the 1Y window are unchanged', () => {
    for (const asset of ['crypto', 'forex', 'bonds'] as const) {
      const s = storySnapshot(asset, { symbol: 'BTC', bundle: null, entry: TCS_BATCH, points: TCS_1Y_CLOSES });
      expect(s.quote, asset).toMatchObject({ price: 2502.3, changePct: 2.87, changeAbs: 69.85, source: 'yahoo-bulk', observedAt: '2026-12-31T10:01:02Z', state: 'delayed' });
      expect(s.range, asset).toMatchObject({ low: 2069, high: 3250.7, last: 2502.3 });
    }
  });
});

describe('story-snapshot — source pin', () => {
  it('the shell routes the Story snapshot through the pure router; the inline batch-quote and 1Y-window derivations are gone', () => {
    const shell = read('components', 'storybook', 'StorybookShell.tsx');
    expect(shell).toContain('export function StorybookShell('); // positive control: the file was read
    expect(shell).toContain('storySnapshot(asset,');
    // The two derivations that produced the second price path at 5794bfb2.
    expect(shell).not.toContain('windowFacts(facts1y.points)');
    expect(shell).not.toContain('price: observedPrice(entry), changePct: entry?.changePercent24h');
  });

  it('both mount sites hand the prop down, and the shell fetches only when the decision is "fetch"', () => {
    // The commodity page: no observation at SSR → null, and therefore no second
    // /api/commodity-detail request (the workspace owns exactly one per interval).
    const commodity = read('app', 'commodities', '[symbol]', 'page.tsx');
    expect(commodity).toContain('<StorybookIsland asset="commodities"'); // positive control: the file was read
    expect(commodity).toMatch(/<StorybookIsland asset="commodities"[^>]*\binitialDetailBundle=\{null\}/);
    // The stock page: its SSR quote face, and no range.
    const stock = read('app', 'stock', '[symbol]', 'page.tsx');
    expect(stock).toContain('<StorybookIsland asset="stocks"');
    expect(stock).toContain('initialDetailBundle={storyBundleFromQuoteFace(key, quoteFace)}');
    // The shell: the decision gates its own fetch.
    const shell = read('components', 'storybook', 'StorybookShell.tsx');
    expect(shell).toContain('storyBundleSource(asset, initialDetailBundle)');
    expect(shell).toContain("if (plan !== 'fetch') return;");
  });
});
