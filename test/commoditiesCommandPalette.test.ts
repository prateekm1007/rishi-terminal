/**
 * Commodities unified v8 — the command palette's ranking / filtering logic
 * (lib/commodities/commandPalette.ts) and the shell's route helpers
 * (lib/commodities/shellNav.ts). Both modules are pure and client-safe: the
 * palette component only renders what they return, so the keyboard contract
 * (↑/↓, Enter, Shift+Enter, Esc) can be pinned without a DOM.
 *
 * Contract pinned here (blueprint §2E):
 *   - the 23 instruments are matched on name, symbol, instrument_id and
 *     group — case-insensitive, every whitespace token a substring of some
 *     field (so "silver mcx" narrows to the MCX leg alone);
 *   - the three views that exist today (Overview, Screener, Full Dossier)
 *     come first; nothing else is invented (no /spreads, /compare, /wisdom);
 *   - ranking is deterministic — no randomness anywhere;
 *   - the Full Dossier destination is the current instrument on a dossier
 *     route, elsewhere the first GLOBAL instrument that has a price, with
 *     the instrument's name in the link text so the destination is honest.
 */
import { describe, expect, it } from "vitest";
import { COMMODITIES } from "@/data/markets";
import {
  COMMODITY_UNIVERSE,
  buildUniverseRows,
  type CommodityUniverseRow,
  type QuoteInput,
} from "@/lib/commodities/universeCore";
import { buildPaletteResults, matchesTokens, rankInstruments, stepActive, type PaletteViewDef } from "@/lib/commodities/commandPalette";
import { dossierSwitchId, dossierSwitchRow, parseCommoditiesRoute, requestedDrawerId, screenerItemHref } from "@/lib/commodities/shellNav";

const registry = Object.fromEntries(COMMODITIES.map((c) => [c.symbol, { name: c.name, emoji: c.emoji, category: c.category }]));
const NOW = Date.parse("2027-01-02T07:52:00Z");

function q(price: number | null, pct: number | null = null, status = "LIVE", source = "yahoo"): QuoteInput {
  return price === null
    ? { price: null, changePercent24h: null, lastUpdated: null, status: "UNAVAILABLE", source: null }
    : { price, changePercent24h: pct, changeAbs: null, lastUpdated: "2026-12-31T21:59:55.000Z", status, source };
}

const ALL_QUOTED: Record<string, QuoteInput> = Object.fromEntries(
  COMMODITY_UNIVERSE.map((s) => [s.id, q(s.id === "GOLD" ? 3588.9 : s.id === "SILVER" ? 42.54 : 100, 1.5)]),
);

function rows(quotes: Record<string, QuoteInput> = ALL_QUOTED): CommodityUniverseRow[] {
  return buildUniverseRows({ registry, quotes, nowMs: NOW });
}

const VIEWS: readonly PaletteViewDef[] = [
  { id: "overview", label: "Overview", href: "/commodities" },
  { id: "screener", label: "Screener", href: "/commodities/screener" },
  { id: "dossier", label: "Full Dossier", href: "/commodities/GOLD" },
];

const ids = (items: readonly { kind: string; id: string }[]) => items.map((x) => `${x.kind}:${x.id}`);

describe("commodities unified v8 — token matching", () => {
  const hay = "Gold MCX GOLDMCX MCX:GOLD:FRONT Precious Metals";

  it("is case-insensitive and treats every whitespace token as a substring that must appear somewhere", () => {
    expect(matchesTokens(hay, "gold")).toBe(true);
    expect(matchesTokens(hay, "GOLD")).toBe(true);
    expect(matchesTokens(hay, "  gold   mcx ")).toBe(true);
    expect(matchesTokens(hay, "precious")).toBe(true);
    expect(matchesTokens(hay, "mcx:gold")).toBe(true);
    // each token must match — an AND over tokens, never an OR
    expect(matchesTokens(hay, "gold silver")).toBe(false);
    expect(matchesTokens(hay, "goldx")).toBe(false);
  });

  it("an empty or whitespace query matches everything", () => {
    expect(matchesTokens(hay, "")).toBe(true);
    expect(matchesTokens(hay, "   ")).toBe(true);
  });
});

describe("commodities unified v8 — instrument ranking", () => {
  it("matches name, symbol, instrument_id and group, in universe order", () => {
    expect(rankInstruments(rows(), "silver").map((r) => r.id)).toEqual(["SILVER", "SILVERMCX"]);
    expect(rankInstruments(rows(), "silver mcx").map((r) => r.id)).toEqual(["SILVERMCX"]);
    expect(rankInstruments(rows(), "znc").map((r) => r.id)).toEqual(["ZINC"]);
    expect(rankInstruments(rows(), "cbot:zs").map((r) => r.id)).toEqual(["SOYBEAN"]);
    expect(rankInstruments(rows(), "energy").map((r) => r.id)).toEqual(["WTI", "BRENT", "NATGAS", "CRUDEOILMCX", "NATGASMCX"]);
    expect(rankInstruments(rows(), "gc").map((r) => r.id)).toEqual(["GOLD"]);
    expect(rankInstruments(rows(), "").map((r) => r.id)).toHaveLength(23);
    expect(rankInstruments(rows(), "zzzz-nothing")).toEqual([]);
  });

  it("ranks an exact symbol first, then a symbol prefix, then the rest in universe order", () => {
    expect(rankInstruments(rows(), "gold").map((r) => r.id)).toEqual(["GOLD", "GOLDMCX"]);
    expect(rankInstruments(rows(), "GO").slice(0, 2).map((r) => r.id)).toEqual(["GOLD", "GOLDMCX"]);
    expect(rankInstruments(rows(), "copper").map((r) => r.id)).toEqual(["COPPER", "COPPERMCX"]);
  });

  it("is deterministic — the same input yields the same output, twice", () => {
    const a = rankInstruments(rows(), "a");
    const b = rankInstruments(rows(), "a");
    expect(a.map((r) => r.id)).toEqual(b.map((r) => r.id));
  });
});

describe("commodities unified v8 — palette results", () => {
  it("an empty query lists the three views first, then all 23 instruments", () => {
    const items = buildPaletteResults(rows(), "", VIEWS);
    expect(items).toHaveLength(26);
    expect(items.slice(0, 3).map((x) => x.id)).toEqual(["overview", "screener", "dossier"]);
    expect(items.slice(0, 3).every((x) => x.kind === "view")).toBe(true);
    expect(items.slice(3).every((x) => x.kind === "instrument")).toBe(true);
    expect(items.slice(3).map((x) => x.id)).toEqual(COMMODITY_UNIVERSE.map((s) => s.id));
  });

  it("a query filters views and instruments with the same token rule; nothing is invented", () => {
    expect(ids(buildPaletteResults(rows(), "screener", VIEWS))).toEqual(["view:screener"]);
    expect(ids(buildPaletteResults(rows(), "dossier", VIEWS))).toEqual(["view:dossier"]);
    expect(ids(buildPaletteResults(rows(), "overview", VIEWS))).toEqual(["view:overview"]);
    expect(ids(buildPaletteResults(rows(), "silver", VIEWS))).toEqual(["instrument:SILVER", "instrument:SILVERMCX"]);
    expect(buildPaletteResults(rows(), "zzzz", VIEWS)).toEqual([]);
  });

  it("every result is actionable: a view carries an internal /commodities href, an instrument carries its canonical row", () => {
    for (const x of buildPaletteResults(rows(), "", VIEWS)) {
      if (x.kind === "view") expect(x.href.startsWith("/commodities")).toBe(true);
      else {
        expect(x.row.instrument_id).toMatch(/^[A-Z]+:[A-Z0-9]+:FRONT$/);
        expect(x.row.id).toBe(x.id);
      }
    }
  });

  it("↑/↓ step the active result with wrap-around; an empty list has no active index", () => {
    expect(stepActive(0, 1, 26)).toBe(1);
    expect(stepActive(25, 1, 26)).toBe(0);
    expect(stepActive(0, -1, 26)).toBe(25);
    expect(stepActive(7, -1, 26)).toBe(6);
    expect(stepActive(0, 1, 0)).toBe(-1);
  });
});

describe("commodities unified v8 — shell route helpers", () => {
  it("parses the three commodities routes and nothing else", () => {
    expect(parseCommoditiesRoute("/commodities")).toEqual({ view: "overview", symbol: null });
    expect(parseCommoditiesRoute("/commodities/")).toEqual({ view: "overview", symbol: null });
    expect(parseCommoditiesRoute("/commodities/screener")).toEqual({ view: "screener", symbol: null });
    expect(parseCommoditiesRoute("/commodities/screener/")).toEqual({ view: "screener", symbol: null });
    expect(parseCommoditiesRoute("/commodities/GOLD")).toEqual({ view: "dossier", symbol: "GOLD" });
    expect(parseCommoditiesRoute("/commodities/gold")).toEqual({ view: "dossier", symbol: "GOLD" });
    expect(parseCommoditiesRoute("/commodities/wisdom/GOLD")).toEqual({ view: "other", symbol: null });
    expect(parseCommoditiesRoute("/stocks")).toEqual({ view: "other", symbol: null });
    expect(parseCommoditiesRoute("/")).toEqual({ view: "other", symbol: null });
  });

  it("the Full Dossier switcher target is the current instrument on a dossier route", () => {
    const r = rows();
    expect(dossierSwitchId({ view: "dossier", symbol: "BRENT" }, r)).toBe("BRENT");
    expect(dossierSwitchId({ view: "dossier", symbol: "LEADMCX" }, r)).toBe("LEADMCX");
    // a symbol the universe does not serve falls through to the default target
    expect(dossierSwitchId({ view: "dossier", symbol: "NOPE" }, r)).toBe("GOLD");
  });

  it("elsewhere it is the first GLOBAL instrument that has a price — never an MCX row, never an unpriced one", () => {
    const r = rows({ ...ALL_QUOTED, GOLD: q(null) });
    expect(dossierSwitchId({ view: "overview", symbol: null }, r)).toBe("SILVER");
    expect(dossierSwitchId({ view: "screener", symbol: null }, r)).toBe("SILVER");
    const mcxOnlyQuoted = rows({
      ...Object.fromEntries(COMMODITY_UNIVERSE.filter((s) => s.scope === "global").map((s) => [s.id, q(null)])),
      ...Object.fromEntries(COMMODITY_UNIVERSE.filter((s) => s.scope === "mcx").map((s) => [s.id, ALL_QUOTED[s.id]!])),
    });
    // all global rows withheld → the first global instrument by display order, so the link still says where it goes
    expect(dossierSwitchId({ view: "overview", symbol: null }, mcxOnlyQuoted)).toBe("GOLD");
    const target = dossierSwitchRow({ view: "overview", symbol: null }, r);
    expect(target?.id).toBe("SILVER");
    expect(target?.scope).toBe("global");
  });

  it("the screener's ?item= deep link reads one uppercase id and ignores anything else", () => {
    expect(requestedDrawerId("?item=brent")).toBe("BRENT");
    expect(requestedDrawerId("?item=BRENT&x=1")).toBe("BRENT");
    expect(requestedDrawerId("?x=1&item=ZINCMCX")).toBe("ZINCMCX");
    expect(requestedDrawerId("?item=")).toBeNull();
    expect(requestedDrawerId("?item=%20%20")).toBeNull();
    expect(requestedDrawerId("")).toBeNull();
    expect(screenerItemHref("BRENT")).toBe("/commodities/screener?item=BRENT");
  });
});
