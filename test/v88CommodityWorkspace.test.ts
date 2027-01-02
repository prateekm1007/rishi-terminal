/**
 * V88 COMMODITY WORKSPACE — the client half (v8.8.4 Commodity instrument
 * research workspace): the client bundle boundary, the isolation store, the
 * shared anchor strip and the workspace view. The server contract is pinned
 * in test/v88CommodityDetail.test.ts; this file pins what the BROWSER does
 * with it (C34 at the client boundary — the untrusted side).
 *
 *   1. bundleMatchesSymbol: a response is trusted only when EVERY nested
 *      record carries the requested symbol and timeframe; a late answer to
 *      another interval is discarded too.
 *   2. workspaceReducer: `load` for a new (symbol, interval) clears the
 *      previous bundle before the request fires; a `ready`/`failed` answer
 *      for another symbol or interval is IGNORED; the 503 carrier is carried
 *      only when bound to the same symbol; a reset empties everything.
 *   3. recordsForEvidenceKey: only THIS instrument's `commodities:<symbol>:*`
 *      keys open records — another symbol's key never does.
 *   4. anchors: the shared AnchorNav keeps the stock list by default and takes
 *      the commodity sections; the five sections exist in document order.
 *   5. the view: nine interval buttons (one pressed), three title-case mode
 *      buttons, the rail in every phase, metric cards with blueprint evidence
 *      keys, and NO number in the unavailable phase.
 *   6. CommodityDetailClient: the identity header wraps `.asset-native-workspace`
 *      with ONE `<h1>` — the instrument name (exemplar parity with /stock/[symbol]);
 *      the two change channels are two nodes.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/lib/language", () => ({
  useLanguage: () => ({ t: (k: string) => k, lang: "en", setLang: () => {} }),
}));
vi.mock("@/hooks/useLivePrices", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/hooks/useLivePrices")>();
  return { ...actual, usePrice: () => ({ price: null, loading: false, error: null, lastUpdated: null, observedAt: null }) };
});
vi.mock("next/dynamic", () => ({
  default: () => () => null,
}));

import {
  bundleAnswersTimeframe,
  bundleMatchesSymbol,
  evidenceKey,
  fetchCommodityDetailBundle,
  parseEvidenceKey,
  sliceVisible,
  visibleCommodityBars,
  type CommodityDetailBundle,
} from "@/lib/commodityDetail/clientBundle";
import {
  initialWorkspaceState,
  recordsForEvidenceKey,
  workspaceReducer,
} from "@/lib/commodityDetail/workspaceStore";
import { buildCommodityDetailBundle } from "@/lib/commodityDetail/bundle";
import { CommodityDetailClient } from "@/components/commodities/CommodityDetailClient";
import { CommodityWorkspaceView, MODE_ATTRIBUTE } from "@/components/commodityWorkspace/CommodityWorkspaceView";
import { formatIstDateTime } from "@/lib/priceChartContract";
import { COMMODITY_WORKSPACE_SECTIONS } from "@/components/commodityWorkspace/sections";
import { COMMODITIES } from "@/data/markets";
import { currencyForUnit } from "@/lib/commodityDetail/constants";
import { resolveCommodityInstrument } from "@/lib/commodityDetail/instruments";

const REPO = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(REPO, p), "utf8");

// ── Fixture bundles: the REAL builder over a deterministic Yahoo ───────────
/** Wed 30 Dec 2026 15:00 IST = 09:30Z = 04:30 America/New_York (EST). */
const NOW = Date.UTC(2026, 11, 30, 9, 30);
const RMT = Math.floor(NOW / 1000) - 600;
const DAY = 86_400;
const LAST_DAILY_SEC = Math.floor(Date.UTC(2026, 11, 29, 5) / 1000);

interface Tuple { ts: number; o: number; h: number; l: number; c: number; v: number }
function tuples(n: number, stepSec: number, endSec: number, base: number): Tuple[] {
  const out: Tuple[] = [];
  for (let k = 0; k < n; k += 1) {
    const s = (Math.imul(1103515245, 88 + k) + 12345) >>> 0;
    const c = base + 20 * Math.sin(k / 9) + (s % 7) * 0.25;
    out.push({ ts: endSec - (n - 1 - k) * stepSec, o: c - 0.5, h: c + 1.25, l: c - 1.5, c, v: 100_000 + (s % 50) * 1_000 });
  }
  return out;
}
const CONTRACT: Record<string, { currency: string; base: number }> = { "GC=F": { currency: "USD", base: 3500 }, "ZC=F": { currency: "USX", base: 440 } };
const DAILY: Record<string, Tuple[]> = { "GC=F": tuples(260, DAY, LAST_DAILY_SEC, 3500), "ZC=F": tuples(260, DAY, LAST_DAILY_SEC, 440) };
function chart(t: Tuple[], symbol: string, currency: string): unknown {
  return {
    chart: {
      result: [{
        meta: {
          symbol, currency, exchangeName: "CMX", fullExchangeName: "COMEX", instrumentType: "FUTURE", shortName: "Front month",
          gmtoffset: -18000, exchangeTimezoneName: "America/New_York", regularMarketTime: RMT,
          regularMarketPrice: t[t.length - 1]!.c, chartPreviousClose: t[0]!.o - 1,
        },
        timestamp: t.map((b) => b.ts),
        indicators: { quote: [{ open: t.map((b) => b.o), high: t.map((b) => b.h), low: t.map((b) => b.l), close: t.map((b) => b.c), volume: t.map((b) => b.v) }] },
      }],
      error: null,
    },
  };
}
const healthy = (u: URL): unknown => {
  if (u.hostname.includes("er-api")) return { rates: {} }; // the FX fallback lane, never needed by a healthy fixture
  const yahoo = decodeURIComponent(u.pathname.split("/chart/")[1] ?? "");
  const spec = CONTRACT[yahoo];
  if (!spec) {
    // The MCX legs: fetchLivePrice asks for the future and INR=X with no query.
    if (yahoo === "INR=X") {
      return { chart: { result: [{ meta: { symbol: "INR=X", currency: "INR", regularMarketPrice: 85, regularMarketTime: RMT, chartPreviousClose: 84 } }], error: null } };
    }
    return { chart: { result: [], error: { code: "Not Found" } } };
  }
  const interval = u.searchParams.get("interval") ?? "";
  const range = u.searchParams.get("range") ?? "";
  if (interval === "1d" && range === "1y") return chart(DAILY[yahoo]!, yahoo, spec.currency);
  const step: Record<string, number> = { "5m": 300, "15m": 900, "1d": DAY, "1wk": 7 * DAY, "1mo": 30 * DAY };
  const count: Record<string, number> = { "5m": 78, "15m": 160, "1d": 120, "1wk": 160, "1mo": 60 };
  return chart(tuples(count[interval] ?? 60, step[interval] ?? DAY, RMT, spec.base), yahoo, spec.currency);
};
const upstream = async (input: string | URL | Request): Promise<Response> =>
  ({ ok: true, status: 200, json: async () => healthy(new URL(String(input))) }) as Response;
const json = (body: unknown, status = 200): Response => ({ ok: status >= 200 && status < 300, status, json: async () => body }) as Response;

const fetcherFor = (body: unknown, status = 200) => async () => json(body, status);
const GOLD_INSTRUMENT = {
  instrument_id: "GOLD", symbol: "GOLD", name: "Gold", category: "Precious Metals", unit: "$/oz", currency: "USD" as const,
  instrument_kind: "continuous_front_month_future" as const, yahoo_instrument: "GC=F", requires_cents_normalisation: false,
};

let gold: CommodityDetailBundle;
let corn: CommodityDetailBundle;
let gold1Y: CommodityDetailBundle;
let gold503: CommodityDetailBundle;
/** An MCX-derived row built through the REAL path (international future × USD/INR). */
let goldmcx: CommodityDetailBundle;
let goldmcxHttp: number;
beforeAll(async () => {
  gold = (await buildCommodityDetailBundle({ symbol: "GOLD", timeframe: "1M", nowMs: NOW, fetchImpl: upstream })).bundle;
  corn = (await buildCommodityDetailBundle({ symbol: "CORN", timeframe: "1M", nowMs: NOW, fetchImpl: upstream })).bundle;
  gold1Y = (await buildCommodityDetailBundle({ symbol: "GOLD", timeframe: "1Y", nowMs: NOW, fetchImpl: upstream })).bundle;
  gold503 = (await buildCommodityDetailBundle({ symbol: "GOLD", timeframe: "1M", nowMs: NOW, fetchImpl: async () => json({}, 500) })).bundle;
  const mcx = await buildCommodityDetailBundle({ symbol: "GOLDMCX", timeframe: "1M", nowMs: NOW, fetchImpl: upstream });
  goldmcxHttp = mcx.httpStatus;
  goldmcx = mcx.bundle;
});
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

describe("the client bundle boundary — a response is trusted only when every identity matches", () => {
  it("accepts the real builder's bundles for their own symbol and timeframe", () => {
    expect(bundleMatchesSymbol(gold, "GOLD")).toBe(true);
    expect(bundleAnswersTimeframe(gold, "1M")).toBe(true);
    expect(bundleMatchesSymbol(corn, "CORN")).toBe(true);
    expect(bundleMatchesSymbol(gold503, "GOLD")).toBe(true);
  });

  it("A → B never shows A's data: another symbol's bundle, or any nested record of another symbol, is rejected", () => {
    expect(bundleMatchesSymbol(corn, "GOLD")).toBe(false);
    for (const tamper of [
      (b: CommodityDetailBundle) => { b.quote.symbol = "CORN"; },
      (b: CommodityDetailBundle) => { b.instrument.instrument_id = "SILVER"; },
      (b: CommodityDetailBundle) => { b.instrument.identifiers.yahoo_meta_symbol = "SI=F"; },
      (b: CommodityDetailBundle) => { b.price_series.symbol = "SILVER"; },
      (b: CommodityDetailBundle) => { b.technicals.symbol = "SILVER"; },
      (b: CommodityDetailBundle) => { b.volume.symbol = "SILVER"; },
      (b: CommodityDetailBundle) => { b.range_52w.symbol = "SILVER"; },
      (b: CommodityDetailBundle) => { b.contract_label.symbol = "SILVER"; },
      (b: CommodityDetailBundle) => { b.unavailable.roll!.symbol = "SILVER"; },
      (b: CommodityDetailBundle) => { b.evidence[2]!.symbol = "SILVER"; },
      (b: CommodityDetailBundle) => { b.evidence = []; },
      (b: CommodityDetailBundle) => { b.unavailable.futures_curve.status = "DELAYED" as never; },
    ]) {
      const copy = clone(gold);
      tamper(copy);
      expect(bundleMatchesSymbol(copy, "GOLD")).toBe(false);
    }
    // a malformed body never passes
    expect(bundleMatchesSymbol({ symbol: "GOLD" } as unknown as CommodityDetailBundle, "GOLD")).toBe(false);
  });

  it("a late answer for ANOTHER interval is discarded (the label would lie about the window)", () => {
    expect(bundleAnswersTimeframe(gold, "1Y")).toBe(false);
    expect(bundleAnswersTimeframe(gold1Y, "1Y")).toBe(true);
  });

  it("fetchCommodityDetailBundle: network, malformed, symbol-mismatched, timeframe-mismatched, aborted and 503 outcomes", async () => {
    const ok = await fetchCommodityDetailBundle("GOLD", "1M", { fetcher: fetcherFor(gold) });
    expect(ok.ok && ok.bundle.symbol).toBe("GOLD");
    expect((await fetchCommodityDetailBundle("GOLD", "1M", { fetcher: async () => { throw new Error("boom"); } })).ok).toBe(false);
    const malformed = await fetchCommodityDetailBundle("GOLD", "1M", { fetcher: async () => ({ ok: true, status: 200, json: async () => { throw new Error("not json"); } }) as unknown as Response });
    expect(malformed).toMatchObject({ ok: false, reason: "Commodity detail bundle unavailable (malformed response)" });
    const other = await fetchCommodityDetailBundle("GOLD", "1M", { fetcher: fetcherFor(corn) });
    expect(other).toMatchObject({ ok: false, reason: "Response symbol mismatch — discarded" });
    expect(other.bundle).toBeUndefined(); // never carried
    const late = await fetchCommodityDetailBundle("GOLD", "1Y", { fetcher: fetcherFor(gold) });
    expect(late).toMatchObject({ ok: false, reason: "Response timeframe mismatch — discarded" });
    const abort = await fetchCommodityDetailBundle("GOLD", "1M", { fetcher: async () => { const e = new Error("aborted"); e.name = "AbortError"; throw e; } });
    expect(abort).toMatchObject({ ok: false, aborted: true });
    const down = await fetchCommodityDetailBundle("GOLD", "1M", { fetcher: fetcherFor(gold503, 503) });
    expect(down).toMatchObject({ ok: false, status: 503, reason: gold503.quote.limitations[0] });
    expect(down.ok === false && down.bundle?.quote.ltp).toBeNull(); // the reason carrier carries no number
  });

  it("visibleCommodityBars / sliceVisible: the warm-up prefix feeds the indicators only", () => {
    const bars = visibleCommodityBars(gold.price_series);
    expect(bars).toHaveLength(gold.price_series.visible_bars);
    expect(bars[0]!.timestamp).toBe(gold.price_series.timestamps[gold.price_series.warm_up]);
    expect(bars[0]!.close).toBe(gold.price_series.close[gold.price_series.warm_up]);
    expect(gold.price_series.close.slice(0, gold.price_series.warm_up).length).toBe(gold.price_series.warm_up);
    expect(sliceVisible(gold.technicals.sma20, gold.price_series)).toHaveLength(bars.length);
    // the MCX row's unavailable series has no bars at all
    expect(visibleCommodityBars({ ...gold.price_series, timestamps: [], open: [], high: [], low: [], close: [], volume: [], warm_up: 0 })).toEqual([]);
  });

  it("evidenceKey is the blueprint's `${type}:${key}:${metric}`; malformed keys parse to null", () => {
    expect(evidenceKey("commodities", "GOLD", "quote")).toBe("commodities:GOLD:quote");
    expect(parseEvidenceKey("commodities:GOLD:quote")).toEqual({ type: "commodities", key: "GOLD", metric: "quote" });
    expect(parseEvidenceKey("commodities:GOLD")).toBeNull();
    expect(parseEvidenceKey("a::c")).toBeNull();
    expect(parseEvidenceKey("")).toBeNull();
  });
});

describe("the isolation store — no frame ever shows A's numbers under B", () => {
  // a function: `gold` is assigned in beforeAll, after module-level constants would have captured undefined
  const GOLD_1M = (tf: "1M" | "1Y" = "1M", bundle = gold) => ({ type: "ready" as const, symbol: "GOLD", timeframe: tf, bundle });

  it("`load` for a new (symbol, interval) clears the previous bundle BEFORE the request fires", () => {
    let s = workspaceReducer(initialWorkspaceState, { type: "load", symbol: "GOLD", timeframe: "1M" });
    expect(s).toMatchObject({ symbol: "GOLD", timeframe: "1M", phase: "loading", bundle: null });
    s = workspaceReducer(s, GOLD_1M());
    expect(s.phase).toBe("ready");
    // same symbol, another interval → cleared
    s = workspaceReducer(s, { type: "load", symbol: "GOLD", timeframe: "1Y" });
    expect(s).toMatchObject({ timeframe: "1Y", phase: "loading", bundle: null, reason: null });
    // another symbol → cleared
    s = workspaceReducer(workspaceReducer(s, GOLD_1M("1Y", gold1Y)), { type: "load", symbol: "CORN", timeframe: "1M" });
    expect(s).toMatchObject({ symbol: "CORN", timeframe: "1M", phase: "loading", bundle: null });
  });

  it("a `ready` answer for another symbol or interval — or whose bundle lies — is IGNORED", () => {
    const loading = workspaceReducer(initialWorkspaceState, { type: "load", symbol: "GOLD", timeframe: "1M" });
    expect(workspaceReducer(loading, { ...GOLD_1M(), symbol: "CORN" })).toBe(loading);
    expect(workspaceReducer(loading, { ...GOLD_1M(), timeframe: "1Y" })).toBe(loading);
    expect(workspaceReducer(loading, { ...GOLD_1M(), bundle: corn })).toBe(loading); // bundle says CORN
    expect(workspaceReducer(loading, { ...GOLD_1M("1Y", gold1Y), symbol: "GOLD" })).toBe(loading); // interval mismatch inside the action
    const cross = clone(gold);
    cross.quote.symbol = "CORN";
    expect(workspaceReducer(loading, { ...GOLD_1M(), bundle: cross })).toBe(loading);
  });

  it("a `failed` answer carries the 503 reason carrier only for its own symbol; a reset empties everything; a retry keeps a READY bundle", () => {
    const loading = workspaceReducer(initialWorkspaceState, { type: "load", symbol: "GOLD", timeframe: "1M" });
    const failed = workspaceReducer(loading, { type: "failed", symbol: "GOLD", timeframe: "1M", reason: "yahoo chart http error", bundle: gold503 });
    expect(failed).toMatchObject({ phase: "unavailable", reason: "yahoo chart http error" });
    expect(failed.bundle?.quote.ltp).toBeNull();
    expect(workspaceReducer(loading, { type: "failed", symbol: "GOLD", timeframe: "1M", reason: "x", bundle: corn })).toMatchObject({ phase: "unavailable", bundle: null });
    expect(workspaceReducer(loading, { type: "failed", symbol: "CORN", timeframe: "1M", reason: "x" })).toBe(loading);
    expect(workspaceReducer(failed, { type: "reset" })).toEqual(initialWorkspaceState);
    // a retry (same symbol + interval) keeps a READY bundle on screen but reloads an unavailable one
    expect(workspaceReducer(workspaceReducer(loading, GOLD_1M()), { type: "load", symbol: "GOLD", timeframe: "1M" }).phase).toBe("ready");
    expect(workspaceReducer(failed, { type: "load", symbol: "GOLD", timeframe: "1M" })).toMatchObject({ phase: "loading", bundle: null });
  });

  it("recordsForEvidenceKey: only THIS instrument's keys open records — another symbol's key, a foreign type or an unknown group answers nothing", () => {
    expect(recordsForEvidenceKey(gold, "GOLD", evidenceKey("commodities", "GOLD", "quote")).records.map((r) => r.metric_id)).toEqual([
      "quote.ltp", "quote.previous_close", "quote.absolute_change", "quote.percentage_change",
    ]);
    expect(recordsForEvidenceKey(gold, "GOLD", "commodities:CORN:quote")).toEqual({ group: null, records: [] });
    expect(recordsForEvidenceKey(gold, "GOLD", "stocks:GOLD:quote")).toEqual({ group: null, records: [] });
    expect(recordsForEvidenceKey(gold, "GOLD", "commodities:GOLD:peers")).toEqual({ group: null, records: [] });
    expect(recordsForEvidenceKey(gold, "GOLD", undefined)).toEqual({ group: null, records: [] });
    expect(recordsForEvidenceKey(null, "GOLD", "commodities:GOLD:quote")).toEqual({ group: "quote", records: [] });
    expect(recordsForEvidenceKey(gold, "GOLD", "commodities:GOLD:curve.futures_curve").records[0]?.status).toBe("UNAVAILABLE");
    expect(recordsForEvidenceKey(corn, "CORN", "commodities:CORN:curve.spot").records.map((r) => [r.metric_id, r.status])).toEqual([["curve.spot", "UNAVAILABLE"]]);
    expect(recordsForEvidenceKey(corn, "CORN", "commodities:CORN:quote").records.every((r) => r.symbol === "CORN")).toBe(true);
  });
});

describe("anchors — the shared strip, the commodity sections", () => {
  it("the stock AnchorNav keeps its own list by default and takes a section list (composed, not forked); the five commodity sections exist in order", () => {
    const nav = read("components/stock/detail/AnchorNav.tsx");
    expect(nav).toMatch(/sections \? sections\.map/);
    expect(nav).toMatch(/: STOCK_DETAIL_SECTIONS\.map/);
    expect(nav).toContain('ariaLabel = "Stock detail sections"');
    expect(COMMODITY_WORKSPACE_SECTIONS.map((s) => s.id)).toEqual(["cw-sec-chart", "cw-sec-metrics", "cw-sec-research", "cw-sec-evidence", "cw-sec-chat"]);
    expect(COMMODITY_WORKSPACE_SECTIONS.map((s) => s.n)).toEqual([1, 2, 3, 4, 5]);
    expect(read("components/commodityWorkspace/CommodityAnchorNav.tsx")).toContain('from "@/components/stock/detail/AnchorNav"');
  });

  it("the mode attribute is the blueprint's title-case label, exactly three, and the API constant stays snake_case", () => {
    expect(MODE_ATTRIBUTE).toEqual({ spot: "Spot", front_month: "Front Month", futures_curve: "Futures Curve" });
    expect(Object.values(MODE_ATTRIBUTE)).toEqual(["Spot", "Front Month", "Futures Curve"]);
  });
});

const fmt = (n: number): string => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const renderView = (over: Partial<React.ComponentProps<typeof CommodityWorkspaceView>>) =>
  renderToStaticMarkup(
    React.createElement(CommodityWorkspaceView, {
      symbol: "GOLD", instrument: GOLD_INSTRUMENT, timeframe: "1M", onTimeframeChange: () => {}, mode: "front_month",
      onModeChange: () => {}, phase: "loading", bundle: null, unavailableReason: null, selectedIndex: null,
      onSelectBar: () => {}, onRetry: () => {}, visible: [], sma20: [], bollingerMiddle: [], rsi14: [], macdHistogram: [], chart: null,
      ...over,
    }),
  );
const numericLeafs = (html: string): string[] => [...html.matchAll(/>(-?\d+(?:\.\d+)?)</g)].map((m) => m[1]!);
/** One metric card's inner markup, by its `data-cw-metric` key (a card nests no div). */
const cardHtml = (html: string, key: string): string =>
  html.match(new RegExp(`<div class="sdw-card cw-metric" data-cw-metric="${key}">([\\s\\S]*?)</div>`))?.[1] ?? "";
/** The exact text the card's value span renders (unit included). */
const cardValue = (html: string, key: string): string =>
  cardHtml(html, key).match(/<span class="cw-metric-value">([^<]*)<\/span>/)?.[1] ?? "";
/** The chart panel's ready-mode block (`data-cw-mode-unavailable`) for one mode. */
const modePanel = (html: string, mode: string): string =>
  html.match(new RegExp(`<div class="sdw-unavail" role="status" data-cw-mode-unavailable="${mode}">([\\s\\S]*?)</div>`))?.[1] ?? "";

describe("the workspace view — every surface in every phase, numbers only when ready", () => {
  it("controls: nine interval buttons (one pressed) and three title-case mode buttons render in EVERY phase", () => {
    for (const phase of ["loading", "unavailable", "ready"] as const) {
      const html = renderView({ phase, bundle: phase === "ready" ? gold : phase === "unavailable" ? gold503 : null });
      expect(html.match(/data-asset-tf="[0-9A-Z]+"/g)).toHaveLength(9);
      expect(html.match(/data-asset-tf="[0-9A-Z]+" aria-pressed="true"|aria-pressed="true" data-asset-tf="[0-9A-Z]+"/g)).toHaveLength(1);
      expect(html).toContain('data-asset-tf="2Y"');
      expect(html.match(/data-chart-mode="(Spot|Front Month|Futures Curve)"/g)).toHaveLength(3);
      expect(html).toContain('data-chart-mode="Futures Curve"');
      expect(html.match(/data-sd-anchor|<nav/)).toBeNull(); // the strip lives in the page, not the view
    }
  });

  it("a DECLARED limitation names itself: the chart panel shows the bundle's own reason — never the generic empty-window line — and the quote and range still show", async () => {
    const oneDay = (await buildCommodityDetailBundle({ symbol: "GOLD", timeframe: "1D", nowMs: NOW, fetchImpl: upstream })).bundle;
    expect(oneDay.price_series.status).toBe("UNAVAILABLE");
    expect(oneDay.price_series.unavailable_reason).toBeTruthy();
    const html = renderView({ phase: "ready", timeframe: "1D", bundle: oneDay });
    // static markup escapes the apostrophe in "Yahoo's"
    expect(html.replace(/&#x27;/g, "'")).toContain(oneDay.price_series.unavailable_reason);
    expect(html).not.toContain("commodityWorkspace.noVisibleBars");
    expect(html).not.toContain("data-sdw-chart");
    expect(html).toContain("data-cw-mode-unavailable=\"Front Month\"");
    // the daily observation still shows
    expect(html).toContain(fmt(oneDay.quote.ltp!));
    expect(html).toContain("commodityWorkspace.low52w");
  });

  it("the chart's close readout carries its own instant: the dated daily close, never a competing live price", () => {
    const html = renderView({ phase: "ready", bundle: gold });
    expect(html).toContain(`commodityWorkspace.dailyCloseBasis · ${formatIstDateTime(gold.quote.observed_at!)}`);
  });

  it("loading: a skeleton, the rail marked aria-hidden, and no number", () => {
    const html = renderView({ phase: "loading" });
    expect(html).toContain('data-phase="loading"');
    expect(html).toContain('aria-busy="true"');
    expect(html).toMatch(/<aside class="sdw-rail"[^>]*data-cw-rail="">/);
    expect(html).toMatch(/<div class="sdw-card" aria-hidden="true">/);
    expect(html).not.toContain("data-sdw-chart");
    expect(numericLeafs(html).filter((n) => n !== "1" && n !== "2" && n !== "3")).toEqual([]);
  });

  it("unavailable: the reason and the no-values sentence, the rail with UNAVAILABLE badges, metrics as an explicit state — NO numbers", () => {
    const html = renderView({ phase: "unavailable", bundle: gold503, unavailableReason: "yahoo chart http error" });
    expect(html).toContain("commodityWorkspace.unavailableTitle GOLD (1M). yahoo chart http error");
    expect(html).toContain("commodityWorkspace.noValues");
    expect(html).toMatch(/<aside class="sdw-rail"[^>]*data-cw-rail="">/);
    expect(html).not.toMatch(/<aside[^>]*aria-hidden/);
    expect(html).toMatch(/<aside class="sdw-rail"[\s\S]*data-provenance-state="UNAVAILABLE"/);
    expect(html).toContain("commodityWorkspace.yahooChartApi");
    expect(html).toContain("GC=F");
    expect(html).toContain("USD · \$/oz");
    expect(html).not.toContain("data-sdw-chart");
    expect(html).not.toContain('data-evidence="commodities:GOLD:');
    // no market number anywhere (the strip labels "2 ·" aside)
    expect(numericLeafs(html).filter((n) => !["1", "2", "3"].includes(n))).toEqual([]);
  });

  it("ready: the chart, the unit label, the rail with the registry badge, 19 metric cards each with its blueprint evidence key", () => {
    const bars = visibleCommodityBars(gold.price_series);
    const html = renderView({ phase: "ready", bundle: gold, visible: bars, sma20: gold.technicals.sma20, bollingerMiddle: gold.technicals.bollinger.middle, rsi14: gold.technicals.rsi14, macdHistogram: gold.technicals.macd.histogram, chart: React.createElement("div", { "data-chart": "lwc-detail" }) });
    expect(html).toContain('data-sdw-chart=""');
    expect(html).toContain("data-cw-unit-label");
    expect(html).toContain("commodityWorkspace.pricesIn USD · \$/oz · commodityWorkspace.yahooContinuous GC=F");
    // quote 4 · range 3 · series 1 · technicals 3 · volume 2 · contract label 1 · the five withheld sections 5
    expect(html.match(/data-cw-metric="/g)).toHaveLength(19);
    for (const metric of ["quote", "price_series", "technicals", "range_52w", "volume", "contract_label", "curve.spot", "curve.futures_curve", "curve.expiry", "curve.roll", "curve.inventory"]) {
      expect(html, metric).toContain(`data-evidence="commodities:GOLD:${metric}"`);
    }
    expect(html).not.toContain("commodities:CORN:");
    expect(html).toContain("commodityWorkspace.inspect");
    expect(html).toMatch(/data-provenance-state="DELAYED"/);
    expect(html).toContain("commodityWorkspace.unavailableWord"); // the withheld sections say so
  });

  it("ready, a cents-normalised instrument: the chart label discloses the ×0.01 conversion in dollars", () => {
    const bars = visibleCommodityBars(corn.price_series);
    const html = renderView({
      symbol: "CORN", phase: "ready", bundle: corn, visible: bars, instrument: {
        instrument_id: "CORN", symbol: "CORN", name: "Corn", category: "Agriculture", unit: "$/bu", currency: "USD",
        instrument_kind: "continuous_front_month_future", yahoo_instrument: "ZC=F", requires_cents_normalisation: true,
      },
      sma20: corn.technicals.sma20, bollingerMiddle: corn.technicals.bollinger.middle, rsi14: corn.technicals.rsi14, macdHistogram: corn.technicals.macd.histogram,
      chart: null,
    });
    expect(html).toContain("USD · \$/bu");
    expect(html).toContain("commodityWorkspace.converted");
    expect(html).toContain("×0.01 (cents → USD)");
    expect(html).not.toContain("commodities:GOLD:");
    // the bar values are in dollars, never the raw cents
    expect(html).toContain(`C ${bars[bars.length - 1]!.close.toFixed(2)} \$/bu`);
  });

  it("the Spot and Futures-curve modes show the class rule text instead of a chart", () => {
    const spot = renderView({ mode: "spot", phase: "ready", bundle: gold });
    expect(spot).toContain('data-cw-mode-unavailable="Spot"');
    expect(spot).toContain(gold.unavailable.spot!.reason);
    const curve = renderView({ mode: "futures_curve", phase: "ready", bundle: gold });
    expect(curve).toContain('data-cw-mode-unavailable="Futures Curve"');
    expect(curve).toContain("no dated contract-level observations");
    expect(curve).not.toContain("data-sdw-chart");
    // the unavailable (503) phase carries the same sections, so the mode rule still shows
    const curve503 = renderView({ mode: "futures_curve", phase: "unavailable", bundle: gold503 });
    expect(curve503).toContain("data-cw-unavailable");
  });

  it("defence in depth: a metric card whose resolved state is UNAVAILABLE says Unavailable even when the bundle still carries a value — no number in the card", () => {
    const lying = clone(gold);
    lying.quote.status = "UNAVAILABLE"; // the defect shape: a served bundle whose quote cannot be aged but carries ltp
    expect(lying.quote.ltp).not.toBeNull();
    const html = renderView({ phase: "ready", bundle: lying });
    for (const key of ["referencePrice", "previousClose", "changeAbs", "changePct"]) {
      const card = cardHtml(html, key);
      expect(card, key).toMatch(/data-provenance-state="UNAVAILABLE"/);
      expect(cardValue(html, key), key).toBe("commodityWorkspace.unavailableWord"); // the word alone: no number, no unit
      // no such number anywhere in the rendered card (its text, markup aside) — the four quote-card labels and keys carry no digit
      expect(card.replace(/<[^>]+>/g, ""), key).not.toMatch(/\d/);
      expect(card, key).not.toContain('data-provenance-derived="true"'); // and no DERIVED qualifier beside it
    }
    // positive control: the same bundle with its DELAYED state shows the number and its unit
    expect(cardValue(renderView({ phase: "ready", bundle: gold }), "referencePrice")).toBe(`${fmt(gold.quote.ltp!)} ${GOLD_INSTRUMENT.unit}`);
  });
});

describe("the derived spot fallback links to its quote evidence (C1/C34)", () => {
  const mcxInstrument = resolveCommodityInstrument("GOLDMCX")!;
  const mcxRender = (over: Partial<React.ComponentProps<typeof CommodityWorkspaceView>> = {}) =>
    renderView({ symbol: "GOLDMCX", instrument: mcxInstrument, phase: "ready", bundle: goldmcx, ...over });

  it("the MCX fixture is a SERVED bundle: a DERIVED quote with an observation time, and no spot section (the defect's precondition)", () => {
    expect(goldmcxHttp).toBe(200);
    expect(goldmcx.quote).toMatchObject({ status: "DELAYED", value_type: "derived" });
    expect(goldmcx.quote.ltp).not.toBeNull();
    expect(goldmcx.unavailable.spot).toBeUndefined();
  });

  it("an MCX row: the spot card shows the derived quote under the QUOTE evidence key — whose records carry the value and the derivation lineage", () => {
    // static markup escapes the apostrophe in "registry's"
    const html = mcxRender().replace(/&#x27;/g, "'");
    const spot = cardHtml(html, "spot");
    expect(spot).toContain('data-evidence="commodities:GOLDMCX:quote"');
    expect(spot).not.toContain("curve.spot");
    expect(cardValue(html, "spot")).toBe(`${fmt(goldmcx.quote.ltp!)} ${goldmcx.quote.unit}`);
    expect(spot).toContain(goldmcx.quote.derivation!); // the lineage under the number
    // the key substantiates the number it sits under
    const { group, records } = recordsForEvidenceKey(goldmcx, "GOLDMCX", "commodities:GOLDMCX:quote");
    expect(group).toBe("quote");
    const ltp = records.find((r) => r.metric_id === "quote.ltp")!;
    expect(ltp.value).toBe(goldmcx.quote.ltp);
    expect(ltp.value).not.toBeNull();
    expect(ltp.derivation.kind).toBe("DERIVED");
    expect(ltp.limitations.join(" ")).toContain("derived from two Yahoo legs");
    // the key the card used to carry substantiated nothing: a null UNAVAILABLE record
    expect(recordsForEvidenceKey(goldmcx, "GOLDMCX", "commodities:GOLDMCX:curve.spot").records.map((r) => [r.metric_id, r.value, r.status]))
      .toEqual([["curve.spot", null, "UNAVAILABLE"]]);
  });

  it("a continuous row keeps the class rule: its spot card links to curve.spot — the explicit Unavailable record with the reason", () => {
    const spot = cardHtml(renderView({ phase: "ready", bundle: gold }), "spot");
    expect(spot).toContain('data-evidence="commodities:GOLD:curve.spot"');
    expect(spot).not.toContain('data-evidence="commodities:GOLD:quote"');
    expect(spot).toContain(gold.unavailable.spot!.reason);
    expect(cardValue(renderView({ phase: "ready", bundle: gold }), "spot")).toBe("commodityWorkspace.unavailableWord");
  });

  it("the chart panel's Spot mode on an MCX row: the derived line with an Inspect control bound to the quote key; a continuous row's panel carries no control", () => {
    // static markup escapes the apostrophe in "registry's"
    const panel = modePanel(mcxRender({ mode: "spot" }), "Spot").replace(/&#x27;/g, "'");
    expect(panel).toContain("commodityWorkspace.spotDerived");
    expect(panel).toContain(`${fmt(goldmcx.quote.ltp!)} ${goldmcx.quote.unit} · ${goldmcx.quote.derivation}`);
    // the control this test is about: bound to the QUOTE key, the records that carry the number and its lineage
    expect(panel).toContain(`data-evidence="commodities:GOLDMCX:quote"`);
    expect(panel).toContain(">commodityWorkspace.inspect</button>");
    expect(panel).not.toContain("curve.spot");
    const continuous = modePanel(renderView({ phase: "ready", mode: "spot", bundle: gold }), "Spot");
    expect(continuous).toContain(gold.unavailable.spot!.reason);
    expect(continuous).not.toContain("data-evidence");
  });
});

describe("the page component — identity header, anchors, research modules", () => {
  const GOLD = COMMODITIES.find((c) => c.symbol === "GOLD")!;
  const instrument = {
    instrument_id: "GOLD", symbol: "GOLD", name: "Gold", category: GOLD.category, unit: GOLD.unit, currency: currencyForUnit(GOLD.unit),
    instrument_kind: "continuous_front_month_future" as const, yahoo_instrument: "GC=F", requires_cents_normalisation: false,
  };
  const render = (over: Partial<React.ComponentProps<typeof CommodityDetailClient>> = {}) =>
    renderToStaticMarkup(React.createElement(CommodityDetailClient, { commodity: GOLD, instrument, ...over }));

  it("wraps the page in `.asset-native-workspace`; the identity header `.asset-ws-hero` carries the page's ONE <h1> — the instrument name — and the sub-line, with one breadcrumb", () => {
    const html = render();
    expect(html).toContain('class="asset-native-workspace');
    expect(html).toMatch(/<header class="asset-ws-hero"[^>]*>/);
    expect(html).toMatch(/<h1 class="asset-ws-name">[\s\S]*?Gold[\s\S]*?<span class="cw-sym">GOLD<\/span>/);
    // one page identity: exactly one h1, and no eyebrow repeating the breadcrumb
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    expect(html).not.toContain("cw-eyebrow");
    expect(html).not.toContain("INSTRUMENT RESEARCH");
    // the breadcrumb and the back link share one row
    expect(html).toMatch(/<div class="cw-head"><nav class="cw-crumb"[\s\S]*?<a class=\"sdw-btn sdw-back\" href=\"\/commodities\">← Back to Commodities<\/a><\/div>/);
    expect(html).toMatch(/Continuous front-month future · \$\/oz · USD · Yahoo continuous contract GC=F/);
    expect(html).toContain("← Back to Commodities");
    expect(html).toContain('href="/commodities"');
    expect(html).toContain('data-testid="commodity-price-state"');
    expect(html).toContain('data-testid="commodity-workspace-value"');
    expect(html).toContain('id="cw-sec-chart"');
    expect(html).toContain('id="cw-sec-research"');
    expect(html).toContain('id="cw-sec-evidence"');
    expect(html).toContain('id="cw-sec-chat"');
  });

  it("the two change channels are two separate nodes with their own values (C36) and never one another", () => {
    const html = render();
    expect(html.match(/class="cw-change-pair"/g)).toHaveLength(2);
    expect(html).toContain("commodityWorkspace.changeAbs");
    expect(html).toContain("commodityWorkspace.changePct");
  });

  it("the legacy research modules are all reachable under the Research anchor, in order, with their pinned labels", () => {
    const html = render();
    for (const mark of ["Overview", "Technicals", "Rishi Wisdom", "Knowledge Graph", "RISHI INSIGHTS", "COMMODITY FUNDAMENTALS", "52-WEEK PRICE RANGE"]) {
      expect(html, mark).toContain(mark);
    }
    const research = html.indexOf('id="cw-sec-research"');
    expect(research).toBeGreaterThan(html.indexOf('id="cw-sec-chart"'));
    expect(html.indexOf('id="cw-sec-evidence"')).toBeGreaterThan(research);
    expect(html).not.toMatch(/&quot;\{/);
  });
});
