// components/commodityWorkspace/CommodityWorkspace.tsx — container for the
// v8.8.4 Commodity instrument research workspace (chart panel + rail +
// instrument metrics).
//
// Owns: the (symbol, timeframe) fetch lifecycle and all workspace state —
// a pure reducer (lib/commodityDetail/workspaceStore.ts) so every isolation
// transition is unit-tested. Every symbol or timeframe change RESETS the
// previous bundle before the new request fires (no frame ever shows A's
// numbers under B's name), cancels the in-flight request via AbortController,
// and the clientBundle guards discard a mismatched response wholesale (C34).
// The chart renderer is a next/dynamic ssr:false chunk (lightweight-charts
// never enters the first-load bundle — the C9 paired guard, the same
// pattern as components/stockDetail/StockDetailWorkspace).
//
// `?tf=<interval>` selects the initial interval. This container is itself
// mounted through next/dynamic (ssr:false — CommodityWorkspaceLazy), so
// useSearchParams never runs during the page's static prerender.
"use client";

import { useEffect, useMemo, useReducer, useState } from "react";
import { useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import {
  fetchCommodityDetailBundle,
  sliceVisible,
  visibleCommodityBars,
  type CommodityDetailBundle,
} from "@/lib/commodityDetail/clientBundle";
import { initialWorkspaceState, workspaceReducer, type WorkspacePhase } from "@/lib/commodityDetail/workspaceStore";
import {
  DEFAULT_COMMODITY_TIMEFRAME,
  isCommodityTimeframe,
  type CommodityInstrument,
  type CommodityMode,
  type CommodityTimeframe,
} from "@/lib/commodityDetail/constants";
import { vwapSeries } from "@/lib/stockDetail/vwap";
import type { DetailChartMode, OverlayKey } from "@/components/stockDetail/StockDetailWorkspaceView";
import { CommodityWorkspaceView } from "./CommodityWorkspaceView";

const LwcDetailChart = dynamic(
  () => import("@/components/stockDetail/LwcDetailChart").then((m) => m.LwcDetailChart),
  {
    ssr: false,
    loading: () => (
      <p className="sdw-state" role="status">
        Loading chart…
      </p>
    ),
  },
);

/** The chart draws candles with volume and SMA(20); the overlays the stock
 *  workspace toggles are fixed here (the class contract names none). */
const CHART_MODE: DetailChartMode = "candles";
const CHART_OVERLAYS: Record<OverlayKey, boolean> = { volume: true, sma20: true, bollinger: true, vwap: false };
/** Only Front month has a history; it is the default measure. */
const DEFAULT_MODE: CommodityMode = "front_month";

export function CommodityWorkspace({ symbol, instrument }: { symbol: string; instrument: CommodityInstrument }) {
  const tfParam = useSearchParams().get("tf");
  const [timeframe, setTimeframe] = useState<CommodityTimeframe>(() =>
    isCommodityTimeframe(tfParam) ? (tfParam.toUpperCase() as CommodityTimeframe) : DEFAULT_COMMODITY_TIMEFRAME,
  );
  const [mode, setMode] = useState<CommodityMode>(DEFAULT_MODE);
  const [state, dispatch] = useReducer(workspaceReducer, { symbol, timeframe }, (s) => ({
    ...initialWorkspaceState, symbol: s.symbol, timeframe: s.timeframe,
  }));
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [retryTick, setRetryTick] = useState(0);

  // A symbol remount (key={symbol} at the mount site) or an interval change
  // lands here before any effect runs: nothing unsynchronised is ever read.
  const synced = state.symbol === symbol && state.timeframe === timeframe;
  const phase: WorkspacePhase = synced ? state.phase : "loading";
  const bundle: CommodityDetailBundle | null = synced ? state.bundle : null;
  const reason = synced ? state.reason : null;

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    fetchCommodityDetailBundle(symbol, timeframe, { signal: controller.signal })
      .then((res) => {
        if (cancelled || controller.signal.aborted) return;
        if (res.ok) dispatch({ type: "ready", symbol, timeframe, bundle: res.bundle });
        else if (!res.aborted) dispatch({ type: "failed", symbol, timeframe, reason: res.reason, bundle: res.bundle ?? null });
      })
      .catch(() => {
        if (cancelled || controller.signal.aborted) return;
        dispatch({ type: "failed", symbol, timeframe, reason: "Commodity detail bundle unavailable" });
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [symbol, timeframe, retryTick]);

  const chartData = useMemo(() => {
    if (!bundle || bundle.price_series.status === "UNAVAILABLE") return null;
    const s = bundle.price_series;
    const tech = bundle.technicals;
    const bars = visibleCommodityBars(s);
    return {
      bars,
      sma20: sliceVisible(tech.sma20, s),
      bollinger: {
        upper: sliceVisible(tech.bollinger.upper, s),
        middle: sliceVisible(tech.bollinger.middle, s),
        lower: sliceVisible(tech.bollinger.lower, s),
      },
      rsi14: sliceVisible(tech.rsi14, s),
      macd: {
        macd: sliceVisible(tech.macd.macd, s),
        signal: sliceVisible(tech.macd.signal, s),
        histogram: sliceVisible(tech.macd.histogram, s),
      },
      vwap: vwapSeries(bars, "anchored"),
    };
  }, [bundle]);

  // The chart renderer is the stock workspace's own; it receives the full
  // prop contract (RSI and MACD panes included — they are always drawn).
  const chart =
    phase === "ready" && chartData && chartData.bars.length > 0 ? (
      <LwcDetailChart
        bars={chartData.bars}
        sma20={chartData.sma20}
        bollinger={chartData.bollinger}
        rsi14={chartData.rsi14}
        macd={chartData.macd}
        vwap={chartData.vwap}
        mode={CHART_MODE}
        overlays={CHART_OVERLAYS}
        selectedIndex={selectedIndex}
        onSelectIndex={setSelectedIndex}
      />
    ) : null;

  const handleTimeframeChange = (tf: CommodityTimeframe) => {
    if (tf === timeframe) return;
    setSelectedIndex(null);
    setTimeframe(tf);
    dispatch({ type: "load", symbol, timeframe: tf });
  };
  const handleRetry = () => {
    setSelectedIndex(null);
    dispatch({ type: "load", symbol, timeframe });
    setRetryTick((n) => n + 1);
  };

  return (
    <CommodityWorkspaceView
      symbol={symbol}
      instrument={instrument}
      timeframe={timeframe}
      onTimeframeChange={handleTimeframeChange}
      mode={mode}
      onModeChange={setMode}
      phase={phase}
      bundle={bundle}
      unavailableReason={reason}
      selectedIndex={selectedIndex}
      onSelectBar={setSelectedIndex}
      onRetry={handleRetry}
      visible={chartData?.bars ?? []}
      sma20={chartData?.sma20 ?? []}
      bollingerMiddle={chartData?.bollinger.middle ?? []}
      rsi14={chartData?.rsi14 ?? []}
      macdHistogram={chartData?.macd.histogram ?? []}
      chart={chart}
    />
  );
}
