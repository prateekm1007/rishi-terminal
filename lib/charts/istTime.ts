/**
 * W5.2 (master brief PR-W5) — IST time formatting for price charts.
 *
 * The chart's time axis rendered whatever timezone the library defaults to
 * (UTC), so a 1D NSE session (09:15–15:30 IST) showed marks from 03:45 to
 * 10:00 and the hover label disagreed with every other timestamp on the
 * product. These helpers are the ONE IST formatter for chart chrome, kept
 * free of React and of the chart library so the formatting is unit-tested
 * directly (`test/w5.priceChartCoherence.test.ts`).
 *
 * IST is UTC+05:30 with no DST, so a fixed offset is exact — no tz database
 * is needed and no locale depend. Formatting is done on UTC getters after
 * shifting, which is deterministic in every runtime.
 */

export const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The IST calendar day (YYYY-MM-DD) an epoch-ms instant falls on. */
export function istDayKey(epochMs: number): string {
  return new Date(epochMs + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/**
 * Axis label. `intraday` selects HH:MM (a session's clock marks); otherwise
 * the calendar label is DD MMM.
 */
export function formatIstTick(unixSeconds: unknown, intraday: boolean): string {
  if (typeof unixSeconds !== 'number' || !Number.isFinite(unixSeconds)) return '';
  const d = new Date(unixSeconds * 1000 + IST_OFFSET_MS);
  if (intraday) {
    return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
  }
  return `${String(d.getUTCDate()).padStart(2, '0')} ${MONTHS[d.getUTCMonth()]}`;
}

/** Hover label: full date and clock, explicitly marked IST. */
export function formatIstHover(epochMs: number): string {
  const d = new Date(epochMs + IST_OFFSET_MS);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${String(d.getUTCDate()).padStart(2, '0')} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()} · ${hh}:${mm} IST`;
}

/**
 * A series shorter than two days is drawn with clock marks; anything longer
 * uses dates. Exported so the rule is testable and the chart never guesses.
 */
export function isIntradaySpan(points: ReadonlyArray<{ t: number }>): boolean {
  if (points.length < 2) return false;
  const first = points[0]!.t;
  const last = points[points.length - 1]!.t;
  const span = last - first;
  return span > 0 && span < 48 * 60 * 60 * 1000;
}
