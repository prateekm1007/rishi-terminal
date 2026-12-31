/**
 * PR-P (consultant directions 2026-12-26) — Economy Plus / Pulse must
 * not present unsupported performance claims or a today-stamped
 * static brief.
 *
 * Pre-fix defects:
 *  - HISTORICAL_CORRELATIONS (all 6 locales) carried invented stats:
 *    winRate 80/75/67/83, avgReturn '+8.4% alpha', confidence 'High',
 *    instance counts and outcome claims — no ledger or method behind
 *    them. Rendered verbatim in the pulse evidence tab.
 *  - getDailyBrief() in every locale stamped `new Date()` onto static
 *    copy, presenting a fixed briefing as today's.
 *
 * Contract: unverified stats are null in data and render '—' /
 * 'Unavailable'; the brief carries its actual static date with a
 * STATIC REFERENCE label. (World Markets neutral-counting is owned
 * by #509 — its patch fixes observed-only counting; not duplicated.)
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

import { HISTORICAL_CORRELATIONS as EN_CORR, getDailyBrief as enBrief } from "@/data/economyPlus/macroData";
import { HISTORICAL_CORRELATIONS as HI_CORR, getDailyBrief as hiBrief } from "@/data/economyPlus/macroData.hi";
import { getDailyBrief as bnBrief } from "@/data/economyPlus/macroData.bn";
import { getDailyBrief as mrBrief } from "@/data/economyPlus/macroData.mr";
import { getDailyBrief as taBrief } from "@/data/economyPlus/macroData.ta";
import { getDailyBrief as teBrief } from "@/data/economyPlus/macroData.te";

describe("HISTORICAL_CORRELATIONS — no invented performance stats", () => {
  it("every entry: winRate/avgReturn/confidence/instances null, outcome empty (en + hi)", () => {
    for (const rows of [EN_CORR, HI_CORR]) {
      expect(rows.length).toBeGreaterThan(0);
      for (const c of rows) {
        expect(c.winRate, `${c.id}.winRate`).toBeNull();
        expect(c.avgReturn, `${c.id}.avgReturn`).toBeNull();
        expect(c.confidence, `${c.id}.confidence`).toBeNull();
        expect(c.instances, `${c.id}.instances`).toBeNull();
        expect(c.outcome, `${c.id}.outcome`).toBe("");
      }
    }
  });

  it("evidence stats render dashes until verified — never a fabricated number (superseded to the Evidence tab)", () => {
    // 2027-01-01 (locked 6-tab redesign): the historical-evidence card wall
    // (whose cells guarded c.winRate/c.confidence on null) is REPLACED by
    // the Evidence tab's manifesto — the same honesty contract, one surface:
    // win rate / average forward return / verified instances render as
    // literal em dashes until the verdicts ledger has verified outcomes,
    // with the zero-fabricated-win-rates sentence pinned verbatim.
    const src = readFileSync(path.join(process.cwd(), "components/pulse/sixTab/PulseEvidence.tsx"), "utf8");
    expect(src).toContain("Zero fabricated win rates");
    expect(src).toContain("Win rate:");
    expect(src).not.toMatch(/winRate\s*!==\s*null/);
    expect(src).not.toMatch(/\{[a-zA-Z.]*winRate\}%/);
    expect(src).not.toMatch(/\d+(\.\d+)?%/);
  });
});

describe("getDailyBrief — static date, never today-stamped", () => {
  const briefs = [
    ["en", enBrief],
    ["hi", hiBrief],
    ["bn", bnBrief],
    ["mr", mrBrief],
    ["ta", taBrief],
    ["te", teBrief],
  ] as const;

  const todayLong = new Date().toLocaleDateString("en-IN", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  for (const [locale, fn] of briefs) {
    it(`${locale}: date is the static June 2026 reference stamp, not today`, () => {
      const { date } = fn();
      expect(date).not.toBe(todayLong);
      expect(date.toLowerCase()).toMatch(/archival|static/);
      expect(date.toLowerCase()).toContain("static");
    });
  }
});
