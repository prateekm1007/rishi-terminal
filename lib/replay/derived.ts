// lib/replay/derived.ts — P3-BARS-REPLAY: the ZERO-HINDSIGHT derived values. PURE.
//
// Every formula takes the SLICED array only (bars[0..replayIdx]) — never the
// series, never an index into the future. `deriveAt` is the one sanctioned
// entry point: it slices FIRST, then computes; the panel never passes an
// unsliced series to a formula. Pinned by test/p3BarsReplay.replay.test.ts
// (appending or mutating future bars cannot move a derived value).
import type { Bar } from "@/lib/bars/types";

/** bars[0..idx] — a new array; `idx` above the end is clamped. */
export function sliceUpTo(bars: Bar[], idx: number): Bar[] {
  const n = Math.min(Math.max(idx + 1, 0), bars.length);
  return bars.slice(0, n);
}

/** Volume-weighted average of the CLOSES over the sliced bars:
 *  Σ(c·v) / Σv. Null when no bar carries volume — never 0. */
export function vwap(pastBars: Bar[]): number | null {
  let pv = 0;
  let vv = 0;
  for (const b of pastBars) {
    if (!Number.isFinite(b.c) || !Number.isFinite(b.v) || b.v <= 0) continue;
    pv += b.c * b.v;
    vv += b.v;
  }
  return vv > 0 ? pv / vv : null;
}

/** The causal VWAP series: point k is `vwap(bars[0..k])`. */
export function vwapSeries(pastBars: Bar[]): Array<number | null> {
  let pv = 0;
  let vv = 0;
  const out: Array<number | null> = [];
  for (const b of pastBars) {
    if (Number.isFinite(b.c) && Number.isFinite(b.v) && b.v > 0) {
      pv += b.c * b.v;
      vv += b.v;
    }
    out.push(vv > 0 ? pv / vv : null);
  }
  return out;
}

/** Support = the lowest low, resistance = the highest high of the sliced
 *  bars (the range observed so far). Null when nothing is observed. */
export function supportResistance(pastBars: Bar[]): { support: number | null; resistance: number | null } {
  let support: number | null = null;
  let resistance: number | null = null;
  for (const b of pastBars) {
    if (!Number.isFinite(b.l) || b.l <= 0 || !Number.isFinite(b.h) || b.h <= 0) continue;
    support = support === null || b.l < support ? b.l : support;
    resistance = resistance === null || b.h > resistance ? b.h : resistance;
  }
  return { support, resistance };
}

/** v[i] / v[i-1] — the volume ratio of bar i to its predecessor. Null at
 *  the first bar, when the previous bar has no volume, or when either is absent. */
export function volumeRatio(pastBars: Bar[], i: number): number | null {
  const cur = pastBars[i];
  const prev = pastBars[i - 1];
  if (!cur || !prev || !(prev.v > 0) || !Number.isFinite(cur.v) || cur.v < 0) return null;
  return cur.v / prev.v;
}

export interface DeltaCard {
  prevTs: number;
  prevLabel: string;
  prevClose: number;
  selectedTs: number;
  selectedLabel: string;
  selectedClose: number;
  /** c[i] − c[i−1] — the ABSOLUTE move. */
  dPrice: number;
  /** 100·(c[i] − c[i−1]) / c[i−1] — the PERCENT move. A different field, never an alias. */
  dPct: number | null;
  volumeRatio: number | null;
  /** VWAP of bars[0..i]. */
  vwap: number | null;
  /** 100·(c[i] − vwap) / vwap — above (positive) or below (negative) the session VWAP so far. */
  vwapPct: number | null;
}

/** The "before vs. selected" card: bar i against i−1, with the session-so-far
 *  VWAP. Null at the first bar (nothing to compare). The VWAP is taken over
 *  bars[0..i] — the slice ends at the ACTIVE bar, whatever was passed in. */
export function deltaCard(pastBars: Bar[], i: number): DeltaCard | null {
  const cur = pastBars[i];
  const prev = pastBars[i - 1];
  if (i < 1 || !cur || !prev) return null;
  const vw = vwap(sliceUpTo(pastBars, i));
  return {
    prevTs: prev.ts,
    prevLabel: prev.label,
    prevClose: prev.c,
    selectedTs: cur.ts,
    selectedLabel: cur.label,
    selectedClose: cur.c,
    dPrice: cur.c - prev.c,
    dPct: prev.c > 0 ? ((cur.c - prev.c) / prev.c) * 100 : null,
    volumeRatio: volumeRatio(pastBars, i),
    vwap: vw,
    vwapPct: vw !== null && vw > 0 ? ((cur.c - vw) / vw) * 100 : null,
  };
}

export interface DerivedAt {
  /** bars[0..idx] — the only bars the panel may draw or describe. */
  past: Bar[];
  vwap: number | null;
  support: number | null;
  resistance: number | null;
  delta: DeltaCard | null;
}

/** THE entry point: slice bars[0..idx] FIRST, then derive everything from that slice. */
export function deriveAt(bars: Bar[], idx: number): DerivedAt {
  const past = sliceUpTo(bars, idx);
  const { support, resistance } = supportResistance(past);
  return {
    past,
    vwap: vwap(past),
    support,
    resistance,
    delta: deltaCard(past, past.length - 1),
  };
}
