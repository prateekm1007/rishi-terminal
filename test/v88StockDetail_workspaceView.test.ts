/**
 * V88 Stock Detail workspace VIEW — server-render assertions
 * (fail-first for feat/be61079d-v88-full-universe-equity-detail;
 * directive Part 3: chart-first workspace for EVERY supported equity,
 * honest unavailable states, no other symbol's numbers ever).
 *
 * The view is presentational: the container owns fetching. These tests
 * render it (react-dom/server, node env) with a fixture bundle and pin:
 *   1. Breadcrumb Stocks / SYMBOL + Back to Screener -> /stocks.
 *   2. All nine timeframe controls + Candles/Area + overlay toggles.
 *   3. Quote values from the bundle snapshot, abs and % kept separate.
 *   4. 52-week position (one computed value: text AND pin share it).
 *   5. Weekly cadence -> average volume honestly unavailable (the 20D
 *      average needs 20 DAILY observations, never the latest bar).
 *   6. Support/Resistance has no reproducible method in the bundle ->
 *      labelled Unavailable, never an invented level.
 *   7. Unavailable phase shows the reason and NO numbers at all.
 */
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
// The back link reads the saved screener context via useRouter on click;
// the server-render harness provides the App Router context mock.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: (href: string) => href, replace: () => null, back: () => null, prefetch: () => null }),
}));
import { StockDetailWorkspaceView } from "@/components/stockDetail/StockDetailWorkspaceView";
import type { StockDetailBundle } from "@/lib/stockDetail/bundle";

const NOW = Date.UTC(2026, 11, 30, 5, 30);
const ts = [0, 1, 2, 3, 4].map((i) => NOW - (4 - i) * 7 * 86_400_000);

function fixtureBundle(): StockDetailBundle {
  return {
    symbol: "TCS",
    instrument: { symbol: "TCS", company_name: "Tata Consultancy Services", exchange: "NSE", currency: "INR", instrument_type: "EQUITY", identifiers: { symbol: "TCS", yahoo_symbol: "TCS.NS", yahoo_meta_symbol: "TCS.NS" } },
    quote: { symbol: "TCS", status: "DELAYED", observed_at: ts[4], ltp: 2432.4, previous_close: 2400, absolute_change: 32.4, percentage_change: 1.35, limitations: [] },
    range: { symbol: "TCS", status: "DELAYED", low_52w: 2100, high_52w: 2800, as_of: ts[4], bars_used: 52, adjustment_basis: "split-adjusted", range_position_pct: 47.485714, limitations: [] },
    price_series: {
      symbol: "TCS", provider_meta: null, yahoo_symbol: "TCS.NS", timeframe: "1Y", interval: "1wk", range: "3y",
      cadence: "weekly", adjustment_basis: "split-adjusted", dividend_adjusted: false, adjustment_note: "", adjclose_parity: {},
      warm_up: 2, visible_bars: 3, bars_dropped: 0, observed_at: ts[4], fetched_at: NOW,
      source: "yahoo", status: "DELAYED", timestamps: ts,
      open: [2400, 2410, 2420, 2430, 2440], high: [2450, 2460, 2470, 2480, 2490], low: [2350, 2360, 2370, 2380, 2390],
      close: [2420, 2430, 2440, 2450, 2432.4], volume: [1000, 2000, 3000, 4000, 5000],
      freshness: { state: "DELAYED", expires_at: null }, limitations: [],
    } as never,
    technicals: {
      symbol: "TCS", timeframe: "1Y", status: "DELAYED", observed_at: ts[4], bars: 5,
      parameters: {} as never,
      series: {
        sma20: [null, null, 2401, 2411, 2421],
        bollinger: { upper: [null, null, 2500, 2510, 2520], middle: [null, null, 2401, 2411, 2421], lower: [null, null, 2300, 2310, 2320] },
        rsi14: [null, null, null, 50, 55.5],
        macd: { macd: [null, null, null, 1.5, 2.75], signal: [null, null, null, 1.25, 0.5], histogram: [null, null, null, 0.25, 2.25] },
        adx14: { adx: [null, null, null, null, 19.1], plus_di: [], minus_di: [] },
      },
      last_valid_value: { sma20: 2421, bollinger_upper: 2520, bollinger_middle: 2421, bollinger_lower: 2320, rsi14: 55.5, macd: 2.75, macd_signal: 0.5, macd_histogram: 2.25, adx14: 19.1, plus_di14: null, minus_di14: null },
      warm_up_policy: {} as never,
    } as never,
    evidence: [
      { symbol: "TCS", metric_id: "quote.ltp", value: 2432.4, unit: "INR", source: "Yahoo Finance chart API", limitations: [], status: "DELAYED", provenance: "yahoo", freshness: "delayed", valueType: "observed", cadence: "ok", derivation: { kind: "DIRECT", lineage: null }, observationAge: new Date(ts[4]!).toISOString(), expiry: 86_400_000 },
      { symbol: "TCS", metric_id: "technicals.rsi14", value: 55.5, unit: null, source: "Yahoo Finance chart API", limitations: [], status: "DELAYED", provenance: "yahoo", freshness: "delayed", valueType: "observed", cadence: "ok", derivation: { kind: "DERIVED", lineage: "Wilder RSI(14), last bar" }, observationAge: new Date(ts[4]!).toISOString(), expiry: 86_400_000 },
    ] as never,
    generated_at: new Date(NOW).toISOString(),
  } as unknown as StockDetailBundle;
}

type ViewProps = Parameters<typeof StockDetailWorkspaceView>[0];
function render(props: Partial<ViewProps>): string {
  const full: ViewProps = {
    symbol: "TCS",
    companyName: "Tata Consultancy Services",
    sector: "IT Services",
    identity: null,
    timeframe: "1Y",
    onTimeframeChange: vi.fn(),
    mode: "candles",
    onModeChange: vi.fn(),
    overlays: { volume: true, sma20: true, bollinger: true, vwap: true },
    onOverlayToggle: vi.fn(),
    phase: "ready",
    bundle: fixtureBundle(),
    unavailableReason: null,
    selectedIndex: null,
    onSelectBar: vi.fn(),
    onRetry: vi.fn(),
    chart: createElement("div", { "data-chart-slot": "1" }),
    ...props,
  };
  return renderToString(createElement(StockDetailWorkspaceView, full));
}

describe("StockDetailWorkspaceView (ready bundle)", () => {
  const html = render({});

  it("breadcrumb + back-to-screener", () => {
    expect(html).toContain('href="/stocks"');
    expect(html).toContain("Back to Screener");
    expect(html).toContain("TCS");
    expect(html).toContain("Tata Consultancy Services");
  });

  it("renders the server-supplied canonical identity line", () => {
    const withIdentity = render({
      identity: {
        instrumentId: "NSE:TCS:INE467B01029",
        isin: "INE467B01029",
        status: "OFFICIAL",
        source: "nse:equity_l:2026-10-01",
        listedOn: "2004-08-25",
        exchange: "NSE",
        exchangeSymbol: "TCS",
      },
    });
    expect(withIdentity).toContain("NSE:TCS:INE467B01029");
    expect(withIdentity).toContain("INE467B01029");
    expect(withIdentity).toContain("OFFICIAL");
  });

  it("all nine timeframe controls and chart mode toggles render", () => {
    for (const tf of ["1D", "1W", "1M", "3M", "6M", "1Y", "3Y", "5Y", "MAX"]) {
      expect(html).toContain(`>${tf}<`);
    }
    expect(html).toContain(">Candles<");
    expect(html).toContain(">Area<");
    expect(html).toContain("VWAP");
    expect(html).toContain("Bollinger");
  });

  it("quote snapshot: abs and % are separate fields, delay labelled", () => {
    expect(html).toContain("2,432.40");
    expect(html).toContain("+32.40");
    expect(html).toContain("+1.35%");
    expect(html).toContain("DELAYED");
  });

  it("52-week position shows the one computed value", () => {
    expect(html).toContain("47.5%"); // (2432.4-2100)/(2800-2100)*100 = 47.4857 -> 47.5 at 1dp
    expect(html).toContain("2,100");
    expect(html).toContain("2,800");
  });

  it("technical pulse reads the bundle last-valid values", () => {
    expect(html).toContain("55.5");  // RSI(14)
    expect(html).toContain("19.1");  // ADX(14)
  });

  it("weekly cadence: 20D average volume unavailable with its reason, latest bar separate", () => {
    expect(html).toContain("Latest bar volume");
    expect(html).toContain("5,000");
    expect(html).toContain("20 daily observations");
  });

  it("support/resistance is labelled unavailable (no invented levels)", () => {
    expect(html).toContain("Support / Resistance");
    const srAt = html.indexOf("Support / Resistance");
    expect(html.slice(srAt, srAt + 300)).toContain("Unavailable");
  });

  it("evidence entry points + accessible table + bar inspection controls exist", () => {
    expect(html).toContain("Quote evidence");
    expect(html).toContain("Technical evidence");
    expect(html).toContain("Accessible chart data table");
    expect(html).toContain('aria-label="Previous bar"');
    expect(html).toContain('aria-label="Next bar"');
  });
});

describe("StockDetailWorkspaceView (unavailable / loading)", () => {
  it("unavailable shows the reason and NO market numbers", () => {
    const html = render({ phase: "unavailable", bundle: null, unavailableReason: "upstream unavailable: timeout" });
    expect(html).toContain("Stock detail unavailable for TCS");
    expect(html).toContain("upstream unavailable: timeout");
    expect(html).not.toContain("2,432.40");
    expect(html).not.toContain("47.5%");
    expect(html).toContain("Retry");
  });

  it("loading shows identity progress and no numbers", () => {
    const html = render({ phase: "loading", bundle: null });
    expect(html).toContain("Loading TCS");
    expect(html).not.toContain("2,432.40");
  });
});
