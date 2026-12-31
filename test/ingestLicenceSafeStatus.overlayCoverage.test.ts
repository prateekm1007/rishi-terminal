/**
 * Issue #688 — runtime coverage gauge on
 * GET /api/ingest/licence-safe/status.
 *
 * The route is the existing per-feed status chip source. This suite pins
 * that the response keeps every pre-existing public field
 * (status/db/asOf/configuredEnv/feeds/providers — and the route's auth,
 * licensing and status semantics are untouched) and ADDS a
 * `fundamentalsOverlay` gauge computed from the live globalThis overlay +
 * STOCKS through the real overlayVerdict classifier.
 *
 * The DB and the research probe are mocked; the fundamentals overlay is the
 * REAL module store (empty in a fresh test worker, then seeded through the
 * same globalThis holder the cross-bundle test uses).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Hoisted, mutable DB result so one test can drive the route's 503 branch.
const dbState = vi.hoisted(() => ({
  result: { data: [] as unknown, error: null as null | { message: string } },
}));

// Self-contained factories (the only outer ref is the hoisted dbState): the
// status query resolves to zero observation rows by default (the OK path).
vi.mock('@/lib/services/supabaseAdmin', () => ({
  getAdminSupabase: () => ({
    from: () => ({
      select: () => ({
        order: () => ({
          limit: async () => dbState.result,
        }),
      }),
    }),
  }),
}));

vi.mock('@/lib/ingest/researchStatusProbe', () => ({
  probeResearchStatusLatest: async () => new Map(),
}));

import { GET } from '@/app/api/ingest/licence-safe/status/route';
import type { FullFundamentals } from '@/lib/liveFundamentals';

const OVERLAY_GLOBAL_KEY = '__rishiFundamentalsOverlay';

function liveEntry(symbol: string): FullFundamentals {
  return {
    symbol,
    pe: 24.2,
    eps: 100,
    marketCap: 1_320_000,
    roe: 51.3,
    roce: 43.6,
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

function seedOverlay(symbols: string[]): void {
  const store = new Map(
    symbols.map((symbol) => [symbol, { fund: liveEntry(symbol), fetchedAt: Date.now() }]),
  );
  (globalThis as unknown as Record<string, unknown>)[OVERLAY_GLOBAL_KEY] = {
    overlay: store,
    refreshInFlight: null,
    lastRefreshAt: 0,
    cursor: 0,
  };
}

function clearOverlay(): void {
  delete (globalThis as unknown as Record<string, unknown>)[OVERLAY_GLOBAL_KEY];
}

beforeEach(() => {
  dbState.result = { data: [], error: null };
  clearOverlay();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('#688 GET /api/ingest/licence-safe/status — fundamentalsOverlay gauge', () => {
  it('keeps all prior OK fields and adds the static-baseline gauge (empty overlay → 898 seed)', async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();

    // Pre-existing contract — none of these may move.
    expect(body.status).toBe('OK');
    expect(body.db).toBe(true);
    expect(typeof body.asOf).toBe('string');
    expect(Array.isArray(body.configuredEnv)).toBe(true);
    expect(Array.isArray(body.feeds)).toBe(true);
    expect(Array.isArray(body.providers)).toBe(true);

    // New #688 runtime gauge.
    expect(body.fundamentalsOverlay).toBeTruthy();
    expect(body.fundamentalsOverlay.symbols).toBe(0);
    expect(body.fundamentalsOverlay.total).toBe(898);
    expect(body.fundamentalsOverlay.overlayKeys).toBe(0);
    expect(body.fundamentalsOverlay.seedOnly).toBe(898);
    expect(body.fundamentalsOverlay.byDataQuality).toEqual({ seed: 898 });
  });

  it('reflects a warmed overlay: one covered symbol moves out of the seed-only bucket', async () => {
    seedOverlay(['TCS']);

    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.fundamentalsOverlay.symbols).toBe(1);
    expect(body.fundamentalsOverlay.overlayKeys).toBe(1);
    expect(body.fundamentalsOverlay.total).toBe(898);
    expect(body.fundamentalsOverlay.seedOnly).toBe(897);
    expect(body.fundamentalsOverlay.byDataQuality.seed).toBe(897);
    const nonSeed = Object.entries(body.fundamentalsOverlay.byDataQuality as Record<string, number>)
      .filter(([bucket]) => bucket !== 'seed')
      .reduce((n, [, count]) => n + count, 0);
    expect(nonSeed).toBe(1);
  });

  it('preserves the 503 UNAVAILABLE semantics on DB failure and still reports the gauge', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    dbState.result = { data: null, error: { message: 'injected db outage' } };

    const res = await GET();
    expect(res.status).toBe(503);
    const body = await res.json();

    // Pre-existing error-branch contract.
    expect(body.status).toBe('UNAVAILABLE');
    expect(body.db).toBe(false);
    expect(typeof body.asOf).toBe('string');
    expect(Array.isArray(body.configuredEnv)).toBe(true);
    expect(Array.isArray(body.feeds)).toBe(true);
    expect(Array.isArray(body.providers)).toBe(true);

    // The overlay gauge is DB-independent and rides the 503 branch too.
    expect(body.fundamentalsOverlay).toBeTruthy();
    expect(body.fundamentalsOverlay.symbols).toBe(0);
    expect(body.fundamentalsOverlay.total).toBe(898);
    expect(body.fundamentalsOverlay.seedOnly).toBe(898);
    expect(body.fundamentalsOverlay.byDataQuality).toEqual({ seed: 898 });
    expect(errorSpy).toHaveBeenCalled();
  });
});
