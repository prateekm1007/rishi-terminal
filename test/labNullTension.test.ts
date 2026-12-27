/**
 * T2 + T3 (coder directions) — null tension/spread honesty in the Lab.
 *
 * T2: CompareTab crashed on `e.tension.split(' ')` when a row has no
 * verdict (tension is null under F007). Render test: TCS alone, then
 * TCS+INFY, both verdict-less — must render "—" without throwing.
 * T3: OverviewTab coerced `row?.tensionSpread ?? 0`, turning
 * "not observed" into a real 0 that defeated the council guard and
 * printed a false "Strong Consensus". The spread now stays null;
 * only OBSERVED spreads (a real 0 included) enter the reading.
 */
import { describe, expect, it, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";

vi.mock("@/hooks/useLivePrices", () => ({
  useLivePrices: () => ({ prices: {}, loading: false, error: null, observedAt: null }),
}));
vi.mock("@/hooks/useFundamentals", () => ({
  useBulkFundamentals: () => ({ fundamentals: {}, loading: false, error: null }),
  useFundamentals: () => ({ fundamentals: null, loading: false, error: null }),
}));
vi.mock("@/lib/language", () => ({
  useLanguage: () => ({ t: (k: string) => k, lang: "en", setLang: () => {} }),
}));

import CompareTab from "@/components/lab/CompareTab";
import {
  councilReadingForSpreads,
  observedSpreadAverage,
} from "@/lib/lab/councilSpread";
import type { SlimStockRow } from "@/lib/scoring/slimIndex";

function verdictlessRow(symbol: string): SlimStockRow {
  return {
    symbol,
    name: `${symbol} Ltd`,
    sector: "IT",
    consensus: null,
    category: "No Verdict — Seed Data",
    dataQuality: "seed",
    topBull: null,
    topBear: null,
    tension: null,
    tensionSpread: null,
    summaryScores: [],
    pe: null,
    roe: null,
    mktcap: 1000,
    de: null,
    revcagr: 0,
    fcf: 0,
  } as SlimStockRow;
}

const scoredRow: SlimStockRow = {
  ...verdictlessRow("INFY"),
  consensus: 72,
  category: "Favourable",
  dataQuality: "live",
  tension: "Moderate Disagreement",
  tensionSpread: 42,
  topBull: { name: "Lynch", full: "Peter Lynch", label: "x", score: 90 } as never,
  topBear: { name: "Graham", full: "Benjamin Graham", label: "x", score: 40 } as never,
};

describe("T3 — council reading over observed spreads only", () => {
  it("no observed spread -> no council reading (never Strong Consensus)", () => {
    expect(councilReadingForSpreads([null, null])).toBeNull();
    expect(councilReadingForSpreads([])).toBeNull();
    expect(councilReadingForSpreads([undefined, null])).toBeNull();
    expect(observedSpreadAverage([null, null])).toBeNull();
  });

  it("a REAL spread of 0 still counts (Strong Consensus over observed 0)", () => {
    const r = councilReadingForSpreads([0]);
    expect(r?.avgSpread).toBe(0);
    expect(r?.spreadLabel).toBe("Strong Consensus");
    expect(observedSpreadAverage([0, 10])).toBe(5);
  });

  it("nulls are skipped, observed values averaged", () => {
    expect(councilReadingForSpreads([null, 50])?.avgSpread).toBe(50);
    expect(observedSpreadAverage([null, 10, 20])).toBe(15);
  });

  it("no Lab surface coerces a missing spread to 0", () => {
    for (const f of ["components/lab/OverviewTab.tsx", "components/lab/IntelligenceTab.tsx"]) {
      const src = readFileSync(join(process.cwd(), f), "utf8");
      expect(src, f).not.toMatch(/tensionSpread:\s*row\?\.\s*tensionSpread\s*\?\?\s*0/);
    }
  });
});

describe("T2 — CompareTab renders verdict-less rows (no split crash)", () => {
  const rows = [verdictlessRow("TCS"), scoredRow];

  it("TCS alone (tension null) renders — no error boundary", () => {
    const html = renderToStaticMarkup(
      React.createElement(CompareTab, { rows, initialSymbols: ["TCS"] }),
    );
    expect(html).toContain("TCS");
    expect(html).toContain("—");
  });

  it("TCS + INFY renders both rows", () => {
    const html = renderToStaticMarkup(
      React.createElement(CompareTab, { rows, initialSymbols: ["TCS", "INFY"] }),
    );
    expect(html).toContain("TCS");
    expect(html).toContain("INFY");
  });

  it("positive control: a scored row still shows tension + spread", () => {
    const html = renderToStaticMarkup(
      React.createElement(CompareTab, { rows, initialSymbols: ["INFY"] }),
    );
    expect(html).toContain("Moderate");
    expect(html).toContain("(42)");
  });
});
