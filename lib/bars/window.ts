// lib/bars/window.ts — P3-BARS-REPLAY: the default depth of a bars request. PURE.
//
//   stocks        09:15–15:30 IST of the current / last NSE session
//                 (lib/marketHours marketState().sessionDate)
//   24/7 classes  a rolling 7h lookback, tf-aligned — ≥ 6h of CLOSED bars
//                 once the in-progress bucket is dropped
import { marketState, NSE_CLOSE_MIN, NSE_OPEN_MIN } from "@/lib/marketHours";
import { tfMs, type BarsAsset, type BarsTimeframe } from "./types";

/** One minute — the cache key bucket (the ~60 s in-process cache). */
export function minuteBucket(nowMs: number): number {
  return Math.floor(nowMs / 60_000);
}

const SESSION_MINUTES = NSE_CLOSE_MIN - NSE_OPEN_MIN; // 375 = 09:15 → 15:30 IST
export const ROLLING_LOOKBACK_MS = 7 * 60 * 60 * 1000;

/** 09:15 IST on an IST calendar date "YYYY-MM-DD" (UTC ms). */
export function sessionOpenMs(istDate: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(istDate);
  if (!m) return null;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 3, 45);
}

export interface BarsWindow {
  fromMs: number;
  toMs: number;
}

export function defaultWindow(asset: BarsAsset, tf: BarsTimeframe, nowMs: number): BarsWindow {
  if (asset === "stocks") {
    const openMs = sessionOpenMs(marketState(nowMs).sessionDate);
    if (openMs !== null) {
      return { fromMs: openMs, toMs: openMs + SESSION_MINUTES * 60_000 };
    }
  }
  const span = tfMs(tf);
  return { fromMs: Math.floor((nowMs - ROLLING_LOOKBACK_MS) / span) * span, toMs: nowMs };
}

/** Explicit from/to: the request bounds already-closed bars; `to` never reaches past now. */
export function explicitWindow(
  asset: BarsAsset,
  tf: BarsTimeframe,
  from: number | undefined,
  to: number | undefined,
  nowMs: number,
): BarsWindow {
  const fallback = defaultWindow(asset, tf, nowMs);
  const toMs = Math.min(to ?? fallback.toMs, nowMs);
  const fromMs = Math.min(from ?? fallback.fromMs, toMs);
  return { fromMs, toMs };
}
