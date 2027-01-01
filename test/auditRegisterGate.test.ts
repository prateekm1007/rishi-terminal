/**
 * P0-2 (live audit 2027-01-01): "/methodology/audit" was listed among
 * "exposed internal dev artifacts (remove/gate)".
 *
 * Live check, 2026-12-31T20:26Z (rule 28 — premise tested, not assumed):
 *   GET /evidence-fixtures  -> 404  (the EVIDENCE_FIXTURES_ENABLED gate
 *                                   already fails closed; that half of the
 *                                   audit premise is DISPROVED on
 *                                   production — no change made there,
 *                                   the existing pin
 *                                   test/auditP0.honesty.test.ts:103
 *                                   keeps the gate.)
 *   GET /methodology/audit  -> 200  (the internal QA register — 26 items,
 *                                   "prototype wording" defects, evidence
 *                                   file names — served to any visitor.
 *                                   The exposure was REAL.)
 *
 * v8.7 Master Implementation Spec §07: "Keep competitor research & QA
 * evidence strictly internal — never ship inside customer-facing
 * production interface." Reachable-by-URL was the exposure.
 *
 * The fix applies the /evidence-fixtures pattern: the register renders
 * ONLY when AUDIT_REGISTER_ENABLED=1 (a QA build); production fails
 * closed to notFound(). The register is NOT deleted — QA keeps the same
 * 26-item module and statuses on a gated build.
 *
 * The prior contract is PRESERVED, not superseded:
 * test/v81.phase4.shell.test.ts:110 ("the Full Audit list lives at
 * /methodology/audit, noindex, from the same 26-item module") still
 * passes — AUDIT_ITEMS stays the module, `index: false` stays.
 *
 * Fail-first (C5): the gate pin is RED on main 9a7babda.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const page = readFileSync("app/methodology/audit/page.tsx", "utf8");
const robots = readFileSync("app/robots.ts", "utf8");

describe("audit register — internal tooling fails closed off production (P0-2)", () => {
  it("the register is env-gated like the fixtures route: production 404s", () => {
    expect(page).toContain("notFound");
    expect(page).toMatch(/AUDIT_REGISTER_ENABLED !== "1"\) notFound\(\)/);
  });

  it("the register content survives for QA (the v81.phase4 contract holds)", () => {
    expect(page).toContain("AUDIT_ITEMS");
    expect(page).toContain("index: false");
  });

  it("robots disallow covers the gated route — fixtures parity", () => {
    expect(robots).toContain("'/evidence-fixtures'");
    expect(robots).toContain("'/methodology/audit'");
  });
});
