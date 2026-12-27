/**
 * Task 5 (coder directions, 2026-12-27) — the forex roster mismatch.
 *
 * THE LIVE DEFECT: components/forex/ForexDetailClient.tsx shipped its own
 * lens logic that branched on a Rishi's NAME:
 *
 *     if (rishiName === 'George Soros') …
 *     else if (rishiName === 'Ray Dalio') …      // NOT in lib/forex/roster
 *     else …
 *
 * The roster is Soros / Druckenmiller / Tudor Jones / Rajan, so the Dalio
 * branch was unreachable while the roster's own Tudor Jones and Rajan
 * shared one default lens, and three prose lines still named Dalio. The
 * PR-U fix made both surfaces IMPORT the roster without making the detail
 * page READ IT for its logic.
 *
 * Contract: one roster; a forex surface cannot name (or score) a Rishi who
 * is not in it, and every roster member drives a distinct lens.
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import {
  FOREX_MACRO_RISHIS,
  FOREX_MACRO_RISHI_NAMES,
  forexRishiForLens,
  type ForexLensModel,
} from "@/lib/forex/roster";
import { scoreForexLens, type LensPair } from "@/lib/forex/lenses";

const ROOT = process.cwd();

function filesUnder(dir: string, exts = [".ts", ".tsx"]): string[] {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const entry of readdirSync(d)) {
      const full = join(d, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (exts.some((e) => entry.endsWith(e))) out.push(full);
    }
  };
  walk(dir);
  return out.sort();
}

/** Every Rishi full name the platform knows, gathered mechanically from the
 *  scorers' registry declarations (so a NEW non-roster Rishi is caught too). */
function allKnownRishiNames(): string[] {
  const names = new Set<string>();
  for (const file of filesUnder(join(ROOT, "lib", "scoring", "scorers"))) {
    const src = readFileSync(file, "utf8");
    for (const m of src.matchAll(/\bfull:\s*['"]([^'"]+)['"]/g)) names.add(m[1]);
  }
  return [...names].sort();
}

const FOREX_SURFACES = [
  ...filesUnder(join(ROOT, "components", "forex")),
  ...filesUnder(join(ROOT, "app", "forex")),
];

describe("Task 5 — a forex surface may not name a Rishi outside the roster", () => {
  it("no forex surface mentions a Rishi who is not in FOREX_MACRO_RISHIS", () => {
    const known = allKnownRishiNames();
    // Positive control (C10): the scan really sees the Rishi universe.
    expect(known.length).toBeGreaterThan(10);
    expect(FOREX_SURFACES.length).toBeGreaterThan(3);

    const outside = known.filter((n) => !FOREX_MACRO_RISHI_NAMES.includes(n));
    // Dalio is a known Rishi (lib/scoring/scorers/forex/dalio.ts) and is NOT
    // on the forex roster — the name this task removes.
    expect(outside).toContain("Ray Dalio");

    const offenders: string[] = [];
    for (const file of FOREX_SURFACES) {
      const src = readFileSync(file, "utf8");
      for (const name of outside) {
        if (src.includes(name)) offenders.push(`${file.replace(`${ROOT}/`, "")} → ${name}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("the detail page reads the roster for its lens logic, not a name string", () => {
    const src = readFileSync(join(ROOT, "components", "forex", "ForexDetailClient.tsx"), "utf8");
    expect(src).toContain("scoreForexLens");
    expect(src).toContain("FOREX_MACRO_RISHI_NAMES"); // prose names come from the roster
    expect(src).not.toMatch(/rishiName\s*===/); // the name-branch defect
    expect(src).not.toMatch(/['"]3 MACRO RISHI/); // a count that can drift from the roster
  });

  it("every roster entry declares a lens the scorer actually implements", () => {
    const lenses: ForexLensModel[] = ["reflexivity", "macro-momentum", "risk-first", "policy-aware"];
    expect(FOREX_MACRO_RISHIS.map((r) => r.lensModel).sort()).toEqual([...lenses].sort());
    // unique: no two roster members share a lens
    expect(new Set(FOREX_MACRO_RISHIS.map((r) => r.lensModel)).size).toBe(FOREX_MACRO_RISHIS.length);
    for (const lens of lenses) expect(forexRishiForLens(lens)).not.toBeNull();
  });
});

describe("Task 5 — the roster drives four genuinely different lenses", () => {
  const pair: LensPair = {
    baseCurrency: "USD",
    quoteCurrency: "INR",
    spotRate: 88.5,
    pppValue: 80,
    interestDiff: { base: 5.5, quote: 6.5, diff: -1 },
    volatility: 4.2,
    change24h: 0.35,
  } as unknown as LensPair;

  it("each roster member scores through its OWN model (pre-fix: three of four shared one)", () => {
    const results = FOREX_MACRO_RISHIS.map((r) => ({ name: r.name, lens: r.lensModel, ...scoreForexLens(pair, r) }));
    for (const r of results) {
      expect(r.score).not.toBeNull();
      expect(r.reasoning.length).toBeGreaterThan(20);
    }
    // Four distinct reasonings AND at least two distinct scores — a shared
    // default branch would collapse them.
    expect(new Set(results.map((r) => r.reasoning)).size).toBe(FOREX_MACRO_RISHIS.length);
    expect(new Set(results.map((r) => r.score)).size).toBeGreaterThan(1);
  });

  it("fail-closed: an unobserved input yields no score for EVERY lens", () => {
    for (const r of FOREX_MACRO_RISHIS) {
      const out = scoreForexLens({ ...pair, volatility: null } as LensPair, r);
      expect(out.score).toBeNull();
      expect(out.signal).toBe("UNAVAILABLE");
      expect(out.comps).toEqual([]);
    }
  });
});
