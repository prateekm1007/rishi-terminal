/**
 * C35/C18 — the commodity DETAIL page must publish an OBSERVATION, not a
 * registry number.
 *
 * This file renders the REAL component (react-dom/server). That matters here:
 * the auditor's 2026-12-25 finding on merged #503 was that the shipped test
 * constructed `displayPrice = null` itself and asserted against that value,
 * while the component took `commodity.price` as soon as the upstream reported
 * anything but a live price. Rendered at the merge base of #503 (`2d4cd34`),
 * COTTON with the upstream down gave:
 *
 *   - header / chart asset price            82.5         (registry seed row)
 *   - 52-week panel                         "At 46% of 52-week range"
 *   - production-cost card                  "27% ABOVE BREAKEVEN"  (seed 26.9)
 *   - the same card where the margin is absent  "0% ABOVE BREAKEVEN"  (C1)
 *
 * Merged #502 has since made the registry numerics nullable, so those specific
 * numbers no longer exist to leak — but the code path that published a
 * non-observation is still the path, and the page still had no state word, still
 * headed a CACHED replay "LIVE PRICE CHART", and still folded an observation
 * into a range on another scale (see below). The rule this test enforces is the
 * provenance rule, not "the seed happens to be null today": it holds whichever
 * numbers the registry carries.
 *
 * Scales: a genuine 0.68 $/lb cotton observation against a 72–95 reference
 * range rendered "At -310% of 52-week range" and a width:-310% bar. That is two
 * incompatible scales compared (C34/C36), so no position is published and the
 * page says why. GOLD (2650 inside 2200–2750) proves the ordinary case survives.
 *
 * Hooks are mocked at the module boundary; every entry comes from the REAL
 * `normalizeBatchEntry`, so the wire→normalizer→render chain is the production
 * one.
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

// Post-#497 reference shape: a range and a production cost supplied by the
// reference layer. Built as a fixture because the registry rows for these two
// symbols carry null bounds today — the gate must hold for whichever numbers the
// reference layer supplies, so the test supplies the ones #497 is about.
const COTTON_WITH_RANGE = { ...COTTON, low52w: 72, high52w: 95, productionCost: 65 };
const GOLD_WITH_RANGE = { ...GOLD, low52w: 2200, high52w: 2750, productionCost: 1850 };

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

const cottonStatic = normalizeBatchEntry(COTTON_STATIC_WIRE);
const goldLive = normalizeBatchEntry({
  price: 2650,
  change: null,
  changePercent24h: 0.4,
  status: "LIVE",
  source: "nse",
  observedAt: "2026-12-25T06:30:00.000Z",
  lastUpdated: "2026-12-25T06:30:00.000Z",
});
const RANGE_SENTENCE = /of 52-week range/i;
const POSITION_CONCLUSION = /Near 52W (high|low)|Mid-range — wait for breakout/;
const STATE_ROW = /data-testid="commodity-price-state"[^>]*>([^<]*)</;

describe("COTTON, upstream down (STATIC reference, no observation) — overview", () => {
  const html = render(COTTON, cottonStatic);

  it("positive control: the page actually rendered (so the absences below mean something)", () => {
    expect(html).toContain("Cotton");
    expect(html).toContain("COTTON");
    expect(html).toContain("RISHI INSIGHTS");
    expect(html).toContain("COMMODITY FUNDAMENTALS");
  });

  it("MUST FAIL ON 2d4cd34: no registry price is rendered as this instrument's price", () => {
    // 82.5 was the seed at #503's merge base, where this test fails; merged #502
    // has since nulled the registry numerics, so on today's base it passes. It
    // stays as a regression guard on the path, not on today's values.
    expect(html).not.toContain("82.5");
    expect(html).not.toContain("68.00");
    expect(html).not.toContain(">68<");
  });

  it("MUST FAIL ON c73d997: no 52-week position sentence without an observation", () => {
    // Base rendered "At <strong>Unavailable</strong> of 52-week range" — a
    // sentence about a position that does not exist.
    expect(html).not.toMatch(RANGE_SENTENCE);
    expect(html).not.toMatch(/At <strong[^>]*>-?\d+%<\/strong>/);
    expect(html).not.toMatch(POSITION_CONCLUSION);
    expect(html).toContain("No price observation for COTTON");
  });

  it("MUST FAIL ON c73d997: the header states the STATIC state instead of implying a price", () => {
    const state = html.match(STATE_ROW)?.[1] ?? "";
    expect(state).toBe("STATIC · STATIC-COMMODITIES");
  });

  it("never fabricates a breakeven margin", () => {
    expect(html).not.toMatch(/ABOVE BREAKEVEN/);
  });
});

describe("COTTON, upstream down — technical tab", () => {
  const html = render(COTTON, cottonStatic, "technical");

  it("the technical tab mounts — CARRIES THIS PR'S SEAM, so it fails at base for a harness reason as well as the gate", () => {
    // `defaultTab` is a defaulted prop added by this PR and never passed in
    // production (the overview tab still mounts first). Without it SSR can only
    // ever render the overview tab, so at base this case fails before it reaches
    // a single gate assertion — recorded in the evidence README, not hidden.
    expect(html).toContain("FROM 52W LOW");
    expect(html).toContain("PERFORMANCE");
  });

  it("MUST FAIL ON c73d997: the chart is withheld and never labelled LIVE", () => {
    expect(html).not.toContain('data-testid="asset-terminal"');
    expect(html).not.toContain("LIVE PRICE CHART");
    expect(html).toContain("PRICE CHART — NO OBSERVATION");
    expect(html).toContain("Chart withheld for COTTON");
  });

  it("renders no cost-margin row and no 52-week conclusion without an observation", () => {
    expect(html).not.toContain("Cost Margin");
    expect(html).not.toMatch(/Breakeven ~/);
    expect(html).not.toMatch(POSITION_CONCLUSION);
    expect(html).not.toMatch(RANGE_SENTENCE);
  });

  it("renders the From-52W rows as em dashes, not reference-derived percentages", () => {
    expect(html).toMatch(/FROM 52W LOW/);
    const fromLow = html.split(/FROM 52W LOW/)[1]?.slice(0, 240) ?? "";
    expect(fromLow).toContain("—");
    expect(fromLow).not.toMatch(/\d%|\d\.\d%/);
  });
});

describe("COTTON with a reference range — the observation and the range are different scales", () => {
  // 0.68 $/lb observed against 72–95: the 77× scale defect #497 fixes. Before
  // the guard the page published "At -310% of 52-week range".
  const live = normalizeBatchEntry({
    price: 0.68,
    change: null,
    changePercent24h: 1.25,
    status: "LIVE",
    source: "yahoo-commodity",
    observedAt: "2026-12-25T06:30:00.000Z",
    lastUpdated: "2026-12-25T06:30:00.000Z",
  });

  it("MUST FAIL ON c73d997: publishes 0.68, withholds the comparison, and says why", () => {
    const html = render(COTTON_WITH_RANGE, live);
    expect(html).toContain("0.68");
    // Yahoo-transported observations are delayed data — the state word says
    // "Delayed", never a realtime LIVE claim (docs/DATA_PROVIDER_MATRIX).
    expect(html).toContain("Delayed · Yahoo Finance (unofficial)");
    expect(html).not.toMatch(RANGE_SENTENCE);
    expect(html).not.toContain("-310%");
    // Containment, not a magnitude window: both numbers are shown and the
    // reason is stated, so the ~100x gap stays visible instead of being
    // rendered as a "-310%" market position.
    expect(html).toContain("outside the reference 52-week band (72-95 $/lb)");
    expect(html).toContain("no position is published");
  });

  it("still renders the chart for a real observation (observations are not suppressed)", () => {
    const html = render(COTTON_WITH_RANGE, live, "technical");
    expect(html).toContain('data-testid="asset-terminal"');
    expect(html).toContain("LIVE PRICE CHART");
  });

  it("MUST FAIL ON c73d997: a reference range without an observation publishes no position either", () => {
    const html = render(COTTON_WITH_RANGE, cottonStatic);
    expect(html).not.toMatch(RANGE_SENTENCE);
    expect(html).toContain("No price observation for COTTON");
    expect(html).toContain("MARGIN UNAVAILABLE");
  });
});

describe("GOLD — positive control: a compatible instrument keeps its analytics", () => {
  it("PASSES AT BASE — positive control: the overview derives both stats from the observation", () => {
    const html = render(GOLD_WITH_RANGE, goldLive);
    // (2650 - 2200) / (2750 - 2200) = 81.8% → near the 52W high.
    expect(html).toMatch(RANGE_SENTENCE);
    expect(html).toMatch(/At <strong[^>]*>82%<\/strong>/);
    // (2650 - 1850) / 1850 = 43.2% — computed, and the same at base.
    expect(html).toContain("43% ABOVE BREAKEVEN");
  });

  it("technical tab (seam): the derived rows and the chart survive a real observation", () => {
    const technical = render(GOLD_WITH_RANGE, goldLive, "technical");
    expect(technical).toContain("Cost Margin");
    expect(technical).toMatch(/FROM 52W LOW/);
    expect(technical).toContain('data-testid="asset-terminal"');
    expect(technical).toContain("LIVE PRICE CHART");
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

  it("MUST FAIL ON c73d997: shows the replayed price under the LAST OBSERVED heading", () => {
    const html = render(GOLD_WITH_RANGE, cached, "technical");
    expect(html).toContain("2,648");
    expect(html).toContain('data-testid="asset-terminal"');
    // A Yahoo-transported replay is DELAYED data (docs/DATA_PROVIDER_MATRIX).
    expect(html).toContain("Delayed · Yahoo Finance (unofficial)");
    expect(html).not.toContain("LIVE PRICE CHART");
    expect(html).not.toContain("LIVE · ");
    expect(html).toContain("LAST OBSERVED PRICE CHART");
  });

  it("keeps the observation's own timestamp, not the render time", () => {
    const html = render(GOLD_WITH_RANGE, cached);
    // The CACHED snapshot's OWN observation time is carried and rendered
    // (2026-12-24T10:00Z = Thu 24 Dec, 15:30 IST) — never the render time.
    expect(html).toContain("Thu 24 Dec, 15:30 IST");
    const live = render(GOLD_WITH_RANGE, goldLive);
    expect(live).toContain("Fri 25 Dec, 12:00 IST");
  });
});
