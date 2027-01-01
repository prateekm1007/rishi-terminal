/**
 * test/movers.quarantine.test.ts — issue #687 (auditor P1, 2026-12-31):
 * the PATANJALI cross-transport contradiction (yahoo-bulk 228.45 / -23.081%
 * / -68.55 vs the stock-detail daily series final close 297.00 after one
 * incomplete bar was dropped) is quarantined from the movers snapshot, the
 * Stock-of-the-Day pick, and the verdict candidate/ranking surfaces until
 * the official NSE/BSE close + corporate-action check + transport
 * reconciliation clear it.
 *
 * Fail-first (C5): this file was written BEFORE lib/movers/quarantine.ts and
 * the store boundary guards existed — the first run failed on the missing
 * module (raw RED saved under docs/evidence/pat687/).
 *
 * The store boundary tests use an in-memory Supabase emulation and prove the
 * quarantine is applied BOTH before write (so new snapshots never persist the
 * symbol) and on read (so rows already in market_movers from earlier ticks
 * are filtered before any page/API consumer sees them).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  QUARANTINED_MOVER_SYMBOLS,
  detectQuoteSeriesContradiction,
  filterQuarantinedRows,
  isQuarantinedMover,
} from "../lib/movers/quarantine";
import {
  readMoversSnapshot,
  writeMoversSnapshot,
} from "../lib/movers/store";
import type { LivePick, MoversSnapshot, MoverRow } from "../lib/movers/types";
import { candidateSetFromNifty } from "../lib/verdicts/candidates";
import { rankVerdictShortRadar, rankVerdictTopBuy } from "../lib/verdicts/rank";
import { readVerdictsToday } from "../lib/verdicts/store";
import type { VerdictsTodayFace } from "../lib/verdicts/types";

// ── In-memory Supabase emulation (market_movers + market_movers_meta +
//    verdicts_produced + verdicts_meta share one generic table map). ──
const h = vi.hoisted(() => ({
  tables: {} as Record<string, Array<Record<string, unknown>>>,
}));

vi.mock("@/lib/services/supabaseAdmin", () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  type AnyRow = Record<string, any>;
  class FakeQuery {
    private table: string;
    private op: "select" | "insert" | "upsert" | "delete" = "select";
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    private payload: any = null;
    private single = false;

    constructor(table: string) {
      this.table = table;
    }
    select() {
      this.op = "select";
      return this;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    insert(rows: any) {
      this.op = "insert";
      this.payload = rows;
      return this;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    upsert(row: any) {
      this.op = "upsert";
      this.payload = row;
      return this;
    }
    delete() {
      this.op = "delete";
      return this;
    }
    eq() {
      return this;
    }
    neq() {
      return this;
    }
    order() {
      return this;
    }
    limit() {
      return this;
    }
    maybeSingle() {
      this.single = true;
      return this;
    }
    then(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      resolve?: (value: { data: unknown; error: null }) => any,
      reject?: (reason: unknown) => unknown,
    ) {
      try {
        resolve?.(this.execute());
      } catch (e) {
        if (reject) reject(e);
        else throw e;
      }
    }
    private execute(): { data: unknown; error: null } {
      if (!h.tables[this.table]) h.tables[this.table] = [];
      const table = h.tables[this.table];
      if (this.op === "delete") {
        h.tables[this.table] = [];
        return { data: null, error: null };
      }
      if (this.op === "insert") {
        const rows = (Array.isArray(this.payload) ? this.payload : [this.payload]) as AnyRow[];
        table.push(...rows);
        return { data: rows, error: null };
      }
      if (this.op === "upsert") {
        const rows = (Array.isArray(this.payload) ? this.payload : [this.payload]) as AnyRow[];
        for (const row of rows) {
          const idx = table.findIndex((x) => x.id != null && x.id === row.id);
          if (idx >= 0) table[idx] = row;
          else table.push(row);
        }
        return { data: rows, error: null };
      }
      // select
      if (this.single) return { data: table[0] ?? null, error: null };
      return { data: [...table], error: null };
    }
  }
  return {
    getAdminSupabase: () => ({
      from: (table: string) => new FakeQuery(table),
    }),
  };
});

beforeEach(() => {
  h.tables = {};
});

// ── Fixtures ──────────────────────────────────────────────────────────────

function moverRow(kind: MoverRow["kind"], symbol: string, rank: number): MoverRow {
  const quarantined = symbol === "PATANJALI";
  return {
    kind,
    rank,
    symbol,
    name: quarantined ? "Patanjali Foods" : "Reliance Industries",
    price: quarantined ? 228.45 : 1200,
    changePct: quarantined ? -23.081 : 1.23,
    changeAbs: quarantined ? -68.55 : 14.6,
    volume: 1_000_000,
    source: quarantined ? "yahoo-bulk" : "nse-movers",
    observedAt: "2026-12-30T10:10:02.000Z",
  };
}

function livePick(symbol: string): LivePick {
  const quarantined = symbol === "PATANJALI";
  return {
    symbol,
    name: quarantined ? "Patanjali Foods" : "Reliance Industries",
    price: quarantined ? 228.45 : 1200,
    changePct: quarantined ? -23.081 : 1.23,
    changeAbs: quarantined ? -68.55 : 14.6,
    volume: 1_000_000,
    turnover: quarantined ? 228_450_000 : 1_200_000_000,
    source: quarantined ? "yahoo-bulk" : "nse-movers",
    observedAt: "2026-12-30T10:10:02.000Z",
    universeObserved: 2,
  };
}

/** A raw snapshot as the warmer assembles it — PATANJALI + one normal
 *  symbol (RELIANCE) in every list. `pickSymbol` chooses the SotD. */
function rawSnapshot(pickSymbol: string | null = "PATANJALI"): MoversSnapshot {
  return {
    gainers: [moverRow("gainer", "PATANJALI", 1), moverRow("gainer", "RELIANCE", 2)],
    losers: [moverRow("loser", "PATANJALI", 1), moverRow("loser", "RELIANCE", 2)],
    movers: [moverRow("mover", "PATANJALI", 1), moverRow("mover", "RELIANCE", 2)],
    moversDerivation: "computed",
    moversUniverseObserved: 2,
    derivation: "computed",
    nseUniverse: null,
    pick: pickSymbol ? livePick(pickSymbol) : null,
    universeObserved: 2,
    writtenAt: "2026-12-30T10:15:00.000Z",
  };
}

function dbMoverRow(kind: string, rank: number, symbol: string): Record<string, unknown> {
  const r = moverRow(kind as MoverRow["kind"], symbol, rank);
  return {
    kind: r.kind,
    rank: r.rank,
    symbol: r.symbol,
    name: r.name,
    price: r.price,
    change_pct: r.changePct,
    change_abs: r.changeAbs,
    volume: r.volume,
    source: r.source,
    observed_at: r.observedAt,
  };
}

function verdictDbRow(symbol: string, consensus: number): Record<string, unknown> {
  return {
    symbol,
    ist_date: "2026-12-31",
    name: symbol === "PATANJALI" ? "Patanjali Foods" : "Reliance Industries",
    consensus,
    category: consensus >= 50 ? "Buy" : "Sell",
    data_quality: "live",
    field_sources: { pe: "21.1" },
    field_values: { pe: 21.1 },
    engine_version: "test-engine",
    fundamentals_source: "screener",
    baseline_price: 1200,
    baseline_source: "quote-cache",
    baseline_observed_at: "2026-12-31T04:00:00.000Z",
    produced_at: "2026-12-31T05:00:00.000Z",
  };
}

function verdictFace(rows: Array<{ symbol: string; consensus: number }>): VerdictsTodayFace {
  return {
    count: rows.length,
    today: rows.map((r) => ({
      symbol: r.symbol,
      name: r.symbol === "PATANJALI" ? "Patanjali Foods" : "Reliance Industries",
      consensus: r.consensus,
      category: r.consensus >= 50 ? "Buy" : "Sell",
      dataQuality: "live" as const,
      fundamentalsSource: "screener",
      producedAt: "2026-12-31T05:00:00.000Z",
      baseline: null,
    })),
    candidates: null,
    lastRunAt: null,
    lastRunSummary: null,
    candidateSource: null,
    candidateUniverseSize: null,
  };
}

// ── 1. Registry entry completeness ─────────────────────────────────────────

describe("#687 quarantine registry — PATANJALI entry completeness", () => {
  it("holds exactly one quarantined symbol with ticket, date, reason, sources and clearance", () => {
    expect(Object.keys(QUARANTINED_MOVER_SYMBOLS)).toEqual(["PATANJALI"]);
    const entry = QUARANTINED_MOVER_SYMBOLS.PATANJALI;
    expect(entry.symbol).toBe("PATANJALI");
    expect(entry.ticket).toBe("#687");
    expect(entry.addedAt).toBe("2026-12-31");
    expect(entry.reason).toEqual(expect.any(String));
    expect(entry.reason.length).toBeGreaterThan(40);
    expect(entry.clearance).toEqual(expect.any(String));
    // Clearance must name the three required gates and the reviewed-removal path.
    expect(entry.clearance).toMatch(/NSE\/BSE/);
    expect(entry.clearance).toMatch(/corporate-action/i);
    expect(entry.clearance).toMatch(/reconcil/i);
    expect(entry.clearance).toMatch(/removal PR/i);
  });

  it("records the exact auditor-confirmed source observations (2026-12-31 canonical ECS)", () => {
    const sources = QUARANTINED_MOVER_SYMBOLS.PATANJALI.sources;
    expect(sources).toMatchObject({
      pricesApi: {
        endpoint: "GET /api/prices?symbols=PATANJALI",
        source: "yahoo-bulk",
        price: 228.45,
        changePct: -23.081,
        changeAbs: -68.55,
        observedAt: "2026-12-30T10:10:02Z",
        sessionDate: "2026-12-30",
      },
      stockDetail: {
        endpoint: "GET /api/stock-detail/PATANJALI?tf=1M",
        metaRegularMarketPrice: 228.45,
        finalDailyBarClose: 297.0,
        previousDailyClose: 294.95,
        dailyBarChangePct: 0.7,
        incompleteBarsDropped: 1,
      },
      independentQuote: {
        source: "ET Markets widget",
        price: 228.45,
        changeAbs: -68.55,
        changePct: -23.08,
        asOf: "2026-12-30 16:00 IST",
      },
      corporateActions: {
        isin: "INE619A01035",
        latestAction: "Interim Dividend ₹1.25/share ex-date 2026-12-11",
        lastBonus: "2:1 ex 2025-09-11",
        splitOrBonusEx20261230: null,
      },
    });
  });
});

// ── 2. isQuarantinedMover normalization ────────────────────────────────────

describe("isQuarantinedMover — case/whitespace normalization, no fuzzy match", () => {
  it("matches PATANJALI across case and surrounding whitespace", () => {
    for (const v of ["PATANJALI", "patanjali", " Patanjali ", "\tPATANJALI\n", "pAtAnJaLi"]) {
      expect(isQuarantinedMover(v)).toBe(true);
    }
  });

  it("does not match other symbols, empty input, or prefix/suffix look-alikes", () => {
    for (const v of ["RELIANCE", "TCS", "", "   ", "PATANJALI2", "PATANJAL", "XPATANJALI", "PATANJALI-"]) {
      expect(isQuarantinedMover(v)).toBe(false);
    }
  });
});

// ── 3. filterQuarantinedRows ───────────────────────────────────────────────

describe("filterQuarantinedRows", () => {
  it("keeps every other row and removes PATANJALI (including dirty casing)", () => {
    const rows = [
      { symbol: "PATANJALI", v: 1 },
      { symbol: "RELIANCE", v: 2 },
      { symbol: " patanjali ", v: 3 },
      { symbol: "TCS", v: 4 },
    ];
    const { kept, removed } = filterQuarantinedRows(rows);
    expect(kept.map((r) => r.symbol)).toEqual(["RELIANCE", "TCS"]);
    expect(removed.map((r) => r.symbol)).toEqual(["PATANJALI", " patanjali "]);
  });

  it("returns empty removed and identical order when nothing is quarantined", () => {
    const rows = [{ symbol: "RELIANCE" }, { symbol: "TCS" }];
    const { kept, removed } = filterQuarantinedRows(rows);
    expect(kept).toEqual(rows);
    expect(removed).toEqual([]);
  });
});

// ── 4. detectQuoteSeriesContradiction ──────────────────────────────────────

describe("detectQuoteSeriesContradiction — cross-transport coherence", () => {
  it("flags the exact PATANJALI case: 228.45 meta vs 297.00 last close ≈ 23.1% gap + dropped bar", () => {
    const r = detectQuoteSeriesContradiction({
      metaRegularMarketPrice: 228.45,
      lastClose: 297.0,
      droppedBars: 1,
      metaSymbol: "PATANJALI",
      seriesSymbol: "PATANJALI",
    });
    expect(r.contradictory).toBe(true);
    expect(r.gapPct).not.toBeNull();
    // 68.55 / 297 = 0.230808… → 23.08% (the auditor's −23.081% print).
    expect(r.gapPct as number).toBeCloseTo(23.08, 2);
    const text = r.reasons.join(" ");
    expect(text).toContain("228.45");
    expect(text).toContain("297");
    // The dropped-bar context must be disclosed.
    expect(text).toMatch(/dropped|incomplete/i);
  });

  it("does NOT flag the coherent near-equal case 228.45 vs 228.5", () => {
    const r = detectQuoteSeriesContradiction({
      metaRegularMarketPrice: 228.45,
      lastClose: 228.5,
    });
    expect(r.contradictory).toBe(false);
    expect(r.gapPct as number).toBeLessThan(5);
    expect(r.reasons).toEqual([]);
  });

  it("treats null / non-finite prices as no contradiction and never throws", () => {
    expect(
      detectQuoteSeriesContradiction({ metaRegularMarketPrice: null, lastClose: 297 }).contradictory,
    ).toBe(false);
    expect(
      detectQuoteSeriesContradiction({ metaRegularMarketPrice: 228.45, lastClose: null }).contradictory,
    ).toBe(false);
    const bothNull = detectQuoteSeriesContradiction({
      metaRegularMarketPrice: null,
      lastClose: null,
    });
    expect(bothNull.contradictory).toBe(false);
    expect(bothNull.gapPct).toBeNull();
    expect(bothNull.reasons).toEqual([]);
    expect(() =>
      detectQuoteSeriesContradiction({
        metaRegularMarketPrice: Number.NaN,
        lastClose: Number.POSITIVE_INFINITY,
      }),
    ).not.toThrow();
  });

  it("flags a meta/series symbol disagreement even when prices agree", () => {
    const r = detectQuoteSeriesContradiction({
      metaRegularMarketPrice: 228.45,
      lastClose: 228.45,
      metaSymbol: "PATANJALI",
      seriesSymbol: "PATANJAL",
    });
    expect(r.contradictory).toBe(true);
    expect(r.reasons.join(" ")).toMatch(/symbol/i);
  });

  it("applies the 5% threshold inclusively (4.8% clean, exactly 5.0% contradictory)", () => {
    const clean = detectQuoteSeriesContradiction({ metaRegularMarketPrice: 95.2, lastClose: 100 });
    expect(clean.contradictory).toBe(false);
    const atThreshold = detectQuoteSeriesContradiction({ metaRegularMarketPrice: 95, lastClose: 100 });
    expect(atThreshold.contradictory).toBe(true);
    expect(atThreshold.gapPct as number).toBeCloseTo(5, 5);
  });

  it("does not add a dropped-bar reason when bars were dropped but no price gap exists", () => {
    const r = detectQuoteSeriesContradiction({
      metaRegularMarketPrice: 100,
      lastClose: 100,
      droppedBars: 2,
    });
    expect(r.contradictory).toBe(false);
    expect(r.reasons).toEqual([]);
  });
});

// ── 5. Movers snapshot boundary (store write + read) ────────────────────────

describe("#687 movers snapshot boundary — store write and read quarantine", () => {
  it("WRITE: a raw snapshot with PATANJALI + one normal symbol persists only the normal symbol in all lists and pick", async () => {
    // Pick is the NORMAL symbol here so the assertion "only the normal
    // symbol survives in all lists AND the pick" is literal.
    await writeMoversSnapshot(rawSnapshot("RELIANCE"));

    const persisted = h.tables.market_movers ?? [];
    const persistedSymbols = persisted.map((r) => r.symbol);
    expect(persistedSymbols).not.toContain("PATANJALI");
    // Three list kinds, one RELIANCE row each.
    expect(persistedSymbols.filter((s) => s === "RELIANCE")).toHaveLength(3);
    expect(persisted.map((r) => r.kind).sort()).toEqual(["gainer", "loser", "mover"]);
    // The meta pick is the normal symbol, untouched.
    const meta = (h.tables.market_movers_meta ?? [])[0] as { pick: unknown } | undefined;
    expect(meta?.pick).toMatchObject({ symbol: "RELIANCE" });
    // Nothing carrying the quarantined symbol anywhere in the write payload.
    expect(JSON.stringify(h.tables)).not.toContain("PATANJALI");
  });

  it("WRITE: a quarantined Stock-of-the-Day pick is dropped to null before persist", async () => {
    await writeMoversSnapshot(rawSnapshot("PATANJALI"));
    const meta = (h.tables.market_movers_meta ?? [])[0] as { pick: unknown } | undefined;
    expect(meta?.pick).toBeNull();
    expect((h.tables.market_movers ?? []).some((r) => r.symbol === "PATANJALI")).toBe(false);
  });

  it("READ: legacy persisted rows containing PATANJALI are filtered from every list and the pick", async () => {
    // Simulate rows written by a pre-quarantine warmer tick.
    h.tables.market_movers = [
      dbMoverRow("gainer", 1, "PATANJALI"),
      dbMoverRow("gainer", 2, "RELIANCE"),
      dbMoverRow("loser", 1, "PATANJALI"),
      dbMoverRow("loser", 2, "RELIANCE"),
      dbMoverRow("mover", 1, "PATANJALI"),
      dbMoverRow("mover", 2, "RELIANCE"),
    ];
    h.tables.market_movers_meta = [
      {
        id: 1,
        derivation: "computed",
        universe_observed: 2,
        movers_derivation: "computed",
        movers_universe_observed: 2,
        nse_universe: null,
        pick: livePick("PATANJALI"),
        written_at: "2026-12-30T10:15:00.000Z",
      },
    ];

    const snap = await readMoversSnapshot();
    expect(snap).not.toBeNull();
    expect(snap?.gainers.map((r) => r.symbol)).toEqual(["RELIANCE"]);
    expect(snap?.losers.map((r) => r.symbol)).toEqual(["RELIANCE"]);
    expect(snap?.movers.map((r) => r.symbol)).toEqual(["RELIANCE"]);
    expect(snap?.pick).toBeNull();
    // The served snapshot contains no trace of the quarantined symbol.
    expect(JSON.stringify(snap)).not.toContain("PATANJALI");
  });

  it("READ: a non-quarantined pick survives the read filter", async () => {
    h.tables.market_movers = [dbMoverRow("gainer", 1, "RELIANCE")];
    h.tables.market_movers_meta = [
      {
        id: 1,
        derivation: "computed",
        universe_observed: 1,
        movers_derivation: "computed",
        movers_universe_observed: 1,
        nse_universe: null,
        pick: livePick("RELIANCE"),
        written_at: "2026-12-30T10:15:00.000Z",
      },
    ];
    const snap = await readMoversSnapshot();
    expect(snap?.gainers.map((r) => r.symbol)).toEqual(["RELIANCE"]);
    expect(snap?.pick?.symbol).toBe("RELIANCE");
  });

  it("ROUND-TRIP: raw snapshot (PATANJALI + RELIANCE, PATANJALI pick) → write → read serves only RELIANCE with no pick", async () => {
    await writeMoversSnapshot(rawSnapshot("PATANJALI"));
    const snap = await readMoversSnapshot();
    const allSymbols = [
      ...(snap?.gainers ?? []),
      ...(snap?.losers ?? []),
      ...(snap?.movers ?? []),
    ].map((r) => r.symbol);
    expect(allSymbols).toEqual(["RELIANCE", "RELIANCE", "RELIANCE"]);
    expect(new Set(allSymbols)).toEqual(new Set(["RELIANCE"]));
    expect(snap?.pick).toBeNull();
  });
});

// ── 6. Verdict surfaces (independent NSE read + ledger rankings/read) ──────

describe("#687 verdict surfaces — the same guard on the independent NSE path and ledger", () => {
  it("candidateSetFromNifty drops a quarantined constituent from the verdict candidate set", () => {
    // The same 32-symbol all-tracked Nifty-shaped payload pinned in
    // verdicts.nifty.test.ts, plus PATANJALI (registry-tracked, quarantined).
    const niftySymbols = [
      "RELIANCE", "TCS", "INFY", "ITC", "HDFCBANK", "SBIN", "ICICIBANK", "KOTAKBANK",
      "AXISBANK", "LT", "BHARTIARTL", "HINDUNILVR", "MARUTI", "SUNPHARMA", "TATAMOTORS",
      "TATASTEEL", "WIPRO", "TECHM", "HCLTECH", "NTPC", "POWERGRID", "ONGC", "COALINDIA",
      "NESTLEIND", "BRITANNIA", "CIPLA", "DRREDDY", "DIVISLAB", "APOLLOHOSP", "EICHERMOT",
      "HEROMOTOCO", "BAJAJ-AUTO", "PATANJALI",
    ];
    const set = candidateSetFromNifty({ symbols: niftySymbols, observedAt: "2026-12-31T03:30:00.000Z" });
    expect(set.source).toBe("nifty50-nse");
    expect(set.universeSize).toBe(33); // NSE's own pre-filter count is disclosed unchanged
    expect(set.symbols).not.toContain("PATANJALI");
    expect(set.symbols).toContain("RELIANCE");
    expect(set.symbols).toContain("BAJAJAUTO");
    // 32 mapped registry keys (BAJAJ-AUTO → BAJAJAUTO); PATANJALI removed.
    expect(set.symbols).toHaveLength(32);
  });

  it("verdict rankings exclude a quarantined ledger row from Top Buy and Short Radar", () => {
    // PATANJALI has the highest consensus (would lead Top Buy) and is also
    // present in the pool — the guard must remove it before ranking.
    const face = verdictFace([
      { symbol: "PATANJALI", consensus: 95 },
      { symbol: "RELIANCE", consensus: 72 },
      { symbol: "TCS", consensus: 68 },
      { symbol: "INFY", consensus: 60 },
      { symbol: "ITC", consensus: 55 },
      { symbol: "HDFCBANK", consensus: 40 },
    ]);
    const buy = rankVerdictTopBuy(face, 6);
    expect(buy.rows.map((r) => r.symbol)).not.toContain("PATANJALI");
    expect(buy.rows[0]?.symbol).toBe("RELIANCE");
    const shorts = rankVerdictShortRadar(face, 3);
    expect(shorts.rows.map((r) => r.symbol)).not.toContain("PATANJALI");
    // Coverage is the served (filtered) pool, so the gate cannot be met by a
    // quarantined row.
    expect(buy.coverage).toBe(5);
  });

  it("readVerdictsToday filters a quarantined produced row and keeps count consistent", async () => {
    h.tables.verdicts_produced = [verdictDbRow("PATANJALI", 95), verdictDbRow("RELIANCE", 72)];
    h.tables.verdicts_meta = [{ id: 1 }];
    const face = await readVerdictsToday(Date.parse("2026-12-31T06:00:00.000Z"));
    expect(face).not.toBeNull();
    expect(face?.today.map((v) => v.symbol)).toEqual(["RELIANCE"]);
    expect(face?.count).toBe(1);
    expect(JSON.stringify(face)).not.toContain("PATANJALI");
  });
});
