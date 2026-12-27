/**
 * CLOCK-SHIFT — run the suite as if the wall clock were N days ahead.
 *
 * The Task-1 acceptance is TWO runs of the same suite: once on today's
 * clock and once with the clock 90 days ahead. Most of the suite is
 * clock-independent, but anything that compares an absolute date against
 * `Date.now()` (freshness budgets, cache TTLs, "today" slices, market
 * sessions) can rot in real time without anyone noticing — which is
 * exactly how three positive controls silently started failing on
 * 2026-12-27.
 *
 * Usage (no permanent effect; nothing is written to the environment):
 *   CLOCK_SHIFT_DAYS=90 node --require ./scripts/ci/clockShift.cjs \
 *     node_modules/vitest/vitest.mjs run
 *
 * Unset/0 = today's real clock (a plain `npm test`).
 */
"use strict";

const days = Number(process.env.CLOCK_SHIFT_DAYS ?? "0");

if (Number.isFinite(days) && days !== 0) {
  const RealDate = Date;
  const shiftMs = days * 24 * 60 * 60 * 1000;
  const ShiftedDate = class extends RealDate {
    constructor(...args) {
      if (args.length === 0) super(RealDate.now() + shiftMs);
      else super(...args);
    }
    static now() {
      return RealDate.now() + shiftMs;
    }
  };
  globalThis.Date = ShiftedDate;
  process.stderr.write(
    `[clockShift] wall clock shifted by ${days} day(s) — ${new ShiftedDate().toISOString()}\n`,
  );
}
