// test/verdicts.today.test.ts — TODAY-VERDICTS (founder order,
// 2026-10-14): "make sure the full today panel is populated on
// dashboard."
//
// The two remaining honest-empty Today rows (verdicts produced today;
// forward-return tracking) go LIVE on the verdicts LEDGER. This suite
// pins the pipeline through the REAL code paths:
//
//   A. THE PRODUCER GATE — produceVerdictFor drives the SAME pipeline
//      a stock page runs (fetchFullFundamentals → resolveStockMetrics →
//      getStockScore, the P0-1 gate biting upstream). The decisive pin:
//      a Screener-shaped record MISSING the derived D/E (the pre-fix
//      transport state) goes seed-mixed and REFUSES — the D/E derivation
//      is load-bearing for every verdict this feature produces.
//   B. THE WARM STEP — the same-day gate, the force override, the
//      time-budget disclosure, the write-failure disclosure.
//   C. THE STORE — the ledger round-trip (upsert + today's slice +
//      tracking state) against an in-memory supabase emulation.
//   D. THE TRACKING LINE — the not-started literal vs the started
//      state (one wording source: lib/demoState).
//   E. THE PANEL ROW — the populated verdicts row renders the count +
//      the provenance sentence; the empty ledger keeps the P0-1 honesty.

import { beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  produceVerdictFor,
  produceVerdicts,
  VERDICT_CANDIDATES,
  type VerdictProducerDeps,
} from "@/lib/verdicts/produce";
import { refreshVerdicts } from "@/lib/verdicts/warm";
import { writeVerdictsRun, readVerdictsToday, readTrackingState } from "@/lib/verdicts/store";
import { trackingLineFor, trackingFactsFor, trackingStatusFor, trackingLine, TRACKING_STATUS } from "@/lib/demoState";
import { gateSnapshotToSession } from "../lib/movers/sessionGate";
import { TodayPanel } from "../components/dashboard/TodayPanel";
import type { FullFundamentals } from "@/lib/liveFundamentals";
import type { MoversSnapshot } from "@/lib/movers/types";

// ---------------------------------------------------------------------
// The switchable supabase emulation — ONE top-level vi.mock whose
// behavior each test configures through `adminState` (the mock factory
// runs once, hoisted; the client is rebuilt per CALL from the mutable
// state, so per-test setup sticks).
// ---------------------------------------------------------------------

type Row = Record<string, unknown>;
interface AdminState {
  tables: Record<string, Row[]>;
  /** Non-null → every upsert fails with this message (the outage leg). */
  upsertError: string | null;
}

const adminState: AdminState = {
  tables: { verdicts_produced: [], verdicts_meta: [], verdicts_refused: [] },
  upsertError: null,
};

function project(row: Row, cols: string): Row {
  const picked: Row = {};
  for (const c of cols.split(",").map((s) => s.trim())) picked[c] = row[c];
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
            const key = `${row.symbol}|${row.ist_date ?? row.id}`;
            const idx = rows.findIndex((r) => `${r.symbol}|${r.ist_date ?? r.id}` === key);
            // C22 (037): ignoreDuplicates = INSERT .. ON CONFLICT DO
            // NOTHING — an existing row is LEFT AS WRITTEN (the first
            // verdict of the day is the permanent one).
            if (idx >= 0 && opts?.ignoreDuplicates) continue;
            if (idx >= 0) rows[idx] = { ...rows[idx], ...row };
            else rows.push({ ...row });
          }
          return { error: null };
        },
        select: (cols: string) => ({
          eq: (col: string, val: unknown) => ({
            order: async () => ({
              data: rows.filter((r) => r[col] === val).map((r) => project(r, cols)),
              error: null,
            }),
            maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
          }),
          // The tracking read chains not().order().limit() synchronously
          // to the final await — order returns the builder, limit the
          // thenable (mirrors supabase-js's synchronous chain).
          not: () => ({
            order: () => ({
              limit: async () => ({
                data: rows.filter((r) => r.baseline_price != null).map((r) => project(r, cols)),
                error: null,
              }),
            }),
          }),
        }),
      };
    },
  }),
}));

beforeEach(() => {
  adminState.tables = { verdicts_produced: [], verdicts_meta: [], verdicts_refused: [] };
  adminState.upsertError = null;
});

// ---------------------------------------------------------------------
// Fixtures — the REAL captured Screener values for RELIANCE (14 Oct
// 2026 page fetch): the derived D/E 0.4457 included. The quote is the
// cache-row shape the stock-page header renders.
// ---------------------------------------------------------------------

const RELIANCE_LIVE: FullFundamentals = {
  symbol: "RELIANCE",
  pe: 21.1,
  eps: null,
  marketCap: 1578705,
  roe: 8.91,
  roce: 10.3,
  bookValue: 668,
  dividendYield: null,
  faceValue: 10,
  debtToEquity: 0.4457,
  opm: 16,
  revCagr3y: 6,
  epsCagr: 5,
  promoterHolding: 50.5,
  fcf: null,
  roa: null,
  lastUpdated: null, // Screener discloses no observation timestamp — the delayed class
  source: "screener",
};

const RELIANCE_QUOTE = { price: 1167.0, source: "yahoo-bulk", observedAt: "2026-10-13T10:00:00.000Z" };

function depsWith(
  fundamentalsBySymbol: Record<string, FullFundamentals | null>,
  quoteBySymbol: Record<string, { price: number; source: string | null; observedAt: string | null } | null> = {},
): VerdictProducerDeps {
  return {
    fetchFundamentals: async (symbol) => fundamentalsBySymbol[symbol] ?? null,
    peekQuote: async (symbol) => quoteBySymbol[symbol] ?? null,
  };
}

// ---------------------------------------------------------------------
// A. The producer gate
// ---------------------------------------------------------------------

// v88 (Today hierarchy): the panel's headings read the `today` catalog through
// the shell's language provider; these bare-mount render pins use the same
// test double commodityDetailObservationGate.test.ts uses (keys, not copy).
vi.mock("@/lib/language", () => ({
  useLanguage: () => ({ t: (k: string) => k, locale: "en", setLocale: () => {}, isLoading: false, messages: {}, en: {} }),
}));

describe("TODAY-VERDICTS — the producer gate (the P0-1 gate upstream of every row)", () => {
  it("all-live Screener fundamentals (the derived D/E included) PRODUCE a verdict: delayed class, consensus number, baseline from the same quote cache", async () => {
    const { verdict, refusal } = await produceVerdictFor(
      "RELIANCE",
      Date.parse("2026-10-14T04:15:00.000Z"),
      depsWith({ RELIANCE: RELIANCE_LIVE }, { RELIANCE: RELIANCE_QUOTE }),
    );
    expect(refusal).toBeNull();
    expect(verdict).not.toBeNull();
    expect(verdict!.symbol).toBe("RELIANCE");
    // The P0-1 vocabulary: Screener discloses no observation timestamp —
    // undated live fields claim no freshness — the class is 'delayed'.
    expect(verdict!.dataQuality).toBe("delayed");
    expect(verdict!.consensus).toBeTypeOf("number");
    expect(Number.isFinite(verdict!.consensus)).toBe(true);
    expect(verdict!.category.length).toBeGreaterThan(0);
    // Every quality field resolved LIVE (that is what the gate demands).
    for (const f of ["pe", "roe", "roce", "opm", "de", "promo", "revcagr", "epscagr", "mktcap", "bvps"]) {
      expect(verdict!.fieldSources[f]).toBe("live");
    }
    expect(verdict!.fundamentalsSource).toBe("screener");
    // The baseline is the SAME cache observation (never a second source).
    expect(verdict!.baseline).toEqual(RELIANCE_QUOTE);
    // The IST calendar day of production (04:15Z = 09:45 IST, 14 Oct).
    expect(verdict!.istDate).toBe("2026-10-14");
  });

  it("THE GATE PIN — a Screener record MISSING the derived D/E (the pre-fix transport) goes seed-mixed and REFUSES: data-quality:seed. No verdict, ever, on a half-live record", async () => {
    const preFix = { ...RELIANCE_LIVE, debtToEquity: null };
    const { verdict, refusal } = await produceVerdictFor(
      "RELIANCE",
      Date.now(),
      depsWith({ RELIANCE: preFix }, { RELIANCE: RELIANCE_QUOTE }),
    );
    expect(verdict).toBeNull();
    expect(refusal).not.toBeNull();
    expect(refusal!.reason).toBe("data-quality:seed");
  });

  it("no transport (both upstreams missed) → no-live-fundamentals, never a seed verdict", async () => {
    const { verdict, refusal } = await produceVerdictFor("RELIANCE", Date.now(), depsWith({}));
    expect(verdict).toBeNull();
    expect(refusal!.reason).toBe("no-live-fundamentals");
  });

  it("a symbol outside the registry → not-in-registry (rule 9 — the tracked universe)", async () => {
    const { verdict, refusal } = await produceVerdictFor("NOTASTOCK", Date.now(), depsWith({ NOTASTOCK: RELIANCE_LIVE }));
    expect(verdict).toBeNull();
    expect(refusal!.reason).toBe("not-in-registry");
  });

  it("a missing cache quote produces the verdict with a NULL baseline (disclosed, never fabricated)", async () => {
    const { verdict } = await produceVerdictFor(
      "RELIANCE",
      Date.now(),
      depsWith({ RELIANCE: RELIANCE_LIVE }, { RELIANCE: null }),
    );
    expect(verdict).not.toBeNull();
    expect(verdict!.baseline).toBeNull();
  });

  it("the candidate set is the founder-confirmed five, deterministic", () => {
    expect([...VERDICT_CANDIDATES]).toEqual(["RELIANCE", "TCS", "INFY", "ITC", "HDFCBANK"]);
  });

  it("produceVerdicts returns every candidate's outcome — produced AND refused-with-reason", async () => {
    const run = await produceVerdicts(
      ["RELIANCE", "NOTASTOCK"],
      Date.now(),
      depsWith({ RELIANCE: RELIANCE_LIVE }, { RELIANCE: RELIANCE_QUOTE }),
    );
    expect(run.produced.map((v) => v.symbol)).toEqual(["RELIANCE"]);
    expect(run.refused).toEqual([{ symbol: "NOTASTOCK", reason: "not-in-registry" }]);
  });
});

// ---------------------------------------------------------------------
// B. The warm step
// ---------------------------------------------------------------------

describe("TODAY-VERDICTS — the warm step (gate, budget, disclosure)", () => {
  // TODAY-NIFTY: the warm step now resolves its candidate set FIRST
  // (the once-per-day NSE list, founder-five floor on a miss). These
  // legs exercise the FLOOR path hermetically — the NSE derivation has
  // its own suite (test/verdicts.nifty.test.ts); no test here touches
  // the network.
  const hermeticNiftyMiss = async () => null;

  it("the same-day gate skips candidates that already produced today (the (symbol, ist_date) TTL)", async () => {
    const outcome = await refreshVerdicts({
      nowMs: Date.now(),
      niftySource: hermeticNiftyMiss,
      alreadyProducedToday: async (candidates) => candidates.slice(0, 2),
      deps: depsWith({ RELIANCE: RELIANCE_LIVE }),
    });
    expect(outcome.skippedAlreadyProduced.length).toBe(2);
    expect(outcome.error).toBeNull();
    expect(outcome.candidateSource).toBe("founder-five");
  });

  it("force bypasses the same-day gate (the operator's acceptance run)", async () => {
    const outcome = await refreshVerdicts({
      nowMs: Date.now(),
      niftySource: hermeticNiftyMiss,
      force: true,
      deps: depsWith({ RELIANCE: RELIANCE_LIVE }, { RELIANCE: RELIANCE_QUOTE }),
    });
    expect(outcome.skippedAlreadyProduced).toEqual([]);
    expect(outcome.error).toBeNull();
  });

  it("a zero budget reaches no candidate — notReached discloses every one, nothing produced, no error", async () => {
    const outcome = await refreshVerdicts({
      nowMs: Date.now(),
      niftySource: hermeticNiftyMiss,
      force: true,
      budgetMs: 0,
      deps: depsWith({ RELIANCE: RELIANCE_LIVE }),
    });
    expect(outcome.notReached).toEqual([...VERDICT_CANDIDATES]);
    expect(outcome.produced).toBe(0);
    expect(outcome.error).toBeNull();
  });

  it("a store write failure is DISCLOSED, never thrown (the tick's critical path continues)", async () => {
    adminState.upsertError = "simulated ledger outage";
    const outcome = await refreshVerdicts({
      nowMs: Date.now(),
      niftySource: hermeticNiftyMiss,
      force: true,
      deps: depsWith({ RELIANCE: RELIANCE_LIVE }),
    });
    expect(outcome.error).toContain("simulated ledger outage");
    expect(outcome.produced).toBe(0);
  });
});

// ---------------------------------------------------------------------
// C. The store — the ledger round-trip against the in-memory emulation
// (the top-level vi.mock above; beforeEach resets the tables)
// ---------------------------------------------------------------------

describe("TODAY-VERDICTS — the ledger round-trip", () => {

  it("write → today's slice → tracking state: the full round-trip", async () => {
    const nowMs = Date.parse("2026-10-14T04:15:00.000Z"); // 09:45 IST
    const { verdict } = await produceVerdictFor(
      "RELIANCE",
      nowMs,
      depsWith({ RELIANCE: RELIANCE_LIVE }, { RELIANCE: RELIANCE_QUOTE }),
    );
    expect(verdict).not.toBeNull();

    await writeVerdictsRun([verdict!], [], VERDICT_CANDIDATES, new Date(nowMs).toISOString());

    const today = await readVerdictsToday(nowMs);
    expect(today).not.toBeNull();
    expect(today!.count).toBe(1);
    expect(today!.today[0].symbol).toBe("RELIANCE");
    expect(today!.today[0].consensus).toBe(verdict!.consensus);
    expect(today!.today[0].dataQuality).toBe("delayed");
    expect(today!.today[0].baseline).toEqual({ price: 1167, source: "yahoo-bulk", observedAt: "2026-10-13T10:00:00.000Z" });
    expect(today!.candidates).toEqual([...VERDICT_CANDIDATES]);
    expect(today!.lastRunAt).toBe(new Date(nowMs).toISOString());

    const tracking = await readTrackingState();
    expect(tracking).toEqual({ baselines: 1, startedOn: "2026-10-14" });
  });

  it("an empty ledger reads as the honest empty state (count 0, tracking not started)", async () => {
    const today = await readVerdictsToday(Date.now());
    expect(today!.count).toBe(0);
    expect(today!.today).toEqual([]);
    const tracking = await readTrackingState();
    expect(tracking).toEqual({ baselines: 0, startedOn: null });
  });

  it("C22: a same-day second write is IGNORED — the first verdict of the day is the permanent one", async () => {
    // RED pre-fix (B-32): the store UPSERTED, so the later run's
    // consensus rewrote the day's production record — an editable
    // track record. Post-fix (037): the write is INSERT ON CONFLICT DO
    // NOTHING, so the morning's verdict stands and the later tick is
    // a no-op.
    const morningMs = Date.parse("2026-10-14T04:15:00.000Z");
    const { verdict: morning } = await produceVerdictFor(
      "RELIANCE",
      morningMs,
      depsWith({ RELIANCE: RELIANCE_LIVE }, { RELIANCE: RELIANCE_QUOTE }),
    );
    expect(morning).not.toBeNull();
    await writeVerdictsRun([morning!], [], VERDICT_CANDIDATES, new Date(morningMs).toISOString());

    // A LATER tick the same IST day, with different data → a different
    // consensus. The old upsert would rewrite the row.
    const laterMs = Date.parse("2026-10-14T09:30:00.000Z");
    const laterLive = { ...RELIANCE_LIVE, pe: 40 } as typeof RELIANCE_LIVE;
    const { verdict: later } = await produceVerdictFor(
      "RELIANCE",
      laterMs,
      depsWith({ RELIANCE: laterLive }, { RELIANCE: RELIANCE_QUOTE }),
    );
    expect(later).not.toBeNull();
    expect(later!.consensus).not.toBe(morning!.consensus);

    await writeVerdictsRun([later!], [], VERDICT_CANDIDATES, new Date(laterMs).toISOString());

    // The morning verdict still stands (C22: writes ignore conflicts).
    const today = await readVerdictsToday(laterMs);
    expect(today!.count).toBe(1);
    expect(today!.today[0].consensus).toBe(morning!.consensus);
  });

  it("C22: every produced verdict carries the input values and the engine version", async () => {
    const nowMs = Date.parse("2026-10-14T04:15:00.000Z");
    const { verdict } = await produceVerdictFor(
      "RELIANCE",
      nowMs,
      depsWith({ RELIANCE: RELIANCE_LIVE }, { RELIANCE: RELIANCE_QUOTE }),
    );
    expect(verdict).not.toBeNull();
    // Store the input VALUES (audit trail against the exact inputs)
    // and the engine version (comparability across engine changes).
    expect(verdict!.fieldValues).toBeTruthy();
    expect(Object.keys(verdict!.fieldValues!).length).toBeGreaterThan(0);
    expect(verdict!.engineVersion).toBe("rishi-merit-v1");
    // And the row written to the ledger carries both columns.
    await writeVerdictsRun([verdict!], [], VERDICT_CANDIDATES, new Date(nowMs).toISOString());
    const row = adminState.tables.verdicts_produced.find((r) => r.symbol === "RELIANCE");
    expect(row).toBeTruthy();
    expect(row!.field_values).toEqual(verdict!.fieldValues);
    expect(row!.engine_version).toBe("rishi-merit-v1");
  });
});

// ---------------------------------------------------------------------
// D. The tracking line — one wording source (lib/demoState)
// ---------------------------------------------------------------------

describe("TODAY-VERDICTS — the tracking line flips with the ledger state", () => {
  it("null state (nothing recorded / read failed) keeps the DEMO-2 literal, fail-closed", () => {
    expect(trackingStatusFor(null)).toBe(TRACKING_STATUS);
    expect(trackingLineFor(null)).toBe(trackingLine());
    expect(trackingLineFor({ baselines: 0, startedOn: null })).toBe("tracking: not started");
  });

  it("a recorded track states the start date, the baseline count, and when forward returns become measurable", () => {
    const line = trackingLineFor({ baselines: 5, startedOn: "2026-10-14" });
    expect(trackingStatusFor({ baselines: 5, startedOn: "2026-10-14" })).toBe("started");
    expect(line).toContain("started 2026-10-14");
    expect(line).toContain("5 verdict baselines recorded");
    // P0-6 (live audit 2026-12-28): the tail is DATE-AWARE — on the
    // start day itself, measurements wait for the next close…
    expect(trackingLineFor({ baselines: 5, startedOn: "2026-10-14" }, "2026-10-14")).toContain("after the next session close");
    // …and once the start is in the past (the standing case today),
    // completed sessions exist, so the boilerplate must not claim
    // measurability still waits for a future close.
    expect(line).toContain("forward returns measurable from completed sessions since 2026-10-14");
    expect(line).not.toContain("after the next session close");
    // singular grammar
    expect(trackingLineFor({ baselines: 1, startedOn: "2026-10-14" })).toContain("1 verdict baseline recorded");
  });

  it("the facts detail never repeats the status word (P2-7)", () => {
    expect(trackingFactsFor(null)).toBe("no baselines recorded");
    expect(trackingFactsFor({ baselines: 0, startedOn: null })).toBe("no baselines recorded");
    const facts = trackingFactsFor({ baselines: 88, startedOn: "2026-10-14" }, "2026-12-28");
    expect(facts).toContain("2026-10-14");
    expect(facts).toContain("88 verdict baselines recorded");
    expect(facts).not.toContain("tracking:");
    expect(facts).not.toContain("started (");
  });
});

// ---------------------------------------------------------------------
// E. The panel row
// ---------------------------------------------------------------------

const EMPTY_MOVERS: MoversSnapshot = {
  gainers: [], losers: [], movers: [],
  moversDerivation: null, moversUniverseObserved: null,
  derivation: "computed", nseUniverse: null, pick: null,
  universeObserved: null, writtenAt: "2026-10-14T04:00:00.000Z",
};

// P0: TodayPanel takes the GATED face; wrap fixtures through the gate with
// a fixed clock so the empty-state assertions stay deterministic.
function asEmptyToday(snap: MoversSnapshot | null) {
  return gateSnapshotToSession(snap, Date.parse("2026-10-13T10:30:00.000Z"));
}

describe("TODAY-VERDICTS — the Today panel rows", () => {
  it("a POPULATED ledger renders the count, the latest verdict, the transport, the candidate set — and the started tracking row", () => {
    const html = renderToStaticMarkup(
      React.createElement(TodayPanel, {
        movers: asEmptyToday(EMPTY_MOVERS),
        verdicts: {
          count: 1,
          today: [{
            symbol: "RELIANCE",
            name: "Reliance Industries",
            consensus: 62.4,
            category: "High Conviction",
            dataQuality: "delayed",
            fundamentalsSource: "screener",
            producedAt: "2026-10-14T04:15:00.000Z",
            baseline: { price: 1167, source: "yahoo-bulk", observedAt: "2026-10-13T10:00:00.000Z" },
          }],
          candidates: [...VERDICT_CANDIDATES],
          lastRunAt: "2026-10-14T04:15:00.000Z",
          lastRunSummary: "1 produced, none refused",
          candidateSource: "founder-five",
          candidateUniverseSize: null,
        },
        tracking: { baselines: 1, startedOn: "2026-10-14" },
        indices: null,
      }),
    );
    expect(html).toContain("data-today-verdicts-row");
    expect(html).toContain("data-today-verdicts-count");
    expect(html).toContain("Verdicts produced today:");
    expect(html).toContain("RELIANCE");
    expect(html).toContain("Screener.in");
    expect(html).toContain("candidate set: RELIANCE, TCS, INFY, ITC, HDFCBANK");
    expect(html).toContain("not investment advice");
    // the tracking row: the STARTED state
    expect(html).toContain('>started</strong>');
    // P0-6/P2-7: status strong + facts detail — never "started (tracking: started …)"
    expect(html).toContain("(2026-10-14 — 1 verdict baseline recorded");
    expect(html).toContain("1 verdict baseline recorded");
    // the honest empty states are GONE
    expect(html).not.toContain("data-today-verdicts-empty");
    expect(html).not.toContain("not started");
  });

  it("an EMPTY ledger renders no verdicts box and keeps the not-started tracking footer", () => {
    const html = renderToStaticMarkup(
      React.createElement(TodayPanel, {
        movers: asEmptyToday(EMPTY_MOVERS),
        verdicts: null,
        tracking: null,
        indices: null,
      }),
    );
    expect(html).not.toContain("data-today-verdicts-empty");
    expect(html).not.toContain("illustrative seed data");
    expect(html).not.toContain("data-today-verdicts-row");
    expect(html).toContain('>not started</strong>');
  });
});
