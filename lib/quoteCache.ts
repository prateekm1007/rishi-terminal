// lib/quoteCache.ts — U2 (founder round 6): the SHARED quote cache.
//
// One Postgres table (quote_cache, migration 016) serves every instance, so
// upstream calls become O(1) per TTL instead of O(users × instances):
//
//   read(symbol)  → a fresh-enough row is served directly.
//                   A stale/absent row triggers ONE refresher: an atomic
//                   time-expiring refresh CLAIM (try_quote_cache_refresh).
//                   The claim winner re-fetches upstream and writes
//                   through; every loser serves the STALE row immediately
//                   (stale-while-revalidate) — no thundering herd, no
//                   double fetch, no leaked session locks under Supabase's
//                   transaction-mode pooler (see the migration for why the
//                   founder's pg_try_advisory_lock was adapted).
//
//   market hours (lib/marketHours): 60 s TTL while NSE is open; when the
//   market is closed the last close IS the observation — a row whose
//   sessionDate matches the market's session is served WITHOUT any refresh.
//
// R12 note: this is a read-through cache, not a spend path — no auth of its
// own; writes use the service role and RLS on quote_cache denies everyone
// else (migration 016).
//
// The advisory lock is taken on a fixed shard key derived from the symbol so
// concurrent DIFFERENT symbols never contend: pg_try_advisory_lock(hash).

import { getAdminSupabase } from "@/lib/services/supabaseAdmin";
import {
  istParts,
  isPostCloseCaptureWindow,
  marketState,
  NSE_CLOSE_MIN,
  type MarketState,
} from "@/lib/marketHours";
import {
  appendStateTransitions,
  buildQuoteTransitions,
} from "@/lib/intelligence/stateLog";

export interface CachedQuote {
  symbol: string;
  price: number;
  /** Percent change when the source disclosed it; null is NOT 0 (Rule 16). */
  change: number | null;
  /** Native absolute move when the source disclosed one (migration 043). */
  changeAbs?: number | null;
  currency: string;
  source: string;
  /** The upstream's own observation time (ISO), or null when the source
   *  disclosed none — never the fetch time. */
  observedAt: string | null;
  refreshedAt: string;
  /** 24h trading volume when the upstream disclosed one, else null —
   *  null is NOT 0 (Rule 16; migration 017). */
  volume24h: number | null;
}

export interface QuoteCacheDeps {
  /** The upstream fetcher (injected: the canonical live-price path in
   *  production; a stub in tests). Returns null when upstreams are
   *  unavailable — the honest state, never a fabricated number. */
  fetchUpstream: (symbol: string) => Promise<CachedQuote | null>;
  nowMs?: () => number;
}

export interface QuoteCacheResult {
  quote: CachedQuote | null;
  /** "fresh" — served within TTL; "stale-revalidated" — a refresher updated
   *  it during THIS read; "stale-served" — served stale while a refresher
   *  runs (SWR); "miss" — nothing cached and the refresher found nothing. */
  state: "fresh" | "stale-revalidated" | "stale-served" | "miss";
  market: MarketState;
}

function rowToQuote(row: Record<string, unknown>): CachedQuote {
  const vol = row.volume24h;
  return {
    symbol: String(row.symbol),
    price: Number(row.price),
    change: row.change == null ? null : Number(row.change),
    changeAbs: row.change_abs == null ? null : Number(row.change_abs),
    currency: String(row.currency ?? "INR"),
    source: String(row.source),
    observedAt: row.observed_at == null ? null : String(row.observed_at),
    refreshedAt: String(row.refreshed_at),
    volume24h: vol == null ? null : Number(vol),
  };
}

/** A row is a real observation only when its price is a positive finite
 *  number. The 017 claim INSERT leaves a price-0 placeholder row behind;
 *  a crashed refresher must leave readers seeing "no observation yet", NOT
 *  a ₹0 price (Rule 16). */
function isRealQuote(q: CachedQuote | null): q is CachedQuote & { price: number } {
  return q != null && Number.isFinite(q.price) && q.price > 0;
}

const QUOTE_COLUMNS = "symbol, price, change, change_abs, currency, source, observed_at, refreshed_at, volume24h";
const QUOTE_COLUMNS_LEGACY = "symbol, price, change, currency, source, observed_at, refreshed_at, volume24h";

function missingChangeAbsColumn(message: string | undefined): boolean {
  return typeof message === "string" && /change_abs/i.test(message);
}

async function readRow(symbol: string): Promise<CachedQuote | null> {
  const first = await getAdminSupabase()
    .from("quote_cache")
    .select(QUOTE_COLUMNS)
    .eq("symbol", symbol)
    .maybeSingle();
  const result = first.error && missingChangeAbsColumn(first.error.message)
    ? await getAdminSupabase()
        .from("quote_cache")
        .select(QUOTE_COLUMNS_LEGACY)
        .eq("symbol", symbol)
        .maybeSingle()
    : first;
  if (result.error) throw new Error(result.error.message);
  return result.data ? rowToQuote(result.data as Record<string, unknown>) : null;
}

async function readRows(symbols: string[]): Promise<Record<string, CachedQuote>> {
  if (symbols.length === 0) return {};
  const first = await getAdminSupabase()
    .from("quote_cache")
    .select(QUOTE_COLUMNS)
    .in("symbol", symbols);
  const result = first.error && missingChangeAbsColumn(first.error.message)
    ? await getAdminSupabase()
        .from("quote_cache")
        .select(QUOTE_COLUMNS_LEGACY)
        .in("symbol", symbols)
    : first;
  if (result.error) throw new Error(result.error.message);
  const out: Record<string, CachedQuote> = {};
  for (const row of result.data ?? []) {
    const q = rowToQuote(row as Record<string, unknown>);
    out[q.symbol] = q;
  }
  return out;
}

async function writeRow(symbol: string, quote: CachedQuote, ttlSeconds: number, nowIso: string): Promise<void> {
  await writeRows([{ symbol, quote }], ttlSeconds, nowIso);
}

/** Phase A item 2 (direction 12): after a quote write lands, append the
 *  value transitions to the observation-state log. BEST-EFFORT by
 *  contract: a telemetry failure is logged server-side and NEVER breaks
 *  or delays quote serving (the cache path is the latency-critical G7
 *  surface). Idempotent — a retried append of the same transition is one
 *  row (unique change_id). */
async function logTransitionsBestEffort(
  entries: Array<{ symbol: string; previous: CachedQuote | null; next: CachedQuote }>,
): Promise<void> {
  if (entries.length === 0) return;
  try {
    const transitions = entries.flatMap(({ symbol, previous, next }) =>
      buildQuoteTransitions(symbol, previous, next),
    );
    const r = await appendStateTransitions(transitions);
    if (r.error) {
      console.error("[quoteCache] state-log append failed:", r.error);
    }
  } catch (e) {
    console.error("[quoteCache] state-log append threw:", e instanceof Error ? e.message : e);
  }
}

/** LP2 (2026-10-06): the BATCH write — ONE upsert for all claimed winners.
 *  The previous cachedQuoteBatch looped `await writeRow(...)` per symbol:
 *  a fully-cold 50-symbol chunk paid ~50 SERIAL round-trips (1.5-3 s) in
 *  addition to the upstream sweep. Same contract: only claimed winners are
 *  written, refreshed_at = the batch's decision time, null volume stays
 *  null. A batch failure is logged once — unwritten rows simply remain
 *  unwritten (the next read's refresh claim repopulates them; nothing
 *  fabricated, nothing partially stale-labelled). */
async function writeRows(
  entries: Array<{ symbol: string; quote: CachedQuote }>,
  ttlSeconds: number,
  nowIso: string,
): Promise<void> {
  if (entries.length === 0) return;
  const payload = entries.map(({ symbol, quote }) => ({
    symbol,
    price: quote.price,
    change: quote.change,
    change_abs: quote.changeAbs ?? null,
    currency: quote.currency,
    source: quote.source,
    observed_at: quote.observedAt,
    refreshed_at: nowIso,
    ttl_seconds: ttlSeconds,
    volume24h: quote.volume24h ?? null,
  }));
  const first = await getAdminSupabase().from("quote_cache").upsert(payload);
  if (first.error && missingChangeAbsColumn(first.error.message)) {
    const legacy = payload.map((row) => ({
      symbol: row.symbol,
      price: row.price,
      change: row.change,
      currency: row.currency,
      source: row.source,
      observed_at: row.observed_at,
      refreshed_at: row.refreshed_at,
      ttl_seconds: row.ttl_seconds,
      volume24h: row.volume24h,
    }));
    const retry = await getAdminSupabase().from("quote_cache").upsert(legacy);
    if (retry.error) throw new Error(retry.error.message);
    return;
  }
  if (first.error) throw new Error(first.error.message);
}

/**
 * FOUNDER ORDER 2026-12-29 (data-wiring audit): write a GENUINE observation
 * into the shared quote cache from a surface that fetched it directly.
 *
 * The /api/prices route serves non-equity classes (crypto, indices,
 * commodities) through fetchLivePrice WITHOUT the cache write that
 * serveQuote performs. The result: the SSR snapshot peeks an older cached
 * row while the client's fresh read-through (e.g. a live CoinMarketCap
 * observation) never lands in the cache — the same symbol rendered two
 * different prices on one page (live audit 2026-12-29: BTC $48,546 SSR vs
 * $48,641 client). Writing the observation here makes the fresh value the
 * ONE cached row, so the next SSR peek and the client agree.
 *
 * Rules (fail-closed, mirroring fetchLivePriceAsCached):
 *   - ONLY genuine observations are written — status LIVE or CACHED with a
 *     positive finite price. STATIC/DERIVED/UNAVAILABLE never enter the
 *     cache (they would masquerade as market observations for a full TTL
 *     window);
 *   - an entry with no disclosed observation time is never written
 *     (migration 009 observed_at NOT NULL — never manufactured);
 *   - never throws: a cache-write failure leaves the direct answer
 *     serving (the route's own response is unaffected).
 */
export async function writeObservationQuote(
  symbol: string,
  point: {
    price: number;
    change?: number | null;
    changeAbs?: number | null;
    changePercent24h?: number | null;
    source: string;
    status?: string;
    observedAt?: string | null;
    volume24h?: number | null;
  } | null,
  opts: { currency?: string; ttlSeconds?: number } = {},
): Promise<void> {
  try {
    if (!point) return;
    if (point.status !== "LIVE" && point.status !== "CACHED") return;
    if (!Number.isFinite(point.price) || point.price <= 0) return;
    if (!point.observedAt) return;
    const quote: CachedQuote = {
      symbol,
      price: point.price,
      change: point.change ?? null,
      changeAbs: point.changeAbs ?? null,
      currency: opts.currency ?? "INR",
      source: point.source,
      observedAt: point.observedAt,
      refreshedAt: new Date().toISOString(),
      volume24h: point.volume24h ?? null,
    };
    await writeRow(symbol, quote, opts.ttlSeconds ?? 0, quote.refreshedAt);
  } catch (e) {
    console.error("[quoteCache] observation write-through failed:", e instanceof Error ? e.message : e);
  }
}

/** P0 (live audit 2026-12-28): the closed-market freshness rule.
 *
 *  The old rule served ANY existing row without a refresh while the NSE
 *  session was closed — including a 28-hour-old crypto observation
 *  ("BTC $49,279 … Sun 27 Dec, 12:26 IST" rendered as the current price
 *  on Monday evening). Two honest bounds replace the free pass:
 *
 *   1. SESSION-MATCH — a row the upstream observed on the market's own
 *      session date is the honest close and serves without a refresh
 *      (the documented contract this module's header already claims).
 *   2. FRESH-WINDOW — any row younger than QUOTE_FRESH_WINDOW_S serves,
 *      which is what keeps a 24/7 asset (crypto, futures quotes observed
 *      outside the NSE calendar) from re-triggering an upstream fetch on
 *      EVERY closed-market read: one refresh claim per window, then the
 *      row's own age keeps it serveable until the next window.
 *
 *  An older row (yesterday's equity the warmer missed, or a day-old
 *  crypto tile) takes ONE refresh claim and re-observes — bounded by the
 *  claim mechanism and each transport's own TTLs, never a herd.
 */
export const CLOSED_MARKET_FRESH_MS = 30 * 60 * 1000;

/** PURE: does a cached row meet the closed-market freshness rule? */
export function closedMarketRowFresh(
  row: { observedAt: string | null; refreshedAt: string },
  sessionDate: string,
  nowMs: number,
): boolean {
  // The observation's IST calendar date matching the market's session
  // date is the session-match clause (an NSE close observed on that date).
  if (row.observedAt) {
    const ms = Date.parse(row.observedAt);
    if (Number.isFinite(ms)) {
      const obs = istParts(ms);
      if (obs.isoDate === sessionDate) {
        // POST-CLOSE CAPTURE (issue #619 item 4 — "closing prices are not
        // captured"): while the closing snapshot is being captured
        // (15:30–16:00 IST on the session day), a same-session observation
        // taken BEFORE the close is not the close — the row must be
        // re-observed once. Outside the window the session-match clause is
        // unchanged (the close serves all evening). An observation at or
        // after the close IS the close.
        if (isPostCloseCaptureWindow(nowMs) && obs.minutesFromMidnight < NSE_CLOSE_MIN) {
          return false;
        }
        return true;
      }
    }
  }
  // The fresh-window clause anchors on refreshedAt (cache metadata): a
  // re-observed row stays serveable for the window without another
  // upstream call, whatever the asset class's trading calendar.
  const refreshed = Date.parse(row.refreshedAt);
  return Number.isFinite(refreshed) && nowMs - refreshed < CLOSED_MARKET_FRESH_MS;
}

const REFRESH_CLAIM_SECONDS = 30;

async function tryRefreshClaim(symbol: string): Promise<boolean> {
  const { data, error } = await getAdminSupabase().rpc("try_quote_cache_refresh", {
    p_symbol: symbol,
    p_claim_seconds: REFRESH_CLAIM_SECONDS,
  });
  if (error) throw new Error(error.message);
  return (data as boolean | null) === true;
}

/**
 * Read-through shared cache for one symbol. The injected deps keep this
 * testable; production wires fetchUpstream = fetchLivePrice's point shape.
 */
export async function cachedQuote(
  symbol: string,
  deps: QuoteCacheDeps,
): Promise<QuoteCacheResult> {
  const now = deps.nowMs ?? Date.now;
  const market = marketState(now());
  const ttl = market.ttlSeconds; // null when closed: no refresh warranted

  let row: CachedQuote | null = null;
  try {
    row = await readRow(symbol);
  } catch (e) {
    // Cache infrastructure failure must never fabricate or block: fall
    // through to the upstream path directly (Rule 6 is about refusing to
    // PRETEND; the upstream fetch is the honest fallback here).
    console.error("[quoteCache] read failed:", e instanceof Error ? e.message : e);
  }

  // A price-0 row is the 017 claim placeholder, not an observation.
  if (row && !isRealQuote(row)) row = null;

  // Freshness: within TTL while open; when closed, the session-match /
  // fresh-window rule above (P0 live audit 2026-12-28 — a day-old row is
  // no longer an eternally-serveable "close").
  const rowAgeMs = row ? now() - Date.parse(row.refreshedAt) : Infinity;
  const fresh =
    row != null &&
    (market.freshness === "close"
      ? closedMarketRowFresh(row, market.sessionDate, now())
      : rowAgeMs < (ttl ?? 60) * 1000);

  if (row && fresh) {
    return { quote: row, state: "fresh", market };
  }

  // Stale or missing → ONE refresher takes the atomic refresh claim.
  let gotClaim = false;
  try {
    gotClaim = await tryRefreshClaim(symbol);
  } catch (e) {
    console.error("[quoteCache] claim rpc failed:", e instanceof Error ? e.message : e);
    // Serve stale if we have it; else go upstream ourselves once.
    if (row) return { quote: row, state: "stale-served", market };
    const upstream = await deps.fetchUpstream(symbol);
    return { quote: upstream, state: upstream ? "stale-revalidated" : "miss", market };
  }

  if (gotClaim) {
    try {
      const upstream = await deps.fetchUpstream(symbol);
      if (upstream && Number.isFinite(upstream.price) && upstream.price > 0) {
        await writeRow(symbol, upstream, ttl ?? 0, new Date(now()).toISOString());
        await logTransitionsBestEffort([{ symbol, previous: row, next: upstream }]);
        return { quote: upstream, state: "stale-revalidated", market };
      }
      // Upstream unavailable: serve the stale row (still labelled with its
      // own observedAt) rather than nothing — stale-while-revalidate's whole
      // point. A null upstream with no row is an honest miss.
      if (row) return { quote: row, state: "stale-served", market };
      return { quote: null, state: "miss", market };
    } catch (e) {
      console.error("[quoteCache] refresh failed:", e instanceof Error ? e.message : e);
      if (row) return { quote: row, state: "stale-served", market };
      return { quote: null, state: "miss", market };
    }
    // No release step: the claim expires by time (pool-safe by design).
  }

  // Someone else holds the lock: serve what we have (SWR) — never wait.
  if (row) return { quote: row, state: "stale-served", market };
  // No row at all and another instance is refreshing: one short bounded
  // retry of the read (keeps first-request latency honest without a herd).
  await new Promise((r) => setTimeout(r, 400));
  try {
    row = await readRow(symbol);
  } catch { /* stay honest-miss */ }
  // The price-0 guard applies to the retried row too: a claim placeholder
  // or crashed refresher must never surface as a quote.
  if (row && isRealQuote(row)) return { quote: row, state: "stale-served", market };
  return { quote: null, state: "miss", market };
}

export interface QuoteCacheBatchDeps {
  /** The upstream refresher for the batch surface (injected: production
   *  wires the Yahoo-bulk transport — one upstream pass for exactly the
   *  claimed symbols; tests inject stubs). Returns null per symbol when the
   *  upstream had nothing — the honest state. */
  fetchUpstreamBatch: (symbols: string[]) => Promise<Record<string, CachedQuote | null>>;
  nowMs?: () => number;
}

/**
 * X3 (Round 11): PEEK — a pure cache read for SSR first-byte rendering.
 * It never claims a refresh, never fetches upstream, never writes: a miss
 * is an honest null and the client hook fills the symbol on mount. This is
 * the "cheap read" the dynamic homepage/stock pages render from, so the
 * first byte can never block on a vendor roundtrip (and a cold or
 * infrastructure-failing cache renders "price unavailable", never a
 * fabricated number — Rules 1/16).
 */
export interface PeekQuoteResult {
  quote: CachedQuote;
  market: MarketState;
}

export async function peekCachedQuote(symbol: string): Promise<PeekQuoteResult | null> {
  try {
    const row = await readRow(symbol);
    if (!isRealQuote(row)) return null;
    return { quote: row, market: marketState(Date.now()) };
  } catch (e) {
    console.error("[quoteCache] peek failed:", e instanceof Error ? e.message : e);
    return null; // honest miss — never fabricate, never block SSR
  }
}

/** Batch peek (X3): ONE read for the whole SSR symbol list. Same contract
 *  as peekCachedQuote per symbol; a symbol with no usable row is simply
 *  absent from the record. */
/** Z3 (Round 13): the first-byte peek serves the last cached observation
 *  up to 7 DAYS old (founder contract — a closed-market page must show the
 *  last close, not "unavailable"), and drops anything older: a two-month-
 *  old price in a live table is a provenance hazard even when the label
 *  names its date. The age anchors ONLY on observed_at (the UPSTREAM's own
 *  time): a row the upstream never stamped cannot back the honest
 *  observation line the UI renders (Y3), so it is not served (Rules
 *  3/16 — fail closed). */
const MAX_PEEK_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function withinPeekWindow(quote: CachedQuote, nowMs: number): boolean {
  const anchorIso = quote.observedAt;
  if (!anchorIso) return false;
  const anchor = Date.parse(anchorIso);
  if (!Number.isFinite(anchor)) return false;
  return nowMs - anchor >= 0 && nowMs - anchor <= MAX_PEEK_AGE_MS;
}

export async function peekCachedQuotes(
  symbols: string[],
  nowMs: () => number = Date.now,
): Promise<Record<string, PeekQuoteResult>> {
  const out: Record<string, PeekQuoteResult> = {};
  if (symbols.length === 0) return out;
  const now = nowMs();
  const market = marketState(now);
  try {
    const rows = await readRows(symbols);
    for (const [symbol, quote] of Object.entries(rows)) {
      if (isRealQuote(quote) && withinPeekWindow(quote, now)) {
        out[symbol] = { quote, market };
      }
    }
  } catch (e) {
    console.error("[quoteCache] batch peek failed:", e instanceof Error ? e.message : e);
    // honest total miss — an infrastructure failure must never block or
    // fabricate the first byte
  }
  return out;
}

export interface QuoteCacheBatchResult {
  /** Per-symbol result for EVERY requested symbol (never silently absent). */
  quotes: Record<string, QuoteCacheResult>;
  market: MarketState;
}

/**
 * Batch surface of the shared quote cache (U2 round 7). Same contract as
 * cachedQuote, per symbol, with ONE upstream pass for exactly the symbols
 * THIS caller claimed — the batch transport (Yahoo bulk) refreshes all of
 * them in a single sweep instead of N per-symbol refresh chains.
 *
 * Founder acceptance, batch form: concurrent batch requests cause at most
 * ONE upstream refresh per TTL (tested with 50 concurrent requests).
 */
export async function cachedQuoteBatch(
  symbols: string[],
  deps: QuoteCacheBatchDeps,
): Promise<QuoteCacheBatchResult> {
  const now = deps.nowMs ?? Date.now;
  const market = marketState(now());
  const ttl = market.ttlSeconds;

  const quotes: Record<string, QuoteCacheResult> = {};
  if (symbols.length === 0) return { quotes, market };

  const result = (symbol: string, quote: CachedQuote | null, state: QuoteCacheResult["state"]): void => {
    quotes[symbol] = { quote: isRealQuote(quote) ? quote : null, state, market };
  };

  let rows: Record<string, CachedQuote> = {};
  let readFailed = false;
  try {
    rows = await readRows(symbols);
  } catch (e) {
    // Same Rule-6 stance as the single surface: infrastructure failure
    // falls through to ONE upstream pass — never fabrication, never a
    // 500 from the cache layer.
    readFailed = true;
    console.error("[quoteCache] batch read failed:", e instanceof Error ? e.message : e);
  }

  // Classify: fresh vs needs-refresh. Closed market: the SAME
  // session-match / fresh-window rule as the single surface (P0 live
  // audit 2026-12-28) — a same-session row is the honest close; anything
  // older than both the session and the fresh window takes one refresh
  // claim. Missing rows still try to populate (fetching the last close
  // is correct on a cold cache).
  const needRefresh: string[] = [];
  for (const symbol of symbols) {
    const row = readFailed ? null : (rows[symbol] ?? null);
    const real = isRealQuote(row) ? row : null;
    if (real) {
      const ageMs = now() - Date.parse(real.refreshedAt);
      const fresh =
        market.freshness === "close"
          ? closedMarketRowFresh(real, market.sessionDate, now())
          : ageMs < (ttl ?? 60) * 1000;
      if (fresh) {
        result(symbol, real, "fresh");
        continue;
      }
    }
    needRefresh.push(symbol);
  }

  // Atomic refresh claims for exactly the stale/missing symbols.
  const claimed: string[] = [];
  let claimErrored = false;
  if (!readFailed && needRefresh.length > 0) {
    const claims = await Promise.allSettled(
      needRefresh.map(async (s) => [s, await tryRefreshClaim(s)] as const),
    );
    for (const c of claims) {
      if (c.status === "fulfilled" && c.value[1]) claimed.push(c.value[0]);
      else if (c.status === "rejected") claimErrored = true;
    }
  }

  // Claim winners refresh via ONE upstream batch pass; losers serve stale.
  if (claimed.length > 0 || ((readFailed || claimErrored) && needRefresh.length > 0)) {
    const upstreamSymbols = claimed.length > 0 && !readFailed && !claimErrored
      ? claimed
      : needRefresh; // cache/claim infrastructure failed: one honest pass for all
    let upstream: Record<string, CachedQuote | null> = {};
    try {
      upstream = await deps.fetchUpstreamBatch(upstreamSymbols);
    } catch (e) {
      console.error("[quoteCache] batch refresh failed:", e instanceof Error ? e.message : e);
      upstream = {};
    }
    const nowIso = new Date(now()).toISOString();
    const winners: Array<{ symbol: string; quote: CachedQuote }> = [];
    for (const symbol of upstreamSymbols) {
      const u = upstream[symbol] ?? null;
      if (isRealQuote(u)) {
        if (claimed.includes(symbol)) winners.push({ symbol, quote: u });
        result(symbol, u, "stale-revalidated");
      } else {
        const stale = isRealQuote(rows[symbol]) ? rows[symbol] : null;
        if (stale) result(symbol, stale, "stale-served");
        else result(symbol, null, "miss");
      }
    }
    if (winners.length > 0) {
      try {
        await writeRows(winners, ttl ?? 0, nowIso);
        // Phase A item 2: the SAME old-state rows read before the claims
        // (the claim window serializes writers) feed the state log.
        await logTransitionsBestEffort(
          winners.map(({ symbol, quote }) => ({
            symbol,
            previous: isRealQuote(rows[symbol]) ? rows[symbol] : null,
            next: quote,
          })),
        );
      } catch (e) {
        console.error("[quoteCache] batch write failed:", e instanceof Error ? e.message : e);
      }
    }
  }

  // Claim losers with no row at all: one short bounded retry read (same
  // first-request contract as the single surface), then honest miss.
  const pending = symbols.filter(
    (s) => quotes[s] === undefined && !claimed.includes(s),
  );
  if (pending.length > 0) {
    await new Promise((r) => setTimeout(r, 400));
    let retried: Record<string, CachedQuote> = {};
    try {
      retried = await readRows(pending);
    } catch { /* stay honest-miss */ }
    for (const symbol of pending) {
      const row = isRealQuote(retried[symbol]) ? retried[symbol] : null;
      if (row) result(symbol, row, "stale-served");
      else result(symbol, null, "miss");
    }
  }

  return { quotes, market };
}
