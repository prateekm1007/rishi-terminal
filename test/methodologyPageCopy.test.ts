/**
 * METHODOLOGY PAGE COPY — founder fix queue (v8.8.4 live audit 2026-01-01,
 * P0-2): "/methodology — EXPOSED INTERNAL TICKETS & DEV COPY (remove/
 * rewrite): 'the S2-03/S2-04 calibration track's day-0 baselines',
 * 'These documents describe what the code does'."
 *
 * The HONEST DISCLOSURE those sentences carried must survive (rule 31:
 * legal/regulatory scope): the panel is an educational simulation inspired
 * by well-known investors, not the real people, and not investment advice;
 * and forward-return tracking is disclosed with its state. What goes is the
 * internal voice: engineering self-description ("describe what the code
 * does") and internal ticket identifiers (S2-03/S2-04) on a customer page.
 * The equivalent identifiers remain in CODE comments (lib/verdicts/*,
 * lib/demoState.ts) — internal, not rendered.
 *
 * Fail-first: both pins RED on main d01acbc6; the positive controls prove
 * the disclosure contract survives the rewrite.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const page = readFileSync("app/methodology/page.tsx", "utf8");

describe("methodology-page-copy — founder fix queue 2026-01-01 (P0-2)", () => {
  it("no internal dev voice: the page does not describe itself as code documentation", () => {
    expect(page).not.toContain("what the code does");
  });

  it("no internal ticket identifiers on the customer page", () => {
    expect(page).not.toContain("S2-03");
    expect(page).not.toContain("S2-04");
  });

  it("positive control: the educational-simulation disclosure survives (rule 31)", () => {
    expect(page).toContain("educational simulation");
    expect(page).toContain("not the real people");
    expect(page).toContain("not investment advice");
  });

  it("positive control: forward-return tracking stays disclosed, ledger named, no ticket IDs", () => {
    expect(page).toContain("Forward-return tracking");
    expect(page).toContain("verdicts ledger");
    expect(page).toContain("day-0");
  });
});
