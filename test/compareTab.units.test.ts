/**
 * B5 (fix #560) — CompareTab unit integrity (C34/C36).
 *
 * Defect: `marketCap` from useBulkFundamentals is already ₹ Cr
 * (hooks/useFundamentals contract), but CompareTab divided it by
 * 10^7 AGAIN — TCS rendered market cap "0 Cr" and FCF yield
 * 30,769,230.8%. Unknown market cap / P/B / D/E / FCF yield also
 * coerced to 0 and rendered as real zeros. Now: crore stays crore,
 * and every unknown metric is null → rendered "—".
 */
import { describe, expect, it, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/hooks/useLivePrices", () => ({
  useLivePrices: () => ({ prices: {}, loading: false, error: null, observedAt: null }),
}));
vi.mock("@/hooks/useFundamentals", () => ({
  useBulkFundamentals: () => ({
    fundamentals: {
      // ₹ Cr — the contract unit (NOT rupees).
      TCS: { marketCap: 1280000, bookValue: null, pe: null, roe: null, roce: null },
      INFY: { marketCap: null, bookValue: null, pe: null, roe: null, roce: null },
    },
    loading: false,
    error: null,
  }),
  useFundamentals: () => ({ fundamentals: null, loading: false, error: null }),
}));
vi.mock("@/lib/language", () => ({
  useLanguage: () => ({ t: (k: string) => k, lang: "en", setLang: () => {} }),
}));

import CompareTab from "@/components/lab/CompareTab";
import type { SlimStockRow } from "@/lib/scoring/slimIndex";

function row(partial: Record<string, unknown>): SlimStockRow {
  return {
    symbol: "TCS",
    name: "TCS Ltd",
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
    mktcap: null,
    de: null,
    revcagr: 0,
    fcf: 0,
    ...partial,
  } as unknown as SlimStockRow;
}

const tcs = row({ symbol: "TCS", name: "Tata Consultancy", mktcap: 1200000, fcf: 45000, pe: 29, roe: 46, de: 0.09 });
const infy = row({ symbol: "INFY", name: "Infosys", mktcap: null, fcf: 20000, pe: null, roe: null, de: null });

describe("B5 — CompareTab market cap and derived metrics keep crore units", () => {
  const html = renderToStaticMarkup(
    React.createElement(CompareTab, { rows: [tcs, infy], initialSymbols: ["TCS", "INFY"] }),
  );

  it("TCS market cap renders in crore (live ₹Cr wins, no second /10^7)", () => {
    expect(html).toContain("12.8L Cr");
    expect(html).not.toContain("0 Cr");
  });

  it("TCS FCF yield is sane: 45000 / 1280000 Cr = 3.5%", () => {
    expect(html).toContain("3.5");
    expect(html).not.toContain("30769230");
    expect(html).not.toContain("30,769,230");
  });

  it("unknown P/B, D/E, FCF yield render as em dashes, never 0.0", () => {
    expect(html).not.toMatch(/>0\.0<\/td>/);
    expect(html).toContain("—");
  });
});
