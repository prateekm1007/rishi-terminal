/**
 * Commit O / U2 (founder round 6): the shared quote cache.
 *
 * The founder's acceptance, tested here against an in-memory Postgres
 * emulation of the migration-016 semantics (atomic refresh claim + row):
 *
 *   "50 concurrent requests cause at most one upstream fetch per TTL"
 *
 * plus the market-hours behavior (closed market → the last close is served,
 * no refresh) and honest states (upstream down → stale-served / miss, never
 * a fabricated number).
 */
import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";

// ── in-memory emulation of quote_cache + try_quote_cache_refresh ──
interface Row {
  symbol: string; price: number; change: number | null; currency: string;
  source: string; observed_at: string | null; refreshed_at: string; ttl_seconds: number;
  refresh_claim: string | null;
}
let table: Record<string, Row> = {};
let upstreamCalls = 0;
let nowMs = Date.UTC(2026, 9, 9, 4, 30); // 10:00 IST Friday (2026-10-09, not a sourced NSE holiday — round-55 re-pin; 2026-10-02 Gandhi Jayanti is in the adopted calendar) — market open

vi.mock("@/lib/services/supabaseAdmin", () => ({
  getAdminSupabase: () => ({
    from: (name: string) => {
      if (name !== "quote_cache") throw new Error(`unexpected table ${name}`);
      return {
        select: () => ({
          eq: (_c: string, v: string) => ({
            maybeSingle: async () => ({ data: table[v] ?? null, error: null }),
          }),
        }),
        upsert: async (rowOrRows: Row | Row[]) => {
          // LP2: the batch write passes an ARRAY (one upsert for all claimed
          // winners); real Postgres accepts both shapes — emulate that.
          for (const row of Array.isArray(rowOrRows) ? rowOrRows : [rowOrRows]) {
            table[row.symbol] = { ...row };
          }
          return { error: null };
        },
      };
    },
    rpc: async (fn: string, params: Record<string, unknown>) => {
      if (fn !== "try_quote_cache_refresh") throw new Error(`unexpected rpc ${fn}`);
      const sym = String(params.p_symbol);
      const claimSecs = Number(params.p_claim_seconds ?? 30);
      const row = table[sym];
      const claimable =
        !row || row.refresh_claim == null ||
        nowMs - Date.parse(row.refresh_claim) > claimSecs * 1000;
      if (claimable) {
        // Atomic: set the claim on the SAME read-modify cycle (single-threaded
        // emulation; Postgres does it with one UPDATE — same guarantee).
        if (!row) {
          table[sym] = {
            symbol: sym, price: 0, change: null, currency: "INR", source: "claim",
            observed_at: null, refreshed_at: new Date(nowMs).toISOString(),
            ttl_seconds: 60, refresh_claim: new Date(nowMs).toISOString(),
          };
        } else {
          row.refresh_claim = new Date(nowMs).toISOString();
        }
        return { data: true, error: null };
      }
      return { data: false, error: null };
    },
  }),
}));

import { cachedQuote, type QuoteCacheDeps } from "@/lib/quoteCache";

function makeDeps(): QuoteCacheDeps {
  return {
    fetchUpstream: async () => {
      upstreamCalls += 1;
      return {
        symbol: "RELIANCE", price: 1167.7, change: 0.42, currency: "INR",
        source: "test-vendor", observedAt: "2026-10-01T09:45:00.000Z",
        refreshedAt: new Date(nowMs).toISOString(),
        volume24h: null,
      };
    },
    nowMs: () => nowMs,
  };
}

beforeEach(() => {
  table = {};
  upstreamCalls = 0;
  nowMs = Date.UTC(2026, 9, 9, 4, 30); // 10:00 IST Friday (2026-10-09 re-pin, see above) — open
});
afterEach(() => vi.restoreAllMocks());

describe("MUST FAIL PRE-U2: the shared cache bounds upstream calls", () => {
  it("50 concurrent requests → exactly ONE upstream fetch per TTL", async () => {
    const deps = makeDeps();
    const results = await Promise.all(Array.from({ length: 50 }, () => cachedQuote("RELIANCE", deps)));
    expect(upstreamCalls).toBe(1);
    const served = results.filter((r) => r.quote !== null);
    expect(served).toHaveLength(50); // nobody gets nothing while a refresh runs
    // The claim winner revalidated; the other 49 were served the row (SWR).
    const states = new Set(results.map((r) => r.state));
    expect(states.has("stale-revalidated")).toBe(true);
    expect(results.every((r) => r.market.open)).toBe(true);
  });

  it("a fresh row is served without any upstream call", async () => {
    const deps = makeDeps();
    await cachedQuote("RELIANCE", deps); // seeds
    const before = upstreamCalls;
    const r = await cachedQuote("RELIANCE", deps);
    expect(upstreamCalls).toBe(before);
    expect(r.state).toBe("fresh");
    expect(r.quote?.price).toBe(1167.7);
  });

  it("closed market: a row from this session never goes stale — zero refreshes", async () => {
    nowMs = Date.UTC(2026, 9, 9, 11, 0); // 16:30 IST Friday (2026-10-09 re-pin, see above) — closed
    const deps = makeDeps();
    await cachedQuote("RELIANCE", deps); // seeds (first read refreshes)
    const before = upstreamCalls;
    const r = await cachedQuote("RELIANCE", deps);
    expect(upstreamCalls).toBe(before); // closed market: no re-fetch
    expect(r.state).toBe("fresh");
    expect(r.market.freshness).toBe("close");
  });

  it("upstream down with a stale row → stale-served with its ORIGINAL observation, never fabricated", async () => {
    const deps = makeDeps();
    await cachedQuote("RELIANCE", deps); // seed
    nowMs += 10 * 60_000; // 10 minutes later — stale while open
    const failing: QuoteCacheDeps = { ...deps, fetchUpstream: async () => null };
    const r = await cachedQuote("RELIANCE", failing);
    expect(r.state).toBe("stale-served");
    expect(r.quote?.observedAt).toBe("2026-10-01T09:45:00.000Z"); // original, not now
  });

  it("upstream down with NO row → honest miss (null), no fabricated quote", async () => {
    const failing: QuoteCacheDeps = { ...makeDeps(), fetchUpstream: async () => null };
    const r = await cachedQuote("TCS", failing);
    expect(r.quote).toBeNull();
    expect(r.state).toBe("miss");
  });
});

// ── P0 (live audit 2026-12-28): the closed-market freshness rule ────────────
// The old rule served ANY row without a refresh while NSE was closed — a
// 28-hour-old crypto observation rendered as the current price ("BTC
// $49,279 … Sun 27 Dec, 12:26 IST" live on Monday evening). The new rule:
// a row serves without refresh only when the upstream observed it on the
// market's own session date OR the row was (re)observed inside the 30
// minute fresh window; anything older takes exactly ONE refresh claim.
describe("P0 2026-12-28: closed-market freshness — session-match or fresh-window", () => {
  const CLOSED = Date.UTC(2026, 9, 9, 11, 0); // 16:30 IST Friday — closed

  function seedRow(overrides: Partial<Row>): void {
    table["RELIANCE"] = {
      symbol: "RELIANCE", price: 1167.7, change: 0.42, currency: "INR",
      source: "test-vendor", observed_at: null, refreshed_at: new Date(CLOSED).toISOString(),
      ttl_seconds: 60, refresh_claim: null,
      ...overrides,
    };
  }

  it("a PREVIOUS-session row takes exactly ONE refresh, then serves the re-observation", async () => {
    nowMs = CLOSED;
    // A 24/7 asset's row: observed Thursday (previous session), last
    // refreshed six hours ago — neither clause of the old rule ever
    // refreshed this, and the reader saw Thursday's price as "current".
    seedRow({
      observed_at: "2026-10-08T09:45:00.000Z", // Thursday — NOT the session date
      refreshed_at: new Date(CLOSED - 6 * 60 * 60 * 1000).toISOString(),
    });
    const deps = makeDeps();
    const r1 = await cachedQuote("RELIANCE", deps);
    expect(r1.state).toBe("stale-revalidated"); // ONE upstream re-observation
    expect(upstreamCalls).toBe(1);
    // The written row now carries the fresh window: the next read is a
    // zero-upstream serve (no per-read refetch loop for 24/7 assets).
    const r2 = await cachedQuote("RELIANCE", deps);
    expect(upstreamCalls).toBe(1);
    expect(r2.state).toBe("fresh");
    expect(r2.quote?.observedAt).toBe("2026-10-01T09:45:00.000Z"); // upstream's own stamp
  });

  it("a same-session row still serves with ZERO refreshes (the honest close)", async () => {
    nowMs = CLOSED;
    seedRow({ observed_at: "2026-10-09T04:29:00.000Z" }); // Fri 09:59 IST — this session
    const deps = makeDeps();
    const r = await cachedQuote("RELIANCE", deps);
    expect(upstreamCalls).toBe(0);
    expect(r.state).toBe("fresh");
    expect(r.market.freshness).toBe("close");
  });

  it("a re-observed row inside the fresh window serves without another claim (24/7 asset budget bound)", async () => {
    nowMs = CLOSED;
    // Observed yesterday (never session-matching), refreshed 5 minutes ago
    // by a previous visitor's refresh claim — the window keeps it serveable.
    seedRow({
      observed_at: "2026-10-08T18:00:00.000Z",
      refreshed_at: new Date(CLOSED - 5 * 60 * 1000).toISOString(),
    });
    const deps = makeDeps();
    const r = await cachedQuote("RELIANCE", deps);
    expect(upstreamCalls).toBe(0);
    expect(r.state).toBe("fresh");
  });
});
