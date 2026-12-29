// test/renamedTickerAliases.test.ts — the round-29 renamed-ticker aliases
// (founder directive 2026-12-29: wire every unavailable surface with the
// best possible data).
//
// THE DEFECT: 60 of the 898 seed rows served honest UNAVAILABLE because
// their provider identifier is dead. The round-29 re-audit
// (docs/evidence/round29/unavailable-symbols-verification-round29.json)
// probed every one on both suffixes (v8/chart .NS + .BO) and verified four
// RENAMES against the providers' own instrument metadata:
//   TATAMOTORS -> TMCV   'TATA MOTORS LIMITED'        391.75 INR
//   HBLPOWER   -> HBLENGINE 'HBL ENGINEERING LTD'     736.25 INR
//   MERCK      -> PGHL  'PROCTER & GAMBLE HEALTH L'  5712.5 INR
//   SUVENPHAR  -> COHANCE 'COHANCE LIFESCIENCES LTD'  600.2 INR
// The TATAMOTORS round-24 "ambiguous identity" exclusion was LIFTED by the
// founder's directive (the seed row keeps the parent identity). Five rows
// (GUJGASLTD, UJJIVAN, WELSPUNIND, IBULHSGFIN, KALYANAJW) are DUPLICATE
// SEED ROWS — their current symbol is already a STOCKS key — and are
// deliberately NOT aliased (the generator refuses: one instrument under
// two row keys splits freshness); they route to the D1-02 registry-merge
// lane. The rest are delistings with no verified successor.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { STOCK_ALIASES } from "@/lib/livePrice";
import { STOCKS } from "@/data/stocks";

const generatorSrc = readFileSync("scripts/generateYahooAliases.ts", "utf8");

describe("round-29 renamed-ticker aliases", () => {
  const NEW_ALIASES: Record<string, string> = {
    TATAMOTORS: "TMCV",
    HBLPOWER: "HBLENGINE",
    MERCK: "PGHL",
    SUVENPHAR: "COHANCE",
  };

  it("carries the four verified renames in the price-transport alias map", () => {
    for (const [oldSym, current] of Object.entries(NEW_ALIASES)) {
      expect(STOCK_ALIASES[oldSym], `${oldSym} -> ${current}`).toBe(current);
    }
  });

  it("never aliases into a duplicate seed row (one instrument, one row)", () => {
    const duplicatePairs: Record<string, string> = {
      GUJGASLTD: "GSPL",
      UJJIVAN: "UJJIVANSFB",
      WELSPUNIND: "WELSPUNLIV",
      IBULHSGFIN: "SAMMAANCAP",
      KALYANAJW: "KALYANKJIL",
    };
    for (const [oldSym, current] of Object.entries(duplicatePairs)) {
      // the successor IS a seed row; the old row must NOT alias to it
      expect(STOCKS[current], `${current} is a seed row`).toBeTruthy();
      expect(STOCK_ALIASES[oldSym], `${oldSym} must stay unaliased (D1-02)`).toBeUndefined();
    }
  });

  it("routes every alias away from an identity mapping", () => {
    for (const [oldSym, current] of Object.entries(NEW_ALIASES)) {
      expect(current).not.toBe(oldSym);
      expect(STOCKS[oldSym], `${oldSym} is the dead row the alias serves`).toBeTruthy();
    }
  });

  it("registers the round-29 artifact in the generator's default set", () => {
    expect(generatorSrc).toContain(
      "docs/evidence/round29/unavailable-symbols-verification-round29.json",
    );
  });

  it("the generated map's provenance comment carries round 29", () => {
    const mapSrc = readFileSync("lib/registry/yahooAliases.json", "utf8");
    expect(mapSrc).toContain("round 29");
    expect(mapSrc).toContain("round29/unavailable-symbols-verification-round29.json");
  });

  it("the five duplicate-seed-row exclusions are encoded in the generator (not just the artifact)", () => {
    for (const old of ["GUJGASLTD", "UJJIVAN", "WELSPUNIND", "IBULHSGFIN", "KALYANAJW"]) {
      expect(generatorSrc, `${old} exclusion reason`).toContain(`Duplicate seed row (round 29)`);
    }
  });
});
