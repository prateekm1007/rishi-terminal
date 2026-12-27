/**
 * FROZEN-CLOCK — the shared wall clock for LIVE-provenance fixtures.
 *
 * The defect this file fixes (found 2026-12-27): three positive-control
 * tests pinned a live observation at the absolute date `2026-12-20` and
 * asserted `report.dataQuality === "live"`. `dataQualityFromResolvedFields`
 * (lib/dataQuality.ts) compares that observation against the REAL wall
 * clock with a 7-day budget (`LIVE_FRESHNESS_DAYS`), so the fixtures were
 * live for one week and then silently rotted: by 2026-12-27 they resolved
 * `"delayed"` and all three tests failed with
 * `expected 'delayed' to be 'live'`.
 *
 * The contract those tests pin is the verdict gate's behaviour on a LIVE
 * observation — not how old a hardcoded date is today. So the clock is
 * frozen at the fixture's own day and the fixture date is derived from it.
 *
 * Two things are forbidden here, because both would hide a real gate
 * regression instead of fixing the fixture:
 *   1. Moving the dates forward to chase the calendar. That is the same
 *      bug with a later expiry date; it fails again in seven days.
 *   2. Loosening the assertion to accept `"delayed"`. The whole point of
 *      the positive control is that a fresh, fully-live record CLEARS the
 *      gate — accepting `"delayed"` would stop the test from noticing a
 *      broken freshness rollup.
 *
 * Any test that needs "a live observation the gate admits" must call
 * `freezeLiveClock()` and use `LIVE_AS_OF`; `restoreLiveClock()` in
 * `afterEach` keeps the real clock for every other test in the file.
 */
import { vi } from "vitest";

export const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The frozen instant every live fixture is dated against: 2026-12-21
 * 06:00Z (11:30 IST). One full day after `LIVE_AS_OF`, which keeps the
 * fixture comfortably inside the 7-day budget while still exercising a
 * genuine "observed yesterday" age rather than a zero-age special case.
 */
export const FROZEN_NOW_ISO = "2026-12-21T06:00:00.000Z";
export const FROZEN_NOW = Date.parse(FROZEN_NOW_ISO);

/**
 * The observation date carried by the suite's live fixtures (IST calendar
 * date, the form the live fundamentals transport uses). Always one day
 * before `FROZEN_NOW`, so the derivation sees a fresh, dated, fully-live
 * field set.
 */
export const LIVE_AS_OF = "2026-12-20";

/** Freeze `Date` (timers stay real) at `FROZEN_NOW`. */
export function freezeLiveClock(): void {
  vi.useFakeTimers({ now: FROZEN_NOW, toFake: ["Date"] });
}

/** Drop the frozen clock — call from `afterEach`. */
export function restoreLiveClock(): void {
  vi.useRealTimers();
}
