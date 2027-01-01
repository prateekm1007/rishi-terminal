/**
 * clientBundle dedupe (task story-snapshot, round 3). Since cf805a08 the Storybook is a
 * SECOND consumer of the page's detail bundle next to the page's workspace. The route answers
 * `Cache-Control: s-maxage=60` — a shared-cache directive with no browser max-age — so the
 * browser downloaded the ~100 KB body twice, and the Lighthouse gate on /stock/RELIANCE fell
 * from 99 to 55 (792dc35a).
 *
 * Each client boundary — lib/stockDetail/clientBundle.fetchStockDetailBundle and
 * lib/commodityDetail/clientBundle.fetchCommodityDetailBundle — therefore shares ONE request
 * per URL: an in-flight promise for concurrent callers and a short TTL for a caller that
 * arrives later (BUNDLE_SHARE_TTL_MS, the route's own s-maxage). The share is keyed by URL AND
 * transport identity (an injected `fetcher` is its own transport, so one test's stub never
 * answers another's call); only `ok` results are kept; and no caller's AbortSignal reaches the
 * shared transport — a caller that aborts abandons its own await only.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BUNDLE_SHARE_TTL_MS, fetchStockDetailBundle } from '@/lib/stockDetail/clientBundle';
import type { StockDetailBundle } from '@/lib/stockDetail/bundle';
import { fetchCommodityDetailBundle } from '@/lib/commodityDetail/clientBundle';
import type { CommodityDetailBundle } from '@/lib/commodityDetail/types';

const resp = (body: unknown, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body }) as Response;

/** The smallest body the stock client boundary accepts for `symbol`. */
function stockBundle(symbol: string): StockDetailBundle {
  return {
    symbol,
    instrument: { symbol, identifiers: { symbol } },
    quote: { symbol, status: 'DELAYED', ltp: 1 },
    range: { symbol, status: 'DELAYED', low_52w: 1, high_52w: 2 },
    price_series: { symbol, timeframe: '1D' },
    technicals: { symbol },
    evidence: [],
  } as unknown as StockDetailBundle;
}
/** The smallest body the commodity client boundary accepts for `symbol` at `timeframe`
 *  (every nested record bound to the symbol, every unavailable section explicit, ≥1 evidence row). */
function commodityBundle(symbol: string, timeframe: string): CommodityDetailBundle {
  const section = { symbol, status: 'UNAVAILABLE', reason: 'none' };
  return {
    symbol,
    instrument: { instrument_id: symbol, symbol, identifiers: { instrument_id: symbol, registry_symbol: symbol, yahoo_symbol: 'GC=F', yahoo_meta_symbol: null } },
    quote: { symbol, status: 'DELAYED', value_type: 'observed', ltp: 1, limitations: [] },
    price_series: { symbol, timeframe },
    technicals: { symbol }, volume: { symbol }, range_52w: { symbol }, contract_label: { symbol },
    unavailable: { spot: section, futures_curve: section, expiry: section, roll: section, inventory: section },
    evidence: [{ symbol, metric_id: 'quote.ltp' }],
  } as unknown as CommodityDetailBundle;
}

const within = <T>(p: Promise<T>, ms = 2_000): Promise<T | 'timeout'> =>
  Promise.race([p, new Promise<'timeout'>((r) => setTimeout(() => r('timeout'), ms))]);

afterEach(() => vi.useRealTimers());

describe('fetchStockDetailBundle — one URL, one request', () => {
  it('fail-first: two concurrent calls for one URL invoke the transport ONCE and resolve to the SAME result', async () => {
    const fetcher = vi.fn(async () => resp(stockBundle('SHARE1')));
    const [a, b] = await Promise.all([
      fetchStockDetailBundle('SHARE1', '1D', { fetcher: fetcher as never }),
      fetchStockDetailBundle('SHARE1', '1D', { fetcher: fetcher as never }),
    ]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(a).toMatchObject({ ok: true });
    expect(a).toBe(b);
  });

  it('different URLs are different requests — two transport calls', async () => {
    const fetcher = vi.fn(async () => resp(stockBundle('SHARE2')));
    await Promise.all([
      fetchStockDetailBundle('SHARE2', '1D', { fetcher: fetcher as never }),
      fetchStockDetailBundle('SHARE2', '1W', { fetcher: fetcher as never }),
    ]);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('a second consumer arriving AFTER the first settled is served from the TTL share — still one call, one result', async () => {
    const fetcher = vi.fn(async () => resp(stockBundle('SHARE3')));
    const first = await fetchStockDetailBundle('SHARE3', '1D', { fetcher: fetcher as never });
    const second = await fetchStockDetailBundle('SHARE3', '1D', { fetcher: fetcher as never });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(second).toBe(first);
  });

  it('a rejected transport is NOT cached — the next call asks again', async () => {
    const fetcher = vi.fn<() => Promise<Response>>()
      .mockRejectedValueOnce(new Error('socket hang up'))
      .mockResolvedValueOnce(resp(stockBundle('SHARE4')));
    const a = await fetchStockDetailBundle('SHARE4', '1D', { fetcher: fetcher as never });
    expect(a.ok).toBe(false);
    if (!a.ok) expect(a.aborted).toBeUndefined(); // a network failure, not an abort
    const b = await fetchStockDetailBundle('SHARE4', '1D', { fetcher: fetcher as never });
    expect(b).toMatchObject({ ok: true });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('a failed result (a 503 reason carrier) is NOT cached — the next call asks again', async () => {
    const fetcher = vi.fn<() => Promise<Response>>()
      .mockResolvedValueOnce(resp(stockBundle('SHARE5'), 503))
      .mockResolvedValueOnce(resp(stockBundle('SHARE5')));
    const a = await fetchStockDetailBundle('SHARE5', '1D', { fetcher: fetcher as never });
    expect(a).toMatchObject({ ok: false, status: 503 });
    const b = await fetchStockDetailBundle('SHARE5', '1D', { fetcher: fetcher as never });
    expect(b).toMatchObject({ ok: true });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('the TTL: a result is shared for BUNDLE_SHARE_TTL_MS and asked again after that', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    expect(BUNDLE_SHARE_TTL_MS).toBe(60_000);
    const fetcher = vi.fn(async () => resp(stockBundle('SHARE6')));
    await fetchStockDetailBundle('SHARE6', '1D', { fetcher: fetcher as never });
    vi.setSystemTime(Date.now() + BUNDLE_SHARE_TTL_MS - 1);
    await fetchStockDetailBundle('SHARE6', '1D', { fetcher: fetcher as never });
    expect(fetcher).toHaveBeenCalledTimes(1); // still inside the window
    vi.setSystemTime(Date.now() + 2);
    await fetchStockDetailBundle('SHARE6', '1D', { fetcher: fetcher as never });
    expect(fetcher).toHaveBeenCalledTimes(2); // expired
  });

  it('abort: a caller that aborts abandons its OWN await while the shared request completes for the other', async () => {
    let release!: (r: Response) => void;
    const fetcher = vi.fn(() => new Promise<Response>((resolve) => { release = resolve; }));
    const controller = new AbortController();
    const a = fetchStockDetailBundle('SHARE7', '1D', { fetcher: fetcher as never, signal: controller.signal });
    const b = fetchStockDetailBundle('SHARE7', '1D', { fetcher: fetcher as never });
    controller.abort();
    expect(await within(a)).toMatchObject({ ok: false, aborted: true });
    release(resp(stockBundle('SHARE7')));
    expect(await b).toMatchObject({ ok: true });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('an already-aborted caller starts nothing', async () => {
    const fetcher = vi.fn(async () => resp(stockBundle('SHARE8')));
    const controller = new AbortController();
    controller.abort();
    const out = await fetchStockDetailBundle('SHARE8', '1D', { fetcher: fetcher as never, signal: controller.signal });
    expect(out).toMatchObject({ ok: false, aborted: true });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('a different injected transport never answers another transport\'s call (a test stub is its own transport)', async () => {
    const good = vi.fn(async () => resp(stockBundle('SHARE9')));
    const down = vi.fn(async () => resp(stockBundle('SHARE9'), 503));
    const a = await fetchStockDetailBundle('SHARE9', '1D', { fetcher: good as never });
    const b = await fetchStockDetailBundle('SHARE9', '1D', { fetcher: down as never });
    expect(a).toMatchObject({ ok: true });
    expect(b).toMatchObject({ ok: false });
    expect(down).toHaveBeenCalledTimes(1);
  });
});

describe('fetchCommodityDetailBundle — the same share', () => {
  it('fail-first: two concurrent calls for one URL invoke the transport ONCE and resolve to the SAME result', async () => {
    const fetcher = vi.fn(async () => resp(commodityBundle('GOLD', '1Y')));
    const [a, b] = await Promise.all([
      fetchCommodityDetailBundle('GOLD', '1Y', { fetcher: fetcher as never }),
      fetchCommodityDetailBundle('GOLD', '1Y', { fetcher: fetcher as never }),
    ]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(a).toMatchObject({ ok: true });
    expect(a).toBe(b);
  });

  it('a later consumer for the same URL is served from the share; a failed result is not kept', async () => {
    const fetcher = vi.fn<() => Promise<Response>>()
      .mockResolvedValueOnce(resp(commodityBundle('SILVER', '1M')))
      .mockResolvedValueOnce(resp(commodityBundle('SILVER', '1M'), 503));
    const first = await fetchCommodityDetailBundle('SILVER', '1M', { fetcher: fetcher as never });
    await fetchCommodityDetailBundle('SILVER', '1M', { fetcher: fetcher as never });
    expect(fetcher).toHaveBeenCalledTimes(1); // served from the TTL share
    const other = vi.fn(async () => resp(commodityBundle('SILVER', '1M'), 503));
    const failed = await fetchCommodityDetailBundle('SILVER', '1M', { fetcher: other as never });
    expect(failed).toMatchObject({ ok: false, status: 503 });
    const again = await fetchCommodityDetailBundle('SILVER', '1M', { fetcher: other as never });
    expect(again).toMatchObject({ ok: false });
    expect(other).toHaveBeenCalledTimes(2); // a failure is never cached
    expect(first).toMatchObject({ ok: true });
  });
});
