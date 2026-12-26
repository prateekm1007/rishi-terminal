import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Stock } from "@/lib/types";
import type { UniversalAsset } from "@/lib/types/asset";
import { usePriceHistory } from "@/hooks/usePriceHistory";
import { AssetPriceChart } from "@/components/terminal/AssetPriceChart";
import { PriceChart } from "@/components/stock/PriceChart";

vi.mock("@/hooks/usePriceHistory", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/hooks/usePriceHistory")>();
  return { ...actual, usePriceHistory: vi.fn() };
});

vi.mock("@/lib/language", () => ({
  useLanguage: () => ({
    t: (key: string) => key === "chart.priceChart"
      ? "Price chart"
      : key === "chart.loadFailed"
        ? "Load failed"
        : key === "chart.noData" ? "No data" : key,
  }),
}));

const mockedUsePriceHistory = vi.mocked(usePriceHistory);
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
  return renderToStaticMarkup(child);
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
