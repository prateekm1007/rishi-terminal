'use client';

// components/stock/workspace/LwcCandleChart.tsx — v8.8 Stock Detail workspace.
//
// The candlestick renderer for the chart-first workspace (founder order), on the
// SAME import surface as components/stock/LwcSeriesChart.tsx (tradingview/
// lightweight-charts v5, already a dependency — no package added). This file
// is imported only by ChartWorkspace, which is itself a next/dynamic ssr:false
// chunk — the library never enters the first-load bundle (C9 paired guard).
//
// Licence condition (upstream README, the LwcSeriesChart adoption record):
// the chart carries the built-in TradingView attribution logo
// (LayoutOptions.attributionLogo — "will satisfy the link requirement"); the
// NOTICE text and the tradingview.com link render in the chart card footer.
//
// One snapshot (lib/stockDetail/client/chartSnapshot.ts): every pane is fed
// from the SAME ChartSnapshot the HUD and the rail read, so the last point of
// a pane and the rail value can never disagree. A null indicator point
// (warm-up) is whitespace data — the line breaks there; it never drops to 0.
//
// Accessible route (spec §09): the container names the chart and everything it
// mounts is presentational to assistive technology; the sibling <details> data
// table + previous/next controls (ChartWorkspace) inspect bars without hover or
// a pointer. Nothing here is reachable only by mouse.

import { useEffect, useRef } from 'react';
import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  type IChartApi,
  type MouseEventParams,
  type Time,
  type UTCTimestamp,
  type WhitespaceData,
} from 'lightweight-charts';
import { toChartTimestamp } from '../../../lib/priceChartContract';
import type { ChartSnapshot } from '../../../lib/stockDetail/client/chartSnapshot';

export type ChartMode = 'candlestick' | 'area';

export interface ChartOverlays {
  sma20: boolean;
  bollinger: boolean;
  vwap: boolean;
}

interface Props {
  snapshot: ChartSnapshot;
  mode: ChartMode;
  overlays: ChartOverlays;
  /** The label assistive technology announces for the chart region. */
  ariaLabel: string;
  /** A bar was selected by pointer or keyboard on the chart (visible-bar index). */
  onSelectBar?: (index: number) => void;
}

type LinePoint = { time: UTCTimestamp; value: number } | WhitespaceData<Time>;
type Candle = { time: UTCTimestamp; open: number; high: number; low: number; close: number };

const timeOf = (ms: number): UTCTimestamp => toChartTimestamp(ms) as UTCTimestamp;

function lineData(values: readonly (number | null)[], times: readonly number[]): LinePoint[] {
  return values.map((v, i) => (v === null ? { time: timeOf(times[i]!) } : { time: timeOf(times[i]!), value: v }));
}

/** The design tokens as chart colours (theme-aware); the fallbacks only apply if a token is unset. */
function palette() {
  const tokens = getComputedStyle(document.documentElement);
  const read = (name: string, fallback: string) => tokens.getPropertyValue(name).trim() || fallback;
  return {
    up: read('--accent', '#047857'),
    down: read('--neg-fg', '#B91C1C'),
    sma: read('--info-cyan', '#0E7490'),
    band: read('--warn-fg', '#92400E'),
    vwap: read('--text-secondary', '#94A3B8'),
    text: read('--text-muted', '#94A3B8'),
    grid: read('--border-subtle', 'rgba(148,163,184,0.12)'),
  };
}

/** Pane stretch factors: price 50 %, volume 14 %, RSI 18 %, MACD 18 %. */
const STRETCH: readonly (readonly [number, number])[] = [[0, 0.5], [1, 0.14], [2, 0.18], [3, 0.18]];

export function LwcCandleChart({ snapshot, mode, overlays, ariaLabel, onSelectBar }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  // The parent passes a fresh arrow each render; the chart's effect reads the
  // latest through a ref so it does not re-create on every parent re-render.
  const selectRef = useRef(onSelectBar);
  useEffect(() => {
    selectRef.current = onSelectBar;
  }, [onSelectBar]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || snapshot.bars.length === 0) return;
    const c = palette();
    const times = snapshot.bars.map((b) => b.time);
    const hidden = { priceLineVisible: false, lastValueVisible: false };
    /** A 1px line on pane `pane` (an overlay or an oscillator line). */
    const line = (pane: number, color: string, lineStyle?: LineStyle) => chart.addSeries(LineSeries, { ...hidden, color, lineWidth: 1, ...(lineStyle === undefined ? {} : { lineStyle }) }, pane);
    const VOLUME = { type: 'volume' } as const;

    const chart: IChartApi = createChart(container, {
      width: container.clientWidth,
      height: container.clientHeight,
      layout: {
        attributionLogo: true,
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: c.text,
        fontFamily: 'JetBrains Mono, monospace',
        fontSize: 10,
      },
      grid: { vertLines: { color: c.grid }, horzLines: { color: c.grid } },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderVisible: false },
      timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false },
      handleScroll: true,
      handleScale: true,
    });

    // ── pane 0 · price: candles or area, then the overlay toggles ──
    if (mode === 'candlestick') {
      const candles: Candle[] = snapshot.bars.map((b) => ({ time: timeOf(b.time), open: b.open, high: b.high, low: b.low, close: b.close }));
      chart.addSeries(CandlestickSeries, { ...hidden, upColor: c.up, downColor: c.down, borderUpColor: c.up, borderDownColor: c.down, wickUpColor: c.up, wickDownColor: c.down, borderVisible: true }, 0).setData(candles);
    } else {
      const closes: LinePoint[] = snapshot.bars.map((b) => ({ time: timeOf(b.time), value: b.close }));
      chart.addSeries(AreaSeries, { ...hidden, lineColor: c.up, topColor: 'rgba(148,163,184,0.18)', bottomColor: 'rgba(148,163,184,0.01)', lineWidth: 2 }, 0).setData(closes);
    }
    if (overlays.sma20) {
      line(0, c.sma).setData(lineData(snapshot.sma20, times));
    }
    if (overlays.bollinger) {
            line(0, c.band).setData(lineData(snapshot.bollinger.upper, times));
      line(0, c.band, LineStyle.Dashed).setData(lineData(snapshot.bollinger.middle, times));
      line(0, c.band).setData(lineData(snapshot.bollinger.lower, times));
    }
    if (overlays.vwap) {
      chart.addSeries(LineSeries, { ...hidden, color: c.vwap, lineWidth: 2, lineStyle: LineStyle.LargeDashed }, 0).setData(lineData(snapshot.vwap, times));
    }

    // ── pane 1 · volume, coloured by its bar's direction ──
    chart.addSeries(HistogramSeries, { ...hidden, priceFormat: VOLUME }, 1).setData(
      snapshot.bars.map((b, i) => ({ time: timeOf(b.time), value: snapshot.volume[i]!, color: b.close >= b.open ? `${c.up}99` : `${c.down}99` })),
    );

    // ── pane 2 · RSI(14) with Wilder's 70 / 30 levels ──
    const rsi = line(2, c.sma);
    rsi.setData(lineData(snapshot.rsi14, times));
    for (const price of [70, 30]) rsi.createPriceLine({ price, color: c.band, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: '' });

    // ── pane 3 · MACD(12, 26, 9): line, signal, histogram ──
    line(3, c.sma).setData(lineData(snapshot.macd.macd, times));
    line(3, c.band).setData(lineData(snapshot.macd.signal, times));
    chart.addSeries(HistogramSeries, { ...hidden, priceFormat: VOLUME }, 3).setData(
      snapshot.macd.histogram.map((v, i): LinePoint => (v === null ? { time: timeOf(times[i]!) } : { time: timeOf(times[i]!), value: v })),
    );

    for (const [pane, stretch] of STRETCH) chart.panes()[pane]?.setStretchFactor(stretch);
    // All the bars, with a few bars of margin on both sides: fitContent() puts bar 0
    // on the left canvas edge, where the year tick's label ("2026") is cut to "026".
    // The range is computed from the bar count — getVisibleLogicalRange() read
    // straight after fitContent() still reports the PRE-fit range (measured: the
    // series ended up squeezed into the right half of the plot).
    chart.timeScale().setVisibleLogicalRange({ from: -3.5, to: snapshot.bars.length + 2.5 });

    const onClick = (param: MouseEventParams<Time>) => {
      if (param.logical === undefined) return;
      const i = Math.round(param.logical as number);
      if (i >= 0 && i < snapshot.bars.length) selectRef.current?.(i);
    };
    chart.subscribeClick(onClick);

    const observer = new ResizeObserver(() => chart.applyOptions({ width: container.clientWidth, height: container.clientHeight }));
    observer.observe(container);

    return () => {
      observer.disconnect();
      chart.unsubscribeClick(onClick);
      chart.remove();
    };
  }, [snapshot, mode, overlays.sma20, overlays.bollinger, overlays.vwap]);

  return (
    // A named GROUP, never role="img": lightweight-charts mounts the TradingView
    // attribution <a> inside this element, and role="img" must not contain a
    // focusable descendant (axe nested-interactive, a11y-wcag). The canvases
    // carry no semantics; the accessible data is the <details> table below.
    <div
      ref={containerRef}
      role="group"
      aria-label={ariaLabel}
      data-chart="lwc-candles"
      style={{ position: 'absolute', inset: 0, cursor: 'crosshair' }}
    />
  );
}

export default LwcCandleChart;
