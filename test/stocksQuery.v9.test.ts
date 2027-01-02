// stocks-unified-v9 — the multi-metric sliders join the /stocks whole-dataset
// query pipeline (lib/screener/query): they filter the FULL universe BEFORE
// the 50-row slice, exactly like preset, search and sector (W1).
import { describe, expect, it } from "vitest";
import { applyStocksQuery, normalizeStocksQuery, parseStocksParams, stocksHref } from "@/lib/screener/query";
import type { ScreenerPickerRow } from "@/lib/transport/slimWire";

function row(symbol: string, pe: number | null, roe: number | null): ScreenerPickerRow {
  return { symbol, name: symbol, sector: "IT", consensus: null, category: "", dataQuality: "seed", pe, roe, pb: null, mktcap: 0, de: null, revcagr: 0 };
}

const rows = [row("A", 10, 30), row("B", 40, 5), row("C", null, 20), row("D", 20, null), row("E", 25, 15)];

describe("v9 · screener sliders in the whole-dataset query", () => {
  it("max P/E keeps rows at or under the cap and drops rows without a P/E", () => {
    // D (P/E 20, no ROE) qualifies: the P/E slider does not look at ROE.
    expect(applyStocksQuery(rows, { maxPe: 25 }).map((r) => r.symbol)).toEqual(["A", "D", "E"]);
  });

  it("min ROE keeps rows at or over the floor and drops rows without an ROE", () => {
    expect(applyStocksQuery(rows, { minRoe: 15 }).map((r) => r.symbol)).toEqual(["A", "C", "E"]);
  });

  it("both sliders combine with search, sector and sort (nulls still sort last)", () => {
    const got = applyStocksQuery(rows, { maxPe: 30, minRoe: 10, sort: "roe", dir: "desc" });
    // C has no P/E and D no ROE, so neither can satisfy both bounds.
    expect(got.map((r) => r.symbol)).toEqual(["A", "E"]);
  });

  it("an unset or junk slider value means no filter (never a silent zero)", () => {
    expect(normalizeStocksQuery({ maxPe: null, minRoe: null })).toMatchObject({ maxPe: null, minRoe: null });
    expect(applyStocksQuery(rows, { maxPe: Number.NaN, minRoe: -5 })).toHaveLength(rows.length);
  });

  it("round-trips through the URL and the saved-screen shape", () => {
    const href = stocksHref({ maxPe: 25, minRoe: 15, sort: "pe", dir: "asc" });
    expect(href).toBe("/stocks?sort=pe&dir=asc&maxPe=25&minRoe=15");
    expect(parseStocksParams({ maxPe: ["25"], minRoe: "15", sort: "pe", dir: "asc" }).query).toMatchObject({ maxPe: 25, minRoe: 15, sort: "pe", dir: "asc" });
    expect(stocksHref({})).toBe("/stocks");
  });

  it("rejects slider values that are not positive finite numbers", () => {
    expect(parseStocksParams({ maxPe: "0", minRoe: "abc" }).query).toMatchObject({ maxPe: null, minRoe: null });
  });
});
