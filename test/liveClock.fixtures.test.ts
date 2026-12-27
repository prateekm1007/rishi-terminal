/**
 * FROZEN-CLOCK contract (Task 1, 2026-12-27).
 *
 * Three positive controls (test/rishis.route.test.ts,
 * test/d1.seedTruth.test.ts, test/f007.seedTension.test.ts) pinned a live
 * observation at the hardcoded date `2026-12-20` and asserted
 * `dataQuality === "live"`. `dataQualityFromResolvedFields` measures the
 * observation against the real wall clock with a 7-day budget, so the
 * fixtures were live for a week and then rotted: from 2026-12-27 they
 * resolved `"delayed"` and all three failed.
 *
 * This file pins the FIX (a frozen clock + one shared fixture date) and
 * the invariant that stops the trap returning: no test may hand
 * `getStockScore` a live `asOf` date literal and expect the gate to admit
 * it, because that expectation has an expiry date.
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import {
  DATA_QUALITY_VALUES,
  LIVE_FRESHNESS_DAYS,
  QUALITY_FIELDS,
  dataQualityFromResolvedFields,
  type QualityFieldView,
} from "@/lib/dataQuality";
import { FROZEN_NOW, LIVE_AS_OF, DAY_MS } from "./fixtures/liveClock";

const liveFieldSet = (asOf: string): Record<string, QualityFieldView> =>
  Object.fromEntries(QUALITY_FIELDS.map((f) => [f, { value: 10, source: "live", asOf }]));

describe("FROZEN-CLOCK — the fixture date is relative to a frozen clock", () => {
  it("LIVE_AS_OF sits inside the freshness budget measured from FROZEN_NOW", () => {
    const ageMs = FROZEN_NOW - Date.parse(LIVE_AS_OF);
    expect(ageMs).toBeGreaterThan(0); // a real, past observation — not age zero
    expect(ageMs).toBeLessThan(LIVE_FRESHNESS_DAYS * DAY_MS);
  });

  it("at the frozen clock the fixture clears the gate as LIVE", () => {
    expect(dataQualityFromResolvedFields(liveFieldSet(LIVE_AS_OF), { now: FROZEN_NOW })).toBe("live");
  });

  it("the gate still measures real age: the same fixture at FROZEN_NOW + 90 days is delayed", () => {
    // This is what makes the fix a frozen clock rather than a weakened
    // assertion: nothing about the fixture changed, only the clock moved,
    // and the freshness rollup still bites.
    const later = dataQualityFromResolvedFields(liveFieldSet(LIVE_AS_OF), {
      now: FROZEN_NOW + 90 * DAY_MS,
    });
    expect(later).toBe("delayed");
    expect(DATA_QUALITY_VALUES).toContain(later);
  });
});

describe("FROZEN-CLOCK — no test pins a live observation to a date literal again", () => {
  const TEST_ROOT = join(process.cwd(), "test");

  const testFiles = (): string[] => {
    const out: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith(".test.ts")) out.push(full);
      }
    };
    walk(TEST_ROOT);
    return out.sort();
  };

  it("no test feeds getStockScore a hardcoded live asOf (the trap that rotted these fixtures)", () => {
    const files = testFiles();
    // Positive control (C10): the scan is looking at the real suite, not an
    // empty directory that passes any absence check.
    expect(files.length).toBeGreaterThan(200);
    const offenders = files
      .filter((f) => readFileSync(f, "utf8").includes("getStockScore"))
      .filter((f) => /asOf:\s*["'`]20\d\d-\d\d-\d\d/.test(readFileSync(f, "utf8")))
      .map((f) => f.replace(`${process.cwd()}/`, ""));
    expect(offenders).toEqual([]);
  });

  it("the three previously-rotted positive controls read the shared frozen-clock fixture", () => {
    for (const file of [
      "test/rishis.route.test.ts",
      "test/d1.seedTruth.test.ts",
      "test/f007.seedTension.test.ts",
    ]) {
      const src = readFileSync(join(process.cwd(), file), "utf8");
      expect(src, `${file} must use the shared frozen clock`).toContain("freezeLiveClock()");
      expect(src, `${file} must use the shared live date`).toContain("LIVE_AS_OF");
      expect(src, `${file} must restore the real clock`).toContain("restoreLiveClock()");
    }
  });
});
