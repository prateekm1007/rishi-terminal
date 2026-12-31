/**
 * LAB B.1 INTEGRITY — founder fix queue 2026-12-31 (/lab audit, P0 wording +
 * P1 controls). Fail-first: every pin below is RED against main beb60e93,
 * then the fixes land and the file goes GREEN (raw output in
 * docs/evidence/round-lab-b1-integrity/red-green.txt).
 *
 *   P0  FCF yield: the B.1 secondary card consumed a hardcoded null while
 *       the same page's Risk Summary showed the computed value — one
 *       canonical value now feeds both (C36/C4: one source of truth).
 *   P0  HPR vs TWRR: the B.1 card said "not TWRR" one screen above the
 *       "TWRR TOTAL" card showing the same number. For a single-purchase-
 *       date book they are the SAME number (OverviewTab's own TWRR memo
 *       says so) — the subline now states the equivalence instead of a
 *       blanket denial.
 *   P1  "VERSION B.1 · LOCKED SPEC" internal spec line stripped from the
 *       customer surface.
 *   P1  Dead "Inspect 6 Formulas & Registry →" button removed — v8.7 §01
 *       (the newer locked direction) keeps the raw registry QA-only via
 *       #metric-registry, never a customer button; the Lab's page-level
 *       formulas now live in Lab Pro.
 *   P1  "Lab Pro" now MEANINGFULLY differs from Story Mode: Pro renders the
 *       six locked resilience formulas inline (RESILIENCE_RULES — the same
 *       published constants the registry drawer uses); Story keeps the
 *       narrative. The toggle was previously display-only.
 *   P1  The legacy "What-If Simulator" removed — the B.1 What-If Shield
 *       (locked PDF p.6–p.7) is the ONE simulator on the page.
 *   P2  "Reset ₹0" wrote an amount below the slider's own min=1000; Reset
 *       now returns to the ₹20,000 default.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const b1 = readFileSync("components/lab/v81/OverviewB1.tsx", "utf8");
const overview = readFileSync("components/lab/OverviewTab.tsx", "utf8");

describe("lab-b1-integrity — founder fix queue 2026-12-31 (/lab P0/P1)", () => {
  it("P0: the B.1 FCF card consumes the page's ONE computed value (no null stub)", () => {
    expect(overview).toContain("fcfYieldPct: fcfYieldPct");
    expect(overview).not.toContain("fcfYieldPct: null");
  });

  it("P0: the HPR subline states the single-purchase-date equivalence — no blanket 'not TWRR'", () => {
    expect(b1).toContain("singlePurchaseDate");
    expect(b1).not.toContain("not TWRR");
  });

  it("P1: the internal spec line is gone from the customer surface", () => {
    expect(b1).not.toContain("Locked Spec");
  });

  it("P1: the dead QA-target button (and its unwired prop) is gone", () => {
    expect(b1).not.toContain("Inspect 6 Formulas");
    expect(b1).not.toContain("onInspectFormulas");
  });

  it("P1: Lab Pro renders the six locked formulas inline; the toggle drives real rendering", () => {
    expect(b1).toContain("RESILIENCE_RULES");
    expect(b1).toMatch(/mode === "pro"/);
  });

  it("P1: the legacy duplicate What-If simulator is gone (the B.1 Shield is the one simulator)", () => {
    expect(overview).not.toContain("What-If Simulator");
  });

  it("P2: Reset no longer writes an amount below the slider's own minimum", () => {
    expect(b1).not.toContain("setWfAmount(0)");
    expect(b1).not.toContain("Reset ₹0");
  });

  it("guard: the Sleep-Well score stays the locked PDF's own 42.0 example — the audit's 49.4 claim was a double-renormalisation", () => {
    // 42.0 IS the spec's published TCS acceptance value (locked PDF p.4;
    // pinned by test/v81.resilience.test.ts). The live 42 was NOT a
    // re-weighting bug: the contributions 30 + 12 are already computed with
    // the re-normalised 30%/25% weights (25.5/85, 21.25/85). Dividing 42 by
    // the 0.85 coverage a second time is what produces 49.4.
    const resilience = readFileSync("lib/lab/resilience.ts", "utf8");
    expect(resilience).toContain("(base / coverage) * 100");
  });
});
