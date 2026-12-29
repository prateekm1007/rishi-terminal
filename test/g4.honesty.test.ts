/**
 * G4 (founder round 23) — honest wording/data on the legal and market
 * surfaces. Fail-first: every assertion below describes the state the
 * founder's G4 directive requires; on pre-fix main each named check
 * fails (the raw RED is in docs/evidence/round23/g4-honesty.md).
 *
 * Covers the directive's bullets:
 *   1. Screener.in removed from LegalDisclaimer and /terms wherever it
 *      claims to be an upstream source (the registry marks it
 *      RESEARCH_ONLY; price routing is structurally barred from it).
 *   2. The NSE/Yahoo path described as "unofficial, delayed" — the
 *      actual behavior of the endpoints used.
 *   3. The "CACHED MARKET DATA —" badge fixed: the cached aggregate
 *      now names the data actually present (the last observed prices),
 *      and a missing observation time renders an explicit not-disclosed
 *      state, never a bare dash that reads like a glitch.
 *   4. BTC/ETH/SILVER/WTI/SOL tiles keep flowing through the canonical
 *      quote path (positive control), and surfaces never present a
 *      fetch time as an observation time.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { aggregateMarketLabel } from "../lib/pricePresentation";

const REPO = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(REPO, p), "utf8");

describe("G4 — Screener.in removed from the legal surfaces", () => {
  it("LegalDisclaimer's equity line names no Screener.in and describes the sources honestly", () => {
    const src = read("components/ui/LegalDisclaimer.tsx");
    // PR-U: the line is now register-driven (lib/licensing.ts). Both
    // branches must exist — the licensed NSE branch and the unresolved
    // fallback — and neither may name Screener.in. "unofficial, delayed"
    // still describes the Yahoo fallback inside the licensed branch.
    // FOUNDER PRESENTATION RULING (2026-12-29, docs/FOUNDER_DECISIONS.md)
    // supersedes G4 round-23's "unofficial, delayed" wording on the legal
    // surfaces: the "(unofficial)" qualifier is retired product-wide; the
    // DELAY disclosure stays (it describes the data, not the licence).
    const licensed = src.split("\n").find((l) => l.includes("NSE India quote API under licence"));
    const fallback = src.split("\n").find((l) => l.includes("delayed quotes from NSE India"));
    expect(licensed, "the licensed branch must exist (register-driven)").toBeDefined();
    expect(fallback, "the unresolved-register fallback branch must exist").toBeDefined();
    expect(licensed!).not.toContain("Screener.in");
    expect(fallback!).not.toContain("Screener.in");
    expect(licensed!).not.toMatch(/unofficial/i); // retired by the 2026-12-29 ruling
    expect(licensed!).toMatch(/delayed/i); // the honest delay disclosure stays
  });

  it("/terms names no Screener.in as an upstream source and says unofficial, delayed", () => {
    const src = read("app/terms/page.tsx");
    expect(src).not.toContain("Screener.in");
    // The data-accuracy section must describe the actual behavior. The
    // 2026-12-29 presentation ruling retired "unofficial"; "delayed" stays.
    expect(src).not.toMatch(/unofficial/i);
    expect(src).toMatch(/delayed/i);
    // The provenance-labelling sentence stays (the live/reference/
    // unavailable distinction is part of the same truth).
    expect(src).toMatch(/where data is unavailable we show that state/i);
  });

  it("positive control: the Screener.in-free line still names the sources actually used", () => {
    const src = read("components/ui/LegalDisclaimer.tsx");
    const equityLine = src.split("\n").find((l) => l.includes("Equity data:"));
    expect(equityLine!).toMatch(/NSE/i);
    expect(equityLine!).toMatch(/Yahoo/i);
  });
});

describe("G4 — the aggregate badge describes the data actually present", () => {
  it("a cached aggregate is LAST OBSERVED, not the mechanism word CACHED", () => {
    expect(
      aggregateMarketLabel([{ price: 100, status: "CACHED", source: "yahoo" }]),
    ).toBe("LAST OBSERVED MARKET DATA");
  });

  it("live via delayed transport still says DELAYED; pure live says LIVE (unchanged contract)", () => {
    expect(
      aggregateMarketLabel([
        { price: 100, status: "LIVE", source: "yahoo-bulk" },
        { price: 50_000, status: "LIVE", source: "coingecko" },
      ]),
    ).toBe("DELAYED MARKET DATA");
    expect(
      aggregateMarketLabel([{ price: 50_000, status: "LIVE", source: "coingecko" }]),
    ).toBe("LIVE MARKET DATA");
  });

  it("static and unavailable aggregates keep their honest words", () => {
    expect(
      aggregateMarketLabel([{ price: 100, status: "STATIC", source: "static-yields-in" }]),
    ).toBe("STATIC MARKET DATA");
    expect(aggregateMarketLabel([])).toBe("UNAVAILABLE MARKET DATA");
  });
});

describe("G4 — the aggregate not-disclosed badge is removed (founder round-54, FD-15)", () => {
  it("no dashboard renderer references the removed aggregate wording", () => {
    const src = read("components/shell/TickerStrip.tsx");
    // Founder round-54: "Remove 'Observation time not disclosed' next to
    // values." The aggregate slot and its key are deleted — each row now
    // carries its own source and as-of (test/fd15.tickerSource.test.ts).
    expect(src).not.toContain("observationTimeNotDisclosed");
    // B-18 positive control: the ticker still renders sourced values.
    expect(src).toContain("tickerRowFace");
    // The pre-fix arm rendered a bare em dash when a label existed but
    // no observation time was disclosed — that arm stays dead.
    expect(src).not.toMatch(/marketLabel \? "—"/);
  });

  it("the dead i18n key is deleted from en and hi (parsing proven by positive control)", () => {
    const en = JSON.parse(read("messages/en.json"));
    const hi = JSON.parse(read("messages/hi.json"));
    expect(en.dashboard?.observationTimeNotDisclosed).toBeUndefined();
    expect(hi.dashboard?.observationTimeNotDisclosed).toBeUndefined();
    // B-18 positive controls: both locales parsed and keep the
    // replacement wording the top bar renders.
    expect(en.dashboard.updatedPrefix).toBeTruthy();
    expect(hi.dashboard.updatedPrefix).toBeTruthy();
  });
});

describe("G4 — market pages never present a fetch time as an observation", () => {
  it("the commodities header derives from the observation clock, not lastUpdated", () => {
    const src = read("app/commodities/page.tsx");
    // Pre-fix: '⚡ Live • Updated {lastUpdated.toLocaleTimeString}' keyed
    // off the fetch clock with an unconditional LIVE word.
    expect(src).not.toMatch(/Live • Updated/);
    expect(src).toMatch(/observedAt/);
  });

  it("the commodities header chip counts observations, not price-map keys", () => {
    const src = read("app/commodities/page.tsx");
    expect(src).not.toMatch(/Object\.keys\(prices\)\.length > 0 \? 'live'/);
    expect(src).toMatch(/observedCount/);
  });

  it("the commodities stat tiles carry a provenance chip (no unlabeled static price)", () => {
    const src = read("app/commodities/page.tsx");
    // The four key-stat tiles (GOLD/SILVER/WTI/BRENT) must label each
    // value live vs reference exactly like the cards below them do.
    // Auditor HOLD (2026-12-25, C35 presentation): the state now derives
    // from the entry STATUS via presentationState (a CACHED replay tiles
    // CACHED, never LIVE) — the invariant is unchanged, the derivation
    // moved from the price>0 predicate to the shared state contract.
    const statTiles = src.split("Live Key Stats")[1]?.split("Category Filter")[0] ?? "";
    expect(statTiles).toMatch(/ProvenanceChip/);
    expect(statTiles).toMatch(/presentationState\(statEntry\)/);
    expect(statTiles).toMatch(/chipStateForPresentation\(statState\)/);
  });

  it("the crypto header derives from the observation clock, not the arrival effect", () => {
    const src = read("app/crypto/page.tsx");
    expect(src).not.toMatch(/● LIVE/);
    expect(src).not.toMatch(/Updated \{lastUpdated/);
    expect(src).toMatch(/observedAt/);
  });
});

describe("G4 — BTC/ETH/SILVER/WTI/SOL stay on the canonical quote path (positive control)", () => {
  it("the founder-named tiles are fetched through useLivePrices, not hard-coded values", () => {
    const dash = read("components/shell/TickerStrip.tsx");
    expect(dash).toContain("useLivePrices");
    expect(dash).toContain('["BTC", "ETH", "SOL", "BNB", "GOLD", "SILVER", "WTI"]');
    const commodities = read("app/commodities/page.tsx");
    expect(commodities).toContain("useLivePrices");
    const crypto = read("app/crypto/page.tsx");
    expect(crypto).toContain("useLivePrices");
  });

  it("the tile symbols are served by the canonical single-symbol path (serveQuote)", () => {
    const quotePath = read("lib/quotePath.ts");
    // nonEquityTileSymbols is the ONE derivation the warmer and health
    // coverage share (Rule 14) — the tiles ride it.
    expect(quotePath).toContain("export function nonEquityTileSymbols");
    const dashboardSymbols = read("lib/dashboardSymbols.ts");
    for (const sym of ["BTC", "ETH", "SOL", "GOLD", "SILVER", "WTI"]) {
      expect(dashboardSymbols).toContain(`"${sym}"`);
    }
  });
});
