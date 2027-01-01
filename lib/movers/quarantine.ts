// lib/movers/quarantine.ts — issue #687 (auditor P1, 2026-12-31):
// the PATANJALI cross-transport contradiction.
//
// Why this module exists (C34/C36/C37):
// The yahoo-bulk quote snapshot prints PATANJALI at ₹228.45 / −23.081% /
// −₹68.55 (observed 2026-12-30T10:10:02Z, the 15:40 IST close) while the
// stock-detail chart transport's final daily OHLC bar closes at ₹297.00
// (prev ₹294.95, +0.70%) after dropping the 30-Dec bar as incomplete; the
// chart's own provider_meta.regular_market_price nevertheless carries the
// real ₹228.45 print. An independent ET Markets quote matches the bulk
// print exactly, and the NSE corporate-action record shows no split/bonus
// that explains the gap (only a ₹1.25 dividend ex-11-Dec-2026). Official
// NSE/BSE close clearance is NOT yet established (one-off ECS NSE egress
// times out — documented OA-9).
//
// Until the source snapshot and the chart transport reconcile AND the
// exchange close + corporate actions are independently cleared, PATANJALI
// must not be served as an ordinary verified mover, Stock-of-the-Day pick,
// or verdict candidate/ranking. This module is the ONE pure, I/O-free
// definition of that quarantine: the registry, the symbol predicate, the
// list filter and the quote-vs-series coherence detector. Persistence
// boundaries (lib/movers/store.ts, lib/verdicts/*) call these helpers; they
// never re-decide membership.
//
// No price is clamped, substituted or "corrected" here — the contradictory
// observations are recorded verbatim in the entry's `sources` for the
// repair evidence and the eventual reviewed removal PR.

/** One quarantined symbol's record: why it is held, what was observed, and
 *  exactly what must be true before it is removed. */
export interface QuarantineEntry {
  /** Uppercase NSE/registry symbol the quarantine applies to. */
  symbol: string;
  /** Human-readable reason (the contradiction class + ticket). */
  reason: string;
  /** Issue/PR ticket this quarantine belongs to, e.g. "#687". */
  ticket: string;
  /** Date the quarantine was added (YYYY-MM-DD, IST calendar). */
  addedAt: string;
  /**
   * Exact source observations that motivated the quarantine, keyed by
   * transport/surface. Numbers are recorded AS OBSERVED — never adjusted.
   */
  sources: Record<string, unknown>;
  /** The clearance checklist that must be satisfied before removal. */
  clearance: string;
}

/**
 * The active mover/verdict quarantine registry. Keyed by uppercase symbol.
 *
 * POPULATION (issue #687 repair evidence, docs/evidence/pat687/):
 * the movers snapshot carries at most MOVERS_LIMIT (5) rows per list —
 * gainers + losers + movers = 15 ranked rows — plus one Stock-of-the-Day
 * pick per snapshot. Exactly ONE symbol is quarantined here: PATANJALI.
 */
export const QUARANTINED_MOVER_SYMBOLS: Record<string, QuarantineEntry> = {
  PATANJALI: {
    symbol: "PATANJALI",
    ticket: "#687",
    addedAt: "2026-12-31",
    reason:
      "Cross-transport price contradiction (#687 P1, C34/C36/C37): the yahoo-bulk quote snapshot prints " +
      "PATANJALI at ₹228.45, −23.081%, −₹68.55 (observed 2026-12-30T10:10:02Z = 15:40 IST close, " +
      "sessionDate 2026-12-30) while the stock-detail daily series ends at ₹297.00 (previous close " +
      "₹294.95, +0.70%) after dropping the 30-Dec bar as incomplete; the chart provider_meta still " +
      "carries regular_market_price ₹228.45. An independent ET Markets quote matches the bulk print " +
      "and no NSE split/bonus explains the gap. Quarantined from movers/rankings/verdicts until the " +
      "exchange close, corporate actions and transport reconciliation clear it.",
    sources: {
      canonicalEcsProbeDate: "2026-12-31",
      pricesApi: {
        endpoint: "GET /api/prices?symbols=PATANJALI",
        source: "yahoo-bulk",
        price: 228.45,
        changePct: -23.081,
        changeAbs: -68.55,
        observedAt: "2026-12-30T10:10:02Z",
        observedAtIst: "2026-12-30 15:40 IST (close)",
        sessionDate: "2026-12-30",
        cacheStatus: "CACHED",
      },
      stockDetail: {
        endpoint: "GET /api/stock-detail/PATANJALI?tf=1M",
        chartTransport: "yahoo chart",
        metaRegularMarketPrice: 228.45,
        finalDailyBarClose: 297.0,
        previousDailyClose: 294.95,
        dailyBarChangePct: 0.7,
        incompleteBarsDropped: 1,
        lastCompleteBarSession: "2026-12-29",
        note:
          "The 30-Dec daily bar was dropped as incomplete (missing/non-finite/non-positive OHLCV), so " +
          "the final chart close is the 29-Dec bar (297.00 vs 294.95, +0.70%) while " +
          "price_series.provider_meta.regular_market_price carries the real 30-Dec print 228.45.",
      },
      independentQuote: {
        source: "ET Markets widget",
        price: 228.45,
        changeAbs: -68.55,
        changePct: -23.08,
        asOf: "2026-12-30 16:00 IST",
        note: "Identical print to the canonical ECS /api/prices observation — the bulk number is not unique to our cache.",
      },
      corporateActions: {
        source: "NSE corporate-action history",
        company: "Patanjali Foods Ltd",
        isin: "INE619A01035",
        latestAction: "Interim Dividend ₹1.25/share ex-date 2026-12-11",
        priorDividend: "₹0.80 ex-date 2026-08-21",
        lastBonus: "2:1 ex 2025-09-11",
        splitOrBonusEx20261230: null,
        note:
          "No split/bonus with ex-date 30-Dec-2026. A ₹1.25 dividend cannot explain −23%. The arithmetic " +
          "coincidence 297 × 10/13 ≈ 228.46 is NOT evidence of a 3:10 adjustment — no such corporate action exists.",
      },
      exchangeClearance: {
        officialNseBseCloseEstablished: false,
        blocker: "One-off ECS task NSE egress times out (documented OA-9); NSE close must come from the long-running service task or an approved exchange source.",
      },
    },
    clearance:
      "Remove PATANJALI from this registry only after ALL of: (1) the official NSE/BSE close AND previous " +
      "close for the 2026-12-30 session are obtained from the long-running service task or an approved " +
      "exchange source (OA-9 blocks one-off egress); (2) an independent NSE corporate-action check " +
      "confirms no unaccounted split/bonus/adjustment; and (3) the yahoo-bulk quote snapshot and the " +
      "stock-detail chart transport reconcile — provider regularMarketPrice vs the final daily close " +
      "within the documented tolerance and the dropped latest bar resolved (the chart/quote coherence " +
      "fix is the follow-up blocked on the #684 identity/provider lane merging and NSE clearance). " +
      "Removal ships as a reviewed removal PR that links #687 and records the exchange evidence; never a silent edit.",
  },
};

/** Normalize a symbol for quarantine lookup: trim + uppercase. Pure/total. */
export function normalizeQuarantineSymbol(symbol: unknown): string {
  return typeof symbol === "string" ? symbol.trim().toUpperCase() : "";
}

/**
 * True when `symbol` is held by the mover/verdict quarantine. Matching is
 * case- and surrounding-whitespace-insensitive but exact after normalization
 * — no substring or prefix matching (PATANJALI2 / XPATANJALI do not match).
 */
export function isQuarantinedMover(symbol: string): boolean {
  const key = normalizeQuarantineSymbol(symbol);
  if (!key) return false;
  return Object.prototype.hasOwnProperty.call(QUARANTINED_MOVER_SYMBOLS, key);
}

/**
 * Split a list of symbol-bearing rows into the rows that may be served
 * (`kept`) and the quarantined rows (`removed`), preserving input order and
 * object identity. Generic so the same guard serves mover rows, picks and
 * verdict candidate/ledger rows.
 */
export function filterQuarantinedRows<T extends { symbol: string }>(
  rows: T[],
): { kept: T[]; removed: T[] } {
  const kept: T[] = [];
  const removed: T[] = [];
  for (const row of rows) {
    if (row && isQuarantinedMover(row.symbol)) removed.push(row);
    else kept.push(row);
  }
  return { kept, removed };
}

/** Inputs for the quote-snapshot vs daily-series coherence check. */
export interface QuoteSeriesContradictionInput {
  /** The quote transport's current regular-market price (e.g. provider_meta). */
  metaRegularMarketPrice: number | null;
  /** The chart/daily series' final bar close. */
  lastClose: number | null;
  /** How many bars the series dropped as incomplete (disclosure only). */
  droppedBars?: number;
  /** Symbol reported by the quote/meta transport, when disclosed. */
  metaSymbol?: string | null;
  /** Symbol reported by the price series transport, when disclosed. */
  seriesSymbol?: string | null;
}

export interface QuoteSeriesContradiction {
  /** True when the transports disagree beyond tolerance or name different instruments. */
  contradictory: boolean;
  /** Absolute meta-vs-close gap as a PERCENT (e.g. 23.08), or null when either price is not finite. */
  gapPct: number | null;
  /** Human-readable, ordered reasons (empty when not contradictory). */
  reasons: string[];
}

/**
 * The coherence tolerance: a relative gap of 5% between the quote's
 * regularMarketPrice and the series' last close is the contradiction line.
 * The PATANJALI gap is 68.55 / 297 ≈ 23.08% — far beyond it; a normal
 * 228.45 vs 228.5 rounding gap (~0.02%) is not.
 */
export const QUOTE_SERIES_GAP_THRESHOLD = 0.05;

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/**
 * PURE cross-transport contradiction detector (issue #687 requirement 1).
 *
 * Contradictory when BOTH prices are finite and
 *   |meta - last| / max(|last|, 1e-9) >= 0.05
 * OR the two transports name different symbols. A dropped-bar count only
 * adds an explanatory reason when a price gap already exists (a dropped bar
 * with coherent prices is not itself a contradiction). Null / NaN / Infinity
 * inputs yield `contradictory: false` and never throw — missing data is not
 * an accusation, and the caller's existing honesty gates handle absence.
 */
export function detectQuoteSeriesContradiction(
  input: QuoteSeriesContradictionInput,
): QuoteSeriesContradiction {
  const reasons: string[] = [];
  const meta = input.metaRegularMarketPrice;
  const last = input.lastClose;

  let gapPct: number | null = null;
  let gapContradiction = false;

  if (isFiniteNumber(meta) && isFiniteNumber(last)) {
    const denominator = Math.max(Math.abs(last), 1e-9);
    const fraction = Math.abs(meta - last) / denominator;
    gapPct = fraction * 100;
    if (fraction >= QUOTE_SERIES_GAP_THRESHOLD) {
      gapContradiction = true;
      reasons.push(
        `cross-transport price gap: quote regularMarketPrice ${meta} vs final daily-bar close ${last} ` +
          `differ by ${gapPct.toFixed(2)}% (coherence threshold ${(QUOTE_SERIES_GAP_THRESHOLD * 100).toFixed(0)}%) ` +
          `— the two transports do not describe one reconciled session`,
      );
      const dropped =
        typeof input.droppedBars === "number" && Number.isFinite(input.droppedBars)
          ? Math.max(0, Math.trunc(input.droppedBars))
          : 0;
      if (dropped > 0) {
        reasons.push(
          `the series reported ${dropped} incomplete bar(s) dropped: the latest session's daily bar may be ` +
            `missing, so the final close can be the prior session while provider_meta still carries the current ` +
            `print (the #687 PATANJALI shape: 30-Dec bar dropped, last bar 29-Dec)`,
        );
      }
    }
  }

  const metaSymbol = normalizeQuarantineSymbol(input.metaSymbol);
  const seriesSymbol = normalizeQuarantineSymbol(input.seriesSymbol);
  let symbolMismatch = false;
  if (metaSymbol && seriesSymbol && metaSymbol !== seriesSymbol) {
    symbolMismatch = true;
    reasons.push(
      `symbol mismatch between quote meta (${metaSymbol}) and price series (${seriesSymbol}) — refusing to reconcile two instruments`,
    );
  }

  return { contradictory: gapContradiction || symbolMismatch, gapPct, reasons };
}
