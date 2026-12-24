// test/verdicts.outcomes.test.ts — the forward-return track's measurer
// (B-36/C33). The verdict ledger merged (migrations 036/037) with NO
// code writing verdict_outcomes; this suite pins the writer that
// closes that gap.
//
// Pins (C32 — every gate attacked before trusted):
//   A. horizonCloseIstDate — the 5-BUSINESS-day window: weekends and
//      NSE holidays extend it, never skip it; a window never completes
//      in the future.
//   B. dueOutcomeRows — the due filter: no baseline → not due; an
//      existing outcome row → NEVER re-measured (first measurement
//      stands, C22); an incomplete window → NO row (honest).
//   C. recordDueOutcomes — end to end against the switchable supabase
//      emulation (the house pattern): rows inserted append-only, a
//      missing cache observation inserts forward_price NULL (never
//      skipped, never guessed), a duplicate run inserts nothing, a
//      store failure returns { error } and never throws into the warm
//      step.
//   D. the insert shape matches migration 037's table exactly —
//      return_basis 'price' like-for-like, engine_version, inputs.

import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  OUTCOME_HORIZON_B_DAYS,
  dueOutcomeRows,
  horizonCloseIstDate,
  recordDueOutcomes,
} from "@/lib/verdicts/outcomes";
import type { CachedQuote } from "@/lib/quoteCache";

// ---------------------------------------------------------------------
// The switchable supabase emulation — ONE top-level vi.mock (the house
// pattern from test/verdicts.today.test.ts). The client is rebuilt per
// CALL from the mutable state, so per-test setup sticks.
// ---------------------------------------------------------------------

type Row = Record<string, unknown>;
interface AdminState {
  tables: Record<string, Row[]>;
  upsertError: string | null;
  selectError: string | null;
}

const adminState: AdminState = {
  tables: { verdicts_produced: [], verdict_outcomes: [] },
  upsertError: null,
  selectError: null,
};

function project(row: Row, cols: string): Row {
  const names = cols.split(",").map((c) => c.trim());
  const picked: Row = {};
  for (const n of names) picked[n] = row[n];
  return picked;
}

vi.mock("@/lib/services/supabaseAdmin", () => ({
  getAdminSupabase: () => ({
    from: (name: string) => {
      const rows = adminState.tables[name];
      if (!rows) throw new Error(`unexpected table ${name}`);
      return {
        upsert: async (rowOrRows: Row | Row[], opts?: { onConflict?: string; ignoreDuplicates?: boolean }) => {
          if (adminState.upsertError) return { error: { message: adminState.upsertError } };
          const incoming = Array.isArray(rowOrRows) ? rowOrRows : [rowOrRows];
          for (const row of incoming) {
            // C22 (037): ignoreDuplicates = INSERT .. ON CONFLICT DO
            // NOTHING — an existing row is LEFT AS WRITTEN (the first
            // measurement is the permanent one).
            const key = `${row.symbol}|${row.ist_date}|${row.horizon_b_days}`;
            const idx = rows.findIndex((r) => `${r.symbol}|${r.ist_date}|${r.horizon_b_days}` === key);
            if (idx >= 0 && opts?.ignoreDuplicates) continue;
            if (idx >= 0) rows[idx] = { ...rows[idx], ...row };
            else rows.push({ ...row });
          }
          return { error: null };
        },
        // supabase-js builders are THENABLE — a bare `await select(...)`
        // (the outcomes read) and the chained .not().order().limit()
        // (the verdicts read) both resolve to { data, error }.
        select: (cols: string) => {
          const state = {
            data: rows.map((r) => project(r, cols)),
            error: adminState.selectError ? { message: adminState.selectError } : null,
          };
          const builder = {
            then: (resolve: (v: typeof state) => unknown) => Promise.resolve(state).then(resolve),
            order: async () => state,
            not: () => ({
              order: () => ({
                limit: async () => ({
                  data: rows.filter((r) => r.baseline_price != null).map((r) => project(r, cols)),
                  error: state.error,
                }),
              }),
            }),
          };
          return builder;
        },
      };
    },
  }),
}));

beforeEach(() => {
  adminState.tables = { verdicts_produced: [], verdict_outcomes: [] };
  adminState.upsertError = null;
  adminState.selectError = null;
});

// ---------------------------------------------------------------------
// Fixtures: 2026-12-21 is a Monday; 2026-12-25 is an NSE holiday.
// ---------------------------------------------------------------------

const PRODUCED = [
  { symbol: "RELIANCE", ist_date: "2026-12-21", baseline_price: 1234.5, field_values: { pe: 12 }, engine_version: "vTest", produced_at: "2026-12-21T10:00:00.000Z" },
  { symbol: "TCS", ist_date: "2026-12-21", baseline_price: null, field_values: null, engine_version: "vTest", produced_at: "2026-12-21T10:00:00.000Z" },
  { symbol: "ITC", ist_date: "2026-12-23", baseline_price: 400.25, field_values: { roe: 30 }, engine_version: "vTest", produced_at: "2026-12-23T10:00:00.000Z" },
];

// ── A. the business-day window ────────────────────────────────────────────

describe("A. horizonCloseIstDate — 5 NSE business days, extended not skipped", () => {
  it("a Monday verdict closes after 5 business days — the Christmas holiday extends it", () => {
    // 2026-12-21 Mon + 5 bd: 22(1) 23(2) 24(3) [25 holiday, 26-27 weekend]
    // 28(4) 29(5) → 2026-12-29. The calendar's truth, not the weekday math.
    const close = horizonCloseIstDate("2026-12-21", 5, Date.parse("2026-12-31T00:00:00Z"));
    expect(close).toBe("2026-12-29");
  });

  it("a FRIDAY verdict spans the weekend AND the Christmas holiday — extended, never skipped", () => {
    // 2026-12-18 Fri: 21(1) 22(2) 23(3) 24(4) [25 holiday] 28(5).
    const close = horizonCloseIstDate("2026-12-18", 5, Date.parse("2026-12-31T00:00:00Z"));
    expect(close).not.toBe("2026-12-25");
    expect(close).toBe("2026-12-28");
  });

  it("an incomplete window returns NULL — never a future close", () => {
    const close = horizonCloseIstDate("2026-12-21", 5, Date.parse("2026-12-22T00:00:00Z"));
    expect(close).toBeNull();
  });

  it("a window completes exactly on its close day", () => {
    // 21 Dec + 5 bd = 29 Dec; "now" ON 29 Dec completes it.
    const close = horizonCloseIstDate("2026-12-21", 5, Date.parse("2026-12-29T05:00:00Z"));
    expect(close).toBe("2026-12-29");
  });

  it("a malformed ist_date returns NULL, never a guess", () => {
    expect(horizonCloseIstDate("not-a-date", 5, Date.now())).toBeNull();
  });
});

// ── B. the due filter ─────────────────────────────────────────────────────

describe("B. dueOutcomeRows — first measurement stands, honest windows", () => {
  it("only matured, baseline-carrying verdicts are due", () => {
    const now = Date.parse("2026-12-29T10:00:00Z");
    const due = dueOutcomeRows(PRODUCED as never, new Set(), now);
    // RELIANCE matured (window closed 29 Dec); TCS has no baseline;
    // ITC's window is still open (23 Dec + 5 bd lands in Jan 2027).
    expect(due.map((d) => d.symbol)).toEqual(["RELIANCE"]);
  });

  it("an existing outcome row is NEVER re-measured (C22)", () => {
    const now = Date.parse("2026-12-29T10:00:00Z");
    const due = dueOutcomeRows(PRODUCED as never, new Set(["RELIANCE|2026-12-21|5"]), now);
    expect(due).toEqual([]);
  });

  it("a null-baseline verdict never becomes due (no day-0 mark, no return)", () => {
    const now = Date.parse("2027-01-05T10:00:00Z");
    const due = dueOutcomeRows(PRODUCED as never, new Set(["RELIANCE|2026-12-21|5"]), now);
    expect(due.map((d) => d.symbol)).toEqual(["ITC"]); // TCS still excluded
  });
});

// ── C. end to end against the switchable emulation ────────────────────────

function quoteOf(price: number): { quote: CachedQuote } {
  return {
    quote: {
      symbol: "RELIANCE", price, change: null, currency: "inr",
      source: "test-cache", observedAt: "2026-12-29T10:15:00.000Z",
      refreshedAt: "2026-12-29T10:15:00.000Z", volume: null, volume24h: null, dayHigh: null, dayLow: null,
    } as CachedQuote,
  };
}

describe("C. recordDueOutcomes — append-only, honest NULL, fail-closed", () => {
  it("inserts a measured row with the exact migration-037 shape", async () => {
    adminState.tables.verdicts_produced = [PRODUCED[0] as Row];
    const result = await recordDueOutcomes({
      nowMs: Date.parse("2026-12-29T10:00:00Z"),
      deps: { peek: async (symbols) => {
        expect(symbols).toEqual(["RELIANCE"]);
        return { RELIANCE: quoteOf(1300.75) } as never;
      } },
    });
    expect(result.error).toBeNull();
    expect(result.considered).toBe(1);
    expect(result.due).toBe(1);
    expect(result.inserted).toBe(1);
    expect(result.nullForward).toBe(0);
    expect(adminState.tables.verdict_outcomes).toHaveLength(1);
    expect(adminState.tables.verdict_outcomes[0]).toMatchObject({
      symbol: "RELIANCE",
      ist_date: "2026-12-21",
      horizon_b_days: OUTCOME_HORIZON_B_DAYS,
      forward_price: 1300.75,
      forward_source: "test-cache",
      return_basis: "price",
      baseline_price: 1234.5,
      engine_version: "vTest",
      inputs: { pe: 12 },
    });
  });

  it("a missing cache observation inserts forward_price NULL — never skipped, never guessed", async () => {
    adminState.tables.verdicts_produced = [PRODUCED[0] as Row];
    const result = await recordDueOutcomes({
      nowMs: Date.parse("2026-12-29T10:00:00Z"),
      deps: { peek: async () => ({}) as never }, // no cache row
    });
    expect(result.error).toBeNull();
    expect(result.due).toBe(1);
    expect(result.inserted).toBe(0);
    expect(result.nullForward).toBe(1);
    expect(adminState.tables.verdict_outcomes).toHaveLength(1);
    expect(adminState.tables.verdict_outcomes[0].forward_price).toBeNull();
  });

  it("a duplicate run inserts NOTHING (first measurement stands)", async () => {
    adminState.tables.verdicts_produced = [PRODUCED[0] as Row];
    adminState.tables.verdict_outcomes = [
      { symbol: "RELIANCE", ist_date: "2026-12-21", horizon_b_days: 5, forward_price: 999 },
    ];
    const result = await recordDueOutcomes({
      nowMs: Date.parse("2026-12-29T10:00:00Z"),
      deps: { peek: async () => ({ RELIANCE: quoteOf(1300) } as never) },
    });
    expect(result.due).toBe(0);
    expect(result.inserted).toBe(0);
    // the FIRST measurement is untouched
    expect(adminState.tables.verdict_outcomes[0].forward_price).toBe(999);
  });

  it("a store failure returns { error } and never throws into the warm step", async () => {
    adminState.tables.verdicts_produced = [PRODUCED[0] as Row];
    adminState.selectError = "verdicts read failed";
    const result = await recordDueOutcomes({
      nowMs: Date.parse("2026-12-29T10:00:00Z"),
      deps: { peek: async () => ({}) as never },
    });
    expect(result.error).toBe("verdicts read failed");
    expect(result.inserted).toBe(0);
  });

  it("an insert failure returns { error } — the ledger keeps what it holds", async () => {
    adminState.tables.verdicts_produced = [PRODUCED[0] as Row];
    adminState.upsertError = "rls denied";
    const result = await recordDueOutcomes({
      nowMs: Date.parse("2026-12-29T10:00:00Z"),
      deps: { peek: async () => ({ RELIANCE: quoteOf(1300) } as never) },
    });
    expect(result.error).toBe("rls denied");
  });
});
