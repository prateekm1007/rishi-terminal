// stocks-unified-v2 — the server composer (lib/stocksUnified/server.ts) with
// every upstream DOWN, empty, coerced or too short (C5/C18: ugly paths first).
// Sources are injected through the `deps` seam; the registry (STOCKS) and the
// identity table are the real ones.
import { describe, it, expect, beforeEach } from "vitest";
import {
  resolveInstrument,
  canonicalInstrumentIndex,
  buildScreenerList,
  queryScreenerRows,
  buildSnippet,
  buildDossierBundle,
  buildBars,
  buildReplay,
  historyGate,
  clearStocksUnifiedCaches,
  type CanonicalInstrument,
} from "@/lib/stocksUnified/server";
import type { ScreenerPickerRow } from "@/lib/transport/slimWire";
import type { PriceSeries } from "@/lib/stockDetail/ohlcv";
import { SU_CHAT_MESSAGE } from "@/lib/stocksUnified/contract";

const LUPIN_ID = "NSE:LUPIN:INE326A01037";
const NOW = Date.parse("2027-01-02T10:00:00Z");

function row(symbol: string, sector: string, pe: number | null, roe: number | null, mktcap = 1000, consensus: number | null = 50): ScreenerPickerRow {
  return { symbol, name: `${symbol} Ltd`, sector, consensus, category: "x", dataQuality: "seed", pe, roe, pb: null, mktcap, de: null, revcagr: 5 };
}

/** A synthetic-but-well-formed PriceSeries: n daily bars rising 100 → 100+n, warm_up prefix 5. */
function mkSeries(n: number, status: PriceSeries["status"] = "DELAYED"): PriceSeries {
  const idx = [...Array(n).keys()];
  const close = idx.map((i) => 100 + i);
  return {
    symbol: "LUPIN", provider_meta: null, yahoo_symbol: "LUPIN.NS", timeframe: "1Y", interval: "1wk", range: "1y",
    cadence: "weekly", adjustment_basis: "unadjusted", dividend_adjusted: false, adjustment_note: "",
    adjclose_parity: { present: false, last_adjclose: null, last_close: null, identical: null },
    warm_up: Math.min(5, n), visible_bars: n - Math.min(5, n), bars_dropped: 0,
    observed_at: NOW, fetched_at: NOW, source: "yahoo", status,
    timestamps: idx.map((i) => NOW - (n - i) * 86_400_000), open: close, high: close.map((c) => c + 1), low: close.map((c) => c - 1),
    close, volume: idx.map(() => 1000), freshness: { state: status, expires_at: null }, limitations: [],
  };
}

function mkBundle(series: PriceSeries | null) {
  if (!series) {
    return {
      httpStatus: 503, cacheControl: "no-store" as const,
      bundle: { price_series: { ...mkSeries(0), status: "UNAVAILABLE" as const, unavailable_reason: "yahoo chart timeout" as const }, quote: {}, range: {}, evidence: [] },
    };
  }
  return {
    httpStatus: 200, cacheControl: "s-maxage=60, stale-while-revalidate=300" as const,
    bundle: {
      price_series: series,
      quote: { ltp: 2114.2, observed_at: NOW, absolute_change: -42.9, percentage_change: -1.99 },
      range: { low_52w: 1892.9, high_52w: 2529.5, range_position_pct: 34.3 },
      evidence: [{ metric_id: "quote.ltp", value: 2114.2, source: "Yahoo Finance chart API", status: "DELAYED", valueType: "observed", observationAge: new Date(NOW).toISOString(), limitations: [], derivation: { kind: "DIRECT" } }],
    },
  };
}

const down = { peekQuotes: async () => { throw new Error("supabase down"); }, readSession: async () => { throw new Error("store down"); } };
const empty = { peekQuotes: async () => ({}), readSession: async () => null };
const lupin = (): CanonicalInstrument => {
  const r = resolveInstrument(LUPIN_ID);
  if (!r.ok) throw new Error("fixture: LUPIN must resolve");
  return r.instrument;
};

beforeEach(clearStocksUnifiedCaches);

describe("canonical instrument resolution (C34: identity, never a bare ticker)", () => {
  it("resolves the canonical id and exposes the official identity", () => {
    const r = resolveInstrument(LUPIN_ID);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.instrument.symbol).toBe("LUPIN");
      expect(r.instrument.name).toBe("Lupin Limited");
      expect(r.instrument.identity_status).toBe("OFFICIAL");
      expect(r.instrument.exchange).toBe("NSE");
    }
  });
  it("refuses a bare ticker with 400 and an unknown id with 404", () => {
    expect(resolveInstrument("LUPIN")).toMatchObject({ ok: false, status: 400 });
    expect(resolveInstrument("NSE:LUPIN:INE326A01099")).toMatchObject({ ok: false, status: 404 });
    expect(resolveInstrument("nse:lupin:ine326a01037")).toMatchObject({ ok: false, status: 404 });
  });
  it("indexes every registry symbol exactly once", () => {
    const idx = canonicalInstrumentIndex();
    expect(idx.size).toBeGreaterThan(800);
    expect(idx.get(LUPIN_ID)?.symbol).toBe("LUPIN");
  });
});

describe("§3A screener list", () => {
  const all = [row("AAA", "Pharma", 10, 20, 5000, 80), row("BBB", "IT Services", null, 30, 200, 90), row("CCC", "Pharma", 400, 15, 100, null)];

  it("serves rows with every price Unavailable when the quote cache is DOWN (C18 — no throw, no number)", async () => {
    const res = await buildScreenerList({ maxPe: null, minRoe: null, max52: null, sector: "all", q: "", sort: "mktCap", order: "desc", page: 1, limit: 50 }, { ...down, allRows: async () => all, nowMs: NOW });
    expect(res.total).toBe(3);
    for (const r of res.rows) {
      expect(r.price).toBeNull();
      expect(r.freshness).toBe("UNAVAILABLE");
      expect(r.value_type).toBe("Unavailable");
    }
    expect(res.rows[0].symbol).toBe("AAA"); // mktCap desc
    expect(res.sectors).toEqual([{ key: "IT Services", count: 1 }, { key: "Pharma", count: 2 }]);
  });

  it("filters by sector and text, sorts with nulls last, and slices the page", () => {
    const pharma = queryScreenerRows(all, { maxPe: null, minRoe: null, max52: null, sector: "Pharma", q: "", sort: "pe", order: "asc", page: 1, limit: 10 });
    expect(pharma.map((r) => r.symbol)).toEqual(["AAA", "CCC"]);
    const search = queryScreenerRows(all, { maxPe: null, minRoe: null, max52: null, sector: "all", q: "bbb", sort: "mktCap", order: "desc", page: 1, limit: 10 });
    expect(search.map((r) => r.symbol)).toEqual(["BBB"]);
    const page = queryScreenerRows(all, { maxPe: null, minRoe: null, max52: null, sector: "all", q: "", sort: "roe", order: "desc", page: 2, limit: 2 });
    expect(page.map((r) => r.symbol)).toEqual(["CCC"]);
  });

  it("v9 sliders bound the FULL universe before the page is cut (§3.2)", () => {
    expect(queryScreenerRows(all, { sector: "all", q: "", sort: "mktCap", order: "desc", page: 1, limit: 10, maxPe: 30, minRoe: null, max52: null }).map((r) => r.symbol)).toEqual(["AAA"]);
    expect(queryScreenerRows(all, { sector: "all", q: "", sort: "mktCap", order: "desc", page: 1, limit: 10, maxPe: null, minRoe: 20, max52: null }).map((r) => r.symbol)).toEqual(["AAA", "BBB"]);
  });

  it("max 52W position with no observed 52-week range leaves no row — the honest answer, never a guess", async () => {
    const res = await buildScreenerList({ sector: "all", q: "", sort: "mktCap", order: "desc", page: 1, limit: 50, maxPe: null, minRoe: null, max52: 80 }, { ...empty, allRows: async () => all, nowMs: NOW });
    expect(res.total).toBe(0);
    expect(res.rows).toEqual([]);
  });

  it("reports filtered medians over the whole filtered set with each column's coverage (§3.4, C36)", async () => {
    const res = await buildScreenerList({ sector: "all", q: "", sort: "mktCap", order: "desc", page: 1, limit: 1, maxPe: null, minRoe: null, max52: null }, { ...empty, allRows: async () => all, nowMs: NOW });
    expect(res.rows).toHaveLength(1); // the page is one row …
    expect(res.filtered_medians.rows).toBe(3); // … but the median covers all three
    // medians run over the OBSERVED values only: P/E 10 and 400 → 205 (BBB's null is not a 0)
    expect(res.filtered_medians).toMatchObject({ pe: 205, roe: 20, pos52: null, observed: { price: 0, pe: 2, roe: 3, pos52: 0 } });
    expect(res.filtered_medians.price).toBeNull();
  });
});

describe("§3B snippet — never a vendor fetch", () => {
  it("renders an Unavailable quote and seed-labelled metrics when the cache is down", async () => {
    const s = await buildSnippet(lupin(), { ...down, overlay: async () => new Map(), nowMs: NOW });
    expect(s.quote.freshness).toBe("UNAVAILABLE");
    expect(s.quote.value).toBeNull();
    expect(s.metrics.state).toBe("seed");
    expect(s.deck).toMatch(/No cached price observation for LUPIN/);
    expect(s.deck).toMatch(/illustrative seed data/);
    expect(s.capabilities.hasChart).toBe(true);
    expect(s.capabilities.timeframesVerified).toBe(false);
    expect(s.capabilities.hasFinancials).toBeNull();
    expect(s.capabilities.hasPeers).toBe(true);
  });

  it("reads an observed price from the cache and labels it by the repo's one quote rule", async () => {
    const s = await buildSnippet(lupin(), {
      ...empty,
      overlay: async () => new Map(),
      nowMs: NOW,
      peekQuotes: async () => ({ LUPIN: { price: 2111.2, change: -0.14, changeAbs: -3, volume24h: 497803, source: "yahoo", observedAt: new Date(NOW - 7 * 3_600_000).toISOString() } }),
    });
    expect(s.quote.value).toBe(2111.2);
    expect(s.quote.chgPct).toBe(-0.14);
    expect(s.quote.prevClose).toBe(2114.2);
    expect(s.quote.freshness).toBe("STALE"); // 7 h old is outside the 30-minute fresh window
    expect(s.deck).toMatch(/₹2,111\.20/);
  });
});

describe("§3C dossier bundle — every sub-source failing on its own", () => {
  clearStocksUnifiedCaches();

  it("Yahoo down: chart Unavailable, no timeframes, chat disabled — fundamentals/financials/peers still served", async () => {
    const { bundle, complete } = await buildDossierBundle(lupin(), {
      ...empty, overlay: async () => new Map(), nowMs: NOW,
      buildBundle: async () => mkBundle(null) as never,
      fetchSeries: async () => { throw new Error("yahoo down"); },
      quarterly: async () => ({ symbol: "LUPIN", source: "screener", quarters: [{ period: "Dec '25", revenue: 1, netProfit: 1181, opm: 26 }, { period: "Mar '26", revenue: 1, netProfit: 1469, opm: 27 }, { period: "Jun '26", revenue: 1, netProfit: 1417, opm: 26 }, { period: "Sep '26", revenue: 1, netProfit: 1155, opm: 26 }] }),
      shareholding: async () => ({ symbol: "LUPIN", source: "screener", history: [{ period: "Sep 2026", promoter: 46.8, fii: 23.3, dii: 23.8, public: 6.1 }] }),
    });
    expect(complete).toBe(false);
    expect(bundle.chart.status).toBe("UNAVAILABLE");
    expect(bundle.chart.unavailable_reason).toMatch(/yahoo chart timeout/);
    expect(bundle.chart.by_timeframe).toEqual({});
    expect(bundle.chart.anchoredBars).toEqual([]);
    expect(bundle.capabilities.timeframes).toEqual([]);
    expect(bundle.capabilities.chatEnabled).toBe(false);
    expect(bundle.financials?.quarters).toHaveLength(4);
    expect(bundle.financials?.status).toBe("DELAYED");
    expect(bundle.financials?.qoqProfit).toBe("-18.5%");
    expect(bundle.shareholding?.promoter).toBe(46.8);
    expect(bundle.fundamentals.freshness).toBe("SIMULATED");
    expect(bundle.quote.value).toBeNull();
  });

  it("a failed quarterly scrape withholds the series with a reason; a coerced-zero shareholding row is withheld whole", async () => {
    const { bundle } = await buildDossierBundle(lupin(), {
      ...empty, overlay: async () => new Map(), nowMs: NOW,
      buildBundle: async () => mkBundle(null) as never,
      quarterly: async () => null,
      shareholding: async () => ({ symbol: "LUPIN", source: "screener", history: [{ period: "Sep 2026", promoter: 46.8, fii: 23.3, dii: 30.0, public: 0 }] }),
    });
    expect(bundle.financials?.status).toBe("UNAVAILABLE");
    expect(bundle.financials?.quarters).toEqual([]);
    expect(bundle.financials?.note).toMatch(/unavailable/i);
    expect(bundle.shareholding).toBeNull();
  });

  it("Yahoo up: all four timeframes verified, bars carry sma20 + vwap, the self peer row equals the hero quote", async () => {
    const { bundle, complete } = await buildDossierBundle(lupin(), {
      nowMs: NOW,
      overlay: async () => new Map(),
      peekQuotes: async () => ({}),
      readSession: async () => null,
      buildBundle: async () => mkBundle(mkSeries(40)) as never,
      fetchSeries: async ({ timeframe }) => mkSeries(40 + SU_LEN[timeframe]),
      quarterly: async () => null,
      shareholding: async () => null,
    });
    expect(complete).toBe(true);
    expect(bundle.capabilities.timeframes).toEqual(["1M", "3M", "1Y", "5Y"]);
    expect(bundle.chart.default_timeframe).toBe("1Y");
    expect(bundle.chart.anchoredBars).toHaveLength(35);
    const last = bundle.chart.anchoredBars[bundle.chart.anchoredBars.length - 1];
    expect(last.sma20).not.toBeNull();
    expect(last.vwap).not.toBeNull();
    expect(bundle.chart.by_timeframe["1Y"]?.gap).toMatch(/^(Above|Below) by /);
    expect(bundle.sma20).not.toBeNull();
    // the bundle's own Yahoo quote (no cache/session observation) is the hero AND the self row
    expect(bundle.quote.value).toBe(2114.2);
    expect(bundle.quote.low52).toBe(1892.9);
    expect(bundle.quote.pos52).toBe(34.3);
    const self = bundle.peers.find((p) => p.id === LUPIN_ID);
    expect(self?.price).toBe(2114.2);
    expect(bundle.peers_comparable).toBe(true);
    // seed data → no invented wisdom scores or personas (FD-36)
    expect(bundle.rishi.wisdom.scores).toEqual([]);
    expect(bundle.rishi.persona_rows).toEqual([]);
    expect(bundle.rishi.status).toBe("UNAVAILABLE");
    expect(bundle.evidence.some((e) => e.section === "Chart" && e.metric === "quote.ltp")).toBe(true);
  });

  it("one timeframe returning a single bar is omitted while the others stay", async () => {
    const { bundle } = await buildDossierBundle(lupin(), {
      nowMs: NOW + 61_000, overlay: async () => new Map(), peekQuotes: async () => ({}), readSession: async () => null,
      buildBundle: async () => mkBundle(mkSeries(40)) as never,
      fetchSeries: async ({ timeframe }) => (timeframe === "1M" ? mkSeries(6) : mkSeries(40)),
      quarterly: async () => null, shareholding: async () => null,
    });
    expect(bundle.capabilities.timeframes).toEqual(["3M", "1Y", "5Y"]);
  });
});
const SU_LEN: Record<string, number> = { "1M": 1, "3M": 2, "1Y": 3, "5Y": 4 };

describe("§3D bars / §3E replay / §3F chat gate", () => {
  it("bars: fewer than two visible bars is UNAVAILABLE with no rows", async () => {
    const r = await buildBars(lupin(), "1M", { fetchSeries: async () => mkSeries(6), nowMs: NOW });
    expect(r.status).toBe("UNAVAILABLE");
    expect(r.bars).toEqual([]);
    expect(r.unavailable_reason).toBe("No usable OHLCV bars for this timeframe"); // a withheld timeframe says why
  });
  it("bars: a throwing fetcher is UNAVAILABLE, never a throw", async () => {
    const r = await buildBars(lupin(), "1Y", { fetchSeries: async () => { throw new Error("boom"); }, nowMs: NOW });
    expect(r.status).toBe("UNAVAILABLE");
  });
  it("bars: a healthy series returns row-wise OHLCV with overlays", async () => {
    const r = await buildBars(lupin(), "1Y", { fetchSeries: async () => mkSeries(40), nowMs: NOW });
    expect(r.status).toBe("DELAYED");
    expect(r.bars).toHaveLength(35);
    expect(r.bars[0]).toMatchObject({ o: 105, h: 106, l: 104, c: 105, v: 1000 });
  });
  it("replay: upstream down → unavailable with no rows", async () => {
    const r = await buildReplay(lupin(), { fetchBaseBars: async () => { throw new Error("yahoo down"); }, nowMs: NOW });
    expect(r.source).toBe("unavailable");
    expect(r.rows).toEqual([]);
  });
  it("replay: fully-elapsed bars become scale-free rows", async () => {
    const bar = (ts: number, label: string, c: number, v: number) => ({ ts, label, o: c, h: c + 1, l: c - 1, c, v });
    const r = await buildReplay(lupin(), {
      nowMs: NOW,
      fetchBaseBars: async ({ fromMs }) => ({ bars: [bar(fromMs + 5 * 60_000, "09:15", 100, 100), bar(fromMs + 15 * 60_000, "09:25", 102, 300), bar(fromMs + 25 * 60_000, "09:35", 101.5, 150)], fetchedAtMs: NOW }),
    });
    expect(r.source).toBe("delayed");
    expect(r.rows.length).toBeGreaterThanOrEqual(1);
  });
  it("chat gate: no verified history → 422 INSUFFICIENT_HISTORY (§3F, server-side)", async () => {
    clearStocksUnifiedCaches();
    const g = await historyGate(lupin(), {
      ...empty, overlay: async () => new Map(), nowMs: NOW + 120_000,
      buildBundle: async () => mkBundle(null) as never, fetchSeries: async () => { throw new Error("down"); },
      quarterly: async () => null, shareholding: async () => null,
    });
    expect(g).toEqual({ allowed: false, status: 422, body: { error: "INSUFFICIENT_HISTORY", message: SU_CHAT_MESSAGE } });
  });
});
