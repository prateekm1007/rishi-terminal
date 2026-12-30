// lib/stockDetail/vwap.ts — v88 stock-detail workspace math.
//
// Pure, client-safe helpers the Stock Detail workspace needs beyond the
// server bundle (the bundle deliberately carries no VWAP and no average
// volume — both are derived HERE from the same visible bars the chart
// plots, so chart, rail and HUD can never disagree about their inputs):
//
//   - vwapSeries: VWAP = Σ(typical price × volume) / Σ(volume) over the
//     visible window. "anchored" accumulates from the first visible bar
//     (the contract for every timeframe above 1D); "session" resets at
//     each IST session day (the 1D contract). A bar with any non-finite
//     input or a negative volume reads null and is NOT accumulated —
//     honest gaps, never a fabricated level (C1/C36). Cumulative volume
//     of zero reads null (no trade, no VWAP).
//   - averageVolume20: the mean of the LAST 20 volumes. It is null unless
//     at least 20 observations exist and the last 20 are all finite and
//     non-negative. Callers must only present it for DAILY bars — 20
//     weekly volumes are not a 20-day average (spec §06/§07). The latest
//     bar's volume is a different number and is never substituted.
//
// Pinned by test/v88StockDetail_vwap.test.ts against hand-computed values.

export interface VwapBarInput {
  /** Epoch ms of the bar (open time), as the bundle serves it. */
  timestamp: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type VwapMode = "anchored" | "session";

/** IST day bucket for the session reset — arithmetic only (Rule 18: no
 *  locale-dependent formatting in a computation path). 19,800 s = UTC+05:30. */
function istDayKey(timestampMs: number): number {
  return Math.floor((timestampMs + 19_800_000) / 86_400_000);
}

/** VWAP per bar, aligned with the input. null wherever the value cannot
 *  honestly be computed (non-finite bar, or no cumulative volume yet). */
export function vwapSeries(
  bars: readonly VwapBarInput[],
  mode: VwapMode,
): (number | null)[] {
  const out: (number | null)[] = new Array(bars.length).fill(null);
  let cumPV = 0;
  let cumV = 0;
  let sessionDay: number | null = null;
  for (let i = 0; i < bars.length; i += 1) {
    const b = bars[i]!;
    if (mode === "session") {
      const day = istDayKey(b.timestamp);
      if (sessionDay === null || day !== sessionDay) {
        cumPV = 0;
        cumV = 0;
        sessionDay = day;
      }
    }
    const usable =
      Number.isFinite(b.timestamp) &&
      Number.isFinite(b.high) &&
      Number.isFinite(b.low) &&
      Number.isFinite(b.close) &&
      Number.isFinite(b.volume) &&
      b.volume >= 0;
    if (!usable) continue; // stays null; accumulation untouched
    cumPV += ((b.high + b.low + b.close) / 3) * b.volume;
    cumV += b.volume;
    out[i] = cumV > 0 ? cumPV / cumV : null;
  }
  return out;
}

/** Mean of the last 20 volumes, or null when fewer than 20 observations
 *  exist or any of the last 20 is non-finite or negative. Values older
 *  than the window do not poison the result. */
export function averageVolume20(volumes: readonly number[]): number | null {
  if (volumes.length < 20) return null;
  const window = volumes.slice(volumes.length - 20);
  let sum = 0;
  for (const v of window) {
    if (!Number.isFinite(v) || v < 0) return null;
    sum += v;
  }
  return sum / 20;
}
