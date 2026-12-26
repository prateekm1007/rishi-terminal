/**
 * PR-W5: the shared price-chart contract for the stock series chart.
 *
 * One observation, one rendering: the chart header price, its % change
 * and its as-of time ALL come from the fetched series (its last valid
 * point), never from the seed `stock.price` (the 985/3600 loading flash
 * on 360ONE/TCS) and never from a different quote channel. When the
 * series is absent the summary is null and the UI renders `—`.
 *
 * Axis times: lightweight-charts renders timestamps as UTC. To show IST
 * wall time (the NSE session 09:30–15:30, not UTC 04:00–10:00) timestamps
 * are shifted by +05:30 before plotting and shifted back on hover.
 */

export interface SeriesPoint {
  t: number; // epoch ms (observation time)
  v: number; // observed value
}

export interface SeriesSummary {
  last: number | null;
  lastT: number | null;
  changePct: number | null;
  positive: boolean;
}

export function seriesSummary(points: SeriesPoint[]): SeriesSummary {
  const valid = (Array.isArray(points) ? points : []).filter(
    (p) => p && Number.isFinite(p.t) && Number.isFinite(p.v),
  );
  if (valid.length < 2) {
    return { last: null, lastT: null, changePct: null, positive: false };
  }
  const first = valid[0].v;
  const lastP = valid[valid.length - 1];
  const changePct = first > 0 ? ((lastP.v - first) / first) * 100 : null;
  return {
    last: lastP.v,
    lastT: lastP.t,
    changePct,
    positive: changePct != null && changePct >= 0,
  };
}

/** UTC+05:30 in seconds — the IST wall-clock shift for chart axes. */
export const IST_OFFSET_SECONDS = 19800;

/** Observation epoch-ms -> chart timestamp (seconds, IST wall time as UTC). */
export function toChartTimestamp(tMs: number): number {
  return Math.floor(tMs / 1000) + IST_OFFSET_SECONDS;
}

/** Chart timestamp (seconds, IST-shifted) -> observation epoch-ms. */
export function fromChartTimestamp(tsSeconds: number): number {
  return (tsSeconds - IST_OFFSET_SECONDS) * 1000;
}

const IST_FORMATTER = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** Deterministic IST label for an observation time, e.g. "23 Nov 2026, 15:30 IST". */
export function formatIstDateTime(tMs: number): string {
  if (!Number.isFinite(tMs)) return "—";
  return `${IST_FORMATTER.format(new Date(tMs))} IST`;
}
