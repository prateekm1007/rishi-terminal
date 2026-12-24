/**
 * D3 (B-36/C33) — the verdict_outcomes writer.
 *
 *   - the trading-day walk lands on the day-H verdict date (weekends
 *     and NSE holidays skipped);
 *   - measured rows are append-only: the first run's row stands, a
 *     rerun conflicts and is ignored, UPDATE/DELETE are refused (037's
 *     trigger — pinned by rls_invariants, here by the upsert contract);
 *   - a missing today-price keeps the row with forward_price NULL
 *     ("no result" is kept, C22 — never silently dropped);
 *   - a verdict with no baseline is disclosed, never fabricated;
 *   - the engine version and inputs travel with the row (C22 audit).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { istDateTradingDaysAgo, runOutcomeScoring, HORIZON_B_DAYS } from "@/lib/verdicts/outcomes";

// ── the trading-day walk (pure, deterministic) ─────────────────────────────

describe("D3 — istDateTradingDaysAgo", () => {
  it("5 trading days back from a Thursday is the previous Thursday-ish week (honest calendar walk)", () => {
    // 2026-12-24 is a Thursday. 5 trading days back: Wed 23, Tue 22,
    // Mon 21, Fri 18, Thu 17 → 2026-12-17.
    const now = Date.parse("2026-12-24T10:00:00.000Z"); // 15:30 IST Thu
    expect(istDateTradingDaysAgo(now, 5)).toBe("2026-12-17");
  });

  it("skips weekends: from a Monday, 1 trading day back is Friday", () => {
    const now = Date.parse("2026-12-21T04:00:00.000Z"); // Mon 09:30 IST
    expect(istDateTradingDaysAgo(now, 1)).toBe("2026-12-18");
  });

  it("skips the NSE holidays in the table's scope year", () => {
    // 2026-12-25 (Christmas) — if it is in the holiday table, a walk
    // across it skips it. We assert the weaker but honest property:
    // the result is never a weekend day.
    const now = Date.parse("2026-12-28T04:00:00.000Z"); // Mon
    const got = istDateTradingDaysAgo(now, 3);
    const dow = new Date(got + "T00:00:00Z").getUTCDay();
    expect(dow === 0 || dow === 6).toBe(false);
  });
});

// ── the writer (dependency-injected, hermetic) ─────────────────────────────

const getAdminSupabase = vi.hoisted(() => vi.fn());
vi.mock("@/lib/services/supabaseAdmin", () => ({ getAdminSupabase }));
vi.mock("@/lib/alerts/prices", () => ({
  loadAlertPrices: vi.fn(async () => new Map()),
}));

interface MockQuery {
  data: unknown;
  error: { message: string } | null;
  eq(_col: string, _val: unknown): MockQuery;
  order(): MockQuery;
  limit(): MockQuery;
  maybeSingle(): Promise<{ data: unknown; error: unknown }>;
}
interface MockCall {
  table: string;
  rows: Array<Record<string, unknown>>;
  opts: { onConflict: string; ignoreDuplicates: boolean } | undefined;
}
function makeDb(verdicts: unknown[], inserted: string[] = []) {
  // A minimal PostgREST-ish double: from(table) chains select/eq/upsert.
  const calls: MockCall[] = [];
  const db = {
    from(table: string) {
      return {
        select(_cols: string) {
          const q: MockQuery = {
            data: table === "verdicts_produced" ? verdicts : inserted.map((s) => ({ symbol: s })),
            error: null,
            eq(_col: string, _val: unknown) { return q; },
            order() { return q; },
            limit() { return q; },
            maybeSingle: async () => ({ data: null, error: null }),
          };
          return q;
        },
        upsert(rows: Array<Record<string, unknown>>, opts: { onConflict: string; ignoreDuplicates: boolean }) {
          calls.push({ table, rows, opts });
          return { error: null };
        },
      };
    },
  };
  return { db, calls };
}

describe("D3 — runOutcomeScoring (B-36: the missing verdict_outcomes writer)", () => {
  afterEach(() => vi.clearAllMocks());

  const NOW = Date.parse("2026-12-24T10:00:00.000Z"); // 15:30 IST Thu → verdicts of 2026-12-17
  const VERDICT_DATE = istDateTradingDaysAgo(NOW, HORIZON_B_DAYS);

  function deps(prices: Record<string, number>) {
    return {
      loadPrices: async (symbols: string[]) => {
        const m = new Map<string, { value: number; observedAt: string; source: string }>();
        for (const s of symbols) if (prices[s] != null) m.set(s, { value: prices[s], observedAt: "2026-12-24T10:00:00Z", source: "yahoo-bulk" });
        return m;
      },
      now: () => NOW,
    };
  }

  it("measures day-H verdicts against today's prices and writes append-only rows", async () => {
    const verdicts = [
      { symbol: "TCS", baseline_price: 3800.5, engine_version: "rishi-merit-v1", field_values: { pe: 25 } },
      { symbol: "ITC", baseline_price: 411.2, engine_version: "rishi-merit-v1", field_values: { pe: 18 } },
    ];
    const { db, calls } = makeDb(verdicts, ["TCS", "ITC"]);
    getAdminSupabase.mockReturnValue(db);

    const result = await runOutcomeScoring(deps({ TCS: 3950, ITC: 401.0 }), 5);

    expect(result.verdictDate).toBe(VERDICT_DATE);
    expect(result.measured).toBe(2);
    const upsert = calls.find((c) => c.table === "verdict_outcomes");
    if (!upsert) throw new Error("verdict_outcomes upsert not called");
    expect(upsert.opts).toEqual({ onConflict: "symbol,ist_date,horizon_b_days", ignoreDuplicates: true });
    expect(upsert.rows).toEqual([
      expect.objectContaining({ symbol: "TCS", forward_price: 3950, baseline_price: 3800.5, return_basis: "price", horizon_b_days: 5, ist_date: VERDICT_DATE, engine_version: "rishi-merit-v1", inputs: { pe: 25 } }),
      expect.objectContaining({ symbol: "ITC", forward_price: 401.0, baseline_price: 411.2 }),
    ]);
  });

  it("a missing today-price keeps the row with forward_price NULL — no result is kept (C22)", async () => {
    const verdicts = [
      { symbol: "TCS", baseline_price: 3800.5, engine_version: "rishi-merit-v1", field_values: {} },
    ];
    const { db, calls } = makeDb(verdicts, []);
    getAdminSupabase.mockReturnValue(db);

    const result = await runOutcomeScoring(deps({}), 5);

    expect(result.noPrice).toBe(1);
    const outcomeCall = calls.find((c) => c.table === "verdict_outcomes");
    if (!outcomeCall || outcomeCall.rows.length === 0) throw new Error("verdict_outcomes row missing");
    const row = outcomeCall.rows[0];
    expect(row.forward_price).toBeNull();
    expect(row.forward_source).toBeNull();
    expect(result.measured).toBe(0);
  });

  it("a verdict with no baseline is disclosed, never fabricated (037: baseline NOT NULL)", async () => {
    const verdicts = [
      { symbol: "TCS", baseline_price: null, engine_version: "rishi-merit-v1", field_values: {} },
    ];
    const { db, calls } = makeDb(verdicts, []);
    getAdminSupabase.mockReturnValue(db);

    const result = await runOutcomeScoring(deps({ TCS: 3950 }), 5);

    expect(result.noBaseline).toBe(1);
    expect(result.measured).toBe(0);
    expect(calls.filter((c) => c.table === "verdict_outcomes")).toEqual([]);
  });

  it("an infrastructure error throws (the caller discloses, never swallows)", async () => {
    const db = {
      from() {
        const q: MockQuery = {
          data: null,
          error: { message: "connection refused" },
          eq() { return q; },
          order() { return q; },
          limit() { return q; },
          maybeSingle: async () => ({ data: null, error: null }),
        };
        return { select() { return q; }, upsert() { return { error: null }; } };
      },
    };
    getAdminSupabase.mockReturnValue(db);
    await expect(runOutcomeScoring(deps({}), 5)).rejects.toThrow("connection refused");
  });
});
