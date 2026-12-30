// components/stockDetail/LwcDetailChart.tsx — the v88 workspace chart
// renderer (feat/be61079d-…), imported DYNAMICALLY (ssr:false) by
// StockDetailWorkspace like components/stock/PriceChart does, so
// lightweight-charts stays out of the first-load bundle (C9 paired
// guard: the bundle ratchet baseline is untouched).
//
// Renderer only: every series arrives prepared by
// lib/stockDetail/chartSeries.ts (IST-shifted times, deduped seconds,
// nulls already skipped as line breaks). Panes: 0 = price (candles or
// area + SMA/Bollinger/VWAP overlays + volume histogram on its own
// scale), 1 = RSI(14), 2 = MACD(12,26,9). Crosshair hover reports the
// bar index up (the workspace HUD/table selection); the workspace's
// prev/next controls drive the crosshair back down via
// setCrosshairPosition. Attribution logo stays on (the library's
// Apache-2.0 licence condition, same as LwcSeriesChart).
"use client";

import { useEffect, useRef } from "react";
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
  type ISeriesApi,
  type SeriesType,
  type MouseEventParams,
  type UTCTimestamp,
} from "lightweight-charts";
import { toCandlePoints, toLinePoints, toVolumePoints } from "@/lib/stockDetail/chartSeries";
import type { DetailBar } from "@/lib/stockDetail/clientBundle";
import type { DetailChartMode, OverlayKey } from "./StockDetailWorkspaceView";

export interface LwcDetailChartProps {
  bars: readonly DetailBar[];
  sma20: readonly (number | null)[];
  bollinger: { upper: readonly (number | null)[]; middle: readonly (number | null)[]; lower: readonly (number | null)[] };
  rsi14: readonly (number | null)[];
  macd: { macd: readonly (number | null)[]; signal: readonly (number | null)[]; histogram: readonly (number | null)[] };
  vwap: readonly (number | null)[];
  mode: DetailChartMode;
  overlays: Record<OverlayKey, boolean>;
  selectedIndex: number | null;
  onSelectIndex: (index: number) => void;
}

export function LwcDetailChart(props: LwcDetailChartProps) {
  const { bars, sma20, bollinger, rsi14, macd, vwap, mode, overlays, selectedIndex, onSelectIndex } = props;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const mainSeriesRef = useRef<ISeriesApi<SeriesType> | null>(null);
  const hoverRef = useRef(onSelectIndex);
  useEffect(() => {
    hoverRef.current = onSelectIndex;
  }, [onSelectIndex]);

  const barsKey = `${bars.length}:${bars[0]?.timestamp ?? 0}:${bars[bars.length - 1]?.timestamp ?? 0}:${mode}:${overlays.volume}:${overlays.sma20}:${overlays.bollinger}:${overlays.vwap}`;

  useEffect(() => {
    const container = containerRef.current;
    if (!container || bars.length === 0) return;
    const tokens = getComputedStyle(document.documentElement);
    const accent = tokens.getPropertyValue("--accent").trim() || "#047857";
    const neg = tokens.getPropertyValue("--neg-fg").trim() || "#B91C1C";
    const text = tokens.getPropertyValue("--text-muted").trim() || "rgba(148,163,184,0.75)";

    const chart = createChart(container, {
      width: container.clientWidth,
      height: container.clientHeight,
      layout: {
        attributionLogo: true,
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: text,
        fontFamily: "JetBrains Mono, monospace",
        fontSize: 10,
      },
      grid: { vertLines: { color: "rgba(148,163,184,0.12)" }, horzLines: { color: "rgba(148,163,184,0.12)" } },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.06, bottom: overlays.volume ? 0.22 : 0.06 } },
      timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false },
    });
    chartRef.current = chart;

    const times = bars.map((b) => b.timestamp);
    const line = (values: readonly (number | null)[], color: string, pane = 0, dashed = false) => {
      const s = chart.addSeries(LineSeries, { color, lineWidth: dashed ? 1 : 2, lineStyle: dashed ? LineStyle.Dashed : LineStyle.Solid, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }, pane);
      s.setData(toLinePoints(times, values) as never);
      return s;
    };

    let main: ISeriesApi<SeriesType>;
    if (mode === "candles") {
      main = chart.addSeries(CandlestickSeries, {
        upColor: accent, downColor: neg, wickUpColor: accent, wickDownColor: neg, borderVisible: false,
      }, 0);
      main.setData(toCandlePoints(bars) as never);
    } else {
      main = chart.addSeries(AreaSeries, {
        lineColor: accent, topColor: "rgba(34,197,94,0.20)", bottomColor: "rgba(34,197,94,0.01)",
        lineWidth: 2, priceLineVisible: false, lastValueVisible: false,
      }, 0);
      main.setData(toCandlePoints(bars).map((c) => ({ time: c.time, value: c.close })) as never);
    }
    mainSeriesRef.current = main;

    if (overlays.volume) {
      // Dedicated overlay scale: on the shared right scale, volume values
      // (millions) would dwarf prices (thousands) and squash the candles.
      const vol = chart.addSeries(HistogramSeries, {
        priceScaleId: "vol", priceFormat: { type: "volume" }, lastValueVisible: false, priceLineVisible: false,
      }, 0);
      chart.priceScale("vol").applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
      vol.setData(toVolumePoints(bars).map((p) => ({ time: p.time, value: p.value, color: p.up ? "rgba(4,120,87,0.55)" : "rgba(185,28,28,0.55)" })) as never);
    }
    if (overlays.sma20) line(sma20, "#2563eb");
    if (overlays.bollinger) {
      line(bollinger.upper, "#9333ea");
      line(bollinger.middle, "#9333ea", 0, true);
      line(bollinger.lower, "#9333ea");
    }
    if (overlays.vwap) line(vwap, "#d97706", 0, true);

    line(rsi14, "#2563eb", 1);
    const hist = chart.addSeries(HistogramSeries, { lastValueVisible: false, priceLineVisible: false }, 2);
    hist.setData(toLinePoints(times, macd.histogram).map((p) => ({ time: p.time, value: p.value, color: p.value >= 0 ? "rgba(5,150,105,0.7)" : "rgba(220,38,38,0.7)" })) as never);
    line(macd.macd, "#059669", 2);
    line(macd.signal, "#dc2626", 2, true);

    const panes = chart.panes();
    if (panes[0]) panes[0].setStretchFactor(3.2);
    if (panes[1]) panes[1].setStretchFactor(1);
    if (panes[2]) panes[2].setStretchFactor(1.2);
    chart.timeScale().fitContent();

    const timeToIndex = new Map<number, number>();
    bars.forEach((b, i) => {
      const t = Math.floor(b.timestamp / 1000) + 19_800;
      if (!timeToIndex.has(t)) timeToIndex.set(t, i);
      else timeToIndex.set(t, i); // duplicate second: last bar wins, as plotted
    });
    const onMove = (param: MouseEventParams) => {
      if (param.time === undefined) return;
      const idx = timeToIndex.get(Number(param.time));
      if (idx !== undefined) hoverRef.current(idx);
    };
    chart.subscribeCrosshairMove(onMove);

    const observer = new ResizeObserver(() => {
      chart.applyOptions({ width: container.clientWidth, height: container.clientHeight });
    });
    observer.observe(container);

    return () => {
      observer.disconnect();
      chart.unsubscribeCrosshairMove(onMove);
      chartRef.current = null;
      mainSeriesRef.current = null;
      chart.remove();
    };
    // barsKey captures every input that changes the plotted data; the
    // arrays themselves are memoised by the container per bundle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [barsKey]);

  // Prev/next-bar controls drive the crosshair to the selected bar.
  useEffect(() => {
    const chart = chartRef.current;
    const main = mainSeriesRef.current;
    if (!chart || !main || selectedIndex === null) return;
    const bar = bars[selectedIndex];
    if (!bar) return;
    const time = (Math.floor(bar.timestamp / 1000) + 19_800) as UTCTimestamp;
    chart.setCrosshairPosition(bar.close, time, main);
  }, [selectedIndex, bars, barsKey]);

  // No role/aria-label here: lightweight-charts mounts focusable canvas
  // descendants, and axe flags focusable content inside role="img"
  // (nested-interactive / no-focusable-content, a11y smoke specs). The
  // section label + accessible data table carry the chart's semantics.
  return <div ref={containerRef} data-chart="lwc-detail" style={{ position: "absolute", inset: 0 }} />;
}
