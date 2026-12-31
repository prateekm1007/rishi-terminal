import 'server-only';

/**
 * lib/screener/liveOverlay — the ONE live-fundamentals overlay that feeds
 * every LIST surface (screener table, stat pills, lab tabs, chat picker).
 *
 * THE DEFECT IT FIXES (audit 2026-12-27 C3): the stock detail page resolved
 * LIVE vendor fundamentals per symbol ("VENDOR · NO AS-OF"), while every
 * list surface rendered the SEED dataset (P/E 85.0x vs the detail's 96.3x
 * for ADANIENT; RELIANCE 28.0x/14.0% vs 20.2x/8.9%). Two datasets, no
 * precedence rule — the same defect class quoteResolution fixed for
 * prices, now fixed for fundamentals.
 *
 * THE RULE (single source of truth): when a live fundamentals observation
 * exists for a symbol, EVERY surface resolves through
 * resolveStockMetrics(symbol, live) — the same resolver the detail page
 * uses — so the table, the pills and the verdict engine all read the
 * numbers the detail page reads. Where no live observation exists the
 * seed row remains (honestly labelled seed, verdicts suppressed by the
 * data-quality gate).
 *
 * STORAGE POLICY: scraped fundamentals (screener.in / Yahoo key-stats) are
 * NOT persistable (lib/cache/storageRights — terms-unverified sources are
 * never stored). The overlay is therefore an in-process, cron-refreshed
 * cache: POST /api/ingest/fundamentals advances it by one bounded batch
 * per call (screener.in politeness), cycling the universe. Entries age
 * out by TTL; the data-quality gate independently downgrades stale fields
 * to "delayed" (verdicts still allowed — the delay is disclosed).
 */

import { fetchFullFundamentals, type FullFundamentals } from '../liveFundamentals';
import { STOCKS } from '@/data/stocks';
import { MASTER_STOCK_LIST } from '@/data/stocks/master-list';

/** How long an entry stays in the overlay before it is re-fetched. */
const OVERLAY_TTL_MS = 6 * 60 * 60 * 1000; // 6h
/** Minimum gap between background refresh ticks (screener.in politeness). */
const REFRESH_MIN_GAP_MS = 60 * 1000;
/** Symbols fetched per refresh tick (bounded — never a 944-row burst). */
export const REFRESH_BATCH_SIZE = 12;

interface OverlayEntry {
  fund: FullFundamentals;
  fetchedAt: number;
}

/**
 * P1-1 (pages-bundle overlay pre-warm): the overlay state lives on
 * globalThis, NOT at module scope. Next.js instantiates a server module
 * once PER BUNDLE — the ingest route handler and the page SSR bundles do
 * not share module instances — so a module-level Map gave every bundle its
 * OWN overlay: a pre-warm written through the ingest route's bundle never
 * reached the pages, and the initial SSR render popped from seed to live
 * values once the page bundle's private Map filled itself. The repo's
 * established pattern for cross-bundle server state (lib/health/probe.ts,
 * lib/registry/providerHealth.ts): one globalThis-held store.
 */
interface OverlayState {
  overlay: Map<string, OverlayEntry>;
  refreshInFlight: Promise<number> | null;
  lastRefreshAt: number;
  cursor: number;
  /** The refresh clock is running in this process. Held HERE, with the rest
   *  of the state, for the same reason: a module-level flag is one per
   *  bundle, so every bundle's first page render started its own timer. */
  timerStarted: boolean;
}

const g = globalThis as unknown as { __rishiFundamentalsOverlay?: OverlayState };

function state(): OverlayState {
  if (!g.__rishiFundamentalsOverlay) {
    g.__rishiFundamentalsOverlay = {
      overlay: new Map<string, OverlayEntry>(),
      refreshInFlight: null,
      lastRefreshAt: 0,
      cursor: 0,
      timerStarted: false,
    };
  }
  return g.__rishiFundamentalsOverlay;
}

/** Universe order: founder-curated large caps first, then the registry. */
function universe(): string[] {
  const ordered: string[] = [];
  const seen = new Set<string>();
  for (const sym of MASTER_STOCK_LIST) {
    const up = sym.toUpperCase();
    if (STOCKS[up] && !seen.has(up)) { seen.add(up); ordered.push(up); }
  }
  for (const sym of Object.keys(STOCKS)) {
    if (!seen.has(sym)) { seen.add(sym); ordered.push(sym); }
  }
  return ordered;
}

async function refreshBatch(): Promise<number> {
  const syms = universe();
  const now = Date.now();
  // Pick the next batch: expired entries first, then never-fetched.
  const expired = syms.filter((s) => {
    const e = state().overlay.get(s);
    return !e || now - e.fetchedAt > OVERLAY_TTL_MS;
  });
  if (expired.length === 0) return 0;
  const batch: string[] = [];
  for (let i = 0; i < syms.length && batch.length < REFRESH_BATCH_SIZE; i++) {
    const sym = syms[(state().cursor + i) % syms.length];
    if (expired.includes(sym) && !batch.includes(sym)) batch.push(sym);
  }
  state().cursor = (state().cursor + batch.length) % Math.max(syms.length, 1);
  let ok = 0;
  for (const sym of batch) {
    try {
      const fund = await fetchFullFundamentals(sym);
      if (fund && fund.source !== 'static') {
        state().overlay.set(sym, { fund, fetchedAt: Date.now() });
        ok += 1;
      }
    } catch {
      // A failed scrape is a miss, not a seed downgrade — leave as-is.
    }
  }
  state().lastRefreshAt = Date.now();
  return ok;
}

/**
 * Kick (and coalesce) one bounded refresh tick. Returns the in-flight
 * promise so callers that can wait for it may; the page path races it
 * against a short window instead of blocking the render.
 */
export function refreshFundamentalsOverlay(): Promise<number> {
  const now = Date.now();
  const inflight = state().refreshInFlight;
  if (inflight) return inflight;
  if (now - state().lastRefreshAt < REFRESH_MIN_GAP_MS) {
    return Promise.resolve(0);
  }
  const p = refreshBatch().finally(() => {
    state().refreshInFlight = null;
  });
  state().refreshInFlight = p;
  return p;
}

/**
 * Refresh SPECIFIC symbols (the ingest route's explicit mode). Bounded by
 * the same politeness gap; each fetch is individual and failures are
 * misses, never seed downgrades.
 */
export async function refreshSymbols(symbols: readonly string[]): Promise<number> {
  let ok = 0;
  for (const sym of symbols) {
    try {
      const fund = await fetchFullFundamentals(sym);
      if (fund && fund.source !== 'static') {
        state().overlay.set(sym, { fund, fetchedAt: Date.now() });
        ok += 1;
      }
    } catch {
      // A failed scrape is a miss, not a seed downgrade — leave as-is.
    }
  }
  state().lastRefreshAt = Date.now();
  return ok;
}

/** Current overlay size (diagnostics + ingest status). */
export function fundamentalsOverlayStats(): { size: number; lastRefreshAt: number | null; refreshing: boolean } {
  return {
    size: state().overlay.size,
    lastRefreshAt: state().lastRefreshAt || null,
    refreshing: state().refreshInFlight !== null,
  };
}

/**
 * The overlay snapshot for list surfaces: symbol → live fundamentals.
 * A pure view — callers feed it into slimIndexWithFundamentals.
 */
export function overlaySnapshot(): Map<string, FullFundamentals> {
  const out = new Map<string, FullFundamentals>();
  for (const [sym, e] of state().overlay) out.set(sym, e.fund);
  return out;
}

/**
 * Start the overlay's clock-driven refresh: ONE timer per process, started
 * at server boot by `instrumentation.ts`.
 *
 * WHERE this is called matters (2026-12-31, token `overlaytimer`). The timer
 * used to be started from `getFundamentalsOverlay()` — from inside a page
 * render. On `/stock/[symbol]` (ISR) that render is a static-generation work
 * unit, and a timer created inside it inherits that context: every tick then
 * ran with Next.js's render-time `fetch`, which refuses `no-store` fetches
 * ("Dynamic server usage: Route … couldn't be rendered statically"), the
 * scrapers swallowed the error and returned null, and the overlay never
 * filled by itself. A timer must therefore be created in no request or
 * render context — the boot hook is the only caller that qualifies — and
 * the started flag lives on the shared state, because Next.js instantiates
 * this module once per bundle: a module-level flag let every bundle's first
 * page render start a second, render-bound timer (reproduced on a local
 * production build: a whole batch of 12 symbols failed per such tick, and
 * the cursor moved past them).
 */
export function startFundamentalsOverlayTimer(): void {
  const s = state();
  if (s.timerStarted) return;
  s.timerStarted = true;
  const t = setInterval(() => {
    void refreshFundamentalsOverlay().catch(() => {});
  }, REFRESH_MIN_GAP_MS);
  // Never hold the process open for a background refresh (tests, drains).
  if (typeof t.unref === "function") t.unref();
}

/**
 * Page-path getter: returns the current snapshot and starts NOTHING. It
 * never blocks a render on a refresh — an uncovered symbol renders its seed
 * record meanwhile and the next generation picks the data up — and it must
 * never create a timer, because a render-created timer is the defect above.
 * Explicit refreshes stay with the cron-authed ingest route.
 */
export async function getFundamentalsOverlay(): Promise<Map<string, FullFundamentals>> {
  return overlaySnapshot();
}
