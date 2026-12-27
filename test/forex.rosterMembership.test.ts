/**
 * T5 (coder directions) — the forex detail page must name ONLY rishis
 * in the canonical roster (lib/forex/roster).
 *
 * Residual defect after PR-U unified the card list: the detail
 * component still carried an unreachable `rishiName === 'Ray Dalio'`
 * scoring branch (Dalio is not in FOREX_MACRO_RISHIS), prose naming
 * Dalio/Druckenmiller as if they were the scored lenses, and a
 * hard-coded "3 MACRO RISHI" header over a 4-name roster. This test
 * fails if any forex surface names a Rishi outside the roster.
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { FOREX_MACRO_RISHI_NAMES } from "@/lib/forex/roster";

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(full));
    else if (/\.tsx?$/.test(e.name)) out.push(full);
  }
  return out;
}

describe("T5 — forex surfaces name only roster rishis", () => {
  it("every macroLens scoring branch is a roster member", () => {
    // The per-rishi scoring branches moved from the component into
    // lib/forex/macroLens.ts (LENSES keyed by roster name) — scan there.
    const src = readFileSync(
      join(process.cwd(), "lib/forex/macroLens.ts"),
      "utf8",
    );
    const branched = [...src.matchAll(/^\s{2}'([^']+ [^']+)': \{/gm)].map((m) => m[1]);
    expect(branched.length).toBeGreaterThan(0);
    for (const name of branched) {
      expect(FOREX_MACRO_RISHI_NAMES, name).toContain(name);
    }
  });

  it("no forex page/component names Dalio (outside the roster)", () => {
    const files = [
      ...walk(join(process.cwd(), "components/forex")),
      ...walk(join(process.cwd(), "app/forex")),
    ];
    for (const f of files) {
      expect(readFileSync(f, "utf8"), f).not.toMatch(/Dalio/);
    }
  });

  it("the consensus header count derives from the roster, not a literal", () => {
    const src = readFileSync(
      join(process.cwd(), "components/forex/ForexDetailClient.tsx"),
      "utf8",
    );
    expect(src).not.toContain("3 MACRO RISHI CONSENSUS");
    expect(src).toContain("MACRO_RISHIS.length");
  });
});
