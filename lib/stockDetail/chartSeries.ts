// lib/stockDetail/chartSeries.ts — pure transforms from bundle bars to
// chart points (feat/be61079d-v88-full-universe-equity-detail).
//
// Kept out of the LWC component so every rule here is unit-testable in a
// node environment (test/v88StockDetail_clientBundle.test.ts):
//   - times go through lib/priceChartContract.toChartTimestamp (the one
//     IST-shifted chart-time conversion — LwcSeriesChart uses it too);
//   - duplicate chart seconds collapse deterministically, LAST bar wins
//     (the same rule the existing series chart documents);
//   - bars with any non-finite OHLC are dropped, never repaired — the
//     bundle already guarantees valid bars, this is the client backstop;
//   - indicator lines SKIP null points (warm-up gaps stay gaps in the
//     rendered line; a null is never plotted as zero).

import { toChartTimestamp } from "@/lib/priceChartContract";
import type { DetailBar } from "./clientBundle";

export interface CandlePoint {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

export interface LinePoint {
  time: number;
  value: number;
}

export interface VolumePoint {
  time: number;
  value: number;
  /** close >= open of the same bar (colour is the renderer's concern). */
  up: boolean;
}

const finiteBar = (b: DetailBar): boolean =>
  Number.isFinite(b.timestamp) &&
  Number.isFinite(b.open) &&
  Number.isFinite(b.high) &&
  Number.isFinite(b.low) &&
  Number.isFinite(b.close);

export function toCandlePoints(bars: readonly DetailBar[]): CandlePoint[] {
  const byTime = new Map<number, CandlePoint>();
  for (const b of bars) {
    if (!finiteBar(b)) continue;
    byTime.set(toChartTimestamp(b.timestamp), {
      time: toChartTimestamp(b.timestamp),
      open: b.open, high: b.high, low: b.low, close: b.close,
    });
  }
  return [...byTime.values()].sort((a, b) => a.time - b.time);
}

export function toVolumePoints(bars: readonly DetailBar[]): VolumePoint[] {
  const byTime = new Map<number, VolumePoint>();
  for (const b of bars) {
    if (!finiteBar(b) || !Number.isFinite(b.volume) || b.volume < 0) continue;
    byTime.set(toChartTimestamp(b.timestamp), {
      time: toChartTimestamp(b.timestamp),
      value: b.volume,
      up: b.close >= b.open,
    });
  }
  return [...byTime.values()].sort((a, b) => a.time - b.time);
}

export function toLinePoints(
  timestampsMs: readonly number[],
  values: readonly (number | null)[],
): LinePoint[] {
  const byTime = new Map<number, LinePoint>();
  const n = Math.min(timestampsMs.length, values.length);
  for (let i = 0; i < n; i += 1) {
    const v = values[i]!;
    const t = timestampsMs[i]!;
    if (v === null || !Number.isFinite(v) || !Number.isFinite(t)) continue;
    byTime.set(toChartTimestamp(t), { time: toChartTimestamp(t), value: v });
  }
  return [...byTime.values()].sort((a, b) => a.time - b.time);
}
