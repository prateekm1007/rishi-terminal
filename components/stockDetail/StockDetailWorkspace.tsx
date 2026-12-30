// components/stockDetail/StockDetailWorkspace.tsx — container for the
// v88 chart-first Stock Detail workspace (feat/be61079d-…).
//
// Owns: the (symbol, timeframe) fetch lifecycle and all workspace
// state. Every symbol or timeframe change RESETS the previous bundle
// before the new request fires (no frame ever shows the old symbol's
// numbers under the new symbol's name), cancels the in-flight request
// via AbortController, and the clientBundle symbol guard discards any
// mismatched response wholesale (C34). The chart renderer is a
// next/dynamic ssr:false chunk (lightweight-charts never enters the
// first-load bundle — the C9 paired guard, same pattern as
// components/stock/PriceChart).
"use client";

import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import {
  fetchStockDetailBundle,
  sliceAligned,
  visibleBars,
  type StockDetailBundle,
} from "@/lib/stockDetail/clientBundle";
import type { Timeframe } from "@/lib/stockDetail/indicatorSeries";
import { vwapSeries } from "@/lib/stockDetail/vwap";
import {
  StockDetailWorkspaceView,
  type DetailChartMode,
  type OverlayKey,
  type WorkspaceIdentity,
} from "./StockDetailWorkspaceView";

const LwcDetailChart = dynamic(
  () => import("./LwcDetailChart").then((m) => m.LwcDetailChart),
  {
    ssr: false,
    loading: () => (
      <p className="sdw-state" role="status">
        Loading chart…
      </p>
    ),
  },
);

const DEFAULT_TIMEFRAME: Timeframe = "1Y";

export function StockDetailWorkspace({
  symbol,
  companyName,
  sector,
  identity,
}: {
  symbol: string;
  companyName: string;
  sector: string | null;
  identity: WorkspaceIdentity | null;
}) {
  const [timeframe, setTimeframe] = useState<Timeframe>(DEFAULT_TIMEFRAME);
  const [mode, setMode] = useState<DetailChartMode>("candles");
  const [overlays, setOverlays] = useState<Record<OverlayKey, boolean>>({
    volume: true,
    sma20: true,
    bollinger: true,
    vwap: true,
  });
  const [phase, setPhase] = useState<"loading" | "ready" | "unavailable">("loading");
  const [bundle, setBundle] = useState<StockDetailBundle | null>(null);
  const [unavailableReason, setUnavailableReason] = useState<string | null>(null);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [retryTick, setRetryTick] = useState(0);

  // Reset lives in the EVENT handlers below (and in key={symbol} at the
  // mount site, which remounts the workspace per symbol): the previous
  // symbol/timeframe's numbers must never render under the new
  // selection, even briefly — and the effect itself only fetches.
  const resetToLoading = () => {
    setBundle(null);
    setSelectedIndex(null);
    setPhase("loading");
    setUnavailableReason(null);
  };
  const handleTimeframeChange = (tf: Timeframe) => {
    if (tf === timeframe) return;
    resetToLoading();
    setTimeframe(tf);
  };
  const handleRetry = () => {
    resetToLoading();
    setRetryTick((n) => n + 1);
  };

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    fetchStockDetailBundle(symbol, timeframe, { signal: controller.signal })
      .then((res) => {
        if (cancelled || controller.signal.aborted) return;
        if (res.ok) {
          setBundle(res.bundle);
          setPhase("ready");
        } else {
          if (res.aborted) return;
          setBundle(null);
          setUnavailableReason(res.reason);
          setPhase("unavailable");
        }
      })
      .catch(() => {
        if (cancelled || controller.signal.aborted) return;
        setBundle(null);
        setUnavailableReason("Stock detail bundle unavailable");
        setPhase("unavailable");
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [symbol, timeframe, retryTick]);

  const chartData = useMemo(() => {
    if (!bundle) return null;
    const bars = visibleBars(bundle.price_series);
    const warmUp = bundle.price_series.warm_up;
    const t = bundle.technicals.series;
    return {
      bars,
      sma20: sliceAligned(t.sma20, warmUp),
      bollinger: {
        upper: sliceAligned(t.bollinger.upper, warmUp),
        middle: sliceAligned(t.bollinger.middle, warmUp),
        lower: sliceAligned(t.bollinger.lower, warmUp),
      },
      rsi14: sliceAligned(t.rsi14, warmUp),
      macd: {
        macd: sliceAligned(t.macd.macd, warmUp),
        signal: sliceAligned(t.macd.signal, warmUp),
        histogram: sliceAligned(t.macd.histogram, warmUp),
      },
      vwap: vwapSeries(bars, timeframe === "1D" ? "session" : "anchored"),
    };
  }, [bundle, timeframe]);

  const chart =
    phase === "ready" && bundle && chartData ? (
      <LwcDetailChart
        bars={chartData.bars}
        sma20={chartData.sma20}
        bollinger={chartData.bollinger}
        rsi14={chartData.rsi14}
        macd={chartData.macd}
        vwap={chartData.vwap}
        mode={mode}
        overlays={overlays}
        selectedIndex={selectedIndex}
        onSelectIndex={setSelectedIndex}
      />
    ) : null;

  return (
    <StockDetailWorkspaceView
      symbol={symbol}
      companyName={companyName}
      sector={sector}
      identity={identity}
      timeframe={timeframe}
      onTimeframeChange={handleTimeframeChange}
      mode={mode}
      onModeChange={setMode}
      overlays={overlays}
      onOverlayToggle={(key, next) => setOverlays((o) => ({ ...o, [key]: next }))}
      phase={phase}
      bundle={bundle}
      unavailableReason={unavailableReason}
      selectedIndex={selectedIndex}
      onSelectBar={setSelectedIndex}
      onRetry={handleRetry}
      chart={chart}
    />
  );
}
