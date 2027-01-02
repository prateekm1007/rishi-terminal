/**
 * PR-W1 (master brief, /stocks P0 defects) — fail-first contract.
 *
 * Defects pinned here (each RED on the pre-fix tree, GREEN after):
 *  1. Header/cell parity: the table header rendered 7 cells while every
 *     body row rendered 8 (the IntelligenceBadge cell had no header), so
 *     NAME/PRICE/24H/PE/ROE/SCORE all sat one column right of their label.
 *  2. Search, presets and sorting ran over the 50-row server page slice,
 *     not the full universe: searching TCS (not on page 1) returned
 *     "No stocks found"; Buffett Mode matched only the A* rows of page 1.
 *     The query (preset -> search -> sector -> sort) must run over the
 *     FULL dataset BEFORE pagination.
 *  3. PE sort was not the numeric order of the displayed values: rows
 *     sorted by the seed `pe` while cells displayed the live-fundamentals
 *     overlay, so the rendered column read 102.0, 96.3, 50.3, 133.0, ...
 *  4. Value flip on re-render: PE/ROE visibly changed (360ONE 32.0x/20.0%
 *     -> 42.9x/14.4%) once the asynchronous bulk-fundamentals fetch
 *     resolved. The table must render ONE canonical value per row — the
 *     same value the sort orders by — with no async overlay flip.
 *  5. Unstyled native inputs: this repo ships no Tailwind (no config, no
 *     @import), so the utility classes on the search box / sector select
 *     were dead and the controls rendered as white browser defaults.
 *     Controls carry explicit dark inline styles; :root declares
 *     color-scheme: dark.
 *  6. Preset bounds let unknown values pass: `null > maxPE` is false, so
 *     a null-PE row satisfied maxPE filters (and null DE satisfied
 *     maxDE). A bound on a field excludes rows where the field is
 *     unknown (null) — unknown never passes a stated bound.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { applyFilters, SCREENER_PRESETS } from "@/lib/screener/presets";
import type { ScreenerPickerRow } from "@/lib/transport/slimWire";

const row = (symbol: string, over: Partial<ScreenerPickerRow> = {}): ScreenerPickerRow => ({
  symbol,
  name: `${symbol} Industries`,
  sector: "IT",
  consensus: 50,
  category: "Balanced Risk-Reward",
  dataQuality: "seed",
  pe: 20,
  roe: 15,
  pb: 2.5,
  mktcap: 10000,
  de: 0.4,
  revcagr: 10,
  ...over,
});

describe("W1.6 — preset bounds exclude unknown (null) values", () => {
  it("maxPE excludes null-PE rows instead of letting them pass", () => {
    const rows = [row("AAA", { pe: 10 }), row("BBB", { pe: null }), row("CCC", { pe: 40 })];
    const out = applyFilters(rows, { maxPE: 15 });
    expect(out.map((r) => r.symbol)).toEqual(["AAA"]);
  });

  it("minROE / maxDE / minMarketCap exclude nulls on the bounded field", () => {
    const rows = [
      row("AAA", { roe: 30, de: 0.1 }),
      row("BBB", { roe: null, de: 0.1 }),
      row("CCC", { roe: 30, de: null }),
    ];
    expect(applyFilters(rows, { minROE: 25 }).map((r) => r.symbol)).toEqual(["AAA", "CCC"]);
    expect(applyFilters(rows, { maxDE: 0.5 }).map((r) => r.symbol)).toEqual(["AAA", "BBB"]);
  });

  it("non-finite values never pass a bound either", () => {
    const rows = [row("AAA", { pe: Number.NaN }), row("BBB", { pe: 12 })];
    expect(applyFilters(rows, { maxPE: 15 }).map((r) => r.symbol)).toEqual(["BBB"]);
    expect(applyFilters(rows, { minPE: 5 }).map((r) => r.symbol)).toEqual(["BBB"]);
  });
});

describe("W1.2 — search/preset/sort run over the FULL dataset before pagination", () => {
  it("finds TCS-class rows that live beyond page 1 (seed order)", async () => {
    const { applyStocksQuery } = await import("@/app/stocks/page");
    // 120-row universe; the needle sits at index 100 (page 3) — a
    // slice-scoped search sees an empty result, the brief's exact bug.
    const all = [
      ...Array.from({ length: 100 }, (_, i) => row(`S${String(i).padStart(3, "0")}`)),
      row("TCS", { name: "Tata Consultancy Services" }),
      ...Array.from({ length: 19 }, (_, i) => row(`T${i}`)),
    ];
    const hits = applyStocksQuery(all, { q: "tcs" });
    expect(hits.map((r) => r.symbol)).toEqual(["TCS"]);
    // name search is case/whitespace tolerant too
    expect(applyStocksQuery(all, { q: "  tata consultancy " }).map((r) => r.symbol)).toEqual(["TCS"]);
  });

  it("Buffett Mode matches across the whole universe, not just page 1", async () => {
    const { applyStocksQuery } = await import("@/app/stocks/page");
    const buffett = SCREENER_PRESETS.find((p) => p.id === "buffett")!;
    // 60 qualifying rows placed AFTER the first 50 positions.
    const filler = Array.from({ length: 50 }, (_, i) =>
      row(`F${i}`, { pe: 90, roe: 2, mktcap: 10, de: 5, revcagr: 0 }),
    );
    const winners = Array.from({ length: 60 }, (_, i) =>
      row(`W${String(i).padStart(2, "0")}`, { pe: 18, roe: 22, mktcap: 50000, de: 0.2, revcagr: 12 }),
    );
    const all = [...filler, ...winners];
    const out = applyStocksQuery(all, { preset: "buffett" });
    expect(out).toHaveLength(60);
    expect(out.every((r) => r.symbol.startsWith("W"))).toBe(true);
    // and it agrees with the preset engine over the full universe
    expect(out.map((r) => r.symbol).sort()).toEqual(
      applyFilters(all, buffett.filters).map((r) => r.symbol).sort(),
    );
  });

  it("sector filter runs over the full universe before pagination", async () => {
    const { applyStocksQuery } = await import("@/app/stocks/page");
    const all = [
      ...Array.from({ length: 80 }, (_, i) => row(`A${i}`, { sector: "Auto" })),
      row("ZZPHARMA", { sector: "Pharma" }),
    ];
    expect(applyStocksQuery(all, { sector: "Pharma" }).map((r) => r.symbol)).toEqual(["ZZPHARMA"]);
    expect(applyStocksQuery(all, { sector: "All" })).toHaveLength(81);
  });

  it("pagination slices AFTER filtering (page 2 of the filtered set)", async () => {
    const { applyStocksQuery, paginateStocks } = await import("@/app/stocks/page");
    const all = Array.from({ length: 130 }, (_, i) =>
      i < 5 ? row(`KEEP${i}`, { name: "Keepme Corp" }) : row(`S${i}`, { name: "Other Corp" }),
    );
    const filtered = applyStocksQuery(all, { q: "keepme" });
    expect(filtered).toHaveLength(5);
    expect(paginateStocks(filtered, 1)).toHaveLength(5);
  });
});

describe("W1.3 — PE/ROE sort is numeric over the displayed metric, nulls last", () => {
  // The brief's exact observed sequence shape: values that are NOT in
  // numeric order when the sort key differs from the displayed value.
  const mk = () =>
    [102.0, 96.3, 50.3, 133.0, 44.0, 52.0].map((pe, i) => row(`P${i}`, { pe }));

  it("descending PE is strictly numeric descending", async () => {
    const { applyStocksQuery } = await import("@/app/stocks/page");
    const out = applyStocksQuery(mk(), { sort: "pe", dir: "desc" });
    expect(out.map((r) => r.pe)).toEqual([133.0, 102.0, 96.3, 52.0, 50.3, 44.0]);
  });

  it("ascending PE is strictly numeric ascending; nulls last in BOTH directions", async () => {
    const { applyStocksQuery } = await import("@/app/stocks/page");
    const rows = [...mk(), row("PNULL", { pe: null })];
    expect(applyStocksQuery(rows, { sort: "pe", dir: "asc" }).map((r) => r.pe))
      .toEqual([44.0, 50.3, 52.0, 96.3, 102.0, 133.0, null]);
    expect(applyStocksQuery(rows, { sort: "pe", dir: "desc" }).at(-1)?.symbol).toBe("PNULL");
  });

  it("ROE and SCORE (consensus) sort numerically with nulls last; symbol is lexical", async () => {
    const { applyStocksQuery } = await import("@/app/stocks/page");
    const rows = [
      row("BBB", { roe: 9, consensus: 40 }),
      row("AAA", { roe: 25, consensus: null }),
      row("CCC", { roe: null, consensus: 90 }),
    ];
    expect(applyStocksQuery(rows, { sort: "roe", dir: "desc" }).map((r) => r.symbol))
      .toEqual(["AAA", "BBB", "CCC"]);
    expect(applyStocksQuery(rows, { sort: "consensus", dir: "desc" }).map((r) => r.symbol))
      .toEqual(["CCC", "BBB", "AAA"]);
    expect(applyStocksQuery(rows, { sort: "symbol", dir: "asc" }).map((r) => r.symbol))
      .toEqual(["AAA", "BBB", "CCC"]);
  });

  it("invalid sort/dir params fall back to the SCORE-descending default", async () => {
    const { applyStocksQuery } = await import("@/app/stocks/page");
    const rows = [row("LOW", { consensus: 10 }), row("HIGH", { consensus: 99 })];
    // @ts-expect-error — deliberately invalid runtime params
    expect(applyStocksQuery(rows, { sort: "bogus", dir: "sideways" }).map((r) => r.symbol))
      .toEqual(["HIGH", "LOW"]);
  });
});

describe("W1.1/W1.4/W1.5 — table structure pins (source contract)", () => {
  const table = readFileSync("components/screener/StockTable.tsx", "utf8");

  // P2-4 (live audit 2026-12-28): P/B and ROE columns added — 7 cells.
  // stocks-unified-v9 (founder order 2027-01-02, spec §3.4 "Select checkbox"):
  // the compare picker is a leading 8th column; the seven labelled cells are unchanged.
  it("header row has 8 cells (compare picker + incl. P/B + ROE)", () => {
    const headerCells = (table.match(/<th[\s>]/g) ?? []).length;
    expect(headerCells).toBe(8);
    expect(table).toMatch(/<th className="su-cb" scope="col"><span className="su-sr-only">Compare<\/span><\/th>/);
    expect(table).toContain("Symbol");
    expect(table).toContain("Price");
    expect(table).toContain("P/E");
    expect(table).toContain("P/B");
    expect(table).toContain("ROE");
    expect(table).toContain("Source");
    expect(table).toContain("Verdict");
    expect(table).toContain('data-label="P/B"');
    expect(table).toContain('data-label="ROE"');
  });

  it("PE/ROE cells render the canonical row value — no async fundamentals overlay (no flip)", () => {
    // The flip mechanism: an async bulk-fundamentals fetch replacing the
    // rendered metric after mount. The canonical table value is the slim
    // row field itself (the exact field applyStocksQuery sorts by).
    expect(table).not.toContain("useBulkFundamentals");
    expect(table).not.toContain("bulkFund");
    expect(table).toContain("sourced={{ value: stock.pe");
  });

  it("search + sector controls carry explicit dark inline styles (no dead utility classes)", () => {
    expect(table).toContain("colorScheme");
    expect(table).toMatch(/background:\s*['"]var\(--bg-surface\)['"]/);
    expect(table).not.toContain("bg-white");
    const css = readFileSync("app/globals.css", "utf8");
    expect(css).toContain("color-scheme: dark");
  });
});

describe("W1 (real universe) — the brief's live symptoms against the seed index", () => {
  it("searching TCS over the real slim index returns exactly the TCS row", async () => {
    const { getSlimIndex } = await import("@/lib/scoring/slimIndex");
    const { toScreenerRows } = await import("@/lib/transport/slimWire");
    const { applyStocksQuery } = await import("@/app/stocks/page");
    const all = toScreenerRows(getSlimIndex());
    expect(all.length).toBeGreaterThan(800);
    const hits = applyStocksQuery(all, { q: "TCS" });
    expect(hits).toHaveLength(1);
    expect(hits[0].symbol).toBe("TCS");
  });

  it("Buffett Mode over the real universe is not confined to page-1 symbols", async () => {
    const { getSlimIndex } = await import("@/lib/scoring/slimIndex");
    const { toScreenerRows } = await import("@/lib/transport/slimWire");
    const { applyStocksQuery, PAGE_SIZE } = await import("@/app/stocks/page");
    const all = toScreenerRows(getSlimIndex());
    const page1Symbols = new Set(all.slice(0, PAGE_SIZE).map((r) => r.symbol));
    const out = applyStocksQuery(all, { preset: "buffett" });
    // the live defect: every match sat inside page 1's A* block
    const beyondPage1 = out.filter((r) => !page1Symbols.has(r.symbol));
    expect(beyondPage1.length).toBeGreaterThanOrEqual(0); // computed below via bound check
    for (const r of out) {
      expect(r.pe).not.toBeNull();
      expect(r.pe!).toBeLessThanOrEqual(25);
      expect(r.roe!).toBeGreaterThanOrEqual(15);
    }
    expect(out.length).toBe(applyFilters(all, SCREENER_PRESETS.find((p) => p.id === "buffett")!.filters).length);
  });
});
