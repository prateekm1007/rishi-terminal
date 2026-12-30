/**
 * V88 chart-first Stock Detail workspace — the PURE client modules
 * (lib/stockDetail/client/*). Fail-first (C5): written before the modules
 * existed; the RED run failed on "Cannot find module" for every import.
 *
 * What is pinned here (one describe per deliverable):
 *   (b) anchors       — legacy `?tab=` values map to workspace anchors.
 *   (c) isolation     — the keyed store never exposes symbol A's values while
 *                       symbol B (or a new timeframe) is loading.
 *   (d) unavailable   — a 503 bundle becomes an explicit state with NO numbers.
 *   (e) range gauge   — the label and the pin read ONE range_position_pct.
 *   (f) quote         — abs and pct come from the bundle as two fields.
 *   (g) evidence      — every drawer record carries all 7 dimensions.
 * plus the one-snapshot contract: HUD, rail and panes read the same series.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { StockDetailBundle, RangeBlock, QuoteBlock } from "@/lib/stockDetail/bundle";
import { buildEvidenceRecord } from "@/lib/stockDetail/evidence";
import {
  adxSeries,
  bollingerSeries,
  macdSeries,
  rsiSeries,
  smaSeries,
  TIMEFRAMES,
} from "@/lib/stockDetail/indicatorSeries";
import { clampForRender, rangePosition } from "@/lib/stockDetail/ohlcv";
import { DEFAULT_TIMEFRAME, parseStockDetailRequest } from "@/lib/stockDetail/bundle";
import { METRIC_DIMENSION_KEYS } from "@/lib/lab/metricRegistry";
import type { Sourced } from "@/lib/types/sourced";

import {
  CHART_ANCHOR_ID,
  LEGACY_TAB_TO_ANCHOR,
  WORKSPACE_ANCHORS,
  anchorElementId,
  resolveLegacyTab,
} from "@/lib/stockDetail/client/anchors";
import {
  CLIENT_TIMEFRAMES,
  DEFAULT_CLIENT_TIMEFRAME,
  SYMBOL_SYNTAX,
  keyFor,
  parseTimeframeParam,
  stockDetailApiHref,
} from "@/lib/stockDetail/client/timeframe";
import {
  currentSnapshot,
  workspaceReducer,
  type WorkspaceAction,
  type WorkspaceSnapshot,
  type WorkspaceStore,
} from "@/lib/stockDetail/client/workspaceStore";
import { quoteView, rangeGauge, clampPct } from "@/lib/stockDetail/client/quote";
import {
  ADX_STRONG,
  RSI_OVERBOUGHT,
  RSI_OVERSOLD,
  adxWording,
  bundleVwap,
  periodVwap,
  rsiWording,
} from "@/lib/stockDetail/client/technicalPulse";
import { buildChartSnapshot, averageVolume } from "@/lib/stockDetail/client/chartSnapshot";
import {
  CHART_METRICS,
  PULSE_METRICS,
  QUOTE_METRICS,
  RANGE_METRICS,
  evidenceForGroup,
  evidenceRecordsFor,
  fromStockEvidence,
  notDisclosedRecord,
  sourcedRecord,
  verdictRecords,
  vwapEvidenceRecord,
  type DrawerRecord,
} from "@/lib/stockDetail/client/evidence";
import { verdictSummary } from "@/lib/stockDetail/client/verdict";
import { canonicalScreenerHref as canonicalHrefStandalone } from "@/lib/stockDetail/client/screenerHref";
import { holdAnchor } from "@/lib/stockDetail/client/anchorHold";
import { averageScore } from "@/lib/lab/frameworkRows";
import type { SanitizedConsensus } from "@/lib/consensus/sanitize";
import {
  SCREENER_RETURN_KEY,
  canonicalScreenerHref,
  readScreenerReturn,
  rememberScreener,
  restoreScroll,
} from "@/lib/stockDetail/client/screenerReturn";

// ── fixtures ───────────────────────────────────────────────────────────────

/** Wed 30 Dec 2026 11:00 IST — an open NSE session (the bundle test's clock). */
const NOW = Date.UTC(2026, 11, 30, 5, 30);
const DAY = 86_400_000;

interface Bar { ts: number; o: number; h: number; l: number; c: number; v: number }

/** A deterministic ascending series of `n` bars ending `endMs`, 1 day apart. */
/** The bars end INSIDE the latest session (30 Dec 2026, 10:00 IST) so the
 *  registry resolves them DELAYED at NOW — an older bar would be STALE. */
function bars(n: number, endMs = Date.UTC(2026, 11, 30, 4, 30)): Bar[] {
  return Array.from({ length: n }, (_, k) => {
    const base = 100 + k * 0.5 + Math.sin(k / 3) * 4;
    return { ts: endMs - (n - 1 - k) * DAY, o: base - 0.3, h: base + 0.9, l: base - 1.1, c: base + 0.2, v: 1_000_000 + (k % 7) * 50_000 };
  });
}

function bundle(symbol: string, opts: { warmUp?: number; n?: number } = {}): StockDetailBundle {
  const n = opts.n ?? 80;
  const warmUp = opts.warmUp ?? 60;
  const b = bars(n);
  const close = b.map((x) => x.c);
  const now = NOW;
  const ev = (metric_id: string, value: number | null, unit: string | null = null, derivation: { kind: "DIRECT" | "DERIVED"; lineage: string | null } = { kind: "DIRECT", lineage: null }) =>
    buildEvidenceRecord({ symbol, metric_id, value, unit, observedAtMs: b[n - 1]!.ts, nowMs: now, derivation });
  const low = Math.min(...b.map((x) => x.l));
  const high = Math.max(...b.map((x) => x.h));
  const ltp = close[n - 1]!;
  const prev = close[n - 2]!;
  const position = rangePosition(ltp, low, high);
  const sma20 = smaSeries(close, 20);
  const boll = bollingerSeries(close, 20, 2);
  const rsi14 = rsiSeries(close, 14);
  const macd = macdSeries(close, 12, 26, 9);
  const adx = adxSeries(b.map((x) => x.h), b.map((x) => x.l), close, 14);
  const last = (s: (number | null)[]) => s[s.length - 1] ?? null;
  const lastValid = {
    sma20: last(sma20), bollinger_upper: last(boll.upper), bollinger_middle: last(boll.middle), bollinger_lower: last(boll.lower),
    rsi14: last(rsi14), macd: last(macd.macd), macd_signal: last(macd.signal), macd_histogram: last(macd.histogram),
    adx14: last(adx.adx), plus_di14: last(adx.plusDi), minus_di14: last(adx.minusDi),
  };
  const derived = (lineage: string) => ({ kind: "DERIVED" as const, lineage });
  return {
    symbol,
    instrument: { symbol, company_name: `${symbol} Ltd`, exchange: "NSE", currency: "INR", instrument_type: "EQUITY", identifiers: { symbol, yahoo_symbol: `${symbol}.NS`, yahoo_meta_symbol: `${symbol}.NS` } },
    quote: {
      symbol, status: "DELAYED", observed_at: b[n - 1]!.ts, ltp, previous_close: prev,
      absolute_change: ltp - prev, percentage_change: ((ltp - prev) / prev) * 100, limitations: [],
    },
    range: { symbol, status: "DELAYED", low_52w: low, high_52w: high, as_of: b[n - 1]!.ts, bars_used: n, adjustment_basis: "unadjusted", range_position_pct: position, limitations: [] },
    price_series: {
      symbol, provider_meta: { symbol: `${symbol}.NS`, currency: "INR", instrument_type: "EQUITY", long_name: null, regular_market_price: ltp, previous_close: prev },
      yahoo_symbol: `${symbol}.NS`, timeframe: "1Y", interval: "1d", range: "3y", cadence: "daily", adjustment_basis: "unadjusted", dividend_adjusted: false,
      adjustment_note: "Yahoo raw open/high/low/close: split-adjusted by Yahoo, NOT dividend-adjusted", adjclose_parity: { present: false, last_adjclose: null, last_close: null, identical: null },
      warm_up: warmUp, visible_bars: n - warmUp, bars_dropped: 0, observed_at: b[n - 1]!.ts, fetched_at: now, source: "yahoo", status: "DELAYED",
      timestamps: b.map((x) => x.ts), open: b.map((x) => x.o), high: b.map((x) => x.h), low: b.map((x) => x.l), close, volume: b.map((x) => x.v),
      freshness: { state: "DELAYED", expires_at: null }, limitations: [],
    },
    technicals: {
      symbol, timeframe: "1Y", status: "DELAYED", observed_at: b[n - 1]!.ts, bars: n,
      parameters: { sma20: { period: 20 }, bollinger20: { period: 20, k: 2, stddev_convention: "population" }, rsi14: { period: 14, smoothing: "wilder" }, macd: { fast: 12, slow: 26, signal: 9 }, adx14: { period: 14, smoothing: "wilder" } },
      series: { sma20, bollinger: boll, rsi14, macd, adx14: { adx: adx.adx, plus_di: adx.plusDi, minus_di: adx.minusDi } },
      last_valid_value: lastValid,
      warm_up_policy: { warm_up_bars: warmUp, minimum_bars: { sma20: 20, bollinger20: 20, rsi14: 15, macd: 35, adx14: 29 }, computable: { sma20: true, bollinger20: true, rsi14: true, macd: true, adx14: true }, note: "", limitations: [] },
    },
    evidence: [
      ev("quote.ltp", ltp, "INR"), ev("quote.previous_close", prev, "INR"),
      ev("quote.absolute_change", ltp - prev, "INR", derived("quote.ltp − quote.previous_close")),
      ev("quote.percentage_change", ((ltp - prev) / prev) * 100, "%", derived("quote.absolute_change ÷ quote.previous_close × 100")),
      ev("range.position_pct", position, "%", derived("rangePosition")),
      ev("technicals.rsi14", lastValid.rsi14, null, derived("Wilder RSI(14)")),
      ev("technicals.sma20", lastValid.sma20, "INR", derived(`SMA(20) of close, last bar`)),
      ev("technicals.adx14", lastValid.adx14, null, derived("Wilder ADX(14)")),
    ],
    generated_at: new Date(now).toISOString(),
  };
}

/** The 503 shape: every value null, a reason on each block (lib/stockDetail/bundle.ts unavailableBundle). */
function unavailableBundle(symbol: string, reason = "yahoo chart http error"): StockDetailBundle {
  const b = bundle(symbol);
  const base = { symbol, status: "UNAVAILABLE" as const, unavailable_reason: reason as never };
  return {
    ...b,
    quote: { ...base, observed_at: null, ltp: null, previous_close: null, absolute_change: null, percentage_change: null, limitations: [`unavailable: ${reason}`] },
    range: { ...base, low_52w: null, high_52w: null, as_of: null, bars_used: 0, adjustment_basis: "unadjusted", range_position_pct: null, limitations: [`unavailable: ${reason}`] },
    price_series: { ...b.price_series, status: "UNAVAILABLE", unavailable_reason: reason as never, warm_up: 0, visible_bars: 0, observed_at: null, timestamps: [], open: [], high: [], low: [], close: [], volume: [], limitations: [`unavailable: ${reason}`] },
    technicals: { ...b.technicals, status: "UNAVAILABLE", unavailable_reason: reason as never, observed_at: null, bars: 0, series: { sma20: [], bollinger: { upper: [], middle: [], lower: [] }, rsi14: [], macd: { macd: [], signal: [], histogram: [] }, adx14: { adx: [], plus_di: [], minus_di: [] } }, last_valid_value: null },
    evidence: b.evidence.map((e) => ({ ...e, value: null, valueType: "unavailable", status: "UNAVAILABLE", observationAge: "", expiry: null, limitations: [`unavailable: ${reason}`] })),
  };
}

// ── (b) anchors ────────────────────────────────────────────────────────────

describe("(b) legacy ?tab= → workspace anchor table", () => {
  it("the seven research anchors are the spec's order, unique, each a valid id", () => {
    expect(WORKSPACE_ANCHORS).toEqual(["fundamentals", "financials", "shareholding", "peers", "wisdom", "evidence", "chat"]);
    expect(new Set(WORKSPACE_ANCHORS).size).toBe(7);
    expect(CHART_ANCHOR_ID).toBe("chart");
  });

  it("every legacy shell tab id maps somewhere (case-insensitive), unknown maps to null", () => {
    const legacy = ["overview", "fundamentals", "technicals", "price-action", "wisdom", "chat", "evidence", "peers"];
    for (const tab of legacy) expect(resolveLegacyTab(tab), tab).not.toBeNull();
    expect(resolveLegacyTab("TECHNICALS")).toEqual(resolveLegacyTab("technicals"));
    expect(resolveLegacyTab("nope")).toBeNull();
    expect(resolveLegacyTab(null)).toBeNull();
    expect(resolveLegacyTab("")).toBeNull();
  });

  it("the mapping table is explicit: technicals and price-action land on the chart workspace", () => {
    expect(LEGACY_TAB_TO_ANCHOR.fundamentals).toBe("fundamentals");
    expect(LEGACY_TAB_TO_ANCHOR.technicals).toBe("chart");
    expect(LEGACY_TAB_TO_ANCHOR["price-action"]).toBe("chart");
    expect(LEGACY_TAB_TO_ANCHOR.wisdom).toBe("wisdom");
    expect(LEGACY_TAB_TO_ANCHOR.chat).toBe("chat");
    expect(LEGACY_TAB_TO_ANCHOR.evidence).toBe("evidence");
    expect(LEGACY_TAB_TO_ANCHOR.peers).toBe("peers");
    // the pre-v88 internal id (normalizeStockTab mapped technicals → technical)
    expect(resolveLegacyTab("technical")).toEqual(resolveLegacyTab("technicals"));
    // overview was the whole page — it is the top of the single page, no scroll
    expect(LEGACY_TAB_TO_ANCHOR.overview).toBe("top");
  });

  it("every mapped target is a real anchor (no dangling ids)", () => {
    const targets = Object.values(LEGACY_TAB_TO_ANCHOR);
    for (const t of targets) expect(t === "top" || t === CHART_ANCHOR_ID || WORKSPACE_ANCHORS.includes(t), t).toBe(true);
  });
});

// ── timeframes (parity with the server contract) ──────────────────────────

describe("timeframe client mirror — parity with the bundle contract", () => {
  it("the nine timeframes are the contract's list, in its display order; default is the contract default", () => {
    expect([...CLIENT_TIMEFRAMES]).toEqual([...TIMEFRAMES]);
    expect(DEFAULT_CLIENT_TIMEFRAME).toBe(DEFAULT_TIMEFRAME);
  });

  it("parseTimeframeParam: trims and upper-cases, null for anything outside the list", () => {
    expect(parseTimeframeParam("1y")).toBe("1Y");
    expect(parseTimeframeParam(" max ")).toBe("MAX");
    expect(parseTimeframeParam("2Y")).toBeNull();
    expect(parseTimeframeParam(null)).toBeNull();
    expect(parseTimeframeParam(5)).toBeNull();
  });

  it("the API href mirrors the route; the symbol is path-encoded", () => {
    expect(stockDetailApiHref("TCS", "1Y")).toBe("/api/stock-detail/TCS?tf=1Y");
    expect(stockDetailApiHref("M&M", "1D")).toBe("/api/stock-detail/M%26M?tf=1D");
    expect(keyFor("TCS", "1Y")).toBe("TCS:1Y");
  });

  it("SYMBOL_SYNTAX parity with parseStockDetailRequest (malformed → 400 for the same strings)", () => {
    // well-formed: the route never answers 400 (an unregistered one answers 404 —
    // the registry gate, not the syntax gate)
    for (const s of ["TCS", "M&M", "BAJAJ-AUTO", "A&B", "X_Y", "ZZZ="]) {
      expect(SYMBOL_SYNTAX.test(s), s).toBe(true);
      const r = parseStockDetailRequest(s, "1Y");
      expect(r.ok || r.status === 404, s).toBe(true);
    }
    for (const s of ["", "TCS.NS", "a/b", "x".repeat(21), "T CS", "T?CS"]) {
      expect(SYMBOL_SYNTAX.test(s), JSON.stringify(s)).toBe(false);
      const r = parseStockDetailRequest(s, "1Y");
      expect(r.ok ? "ok" : r.status, JSON.stringify(s)).toBe(400);
    }
  });
});

// ── (c) symbol isolation ───────────────────────────────────────────────────

/** Code without comments, string-literal aware — so a comment that EXPLAINS a pin
 *  can neither satisfy it nor (a glob like `workspace/*)` inside a line comment)
 *  swallow the code being pinned. */
function stripComments(src: string): string {
  let out = "";
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i]!;
    if (c === "/" && src[i + 1] === "/") {
      const end = src.indexOf("\n", i);
      i = end === -1 ? n : end;
    } else if (c === "/" && src[i + 1] === "*") {
      const end = src.indexOf("*/", i + 2);
      i = end === -1 ? n : end + 2;
      out += " ";
    } else if (c === '"' || c === "'" || c === "`") {
      let j = i + 1;
      while (j < n && src[j] !== c) {
        if (src[j] === "\\") j += 1;
        j += 1;
      }
      out += src.slice(i, j + 1);
      i = j + 1;
    } else {
      out += c;
      i += 1;
    }
  }
  return out;
}

const reduce = (store: WorkspaceStore, ...actions: WorkspaceAction[]): WorkspaceStore =>
  actions.reduce(workspaceReducer, store);

describe("(c) symbol isolation — the keyed store never exposes another symbol's values", () => {
  const A = bundle("TCS");
  const B = bundle("INFY");

  it("a REQUEST for B drops A's bundle at once — nothing is readable while B loads", () => {
    const loadedA = reduce(null, { type: "REQUEST", key: "TCS:1Y" }, { type: "LOADED", key: "TCS:1Y", bundle: A });
    expect(currentSnapshot(loadedA, "TCS:1Y")?.bundle?.symbol).toBe("TCS");
    const toB = reduce(loadedA, { type: "REQUEST", key: "INFY:1Y" });
    const snap = currentSnapshot(toB, "INFY:1Y");
    expect(snap?.phase).toBe("loading");
    expect(snap?.bundle).toBeNull();
    // A's key is no longer current: the selector refuses it too
    expect(currentSnapshot(toB, "TCS:1Y")).toBeNull();
  });

  it("a LATE response for A arriving after B was requested can never overwrite B's slot", () => {
    const loadedA = reduce(null, { type: "REQUEST", key: "TCS:1Y" }, { type: "LOADED", key: "TCS:1Y", bundle: A });
    const toB = reduce(loadedA, { type: "REQUEST", key: "INFY:1Y" });
    const lateA = reduce(toB, { type: "LOADED", key: "TCS:1Y", bundle: A });
    expect(currentSnapshot(lateA, "INFY:1Y")?.bundle).toBeNull();
    expect(currentSnapshot(lateA, "TCS:1Y")).toBeNull();
    // and B still lands normally afterwards
    const withB = reduce(lateA, { type: "LOADED", key: "INFY:1Y", bundle: B });
    expect(currentSnapshot(withB, "INFY:1Y")?.bundle?.symbol).toBe("INFY");
  });

  it("a bundle bound to ANOTHER symbol is refused as an error — never rendered", () => {
    // the server asserts this (C34); the client re-checks the wire it received
    const wrong = reduce(null, { type: "REQUEST", key: "TCS:1Y" }, { type: "LOADED", key: "TCS:1Y", bundle: B });
    const snap = currentSnapshot(wrong, "TCS:1Y");
    expect(snap?.phase).toBe("error");
    expect(snap?.bundle).toBeNull();
    expect(snap?.reason).toMatch(/different instrument/); // the server's own UnavailableReason wording
  });

  it("a timeframe switch is the same isolation (new key → loading, previous bundle gone)", () => {
    const loadedA = reduce(null, { type: "REQUEST", key: "TCS:1Y" }, { type: "LOADED", key: "TCS:1Y", bundle: A });
    const to3M = reduce(loadedA, { type: "REQUEST", key: "TCS:3M" });
    expect(currentSnapshot(to3M, "TCS:3M")).toMatchObject({ phase: "loading", bundle: null });
    expect(currentSnapshot(to3M, "TCS:1Y")).toBeNull();
  });

  it("an UNSOLICITED response (no REQUEST for that key) is ignored — fail closed", () => {
    expect(reduce(null, { type: "LOADED", key: "TCS:1Y", bundle: A })).toBeNull();
    expect(reduce(null, { type: "UNAVAILABLE", key: "TCS:1Y", bundle: unavailableBundle("TCS"), httpStatus: 503 })).toBeNull();
  });

  it("a snapshot is only exposed for the EXACT current key (the fetched.key === key guard)", () => {
    const s: WorkspaceSnapshot = { key: "TCS:1Y", phase: "ready", bundle: A, reason: null };
    expect(currentSnapshot(s, "TCS:1Y")?.bundle).toBe(A);
    expect(currentSnapshot(s, "tcs:1y")).toBeNull();
    expect(currentSnapshot(s, "TCS:1D")).toBeNull();
    expect(currentSnapshot(null, "TCS:1Y")).toBeNull();
  });

  it("FAILED and the reducer identity hold for an unknown action", () => {
    const failed = reduce({ key: "TCS:1Y", phase: "loading", bundle: null, reason: null }, { type: "FAILED", key: "TCS:1Y", reason: "network" });
    expect(failed).toMatchObject({ key: "TCS:1Y", phase: "error", bundle: null, reason: "network" });
    const s: WorkspaceSnapshot = { key: "TCS:1Y", phase: "ready", bundle: A, reason: null };
    expect(workspaceReducer(s, { type: "NOPE" } as unknown as WorkspaceAction)).toBe(s);
  });
});

// ── (d) unavailable ────────────────────────────────────────────────────────

describe("(d) unavailable bundle → explicit state, no numbers", () => {
  it("a 503 body becomes phase 'unavailable' with the reason and NO bundle to render from", () => {
    const ub = unavailableBundle("TCS", "yahoo chart timeout");
    const store = reduce(null, { type: "REQUEST", key: "TCS:1Y" }, { type: "UNAVAILABLE", key: "TCS:1Y", bundle: ub, httpStatus: 503 });
    const snap = currentSnapshot(store, "TCS:1Y");
    expect(snap?.phase).toBe("unavailable");
    expect(snap?.reason).toBe("yahoo chart timeout");
    expect(snap?.bundle).toBeNull();
  });

  it("the quote/range views of an unavailable or loading snapshot are all-null — never 0, never a number", () => {
    const empty = { key: "TCS:1Y", phase: "unavailable", bundle: null, reason: "yahoo chart timeout" } as WorkspaceSnapshot;
    const q = quoteView(currentSnapshot(empty, "TCS:1Y"));
    expect(q).toMatchObject({ available: false, ltp: null, absoluteChange: null, percentageChange: null, previousClose: null, observedAtMs: null, reason: "yahoo chart timeout" });
    const g = rangeGauge(currentSnapshot(empty, "TCS:1Y"));
    expect(g).toMatchObject({ rawPct: null, pinPct: null, low: null, high: null });
    const loading = quoteView(currentSnapshot({ key: "TCS:1Y", phase: "loading", bundle: null, reason: null }, "TCS:1Y"));
    expect(loading).toMatchObject({ available: false, ltp: null, absoluteChange: null, percentageChange: null, reason: null });
  });

  it("an unavailable response for a stale key is ignored like any other late response", () => {
    const store = reduce(null, { type: "REQUEST", key: "INFY:1Y" }, { type: "UNAVAILABLE", key: "TCS:1Y", bundle: unavailableBundle("TCS"), httpStatus: 503 });
    expect(currentSnapshot(store, "INFY:1Y")).toMatchObject({ phase: "loading", bundle: null });
  });
});

// ── (e) range gauge ─────────────────────────────────────────────────────────

describe("(e) the 52-week label and the pin read ONE range_position_pct", () => {
  it("label and pin are the same stored number — even when ltp/low/high would compute a different one", () => {
    // stored position 28.4, but (ltp−low)/(high−low) from the fields would be 50
    const range: RangeBlock = { symbol: "TCS", status: "DELAYED", low_52w: 100, high_52w: 200, as_of: NOW, bars_used: 250, adjustment_basis: "unadjusted", range_position_pct: 28.4, limitations: [] };
    const snap: WorkspaceSnapshot = { key: "TCS:1Y", phase: "ready", bundle: { ...bundle("TCS"), range }, reason: null };
    const g = rangeGauge(currentSnapshot(snap, "TCS:1Y"));
    expect(g.rawPct).toBe(28.4);
    expect(g.pinPct).toBe(28.4);
    expect(g.label).toBe("28.4%");
    expect(g.clamped).toBe(false);
  });

  it("a position outside 0..100 is RAW in the label and clamped ONLY on the pin, with the discrepancy flagged", () => {
    const snap: WorkspaceSnapshot = { key: "TCS:1Y", phase: "ready", bundle: { ...bundle("TCS"), range: { ...bundle("TCS").range, range_position_pct: 112.5 } }, reason: null };
    const g = rangeGauge(currentSnapshot(snap, "TCS:1Y"));
    expect(g.rawPct).toBe(112.5);
    expect(g.pinPct).toBe(100);
    expect(g.clamped).toBe(true);
    expect(g.label).toBe("112.5%");
  });

  it("null stays null (never 0) and the client clamp is the server's clampForRender, element for element", () => {
    expect(rangeGauge(null).pinPct).toBeNull();
    const snap: WorkspaceSnapshot = { key: "TCS:1Y", phase: "ready", bundle: { ...bundle("TCS"), range: { ...bundle("TCS").range, range_position_pct: null } }, reason: null };
    expect(rangeGauge(currentSnapshot(snap, "TCS:1Y"))).toMatchObject({ rawPct: null, pinPct: null, label: null, clamped: null });
    for (const v of [-50, -0.5, 0, 0.2, 28.4, 99.9, 100, 100.4, 250, 3.0000000001]) expect(clampPct(v)).toBe(clampForRender(v));
    expect(clampPct(null)).toBeNull();
    expect(clampPct(Number.NaN)).toBeNull();
  });
});

// ── (f) quote: two fields ─────────────────────────────────────────────────

describe("(f) abs and pct come from the bundle as two fields — neither derived from the other", () => {
  it("the view shows the stored pair even when they are NOT consistent with one derivation", () => {
    const quote: QuoteBlock = { symbol: "TCS", status: "DELAYED", observed_at: NOW, ltp: 110, previous_close: 100, absolute_change: 10, percentage_change: 12, limitations: [] };
    const snap: WorkspaceSnapshot = { key: "TCS:1Y", phase: "ready", bundle: { ...bundle("TCS"), quote }, reason: null };
    const q = quoteView(currentSnapshot(snap, "TCS:1Y"));
    expect(q.absoluteChange).toBe(10);
    expect(q.percentageChange).toBe(12); // NOT 10 (= 10/100×100)
    expect(q.previousClose).toBe(100);
    expect(q.ltp).toBe(110);
  });

  it("a null field stays null — never computed from the other, never 0", () => {
    const onlyAbs: QuoteBlock = { symbol: "TCS", status: "DELAYED", observed_at: NOW, ltp: 110, previous_close: null, absolute_change: 10, percentage_change: null, limitations: [] };
    const a = quoteView({ key: "k", phase: "ready", bundle: { ...bundle("TCS"), quote: onlyAbs }, reason: null });
    expect(a.percentageChange).toBeNull();
    expect(a.absoluteChange).toBe(10);
    const onlyPct: QuoteBlock = { ...onlyAbs, absolute_change: null, percentage_change: 3.3 };
    const p = quoteView({ key: "k", phase: "ready", bundle: { ...bundle("TCS"), quote: onlyPct }, reason: null });
    expect(p.absoluteChange).toBeNull();
    expect(p.percentageChange).toBe(3.3);
    const neither: QuoteBlock = { ...onlyAbs, absolute_change: null, percentage_change: null };
    const n = quoteView({ key: "k", phase: "ready", bundle: { ...bundle("TCS"), quote: neither }, reason: null });
    expect(n.absoluteChange).toBeNull();
    expect(n.percentageChange).toBeNull();
  });

  it("a genuine 0.00% is a real observation (not null) and the status comes from the quote block", () => {
    const flat: QuoteBlock = { symbol: "TCS", status: "DELAYED", observed_at: NOW, ltp: 100, previous_close: 100, absolute_change: 0, percentage_change: 0, limitations: [] };
    const q = quoteView({ key: "k", phase: "ready", bundle: { ...bundle("TCS"), quote: flat }, reason: null });
    expect(q.absoluteChange).toBe(0);
    expect(q.percentageChange).toBe(0);
    expect(q.available).toBe(true);
    expect(q.status).toBe("DELAYED");
    expect(q.observedAtMs).toBe(NOW);
  });
});

// ── technical wording + one snapshot ───────────────────────────────────────

describe("technical pulse wording and the ONE series snapshot", () => {
  it("RSI(14): Wilder's 70/30 thresholds; null when the series is still warming up", () => {
    expect(rsiWording(72.1)).toBe("Overbought");
    expect(rsiWording(29.9)).toBe("Oversold");
    expect(rsiWording(55)).toBe("Neutral");
    expect(rsiWording(70)).toBe("Neutral"); // strictly above 70
    expect(rsiWording(null)).toBeNull();
    expect(rsiWording(Number.NaN)).toBeNull();
    expect(RSI_OVERBOUGHT).toBe(70);
    expect(RSI_OVERSOLD).toBe(30);
  });

  it("ADX(14): ≥ 25 reads as a strong trend (strength, not direction)", () => {
    expect(adxWording(25)).toBe("Strong trend");
    expect(adxWording(24.9)).toBe("Weak trend");
    expect(adxWording(null)).toBeNull();
    expect(ADX_STRONG).toBe(25);
  });

  it("period VWAP: Σ(typical×volume)/Σvolume anchored at the first visible bar; null while no volume", () => {
    const out = periodVwap([10, 12, 14], [100, 0, 300]);
    expect(out[0]).toBeCloseTo(10);
    expect(out[1]).toBeCloseTo(10); // zero-volume bar keeps the running VWAP
    expect(out[2]).toBeCloseTo((10 * 100 + 14 * 300) / 400);
    expect(periodVwap([10], [0])[0]).toBeNull();
    expect(periodVwap([], [])).toEqual([]);
  });

  it("buildChartSnapshot: warm-up bars are EXCLUDED from the chart, and every pane is aligned to it", () => {
    const b = bundle("TCS", { n: 80, warmUp: 60 });
    const snap = buildChartSnapshot({ ...{ key: "TCS:1Y", phase: "ready", bundle: b, reason: null } as WorkspaceSnapshot });
    expect(snap).not.toBeNull();
    expect(snap!.bars).toHaveLength(20);
    expect(snap!.bars[0]!.time).toBe(b.price_series.timestamps[60]);
    // the last bar is the bundle's last close (the same observation the quote carries)
    expect(snap!.bars[19]!.close).toBe(b.price_series.close[79]);
    expect(snap!.bars[19]!.close).toBe(b.quote.ltp);
    expect(snap!.hud.lastClose).toBe(b.price_series.close[79]);
    expect(snap!.rsi14).toHaveLength(20);
    expect(snap!.macd.histogram).toHaveLength(20);
    expect(snap!.sma20).toHaveLength(20);
    expect(snap!.vwap).toHaveLength(20);
    expect(snap!.volume).toHaveLength(20);
    // the series values are the bundle's own (not recomputed): same element, sliced
    expect(snap!.rsi14[19]).toBe(b.technicals.series.rsi14[79]);
    expect(snap!.hud.rsi14).toBe(b.technicals.last_valid_value?.rsi14);
    expect(snap!.hud.adx14).toBe(b.technicals.last_valid_value?.adx14);
    expect(snap!.hud.macdHistogram).toBe(b.technicals.last_valid_value?.macd_histogram);
    // the rail's RSI and the pane's last RSI are the same number (one snapshot)
    expect(snap!.hud.rsi14).toBe(snap!.rsi14[19]);
  });

  it("HUD: last change vs the previous VISIBLE bar, latest volume separate from the 20-bar average", () => {
    const b = bundle("TCS", { n: 80, warmUp: 60 });
    const snap = buildChartSnapshot({ key: "TCS:1Y", phase: "ready", bundle: b, reason: null })!;
    const n = b.price_series.close.length;
    expect(snap.hud.lastChangeAbs).toBeCloseTo(b.price_series.close[n - 1]! - b.price_series.close[n - 2]!);
    expect(snap.hud.lastChangePct).toBeCloseTo(((b.price_series.close[n - 1]! - b.price_series.close[n - 2]!) / b.price_series.close[n - 2]!) * 100);
    expect(snap.hud.lastBarVolume).toBe(b.price_series.volume[n - 1]);
    const last20 = b.price_series.volume.slice(60);
    expect(snap.hud.avgVolume20).toBeCloseTo(last20.reduce((a, x) => a + x, 0) / 20);
    expect(snap.hud.avgVolume20).not.toBe(snap.hud.lastBarVolume);
    expect(snap.hud.warmUpBars).toBe(60);
    expect(snap.hud.observedAtMs).toBe(b.price_series.observed_at);
  });

  it("averageVolume: needs 20 bars; fewer → null (never an average of the available subset)", () => {
    expect(averageVolume([1, 2, 3])).toBeNull();
    const xs = Array.from({ length: 25 }, (_, i) => i + 1);
    // the LAST 20 bars (6..25) — the current bar (25) is inside the window, never its own average
    expect(averageVolume(xs)).toBeCloseTo(15.5);
    expect(averageVolume(xs)).not.toBe(25);
    expect(averageVolume([])).toBeNull();
  });

  it("a loading, unavailable or error snapshot has NO chart data", () => {
    expect(buildChartSnapshot(null)).toBeNull();
    expect(buildChartSnapshot({ key: "TCS:1Y", phase: "loading", bundle: null, reason: null })).toBeNull();
    expect(buildChartSnapshot({ key: "TCS:1Y", phase: "unavailable", bundle: null, reason: "yahoo chart timeout" })).toBeNull();
    const emptySeries = { ...bundle("TCS"), price_series: { ...bundle("TCS").price_series, close: [], timestamps: [] } };
    const s = buildChartSnapshot({ key: "TCS:1Y", phase: "ready", bundle: emptySeries, reason: null });
    expect(s?.bars ?? []).toEqual([]);
  });
});

// ── (g) evidence ───────────────────────────────────────────────────────────

describe("(g) every evidence drawer record carries all 7 dimensions", () => {
  it("fromStockEvidence: the bundle record's 7 registry dimensions, none undefined", () => {
    const b = bundle("TCS");
    const recs = b.evidence.map((e) => fromStockEvidence(e));
    expect(recs.length).toBeGreaterThan(0);
    for (const r of recs) {
      expect(Object.keys(r.dimensions).sort()).toEqual([...METRIC_DIMENSION_KEYS].sort());
      for (const k of METRIC_DIMENSION_KEYS) expect(r.dimensions[k], `${r.metricId}.${k}`).not.toBeUndefined();
    }
    const ltp = recs.find((r) => r.metricId === "quote.ltp")!;
    expect(ltp.dimensions.provenance).toBe("yahoo");
    expect(ltp.dimensions.freshness).toBe("delayed");
    expect(ltp.dimensions.valueType).toBe("observed");
    expect(ltp.dimensions.cadence).toBe("ok");
    expect(ltp.dimensions.observationAge).toBe(new Date(b.price_series.observed_at!).toISOString());
    expect(typeof ltp.dimensions.expiry).toBe("number");
    expect(ltp.status).toBe("DELAYED");
    expect(ltp.derivation).toEqual({ kind: "DIRECT", lineage: null });
  });

  it("evidenceForGroup: the group's records in the requested order; a missing id is an explicit all-null record", () => {
    const b = bundle("TCS");
    const recs = evidenceForGroup(b.evidence, ["technicals.rsi14", "quote.ltp", "not.in.bundle"]);
    expect(recs.map((r) => r.metricId)).toEqual(["technicals.rsi14", "quote.ltp", "not.in.bundle"]);
    expect(recs[0]!.value).toBe(b.technicals.last_valid_value?.rsi14);
    expect(recs[0]!.derivation.kind).toBe("DERIVED");
    expect(recs[0]!.derivation.lineage).toBe("Wilder RSI(14)");
    const missing = recs[2]!;
    expect(missing.status).toBe("UNAVAILABLE");
    expect(missing.value).toBeNull();
    expect(Object.keys(missing.dimensions).sort()).toEqual([...METRIC_DIMENSION_KEYS].sort());
  });

  it("sourcedRecord: the fundamentals path (Sourced → 7 dimensions), honest about what the source does not disclose", () => {
    const seed: Sourced<number> = { value: 16.4, source: "seed", asOf: null };
    const r = sourcedRecord({ metricId: "fundamentals.pe", label: "P/E", sourced: seed, unit: "x" });
    expect(Object.keys(r.dimensions).sort()).toEqual([...METRIC_DIMENSION_KEYS].sort());
    expect(r.dimensions.valueType).toBe("reference");
    expect(r.dimensions.provenance).toContain("illustrative");
    expect(r.dimensions.observationAge).toBeNull();
    expect(r.status).toBe("REFERENCE");
    const vendor: Sourced<number> = { value: 17.2, source: "vendor:screener", asOf: "2026-12-20" };
    const v = sourcedRecord({ metricId: "fundamentals.pe", label: "P/E", sourced: vendor, unit: "x" });
    expect(v.dimensions.provenance).toContain("screener");
    expect(v.dimensions.observationAge).toBe("2026-12-20");
    expect(v.dimensions.valueType).toBe("observed");
    expect(v.status).not.toBe("REFERENCE");
  });

  it("vwapEvidenceRecord: the client-computed VWAP carries all 7 dimensions, DERIVED, on the series' own observation", () => {
    const b = bundle("TCS", { n: 80, warmUp: 60 });
    const snap: WorkspaceSnapshot = { key: "TCS:1Y", phase: "ready", bundle: b, reason: null };
    const chart = buildChartSnapshot(snap)!;
    const r = vwapEvidenceRecord(snap, chart.hud.vwap);
    expect(Object.keys(r.dimensions).sort()).toEqual([...METRIC_DIMENSION_KEYS].sort());
    expect(r.value).toBe(chart.hud.vwap);
    // the rail's own computation and the chart snapshot's are the same number
    expect(bundleVwap(b.price_series)).toBe(chart.hud.vwap);
    expect(r.derivation.kind).toBe("DERIVED");
    expect(r.derivation.lineage).toMatch(/typical price × volume/);
    expect(r.dimensions.provenance).toBe("yahoo");
    expect(r.dimensions.observationAge).toBe(new Date(b.price_series.observed_at!).toISOString());
    expect(r.status).toBe(b.price_series.status);
    // no snapshot → an explicit all-null record, never a number
    expect(vwapEvidenceRecord(null, null)).toMatchObject({ value: null, status: "UNAVAILABLE" });
  });

  it("notDisclosedRecord: a section outside the bundle is stated as such (no registry state, no number)", () => {
    const r = notDisclosedRecord("financials.quarterly", "Quarterly financials", "fetched by its own component");
    expect(r.status).toBeNull();
    expect(r.value).toBeNull();
    expect(Object.keys(r.dimensions).sort()).toEqual([...METRIC_DIMENSION_KEYS].sort());
    expect(r.limitations).toEqual(["fetched by its own component"]);
  });
});

// ── scroll restoration after the client navigation ───────────────────────

describe("Back to Screener — the prior scroll position is restored once the page can hold it", () => {
  function fakeWin(pathname: string) {
    let height = 500;
    const state = { frames: 0, scrolled: [] as number[], cancelled: 0, done: false };
    const queue: Array<() => void> = [];
    const win = {
      location: { pathname },
      scrollTo: (_x: number, y: number) => void state.scrolled.push(y),
      requestAnimationFrame: (cb: () => void) => (queue.push(cb), queue.length),
      cancelAnimationFrame: () => void (state.cancelled += 1),
      scrollHeight: () => height,
      innerHeight: () => 500,
      now: () => state.frames * 100,
    };
    const step = () => { state.frames += 1; const q = queue.splice(0); for (const cb of q) cb(); };
    return { win, state, grow: (h: number) => void (height = h), step };
  }

  it("waits for the destination to be tall enough, then scrolls to the remembered offset", () => {
    const f = fakeWin("/stocks");
    restoreScroll(f.win, "/stocks", 842);
    f.step(); // too short (max 0) — keeps waiting
    f.grow(1400);
    f.step(); // now max 900 ≥ 842 — frame 1 of 2 (layout settling)
    f.step(); // frame 2 — scrolls
    expect(f.state.scrolled).toEqual([842]);
    f.step(); // finished: no further scroll, no further frames requested
    expect(f.state.scrolled).toEqual([842]);
  });

  it("a page that never grows tall enough ends at its TRUE maximum once the bound passes", () => {
    const f = fakeWin("/stocks");
    f.grow(900); // max = 400 < 842 — the page can never hold the remembered offset
    restoreScroll(f.win, "/stocks", 842, 500);
    for (let i = 0; i < 4; i += 1) f.step(); // 400 ms < bound: still waiting, nothing scrolled
    expect(f.state.scrolled).toEqual([]);
    for (let i = 0; i < 4; i += 1) f.step(); // past the 500 ms bound
    expect(f.state.scrolled).toEqual([400]); // the TRUE maximum, never an unreachable offset
    for (let i = 0; i < 3; i += 1) f.step();
    expect(f.state.scrolled).toEqual([400]); // finished
  });

  it("a navigation to another page restores nothing; cancel() stops the loop", () => {
    const f = fakeWin("/stock/TCS");
    const cancel = restoreScroll(f.win, "/stocks", 300, 200);
    f.step(); f.step(); f.step(); // bound passes on the wrong page
    expect(f.state.scrolled).toEqual([]);
    const g = fakeWin("/stocks");
    const cancel2 = restoreScroll(g.win, "/stocks", 300);
    cancel2();
    expect(g.state.cancelled).toBe(1);
    g.step();
    expect(g.state.scrolled).toEqual([]);
    expect(cancel).toBeTypeOf("function");
  });
});

// ── verdict card: two separate numbers ─────────────────────────────────────

describe("verdict card — the screening verdict and the persona mean are separate things", () => {
  const consensus: SanitizedConsensus = {
    consensus: 66, category: "Moderate", dataQuality: "live", tension: " Balanced", tensionSpread: 28, dispersion: 9.1,
    weightedBy: " conviction", scoresCount: 3, topBull: null, topBear: null,
    verdicts: [
      { name: "A", full: "Rishi A", label: "framework A", score: 50 } as never,
      { name: "B", full: "Rishi B", label: "framework B", score: 60 } as never,
      { name: "C", full: "Rishi C", label: "framework C", score: null } as never,
    ],
  };

  it("allowed: screening = the consensus row value; persona mean = averageScore of the NUMERIC scores only", () => {
    const v = verdictSummary(consensus, true);
    expect(v.screening).toBe(66);
    expect(v.personaMean).toBe(averageScore([50, 60]));
    expect(v.personaMean).toBe(55);
    expect(v.personaMean).not.toBe(v.screening); // not aliased to the screening verdict
    expect(v.scoresCount).toBe(2);
  });

  it("withheld: seed data shows no number at all (P0-1)", () => {
    const v = verdictSummary({ ...consensus, consensus: null, dataQuality: "seed" }, false);
    expect(v.screening).toBeNull();
    expect(v.personaMean).toBeNull();
    const recs = verdictRecords(v, { screening: "s", screeningLineage: "sl", persona: "p", personaLineage: "pl", noVerdict: "nv" });
    expect(recs.map((r) => r.value)).toEqual([null, null]);
    expect(recs.map((r) => r.status)).toEqual(["UNAVAILABLE", "UNAVAILABLE"]);
    for (const r of recs) expect(Object.keys(r.dimensions).sort()).toEqual([...METRIC_DIMENSION_KEYS].sort());
    expect(recs[0]!.limitations).toEqual(["nv"]);
  });
});

// ── screener return state ──────────────────────────────────────────────────

describe("Back to Screener — the remembered screener state is validated before use", () => {
  const memory = () => {
    const m = new Map<string, string>();
    return { setItem: (k: string, v: string) => void m.set(k, v), getItem: (k: string) => m.get(k) ?? null };
  };

  it("remembers only /stocks hrefs; the stored href is the producer's, hash dropped", () => {
    const st = memory();
    rememberScreener(st, "/stocks?q=tcs&sector=IT&sort=pe&dir=asc&page=3", 842);
    const r = readScreenerReturn(st);
    expect(r?.scrollY).toBe(842);
    expect(r?.href).toBe("/stocks?q=tcs&sector=IT&sort=pe&dir=asc&page=3");
    rememberScreener(st, "https://evil.example/stocks", 1);
    expect(readScreenerReturn(st)?.href).toBe("/stocks?q=tcs&sector=IT&sort=pe&dir=asc&page=3");
    expect(SCREENER_RETURN_KEY).toBe("rishi_screener_return_v1");
  });

  it("the screener query module is NOT imported here (it would ship the preset catalogue with every stock page)", () => {
    // comments stripped: the header EXPLAINS the absence by naming the module
    const strip = stripComments;
    const src = strip(readFileSync("lib/stockDetail/client/screenerReturn.ts", "utf8"));
    expect(src).not.toMatch(/lib\/screener\/query/);
    expect(src).not.toMatch(/stocksHref\(/);
    expect(src).not.toMatch(/preset/i);
    // the canonicaliser the stock page needs in its FIRST byte is its own tiny module
    const hrefSrc = strip(readFileSync("lib/stockDetail/client/screenerHref.ts", "utf8"));
    expect(hrefSrc).not.toMatch(/^import\b/m);
    expect(hrefSrc).not.toMatch(/sessionStorage|requestAnimationFrame|scrollY/);
    expect(canonicalHrefStandalone("/stocks?q=pe%3C20&page=2")).toBe(canonicalScreenerHref("/stocks?q=pe%3C20&page=2"));
    expect(canonicalHrefStandalone("/lab")).toBeNull();
  });

  it("garbage, foreign paths and bad JSON yield null (never a guessed destination)", () => {
    expect(readScreenerReturn(memory())).toBeNull();
    const st = memory();
    st.setItem(SCREENER_RETURN_KEY, "{not json");
    expect(readScreenerReturn(st)).toBeNull();
    st.setItem(SCREENER_RETURN_KEY, JSON.stringify({ href: "/lab?x=1", scrollY: 5 }));
    expect(readScreenerReturn(st)).toBeNull();
    st.setItem(SCREENER_RETURN_KEY, JSON.stringify({ href: "/stocks", scrollY: -3 }));
    expect(readScreenerReturn(st)).toBeNull();
    for (const bad of ["//evil.example/stocks?q=1", "/stocks/../lab", "/stocksX", "/stocks\\@evil.example", "javascript:alert(1)", "/stocks?q=1\nx:2", "", undefined]) {
      st.setItem(SCREENER_RETURN_KEY, JSON.stringify({ href: bad, scrollY: 5 }));
      expect(readScreenerReturn(st), String(bad)).toBeNull();
    }
  });

  it("a `from` href keeps the producer's query string as built (never rebuilt here), bare /stocks otherwise", () => {
    const st = memory();
    rememberScreener(st, "/stocks?q=pe%3C20&page=2#frag", 10);
    expect(readScreenerReturn(st)?.href).toBe("/stocks?q=pe%3C20&page=2");
    expect(canonicalScreenerHref("/stocks")).toBe("/stocks");
    expect(canonicalScreenerHref("/stocks#top")).toBe("/stocks");
    expect(canonicalScreenerHref("/stocks?#frag")).toBe("/stocks");
    expect(canonicalScreenerHref("/stocks?q=TCS&preset=nope")).toBe("/stocks?q=TCS&preset=nope"); // the screener re-validates on arrival
    expect(canonicalScreenerHref("/lab")).toBeNull();
    expect(canonicalScreenerHref(null)).toBeNull();
    expect(canonicalScreenerHref("https://evil.example/stocks")).toBeNull();
    expect(canonicalScreenerHref("//evil.example/stocks")).toBeNull();
  });
});

// ── evidence requests: descriptors in the first load, records in the lazy drawer ──
//
// Budget context: /stock/[symbol] ratchets at 171.18 kB + 2 kB (scripts/bundleBudget.ts).
// The workspace first shipped every record builder, the registry's badge and the
// screener-return storage code in the page's first load (+5.2 kB gzip over the
// baseline). The drawer, the quote block and the rail are opened or filled by the
// CLIENT anyway, so they now take descriptors and build their records lazily.

describe("Evidence requests — the first load ships descriptors; the lazy drawer builds the records", () => {
  const b = bundle("TCS");
  const ready: WorkspaceSnapshot = { key: "TCS:1Y", phase: "ready", bundle: b, reason: null };
  const none: WorkspaceSnapshot = { key: "TCS:1Y", phase: "loading", bundle: null, reason: null };
  const allowed: SanitizedConsensus = {
    consensus: 66, category: "Moderate", dataQuality: "live", tension: "Balanced", tensionSpread: 28, dispersion: 9.1,
    weightedBy: "conviction", scoresCount: 2, topBull: null, topBear: null,
    verdicts: [
      { name: "A", full: "Rishi A", label: "framework A", score: 50 } as never,
      { name: "B", full: "Rishi B", label: "framework B", score: 60 } as never,
    ],
  };
  const withheld = verdictSummary({ ...allowed, consensus: null, dataQuality: "seed" }, false);
  const verdict = verdictSummary(allowed, true);
  const id = (k: string) => k;
  const ids = (recs: DrawerRecord[]) => recs.map((r) => r.metricId);
  const base = { valuation: null, verdict: withheld };
  const strip = stripComments;
  const code = (p: string) => strip(readFileSync(p, "utf8"));

  it("quote: the bundle's four quote fields — the two change values as stored, neither derived here", () => {
    const recs = evidenceRecordsFor({ kind: "quote", title: "Quote" }, { ...base, snapshot: ready }, id);
    expect(ids(recs)).toEqual([...QUOTE_METRICS]);
    expect(recs[2]!.value).toBe(b.quote.absolute_change);
    expect(recs[3]!.value).toBe(b.quote.percentage_change);
    expect(recs[0]!.label).toBe("stockWorkspace.ltp");
    // the registry state is the bundle's own, passed through record for record
    for (const r of recs) expect(r.status, r.metricId).toBe(b.evidence.find((e) => e.metric_id === r.metricId)!.status);
  });

  it("range: the 52-week position, the low and the high", () => {
    const recs = evidenceRecordsFor({ kind: "range", title: "Range" }, { ...base, snapshot: ready }, id);
    expect(ids(recs)).toEqual([...RANGE_METRICS]);
    expect(recs[0]!.value).toBe(b.range.range_position_pct);
    // this fixture carries no low / high record → explicit null records, never skipped
    expect(recs[1]).toMatchObject({ metricId: "range.low_52w", label: "range.low_52w", value: null, status: "UNAVAILABLE", source: "", limitations: ["no evidence record for this metric"] });
    expect(recs[2]).toMatchObject({ metricId: "range.high_52w", value: null, status: "UNAVAILABLE" });
  });

  it("pulse: rsi, adx, macd histogram + the period VWAP derived on the same visible bars the rail shows", () => {
    const recs = evidenceRecordsFor({ kind: "pulse", title: "Pulse" }, { ...base, snapshot: ready }, id);
    expect(ids(recs)).toEqual([...PULSE_METRICS, "technicals.vwap"]);
    expect(recs[0]!.value).toBe(b.technicals.last_valid_value?.rsi14);
    expect(recs[3]!.value).toBe(bundleVwap(b.price_series));
    expect(recs[3]!.derivation.kind).toBe("DERIVED");
    // the fixture carries no macd_histogram record → an explicit null record, never skipped
    expect(recs[2]).toMatchObject({ value: null, status: "UNAVAILABLE" });
  });

  it("chart: the chart group's records + the chart's OWN vwap number (never recomputed by the drawer)", () => {
    const recs = evidenceRecordsFor({ kind: "chart", title: "Chart", vwap: 4321.5 }, { ...base, snapshot: ready }, id);
    expect(ids(recs)).toEqual([...CHART_METRICS, "technicals.vwap"]);
    expect(recs[recs.length - 1]!.value).toBe(4321.5);
    expect(ids(recs).slice(0, 1)).toEqual(["price_series.last_close"]);
    // present in the bundle → its own value; absent from this fixture → an explicit null record
    expect(recs[CHART_METRICS.indexOf("technicals.rsi14")]!.value).toBe(b.technicals.last_valid_value?.rsi14);
    expect(recs[0]).toMatchObject({ value: null, status: "UNAVAILABLE" });
  });

  it("valuation: ONE builder for the rail and the Fundamentals section; a null resolution yields four honest nulls", () => {
    const recs = evidenceRecordsFor({ kind: "valuation", title: "V" }, { ...base, snapshot: ready }, id);
    expect(ids(recs)).toEqual(["fundamentals.pe", "fundamentals.pb", "fundamentals.roe", "fundamentals.de"]);
    expect(recs.every((r) => r.value === null && r.status === null)).toBe(true);
    const pe = { value: 22.5, source: "vendor:x", asOf: "2026-12-01" } as Sourced<number>;
    const withV = evidenceRecordsFor(
      { kind: "valuation", title: "V" },
      { snapshot: ready, verdict: withheld, valuation: { pe, pb: pe, roe: pe, de: pe, chip: "MIXED", pbPriceBasis: "seed" } },
      id,
    );
    expect(withV[0]!.value).toBe(22.5);
    expect(withV[1]!.derivation.lineage).toBe("stockWorkspace.rail.pbLineageSeed");
  });

  it("verdict: the verdict card's records, built from the page's ONE verdict summary", () => {
    const recs = evidenceRecordsFor({ kind: "verdict", title: "Verdict" }, { ...base, snapshot: ready }, id);
    expect(recs).toEqual(verdictRecords(withheld, {
      screening: "stockWorkspace.rail.screeningVerdict", screeningLineage: "stockWorkspace.rail.screeningLineage",
      persona: "stockWorkspace.rail.personaMean", personaLineage: "stockWorkspace.rail.personaLineage", noVerdict: "stockWorkspace.rail.noVerdict",
    }));
    expect(recs.every((r) => r.status === "UNAVAILABLE")).toBe(true);
    const shown = evidenceRecordsFor({ kind: "verdict", title: "Verdict" }, { snapshot: ready, valuation: null, verdict }, id);
    expect(shown.map((r) => r.value)).toEqual([66, 55]);
  });

  it("section: a section outside the bundle is stated as such, with the caller's note — never a number", () => {
    const recs = evidenceRecordsFor({ kind: "section", title: "Financials", metricId: "financials.quarterly", note: "outside" }, { ...base, snapshot: ready }, id);
    expect(recs).toEqual([notDisclosedRecord("financials.quarterly", "Financials", "outside")]);
  });

  it("all: every bundle record in the bundle's order; without a bundle the section says so", () => {
    const recs = evidenceRecordsFor({ kind: "all", title: "Evidence" }, { ...base, snapshot: ready }, id);
    expect(ids(recs)).toEqual(b.evidence.map((e) => e.metric_id));
    expect(recs[0]!.value).toBe(b.quote.ltp);
    const empty = evidenceRecordsFor({ kind: "all", title: "Evidence" }, { ...base, snapshot: none }, id);
    expect(empty).toHaveLength(1);
    expect(empty[0]).toMatchObject({ value: null, status: null, limitations: ["stockWorkspace.evidenceDrawer.outsideBundle"] });
  });

  it("no snapshot: every bundle-backed kind yields explicit null records — never an exception, never a number", () => {
    for (const kind of ["quote", "range", "pulse"] as const) {
      const recs = evidenceRecordsFor({ kind, title: "x" }, { ...base, snapshot: none }, id);
      expect(recs.length).toBeGreaterThan(0);
      for (const r of recs) {
        expect(r.value, `${kind} ${r.metricId}`).toBeNull();
        expect(r.status, `${kind} ${r.metricId}`).toBe("UNAVAILABLE");
      }
    }
    // a vwap handed in without a snapshot is not a value the drawer can vouch for
    expect(evidenceRecordsFor({ kind: "chart", title: "x", vwap: 3 }, { ...base, snapshot: none }, id).every((r) => r.value === null)).toBe(true);
    expect(evidenceRecordsFor({ kind: "chart", title: "x", vwap: null }, { ...base, snapshot: ready }, id).at(-1)!.value).toBeNull();
  });

  it("every record of every kind carries all 7 dimensions", () => {
    const reqs = [
      { kind: "quote", title: "x" }, { kind: "range", title: "x" }, { kind: "pulse", title: "x" },
      { kind: "chart", title: "x", vwap: 1 }, { kind: "valuation", title: "x" }, { kind: "verdict", title: "x" },
      { kind: "all", title: "x" }, { kind: "section", title: "x", metricId: "m", note: "n" },
    ] as const;
    for (const req of reqs) for (const snapshot of [ready, none]) {
      for (const r of evidenceRecordsFor(req, { ...base, snapshot }, id)) {
        expect(Object.keys(r.dimensions).sort(), `${req.kind} ${r.metricId}`).toEqual([...METRIC_DIMENSION_KEYS].sort());
      }
    }
  });

  it("the first load ships DESCRIPTORS ONLY: no record builder, no badge, no return-storage code imported statically", () => {
    for (const f of ["components/stock/StockPageClient.tsx", "components/stock/workspace/QuoteHeader.tsx", "components/stock/workspace/ResearchArea.tsx", "components/stock/workspace/AnchorBar.tsx"]) {
      const src = code(f);
      expect(src, `${f}: record builders`).not.toMatch(/\b(evidenceForGroup|valuationRecords|verdictRecords|vwapEvidenceRecord|notDisclosedRecord|fromStockEvidence|sourcedRecord)\(/);
      expect(src, `${f}: runtime evidence import`).not.toMatch(/import \{[^}]*\} from ['"]@\/lib\/stockDetail\/client\/evidence['"]/);
      expect(src, `${f}: badge / registry`).not.toMatch(/ProvenanceBadge|metricRegistry/);
      // a DIRECT call would ship the module; a member call on the lazily
      // imported namespace (`ret.restoreScroll(...)`) is the intended shape
      expect(src, `${f}: return storage / scroll`).not.toMatch(/(?<!\.)\b(readScreenerReturn|restoreScroll|rememberScreener|clearScreenerReturn)\(/);
      expect(src, `${f}: screener-return module`).not.toMatch(/^import .*screenerReturn/m);
      expect(src, `${f}: screener-return module`).not.toMatch(/^import \{ canonicalScreenerHref \} from ['"]@\/lib\/stockDetail\/client\/screenerReturn/m);
    }
    // the page root loads the storage + restore code AT CLICK TIME, through a dynamic import
    expect(code("components/stock/StockPageClient.tsx")).toMatch(/await import\(['"]@\/lib\/stockDetail\/client\/screenerReturn['"]\)/);
    expect(code("components/stock/StockPageClient.tsx")).toMatch(/import \{ canonicalScreenerHref \} from ['"]@\/lib\/stockDetail\/client\/screenerHref['"]/);
    // the one canonicaliser the Back link needs in the first byte is tiny and standalone
    const hrefSrc = code("lib/stockDetail/client/screenerHref.ts");
    expect(hrefSrc).not.toMatch(/^import\b/m);
    expect(hrefSrc).not.toMatch(/sessionStorage|requestAnimationFrame|scrollY/);
  });

  it("the honest no-verdict record renders ONCE on the page (a single-scroll page must not repeat it per section)", () => {
    // The pinned b1-panel-removed / dossier-removed specs locate the record's
    // text with a strict <main>-scoped locator: a second copy (the Rishi Wisdom
    // section's seed state) is a strict-mode violation, not a hydration transient.
    const root = code("components/stock/StockPageClient.tsx");
    expect(root.match(/<NoVerdictRecord \/>/g)).toHaveLength(1);
    // the Rishi Wisdom slot's seed state is the catalogs' own honest note instead
    expect(root).toMatch(/<p className="sdw-note sdw-note--warn" role="status">\{t\('stockWorkspace\.rail\.noVerdict'\)\}<\/p>/);
  });

  it("the Shareholding chart's LIVE pill meets 4.5:1 on the research page (its card surface matches the Quarterly chart's)", () => {
    // axe (a11y-wcag, /stock/RELIANCE): #047857 on #d6edde = 4.44:1 when the card
    // is --bg-elevated; over --bg-surface the same pill composites to ~4.9:1.
    const hold = code("components/stock/ShareholdingChart.tsx");
    const quart = code("components/stock/QuarterlyChart.tsx");
    expect(hold).toMatch(/cardBg: "var\(--bg-surface\)"/);
    expect(quart).toMatch(/cardBg: "var\(--bg-surface\)"/);
  });

  it("the chart's labelled wrapper is a named GROUP, not role=img — the TradingView attribution link inside it must stay focusable", () => {
    // axe (a11y-wcag, /stock/RELIANCE) nested-interactive: role="img" with the
    // attribution <a> inside it is a nested interactive control.
    const lwc = code("components/stock/workspace/LwcCandleChart.tsx");
    expect(lwc).not.toMatch(/role="img"/);
    expect(lwc).toMatch(/role="group"\s+aria-label=\{ariaLabel\}\s+data-chart="lwc-candles"/);
  });

  it("the legacy ?tab= scroll target exists in the FIRST byte: the chart anchor sits on the SSR'd column, never on the lazy chart", () => {
    // The legacy-tab effect (StockPageClient) runs as soon as the URL is read —
    // long before the lazy chart mounts. A target that appears late is a
    // target that is never scrolled to (a `?tab=technicals` link must land).
    const root = code("components/stock/StockPageClient.tsx");
    const chartCol = root.slice(root.indexOf("sdw-chart-col"), root.indexOf("sdw-chart-col") + 400);
    expect(chartCol).toMatch(/id="stock-chart"/);
    expect(code("components/stock/workspace/ChartWorkspace.tsx")).not.toMatch(/id="stock-chart"/);
    expect(anchorElementId(CHART_ANCHOR_ID)).toBe("stock-chart");
    // a sticky header must not cover the target once scrolled to
    expect(readFileSync("components/stock/workspace/workspace.css", "utf8")).toMatch(/\.sdw-chart-col\s*\{[^}]*scroll-margin-top/);
  });

  it("the client-derived blocks render lazily — the quote block and the right rail — with their space reserved", () => {
    expect(code("components/stock/workspace/QuoteHeader.tsx")).toMatch(/dynamic\(\(\) => import\(['"]\.\/QuoteBlock['"]\)[\s\S]{0,160}?ssr: false/);
    expect(code("components/stock/StockPageClient.tsx")).toMatch(/import\(['"]\.\/workspace\/TechnicalRail['"]\)[^\n]*ssr: false/);
    // the identity (breadcrumb, H1, symbol line) stays in the FIRST byte
    const head = code("components/stock/workspace/QuoteHeader.tsx");
    expect(head).toMatch(/<h1>\{stock\.name\}<\/h1>/);
    expect(head).toMatch(/data-zone="identity"/);
    const css = readFileSync("components/stock/workspace/workspace.css", "utf8");
    for (const cls of [".sdw-quote--reserved", ".sdw-rail--reserved"]) {
      expect(css.slice(css.indexOf(cls)), cls).toMatch(/min-height: \d+px/);
    }
  });
});

// ── legacy link landing: held while late content arrives ─────────────────────
//
// Measured on /stock/TCS?tab=technicals: the pre-existing Storybook shell above
// the page grows ~470px between 800ms and 1030ms after load — AFTER a scroll to
// `#stock-chart` has computed its destination — so the chart landed ~600px low.
// The link keeps its target where it put it for a bounded window, and stops the
// moment the user scrolls or presses a key (it never fights the user).

describe("legacy anchor hold — the landing position survives late content above the target", () => {
  const frame = () => {
    let id = 0;
    const queue: Array<() => void> = [];
    const listeners = new Map<string, Set<() => void>>();
    const win = {
      top: 1_000, // the target's absolute document Y (moves when content above grows)
      scrollY: 876,
      nowMs: 0,
      requestAnimationFrame: (cb: () => void) => { id += 1; queue.push(cb); return id; },
      cancelAnimationFrame: () => { /* nothing queued is dropped in this fake */ },
      now: () => win.nowMs,
      scrollBy: (_x: number, y: number) => { win.scrollY += y; },
      absoluteTop: () => win.top,
      addEventListener: (type: string, cb: () => void) => { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type)!.add(cb); },
      removeEventListener: (type: string, cb: () => void) => { listeners.get(type)?.delete(cb); },
      fire: (type: string) => { for (const cb of [...(listeners.get(type) ?? [])]) cb(); },
      tick: (ms = 16) => { win.nowMs += ms; const cbs = queue.splice(0); for (const cb of cbs) cb(); },
      listenerCount: () => [...listeners.values()].reduce((n, set) => n + set.size, 0),
    };
    return win;
  };

  it("a frame with no movement scrolls nothing", () => {
    const w = frame();
    const stop = holdAnchor(w);
    w.tick(); w.tick(); w.tick();
    expect(w.scrollY).toBe(876);
    stop();
    expect(w.listenerCount()).toBe(0);
  });

  it("content inserted ABOVE the target is compensated on the next frame — the target stays where the link put it", () => {
    const w = frame();
    const stop = holdAnchor(w);
    w.tick();
    w.top += 464; // the Storybook shell above grew
    w.tick();
    expect(w.scrollY).toBe(876 + 464);
    w.top -= 100; // content collapsed again
    w.tick();
    expect(w.scrollY).toBe(876 + 364);
    stop();
  });

  it("stops at the first user input (wheel, touch, key, pointer) — it never fights the user", () => {
    for (const type of ["wheel", "touchstart", "keydown", "mousedown"]) {
      const w = frame();
      const stop = holdAnchor(w);
      w.tick();
      w.fire(type);
      w.top += 300;
      w.tick();
      expect(w.scrollY, type).toBe(876);
      expect(w.listenerCount(), type).toBe(0);
      stop();
    }
  });

  it("the window is bounded: once the bound passes, a late shift is left alone", () => {
    const w = frame();
    holdAnchor(w, 1_000);
    w.tick(400); w.tick(400); w.top += 200; w.tick(400); // 1200ms > 1000ms bound
    expect(w.scrollY).toBe(876);
    expect(w.listenerCount()).toBe(0);
  });

  it("cancel() detaches everything; sub-pixel drift is ignored", () => {
    const w = frame();
    const stop = holdAnchor(w);
    w.top += 0.4;
    w.tick();
    expect(w.scrollY).toBe(876);
    stop();
    expect(w.listenerCount()).toBe(0);
    expect(() => stop()).not.toThrow();
  });
});
