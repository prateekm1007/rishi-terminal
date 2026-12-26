/**
 * lib/pulse/breadthClassify — advance/decline buckets over EXACTLY the
 * entries the caller renders (PR-W coherence fix).
 *
 * The /api/pulse/breadth route previously counted advances/declines
 * over 12 indices (including the NIFTY 50 and BANK NIFTY headline
 * indices) while the breadth tab's sector table rendered only the 11
 * sector rows — so "DECLINING: 11" could never reconcile with the
 * table beside it (C36: aggregates and their constituents must share
 * one universe definition). The route now classifies the sector-row
 * universe only, and this pure function is the single counter.
 */

export interface BreadthEntry {
  percentChange?: number | null;
  changePct?: number | null;
}

export interface BreadthBuckets {
  advances: number;
  declines: number;
  unchanged: number;
  unknown: number;
  total: number;
  advanceDeclineRatio: number | null;
}

export function classifyBreadth(
  entries: readonly BreadthEntry[],
): BreadthBuckets {
  let advances = 0;
  let declines = 0;
  let unchanged = 0;
  let unknown = 0;
  for (const e of entries) {
    const p = e.percentChange ?? e.changePct;
    if (typeof p !== "number" || !Number.isFinite(p)) unknown += 1;
    else if (p > 0) advances += 1;
    else if (p < 0) declines += 1;
    else unchanged += 1;
  }
  return {
    advances,
    declines,
    unchanged,
    unknown,
    total: entries.length,
    advanceDeclineRatio: declines > 0 ? Number((advances / declines).toFixed(2)) : null,
  };
}
