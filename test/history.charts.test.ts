import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { LanguageProvider } from "@/lib/language";
import type { Stock } from "@/lib/types";
import type { UniversalAsset } from "@/lib/types/asset";
import { usePriceHistory } from "@/hooks/usePriceHistory";
import { AssetPriceChart } from "@/components/terminal/AssetPriceChart";
import { PriceChart } from "@/components/stock/PriceChart";

vi.mock("@/hooks/usePriceHistory", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/hooks/usePriceHistory")>();
  return { ...actual, usePriceHistory: vi.fn() };
});

const mockedUsePriceHistory = vi.mocked(usePriceHistory);
const shell = { chart: { priceChart: "Price chart", loadFailed: "Load failed", noData: "No data" } };
const asset: UniversalAsset = {
  symbol: "TEST",
  name: "Test asset",
  category: "stock",
  price: 100,
  change24h: null,
};
const stock = { symbol: "TEST", price: 100 } as Stock;

function renderChart(kind: "asset" | "stock"): string {
  const child = kind === "asset"
    ? React.createElement(AssetPriceChart, { asset })
    : React.createElement(PriceChart, { stock });
  return renderToStaticMarkup(React.createElement(LanguageProvider, { shell, children: child }));
}

beforeEach(() => {
  mockedUsePriceHistory.mockReturnValue({
    points: [],
    loading: false,
    error: null,
    source: null,
    warning: null,
  });
});

describe("history chart unavailable rendering", () => {
  it.each(["asset", "stock"] as const)("does not invent 0.00% for %s history with no points", (kind) => {
    const html = renderChart(kind);
    expect(html).not.toContain("0.00%");
    expect(html).toContain("change not observed");
    expect(html).toContain("No data");
  });

  it.each(["asset", "stock"] as const)("surfaces the server warning for %s history", (kind) => {
    mockedUsePriceHistory.mockReturnValue({
      points: [],
      loading: false,
      error: null,
      source: null,
      warning: "upstream unavailable — no data returned",
    });
    const html = renderChart(kind);
    expect(html).toContain("upstream unavailable — no data returned");
    expect(html).not.toContain("0.00%");
  });
});
