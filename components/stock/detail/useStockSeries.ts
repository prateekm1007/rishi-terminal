"use client";

/**
 * Series hook for the stock chart workspace (v8.8 §06/§10): ONE call per
 * timeframe to /api/history, which now returns the provider's open/high/low/
 * volume, the quote metadata of the same snapshot, and whether the series
 * may be drawn as candles.
 */
import { useEffect, useMemo, useState } from "react";

import type { CandleBasis, HistoryMeta, OhlcPoint } from "@/lib/history/yahooSeries";
import { EMPTY_HISTORY_META } from "@/lib/history/yahooSeries";
import { computeTimeframeIndicators, type TimeframeIndicatorSet } from "@/lib/chart/timeframeIndicators";
import type { Timeframe } from "@/hooks/usePriceHistory";

export const STOCK_TIMEFRAMES: readonly Timeframe[] = ["1D", "1W", "1M", "3M", "6M", "1Y", "3Y", "5Y", "MAX"];

export interface StockSeries {
  points: OhlcPoint[];
  meta: HistoryMeta;
  candleBasis: CandleBasis;
  indicators: TimeframeIndicatorSet;
  loading: boolean;
  error: string | null;
  source: string | null;
}

const EMPTY_POINTS: OhlcPoint[] = [];
const EMPTY_INDICATORS: TimeframeIndicatorSet = {
  sma20: [], bollingerUpper: [], bollingerMiddle: [], bollingerLower: [],
  rsi14: [], macd: [], macdSignal: [], macdHistogram: [], adx14: [], vwap: [],
};

export function useStockSeries(symbol: string, tf: Timeframe): StockSeries {
  // One state object keyed by the request; "loading" is DERIVED (the stored
  // result is for another key), so the effect never sets state synchronously.
  const key = `${symbol}:${tf}`;
  const [result, setResult] = useState<{ key: string; points: OhlcPoint[]; meta: HistoryMeta; candleBasis: CandleBasis; source: string | null; error: string | null } | null>(null);

  useEffect(() => {
    if (!symbol) return;
    const ctrl = new AbortController();
    fetch(`/api/history?symbol=${encodeURIComponent(symbol)}&tf=${tf}`, { signal: ctrl.signal })
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((d) => {
        if (ctrl.signal.aborted) return;
        setResult({
          key,
          points: Array.isArray(d.points) ? d.points : [],
          meta: d.meta ?? EMPTY_HISTORY_META,
          candleBasis: ["ohlc", "partial", "close"].includes(d.candleBasis) ? d.candleBasis : "close",
          source: typeof d.source === "string" ? d.source : null,
          error: null,
        });
      })
      .catch((e: unknown) => {
        if (ctrl.signal.aborted) return;
        setResult({ key, points: [], meta: EMPTY_HISTORY_META, candleBasis: "close", source: null, error: e instanceof Error ? e.message : String(e) });
      });
    return () => ctrl.abort();
  }, [symbol, tf, key]);

  const current = result !== null && result.key === key ? result : null;
  const points = useMemo(() => current?.points ?? EMPTY_POINTS, [current]);
  // Every visible technical value derives from THIS series (chart overlays,
  // HUD and right rail read the same arrays).
  const indicators = useMemo(() => (points.length ? computeTimeframeIndicators(points) : EMPTY_INDICATORS), [points]);
  return {
    points,
    meta: current?.meta ?? EMPTY_HISTORY_META,
    candleBasis: current?.candleBasis ?? "close",
    indicators,
    loading: current === null,
    error: current?.error ?? null,
    source: current?.source ?? null,
  };
}
