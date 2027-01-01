/**
 * today-v8-audit-defects — the two defects the Today v8 live Chromium
 * audit found on production (reproduced 2027-01-01T11:58Z):
 *
 *   1. Searching `NIFTY` in the shell combobox answered "No results found"
 *      while NIFTY 50 was quoted on the same page. Root cause: the search
 *      route's candidate set had no indices and no common-name aliases.
 *   2. Clicking an Ask prompt chip left the composer's text unchanged.
 *      Root cause: the chip bypassed the composer state and opened the
 *      sheet directly.
 *
 * Both fail on the pre-fix tree (RED) and pass after (GREEN).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

import {
  INDEX_ALIASES,
  INDEX_SEARCH_ROWS,
  aliasesFor,
  matchInstrument,
  normalizeQuery,
} from "@/lib/search/instrumentSearch";
import { getIndexBySymbol, INDIAN_INDEXES, GLOBAL_INDEXES } from "@/data/indexes";

const req = (url: string) => ({ url, headers: { get: () => null } }) as never;

async function search(q: string): Promise<Array<{ symbol: string; name: string; category: string; url: string }>> {
  const { GET } = await import("@/app/api/search/route");
  const res = await GET(req(`http://localhost:3000/api/search?q=${encodeURIComponent(q)}`));
  const body = await res.json();
  return body.results ?? [];
}

const read = (rel: string) => readFileSync(path.join(process.cwd(), rel), "utf8");

describe("today-v8-audit-defects — indices are searchable instruments", () => {
  it("the index rows are derived from the one registry and link to /index/[symbol]", () => {
    const registrySymbols = [...INDIAN_INDEXES, ...GLOBAL_INDEXES].map((i) => i.symbol);
    expect(INDEX_SEARCH_ROWS.map((r) => r.symbol)).toEqual(registrySymbols);
    for (const row of INDEX_SEARCH_ROWS) {
      expect(getIndexBySymbol(row.symbol)).toBeDefined();
      expect(row.category).toBe("index");
      expect(row.url).toBe(`/index/${row.symbol}`);
    }
  });

  it("every alias resolves to a registry symbol (no dead ends)", () => {
    expect(INDEX_ALIASES.size).toBeGreaterThan(10);
    for (const [, target] of INDEX_ALIASES) expect(getIndexBySymbol(target)).toBeDefined();
    expect(INDEX_ALIASES.get(normalizeQuery("nifty"))).toBe("NIFTY50");
    expect(INDEX_ALIASES.get(normalizeQuery("Bank  Nifty"))).toBe("NIFTYBANK");
    expect(INDEX_ALIASES.get(normalizeQuery("s&p 500"))).toBe("SP500");
    expect(INDEX_ALIASES.has("DOESNOTEXIST")).toBe(false);
  });

  it("matchInstrument scores alias, symbol, prefix, name and rejects the rest", () => {
    const niftyAliases = aliasesFor("NIFTY50");
    expect(matchInstrument("NIFTY50", "Nifty 50", "NIFTY", niftyAliases)).toBe(0);
    expect(matchInstrument("NIFTY50", "Nifty 50", "NIFTY50", niftyAliases)).toBe(0);
    expect(matchInstrument("NIFTY50", "Nifty 50", "NIFTY", [])).toBe(1);
    // An exact alias wins (0); the same words reach the row by NAME alone
    // (2) when no alias table is supplied.
    expect(matchInstrument("NIFTYBANK", "Nifty Bank", "NIFTY BANK", aliasesFor("NIFTYBANK"))).toBe(0);
    expect(matchInstrument("NIFTYBANK", "Nifty Bank", "NIFTY BANK", [])).toBe(2);
    // A partial alias ("BANKNIF…" of BANKNIFTY) still reaches the row; the
    // registry name "Nifty Bank" does not contain it, so only the alias
    // prefix can match (3).
    expect(matchInstrument("NIFTYBANK", "Nifty Bank", "BANKNIF", aliasesFor("NIFTYBANK"))).toBe(3);
    expect(matchInstrument("NIFTYBANK", "Nifty Bank", "BANKNIF", [])).toBe(9);
    expect(matchInstrument("RELIANCE", "Reliance Industries", "NIFTY")).toBe(9);
    expect(matchInstrument("SENSEX", "BSE Sensex", "BANK", aliasesFor("SENSEX"))).toBe(9);
  });

  it("NIFTY, SENSEX, BANK NIFTY and S&P 500 resolve through the route; an unknown query stays empty", async () => {
    const nifty = await search("NIFTY");
    expect(nifty[0]).toMatchObject({ symbol: "NIFTY50", category: "index", url: "/index/NIFTY50" });

    const sensex = await search("SENSEX");
    expect(sensex[0]).toMatchObject({ symbol: "SENSEX", category: "index", url: "/index/SENSEX" });

    const bank = await search("BANK NIFTY");
    expect(bank[0]).toMatchObject({ symbol: "NIFTYBANK", category: "index", url: "/index/NIFTYBANK" });

    const sp = await search("S&P 500");
    expect(sp[0]).toMatchObject({ symbol: "SP500", category: "index", url: "/index/SP500" });

    // Positive control (C10): a stock the route always answered.
    const rel = await search("RELIANCE");
    expect(rel[0]).toMatchObject({ symbol: "RELIANCE", category: "stock", url: "/stock/RELIANCE" });

    // The honest empty state is unchanged.
    expect(await search("ZZZZNOTANINSTRUMENT")).toEqual([]);
  });

  it("a stock whose name contains the query still ranks behind an exact index alias", async () => {
    // "NIFTY" must surface the index first, never a stock whose name
    // merely contains the word.
    const rows = await search("NIFTY");
    expect(rows[0].category).toBe("index");
  });

  it("the shell search bar labels the index category", () => {
    const src = read("components/ui/GlobalSearchBar.tsx");
    expect(src).toContain('index: "INDEX"');
    expect(src).toContain('| "index"');
  });
});

describe("today-v8-audit-defects — an Ask chip replaces the composer text", () => {
  it("the chip sets the composer state and refocuses the input; submit stays the one requestAsk path", () => {
    const src = read("components/dashboard/p1/TodayAskBar.tsx");
    // The chip handler replaces the composer (state + focus) …
    expect(src).toMatch(/onClick=\{\(\) => \{\s*setQuestion\(chip\.question\);\s*inputRef\.current\?\.focus\(\);/);
    // … and never opens the sheet on its own.
    expect(src).not.toMatch(/onClick=\{\(\) => requestAsk\(chip\.question\)\}/);
    // Enter and the Ask button share `submit`, which is the only requestAsk call.
    expect(src.match(/requestAsk\(/g)?.length).toBe(1);
    expect(src).toContain("if (canAsk) requestAsk(question);");
    expect(src).toContain("ref={inputRef}");
    expect(src).not.toContain("fetch(");
  });
});
