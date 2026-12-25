/**
 * C35/C18 — the commodity DETAIL page must be gated on an observation, not on a
 * seed value. This test renders the REAL component (react-dom/server) instead
 * of re-deriving its predicates, because the auditor's 2026-12-25 finding on
 * merged #503 was exactly that gap: the shipped test constructed
 * `displayPrice = null` itself, while the component fell back to
 * `commodity.price` (COTTON seed 82.5) for the chart, the 52-week bar/position
 * and — through `commodity.costMargin` — the cost-margin card.
 *
 * Measured at base (before this fix), COTTON with the upstream down:
 *   - 52-week range panel: "At 46% of 52-week range"   → (82.5-72)/(95-72)
 *   - production-cost card: "27% ABOVE BREAKEVEN"      → seed 26.9
 *   - chart:               asset price 82.5 charted
 *
 * The render test also caught a second defect the same call: with a GENUINE
 * observation of 0.68 $/lb the reference range (72–95) produced
 * "At -310% of 52-week range" — two incompatible scales compared (C34/C36).
 * That comparison is now withheld, and a compatible instrument (GOLD) proves
 * the ordinary case still renders.
 *
 * Hooks are mocked at the module boundary so the real derivation runs, and the
 * entries are produced by the REAL `normalizeBatchEntry`, so the
 * wire→normalizer→render chain is the production one.
 */
import { describe, expect, it, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const h = vi.hoisted(() => ({ entry: null as any }));

vi.mock("@/hooks/useLivePrices", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/hooks/useLivePrices")>();
  return {
    ...actual,
    usePrice: () => ({
      price: h.entry,
      loading: false,
      error: null,
      lastUpdated: null,
      observedAt: null,
    }),
  };
});

vi.mock("@/lib/language", () => ({
  useLanguage: () => ({ t: (k: string) => k, lang: "en", setLang: () => {} }),
}));

import { CommodityDetailClient } from "@/components/commodities/CommodityDetailClient";
import { normalizeBatchEntry } from "@/hooks/useLivePrices";
import { COMMODITIES } from "@/data/markets";

const COTTON = COMMODITIES.find((c) => c.symbol === "COTTON")!;
const GOLD = COMMODITIES.find((c) => c.symbol === "GOLD")!;

const COTTON_STATIC_WIRE = {
  price: 68.0,
  change: null,
  status: "STATIC",
  source: "static-commodities",
  observedAt: null,
  lastUpdated: null,
};

function render(
  commodity: typeof COTTON,
  entry: ReturnType<typeof normalizeBatchEntry>,
  tab: "overview" | "technical" = "overview",
): string {
  h.entry = entry;
  return renderToStaticMarkup(
    React.createElement(CommodityDetailClient, { commodity, defaultTab: tab }),
  );
}

const RANGE_SENTENCE = /of 52-week range/i;
const POSITION_CONCLUSION = /Near 52W (high|low)|Mid-range — wait for breakout/;

const cottonStatic = normalizeBatchEntry(COTTON_STATIC_WIRE);
const SEED_PRICE = String(COTTON.price); // 82.5

describe("COTTON, upstream down (STATIC reference, no observation) — overview", () => {
  const html = render(COTTON, cottonStatic);

  it("positive control: the page actually rendered (so the absences below mean something)", () => {
    expect(html).toContain("Cotton");
    expect(html).toContain("COTTON");
    expect(html).toContain("RISHI INSIGHTS");
  });

  it("MUST FAIL PRE-FIX: no seed price is rendered as this instrument's price", () => {
    expect(html).not.toContain(SEED_PRICE);
    expect(html).not.toContain("68.00");
  });

  it("MUST FAIL PRE-FIX: no 52-week position is derived from the seed range", () => {
    expect(html).not.toMatch(RANGE_SENTENCE);
    expect(html).not.toMatch(/At <strong[^>]*>-?\d+%<\/strong>/);
    expect(html).not.toMatch(POSITION_CONCLUSION);
    expect(html).toContain("No price observation");
  });

  it("MUST FAIL PRE-FIX: the production-cost card never fabricates a breakeven margin", () => {
    // Base rendered "27% ABOVE BREAKEVEN" from the seed costMargin, and then
    // "0% ABOVE BREAKEVEN" for rows where the margin was undefined (C1: the
    // missing value was rendered as 0).
    expect(html).not.toMatch(/ABOVE BREAKEVEN/);
    expect(html).toContain("— margin not computable");
  });

  it("states the STATIC state instead of hiding it", () => {
    expect(html).toContain("STATIC");
  });
});

describe("COTTON, upstream down — technical tab", () => {
  const html = render(COTTON, cottonStatic, "technical");

  it("positive control: the technical tab rendered", () => {
    expect(html).toContain("COMMODITY FUNDAMENTALS");
  });

  it("MUST FAIL PRE-FIX: the chart is withheld and never labelled LIVE", () => {
    expect(html).not.toContain('data-testid="asset-terminal"');
    expect(html).not.toContain("LIVE PRICE CHART");
    expect(html).toContain("PRICE CHART — NO OBSERVATION");
    expect(html).toContain("chart withheld");
  });

  it("MUST FAIL PRE-FIX: no cost-margin row without an observation", () => {
    expect(html).not.toContain("Cost Margin");
    expect(html).not.toMatch(/Breakeven ~/);
  });

  it("MUST FAIL PRE-FIX: the 52-week position row and its conclusion are absent", () => {
    expect(html).not.toMatch(POSITION_CONCLUSION);
    expect(html).not.toMatch(RANGE_SENTENCE);
  });

  it("renders the From-52W rows as em dashes, not seed-derived percentages", () => {
    expect(html).toMatch(/FROM 52W LOW/);
    const fromLow = html.split(/FROM 52W LOW/)[1]?.slice(0, 240) ?? "";
    expect(fromLow).toContain("—");
    expect(fromLow).not.toMatch(/\d%|\d\.\d%/);
  });
});

describe("COTTON — a GENUINE observation on an incompatible reference range", () => {
  // 0.68 $/lb observed against the 72–95 reference range: the 77× scale defect
  // PR #497 fixes. Before this guard the page published "-310% of 52-week
  // range" — a comparison of two different scales, not a market fact.
  const live = normalizeBatchEntry({
    price: 0.68,
    change: null,
    changePercent24h: 1.25,
    status: "LIVE",
    source: "yahoo-commodity",
    observedAt: "2026-12-25T06:30:00.000Z",
    lastUpdated: "2026-12-25T06:30:00.000Z",
  });

  it("publishes the observed price and LIVE state, and withholds the range comparison", () => {
    const html = render(COTTON, live);
    expect(html).toContain("0.68");
    expect(html).not.toContain(SEED_PRICE);
    expect(html).not.toMatch(RANGE_SENTENCE);
    expect(html).not.toContain("-310%");
    expect(html).toContain("not on the same scale as the observed price");
  });

  it("renders the chart and the LIVE heading (a real observation is not suppressed)", () => {
    const html = render(COTTON, live, "technical");
    expect(html).toContain('data-testid="asset-terminal"');
    expect(html).toContain("LIVE PRICE CHART");
  });
});

describe("GOLD — positive control: a compatible instrument keeps its analytics", () => {
  const live = normalizeBatchEntry({
    price: 2650,
    change: null,
    changePercent24h: 0.4,
    status: "LIVE",
    source: "nse",
    observedAt: "2026-12-25T06:30:00.000Z",
    lastUpdated: "2026-12-25T06:30:00.000Z",
  });

  it("derives the 52-week position and cost margin FROM THE OBSERVATION", () => {
    const html = render(GOLD, live);
    // (2650 - 2200) / (2750 - 2200) = 81.8% → near the 52W high.
    expect(html).toMatch(RANGE_SENTENCE);
    expect(html).toMatch(/At <strong[^>]*>82%<\/strong>/);

    const technical = render(GOLD, live, "technical");
    expect(technical).toContain("Cost Margin");
    expect(technical).toMatch(/FROM 52W LOW/);
    expect(technical).toContain('data-testid="asset-terminal"');
    expect(technical).toContain("LIVE PRICE CHART");
    // The 52-week conclusion is rendered from the observation (82% → near high).
    expect(technical).toMatch(/Near 52W high/);
  });
});

describe("GOLD — a CACHED replay is an observation but never labelled LIVE", () => {
  const cached = normalizeBatchEntry({
    price: 2648,
    status: "CACHED",
    source: "yahoo-bulk",
    observedAt: "2026-12-24T10:00:00.000Z",
    lastUpdated: "2026-12-24T10:00:00.000Z",
  });

  it("shows the replayed price and chart under the LAST OBSERVED heading", () => {
    const html = render(GOLD, cached, "technical");
    expect(html).toContain("2,648");
    expect(html).toContain('data-testid="asset-terminal"');
    // A Yahoo-transported replay is DELAYED data (docs/DATA_PROVIDER_MATRIX):
    // the chip says so in words, and never claims a realtime LIVE tick.
    expect(html).toContain("Delayed · Yahoo Finance (unofficial)");
    expect(html).not.toContain("LIVE PRICE CHART");
    expect(html).not.toContain("LIVE · ");
    expect(html).toContain("LAST OBSERVED PRICE CHART");
  });
});
