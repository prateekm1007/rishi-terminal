/**
 * lib/pulse/breadthCompute — PR-W (1d821355): sector-breadth counting over
 * EXACTLY the rows the sectors table renders.
 *
 * The old /api/pulse/breadth route counted advances/declines over a
 * 12-symbol set that included NIFTY 50 itself, while the table rendered
 * the 11 sector rows (10 when one index was absent) — "DECLINING: 11" over
 * a 10-row table. One universe now: the rendered rows. A row with no
 * disclosed percentChange is `unknown`, never "unchanged" (missing is not
 * flat — C36), and the A/D ratio is null when declines = 0.
 */

export interface BreadthRow {
  changePct: number | null;
}

export interface SectorBreadth {
  advances: number;
  declines: number;
  unchanged: number;
  unknown: number;
  total: number;
  advanceDeclineRatio: number | null;
}

export function computeBreadth(rows: readonly BreadthRow[]): SectorBreadth {
  let advances = 0;
  let declines = 0;
  let unchanged = 0;
  let unknown = 0;
  for (const r of rows) {
    if (r.changePct === null || !Number.isFinite(r.changePct)) unknown += 1;
    else if (r.changePct > 0) advances += 1;
    else if (r.changePct < 0) declines += 1;
    else unchanged += 1;
  }
  return {
    advances,
    declines,
    unchanged,
    unknown,
    total: rows.length,
    advanceDeclineRatio: declines > 0 ? parseFloat((advances / declines).toFixed(2)) : null,
  };
}
