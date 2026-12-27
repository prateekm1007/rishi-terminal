/**
 * T8 (coder directions) — Nifty 50 coverage: every symbol in the
 * dated NSE Indices snapshot (data/filings-universe.json, retrieved
 * 2026-12-23) must EXIST in the stock registry, under its CURRENT
 * NSE symbol. Stale registry keys are renamed (BAJAJAUTO → BAJAJ-AUTO,
 * SRTRANSFIN → SHRIRAMFIN, TATAMOTORS → TMPV per the demerger —
 * TMPV.NS serves "Tata Motors Passenger Vehicles Limited", repo
 * evidence docs/evidence/round24 — ADANITRANS → ADANIENSOL, "Adani
 * Energy Solutions Limited" per the same verified probe), with the
 * old symbols kept as ticker aliases so saved links/bookmarks and
 * saved holdings resolve (308 redirects + localStorage migration).
 *
 * Newly listed symbols (ETERNAL — the renamed Zomato successor —
 * and JIOFIN) enter as IDENTITY-ONLY records: name/sector/exchange
 * only, every fundamental unknown stays null/0 — NO invented seed
 * numbers (the P0-2 placeholder class). Renamed records keep their
 * existing numbers (identity continuity under the current symbol,
 * not new seed data).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { STOCKS } from "@/data/stocks";
import { resolveTickerSymbol } from "@/lib/registry/registryAudit";
import { resolveTickerAlias, TICKER_ALIASES } from "@/lib/registry/tickerRegistry";

const universe = JSON.parse(
  readFileSync(join(process.cwd(), "data/filings-universe.json"), "utf8"),
) as { companies: { symbol: string; isin: string }[] };

describe("T8 — every Nifty 50 universe symbol exists in the stock list", () => {
  it("the dated snapshot has 50 symbols and all are registry keys (exact)", () => {
    expect(universe.companies).toHaveLength(50);
    const missing = universe.companies
      .map((c) => c.symbol)
      .filter((s) => STOCKS[s] === undefined);
    expect(missing).toEqual([]);
  });

  it("the previously missing five are present under current NSE symbols", () => {
    for (const sym of ["BAJAJ-AUTO", "ETERNAL", "JIOFIN", "SHRIRAMFIN", "TMPV"]) {
      expect(STOCKS[sym], sym).toBeDefined();
      expect(STOCKS[sym].symbol).toBe(sym);
    }
  });
});

describe("T8 — stale symbols renamed, old links/holdings resolve via aliases", () => {
  const renames: Array<[string, string]> = [
    ["BAJAJAUTO", "BAJAJ-AUTO"],
    ["BAJAJ_AUTO", "BAJAJ-AUTO"],
    ["SRTRANSFIN", "SHRIRAMFIN"],
    ["TATAMOTORS", "TMPV"],
    ["ADANITRANS", "ADANIENSOL"],
    ["ZOMATO", "ETERNAL"],
  ];

  it("stale keys are gone from the registry", () => {
    for (const old of ["BAJAJAUTO", "SRTRANSFIN", "TATAMOTORS", "ADANITRANS"]) {
      expect(STOCKS[old], old).toBeUndefined();
      expect(TICKER_ALIASES[old]).toBeDefined();
    }
  });

  it("every old symbol resolves to its current canonical (server + client paths)", () => {
    for (const [oldSym, canonical] of renames) {
      expect(resolveTickerSymbol(oldSym), oldSym).toBe(canonical);
      expect(resolveTickerAlias(oldSym), oldSym).toBe(canonical);
    }
  });

  it("renamed records carry the current company names", () => {
    expect(STOCKS["TMPV"].name).toContain("Passenger Vehicles");
    expect(STOCKS["ADANIENSOL"].name).toContain("Adani Energy Solutions");
    expect(STOCKS["SHRIRAMFIN"].name).toContain("Shriram");
    expect(STOCKS["BAJAJ-AUTO"].name).toContain("Bajaj Auto");
  });
});

describe("T8 — newly listed symbols are identity-only (no invented seed numbers)", () => {
  for (const sym of ["ETERNAL", "JIOFIN"]) {
    it(`${sym}: identity present, scored fundamentals null (placeholder-unknown)`, () => {
      const s = STOCKS[sym];
      expect(s).toBeDefined();
      expect(s.name.length).toBeGreaterThan(2);
      expect(s.sector.length).toBeGreaterThan(0);
      expect(s.pe).toBeNull();
      expect(s.roe).toBeNull();
      expect(s.opm).toBeNull();
      expect(s.de).toBeNull();
      // identity-only marker: no invented operating numbers either
      expect(s.rev).toBe(0);
      expect(s.price).toBeNull(); // B4: missing price is null, never 0
    });
  }

  it("the registry grew by exactly the two listings (896 -> 898)", () => {
    expect(Object.keys(STOCKS)).toHaveLength(898);
  });
});
