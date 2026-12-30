"use client";

// components/stock/detail/LwcWorkspaceChart.tsx — the v8.8 chart workspace's
// price/volume chart on lightweight-charts (dynamically imported, so the
// library stays out of the page's first-load bundle, like LwcSeriesChart).
//
// Data integrity (v8.8 §06 OHLCV rule): candles are drawn only when the
// series is candle-capable (the provider disclosed a coherent open/high/low
// for every bar); a close-only or partially-capable series is drawn as an
// area line and the workspace says so. Warm-up indicator values are null
// and are not plotted (lightweight-charts skips whitespace data).
import { useEffect, useRef } from "react";
import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  createChart,
  type IChartApi,
  type UTCTimestamp,
  type CandlestickData,
  type LineData,
  type HistogramData,
} from "lightweight-charts";

import type { OhlcPoint } from "@/lib/history/yahooSeries";
import type { TimeframeIndicatorSet } from "@/lib/chart/timeframeIndicators";
import { toChartTimestamp } from "@/lib/priceChartContract";

export interface WorkspaceChartProps {
  points: OhlcPoint[];
  indicators: TimeframeIndicatorSet;
  /** True when every bar carries a coherent open/high/low. */
  candles: boolean;
  /** Whether the series' last change is positive (area colour). */
  positive: boolean;
  theme: string;
  /** Which overlays to plot. */
  overlays: { sma: boolean; bollinger: boolean; vwap: boolean };
  /** The bar under the crosshair (index into points) or null. */
  onHover: (index: number | null) => void;
}

function tokens(theme: string) {
  const root = getComputedStyle(document.documentElement);
  const read = (name: string, fallback: string) => root.getPropertyValue(name).trim() || fallback;
  void theme;
  return {
    up: read("--pos-fg", "#047857"),
    down: read("--neg-fg", "#b91c1c"),
    ink: read("--text-primary", "#0f172a"),
    muted: "rgba(148,163,184,0.75)",
    grid: "rgba(127,127,127,0.12)",
    overlay: "#7c3aed",
    band: "rgba(124,58,237,0.10)",
    vwap: "#0284c7",
  };
}

export function LwcWorkspaceChart({ points, indicators, candles, positive, theme, overlays, onHover }: WorkspaceChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  // The parent passes a fresh callback each render; keep the latest in a ref so
  // the chart effect does not re-create the chart on every parent render.
  const hoverRef = useRef(onHover);
  useEffect(() => {
    hoverRef.current = onHover;
  }, [onHover]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const c = tokens(theme);

    const chart: IChartApi = createChart(container, {
      width: container.clientWidth,
      height: container.clientHeight,
      layout: { attributionLogo: false, background: { type: ColorType.Solid, color: "transparent" }, textColor: c.muted, fontFamily: "JetBrains Mono, monospace", fontSize: 10 },
      grid: { vertLines: { color: c.grid }, horzLines: { color: c.grid } },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderVisible: false },
      timeScale: { borderVisible: false, timeVisible: points.length > 0 && points[points.length - 1].t - points[0].t < 7 * 86_400_000 },
    });

    // Ascending, unique per second: the LAST observation for a timestamp wins.
    const bySecond = new Map<number, OhlcPoint>();
    for (const p of points) bySecond.set(toChartTimestamp(p.t), p);
    const ordered = [...bySecond.entries()].sort((a, b) => a[0] - b[0]);
    const indexByTime = new Map(ordered.map(([t], i) => [t, i]));

    // Warm-up bars (null) are not plotted at all — nothing is drawn for them.
    const line = (series: Array<number | null>): LineData[] => {
      const out: LineData[] = [];
      ordered.forEach(([t], i) => {
        const v = series[i];
        if (v !== null) out.push({ time: t as UTCTimestamp, value: v });
      });
      return out;
    };

    if (candles) {
      const cs = chart.addSeries(CandlestickSeries, {
        upColor: c.up, downColor: c.down, borderUpColor: c.up, borderDownColor: c.down, wickUpColor: c.up, wickDownColor: c.down,
        priceLineVisible: false, lastValueVisible: false,
      });
      cs.setData(ordered.map(([t, p]) => ({ time: t as UTCTimestamp, open: p.o as number, high: p.h as number, low: p.l as number, close: p.v }) as CandlestickData));
    } else {
      const a = chart.addSeries(AreaSeries, {
        lineColor: positive ? c.up : c.down,
        topColor: positive ? "rgba(34,197,94,0.20)" : "rgba(239,68,68,0.20)",
        bottomColor: "rgba(148,163,184,0.01)",
        lineWidth: 2 as const, priceLineVisible: false, lastValueVisible: false,
      });
      a.setData(ordered.map(([t, p]) => ({ time: t as UTCTimestamp, value: p.v })));
    }

    if (overlays.sma) chart.addSeries(LineSeries, { color: c.overlay, lineWidth: 1 as const, priceLineVisible: false, lastValueVisible: false, title: "SMA 20" }).setData(line(indicators.sma20));
    if (overlays.bollinger) {
      const common = { color: c.overlay, lineWidth: 1 as const, priceLineVisible: false, lastValueVisible: false };
      chart.addSeries(LineSeries, { ...common, title: "BB upper" }).setData(line(indicators.bollingerUpper));
      chart.addSeries(LineSeries, { ...common, lineStyle: 2, title: "BB mid" }).setData(line(indicators.bollingerMiddle));
      chart.addSeries(LineSeries, { ...common, title: "BB lower" }).setData(line(indicators.bollingerLower));
    }
    if (overlays.vwap) chart.addSeries(LineSeries, { color: c.vwap, lineWidth: 1 as const, lineStyle: 3 as const, priceLineVisible: false, lastValueVisible: false, title: "VWAP" }).setData(line(indicators.vwap));

    // Volume: the provider's disclosed volume per bar; bars without it are whitespace.
    const volume = chart.addSeries(HistogramSeries, { priceFormat: { type: "volume" }, priceScaleId: "vol", priceLineVisible: false, lastValueVisible: false });
    chart.priceScale("vol").applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
    const volumeBars: HistogramData[] = [];
    ordered.forEach(([t, p], i) => {
      // A bar without a disclosed volume contributes no bar (never a zero-height bar).
      if (p.vol === undefined) return;
      volumeBars.push({ time: t as UTCTimestamp, value: p.vol, color: i > 0 && p.v < ordered[i - 1][1].v ? "rgba(239,68,68,0.45)" : "rgba(34,197,94,0.45)" });
    });
    volume.setData(volumeBars);

    chart.subscribeCrosshairMove((param) => {
      if (!param.time) {
        hoverRef.current(null);
        return;
      }
      const t = param.time as unknown;
      hoverRef.current(typeof t === "number" ? (indexByTime.get(t) ?? null) : null);
    });

    chart.timeScale().fitContent();
    const ro = new ResizeObserver(() => {
      if (container.clientWidth > 0) chart.applyOptions({ width: container.clientWidth, height: container.clientHeight });
    });
    ro.observe(container);
    return () => {
      ro.disconnect();
      chart.remove();
    };
    // `theme` re-runs the effect so the colours follow the active theme tokens.
  }, [points, indicators, candles, positive, overlays, theme]);

  return <div ref={containerRef} className="sd-chart-canvas" role="img" aria-label={candles ? "Candlestick price chart with volume" : "Price line chart with volume"} />;
}
