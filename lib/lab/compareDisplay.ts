/**
 * W3.1 (master brief PR-W3) — Compare tab display formatting.
 *
 * The Compare matrix reads four derived verdict fields — `tension`,
 * `tensionSpread`, `topBull`, `topBear`. The slim index gates all four to
 * `null` for a record whose verdict is suppressed (seed data, e.g. TCS;
 * see `lib/scoring/slimIndex.ts`). The tab used to call `.split(' ')`
 * directly on those values, so opening Compare with a seed ticker threw
 * before the first paint:
 *
 *     CompareTab crashed — Cannot read properties of null (reading 'split')
 *
 * These helpers are the one place the tab turns a nullable judgement field
 * into display text. They live outside the component so the null behaviour
 * is unit-tested (`test/compareTab.nullGuard.test.ts`) against the exact
 * shape the slim index ships, not against a mock.
 */

/** First word of a judgement string, or an em dash when absent (never ""). */
export function firstWord(value: string | null | undefined, fallback = '\u2014'): string {
  if (typeof value !== 'string') return fallback;
  const w = value.trim().split(/\s+/)[0];
  return w && w.length > 0 ? w : fallback;
}

/**
 * Mean observed tension spread across rows, or `null` when no row carries a
 * finite spread. A suppressed verdict is MISSING data: averaging it in as
 * 0 would report "0 disagreement" for a council that never spoke
 * (Constitution C4 — null is a real value).
 */
export function meanObservedSpread(rows: ReadonlyArray<{ tensionSpread?: number | null }>): number | null {
  const observed = rows
    .map((r) => r.tensionSpread)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  if (observed.length === 0) return null;
  return Math.round(observed.reduce((s, v) => s + v, 0) / observed.length);
}

/** Sort key for a nullable consensus: unscored rows rank last, never as 0. */
export function consensusRank(value: number | null | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : -Infinity;
}
