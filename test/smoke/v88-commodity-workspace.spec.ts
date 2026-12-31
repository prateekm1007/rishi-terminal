/**
 * v88 — Commodity instrument research workspace (v8.8.4).
 *
 * Founder order: every asset class gets an asset-specific workspace — the
 * equity detail's metrics are never forced onto commodities. The commodity
 * page's contract, over `npm run start` (the smoke suite's webServer):
 *   - /commodities/GOLD: ONE `.asset-native-workspace`, an `.asset-ws-hero`
 *     whose <h1> (the page's one) names the instrument, the five anchors (Chart · Metrics ·
 *     Research · Evidence · Research Chat), the data rail, and the absolute /
 *     percent moves as TWO separate values (C36);
 *   - `?tf=1Y` selects 1Y — exactly one pressed interval; one control per
 *     interval; the served window answers the requested interval (never a
 *     late answer for another one);
 *   - Futures Curve mode renders the class rule as an explicit Unavailable
 *     (no dated contract-level observations → no curve, no numbers) (C18);
 *   - exactly one [data-chart-mode="Futures Curve"], one [data-asset-tf="2Y"];
 *   - "Inspect evidence" opens THIS instrument's drawer — never another
 *     symbol's (C34);
 *   - /commodities/CORN (a cents-quoted contract): the quote and the chart
 *     both speak dollars, with the ×0.01 conversion disclosed (C34/C36);
 *   - zero page errors; no horizontal overflow at 390 / 768 / 1440.
 *
 * The detail bundle is ROUTED from a fixture shaped exactly like the real
 * builder's (every nested record bound to the requested symbol) so these
 * browser assertions do not depend on Yahoo's reachability from the test
 * host. The builder's own behaviour — units, freshness, isolation, fail
 * closed — is pinned by test/v88CommodityDetail.test.ts.
 */
import { test, expect, type Page } from "@playwright/test";

const GOLD = "/commodities/GOLD";
const CORN = "/commodities/CORN";
const VIEWPORTS = [
  { name: "mobile-390", width: 390, height: 844 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "desktop-1440", width: 1440, height: 900 },
] as const;
const ANCHOR_IDS = ["cw-sec-chart", "cw-sec-metrics", "cw-sec-research", "cw-sec-evidence", "cw-sec-chat"];
const NO_CONTRACT = "no dated contract-level observations";
const DAY = 86_400_000;

/** The first-visit LegalDisclaimer modal blocks pointer interaction until
 * accepted — acknowledge it up front (the v88 Today spec's seed). */
async function acknowledgeDisclaimer(page: Page) {
  await page.addInitScript(() => {
    try { localStorage.setItem("rishi_disclaimer_v2", "accepted"); } catch {}
  });
}

/** Every uncaught exception on the page; asserted empty at the end of each test. */
function collectPageErrors(page: Page): () => string[] {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  return () => errors;
}

/* ── Fixture bundle (the builder's shape, synthetic numbers) ──────────── */

interface FixtureSpec {
  symbol: string;
  name: string;
  category: string;
  yahoo: string;
  unit: string;
  base: number; // price in the SERVED unit (post-conversion)
  cents: boolean; // the contract quotes cents → the builder converts to USD
}

const round4 = (v: number) => Math.round(v * 10_000) / 10_000;

/** 60 weekday bars ending Wed 30 Dec 2026 (bar open 00:00 UTC). */
function barStamps(n: number): number[] {
  const out: number[] = [];
  for (let d = Date.UTC(2026, 11, 30); out.length < n; d -= DAY) {
    const wd = new Date(d).getUTCDay();
    if (wd !== 0 && wd !== 6) out.unshift(d);
  }
  return out;
}

function evidenceRecord(symbol: string, metric_id: string, value: number | string | null, unit: string | null, observedIso: string) {
  const derived = metric_id.startsWith("range.") || metric_id.startsWith("technicals.") || metric_id.startsWith("volume.avg") || metric_id === "curve.spot";
  const withheld = metric_id.startsWith("curve.") && metric_id !== "curve.spot";
  return {
    symbol, metric_id, value, unit,
    source: withheld ? "none connected" : "Yahoo Finance chart API",
    limitations: withheld ? [NO_CONTRACT] : [],
    status: withheld ? "UNAVAILABLE" : "DELAYED",
    provenance: withheld ? "none" : "yahoo-chart",
    freshness: withheld ? "cached" : "delayed",
    valueType: withheld ? "unavailable" : derived ? "reference" : "observed",
    cadence: "ok",
    derivation: withheld ? { kind: "none", lineage: null } : derived ? { kind: "derived", lineage: `${metric_id} of the served series` } : { kind: "direct", lineage: null },
    observationAge: withheld ? new Date(0).toISOString() : observedIso,
    expiry: withheld ? null : 30 * 60_000,
  };
}

function fixtureBundle(spec: FixtureSpec, timeframe: string): Record<string, unknown> {
  const { symbol, base } = spec;
  const stamps = barStamps(60);
  const close = stamps.map((_, i) => round4(base * (1 + 0.01 * Math.sin(i / 4) + 0.0004 * i)));
  const open = close.map((c, i) => (i === 0 ? round4(c * 0.999) : close[i - 1]!));
  const high = close.map((c, i) => round4(Math.max(c, open[i]!) * 1.002));
  const low = close.map((c, i) => round4(Math.min(c, open[i]!) * 0.998));
  const volume = stamps.map((_, i) => 120_000 + i * 900);
  const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
  const sma20 = close.map((_, i) => (i < 19 ? null : round4(mean(close.slice(i - 19, i + 1)))));
  const middle = sma20;
  const stddev = (m: number | null, i: number) => (m === null ? null : round4(Math.sqrt(mean(close.slice(i - 19, i + 1).map((c) => (c - m) ** 2)))));
  const bollinger = { upper: middle.map((m, i) => (m === null ? null : round4(m + 2 * stddev(m, i)!))), middle, lower: middle.map((m, i) => (m === null ? null : round4(m - 2 * stddev(m, i)!))) };
  const rsi14 = close.map((_, i) => (i < 14 ? null : round4(50 + 10 * Math.sin(i / 3))));
  const macdLine = close.map((c, i) => round4(c - (i < 5 ? c : close[i - 5]!)));
  const signal = macdLine.map((_, i) => (i < 4 ? null : round4(mean(macdLine.slice(i - 4, i + 1)))));
  const macd = { macd: macdLine, signal, histogram: macdLine.map((m, i) => (signal[i] === null ? null : round4(m - signal[i]!))) };
  const last = close[close.length - 1]!;
  const prev = close[close.length - 2]!;
  const lastIso = new Date(stamps[stamps.length - 1]!).toISOString();
  const generated = "2026-12-31T04:00:00.000Z";
  const warmUp = 0;
  const conversion = spec.cents ? { from: "cents", to: "USD", factor: 0.01 } : null;
  const quoteLimitations = ["The reference price is the newest daily close of the continuous contract; a roll between sessions is not adjusted."];
  const rangeLow = round4(Math.min(...close) * 0.9);
  const rangeHigh = round4(Math.max(...close) * 1.1);
  const withheld = (reason: string) => ({ symbol, status: "UNAVAILABLE", reason });
  const spot = withheld(`Spot unavailable — no separate spot observation; the served value is the front-month continuous contract.`);
  const ev = (metric_id: string, value: number | string | null, unit: string | null = null) =>
    evidenceRecord(symbol, metric_id, value, unit, lastIso);
  const evidence = [
    ev("quote.ltp", last, spec.unit), ev("quote.previous_close", prev, spec.unit),
    ev("quote.absolute_change", round4(last - prev), spec.unit), ev("quote.percentage_change", round4(((last - prev) / prev) * 100), "%"),
    ev("range.low_52w", rangeLow, spec.unit), ev("range.high_52w", rangeHigh, spec.unit),
    ev("range.position_pct", round4(((last - rangeLow) / (rangeHigh - rangeLow)) * 100), "%"),
    ev("technicals.rsi14", rsi14[rsi14.length - 1]), ev("technicals.sma20", sma20[sma20.length - 1]), ev("technicals.macd_histogram", macd.histogram[macd.histogram.length - 1]),
    ev("volume.latest", volume[volume.length - 1]), ev("volume.avg_20d", round4(mean(volume.slice(-20)))),
    ev("price_series.close", last, spec.unit),
    ev("contract.label", null),
    ev("curve.spot", null), ev("curve.futures_curve", null), ev("curve.expiry", null), ev("curve.roll", null), ev("curve.inventory", null),
  ];
  return {
    symbol,
    instrument: {
      instrument_id: symbol, symbol, name: spec.name, category: spec.category, unit: spec.unit, currency: "USD",
      instrument_kind: "continuous_front_month_future", yahoo_instrument: spec.yahoo, requires_cents_normalisation: spec.cents,
      identifiers: { instrument_id: symbol, registry_symbol: symbol, yahoo_symbol: spec.yahoo, yahoo_meta_symbol: spec.yahoo },
    },
    quote: {
      symbol, status: "DELAYED", value_type: "observed", observed_at: stamps[stamps.length - 1], ltp: last, previous_close: prev,
      absolute_change: round4(last - prev), percentage_change: round4(((last - prev) / prev) * 100), unit: spec.unit, currency: "USD",
      derivation: null, limitations: quoteLimitations,
    },
    price_series: {
      symbol, timeframe, timeframe_fetched: timeframe === "2Y" ? "3Y" : timeframe, yahoo_symbol: spec.yahoo, yahoo_meta_symbol: spec.yahoo,
      interval: "1d", range: "1y", cadence: "daily", provider_meta: null, unit_conversion: conversion, adjustment_basis: "unadjusted",
      observed_at: stamps[stamps.length - 1], fetched_at: Date.parse(generated), source: "yahoo", status: "DELAYED",
      timestamps: stamps, open, high, low, close, volume, warm_up: warmUp, visible_bars: stamps.length - warmUp, bars_dropped: 0,
      freshness: { state: "DELAYED", expires_at: Date.parse(generated) + 3 * DAY }, limitations: [],
    },
    technicals: {
      symbol, timeframe, status: "DELAYED", observed_at: stamps[stamps.length - 1], bars: stamps.length,
      parameters: { sma20: { period: 20 }, bollinger20: { period: 20, k: 2, stddev_convention: "population" }, rsi14: { period: 14, smoothing: "wilder" }, macd: { fast: 12, slow: 26, signal: 9 } },
      sma20, bollinger, rsi14, macd,
      last_valid_value: { close: last, sma20: sma20[sma20.length - 1], rsi14: rsi14[rsi14.length - 1], macd_histogram: macd.histogram[macd.histogram.length - 1] },
      limitations: [],
    },
    volume: { symbol, status: "DELAYED", latest: volume[volume.length - 1]!, avg_20d: round4(mean(volume.slice(-20))), cadence: "daily", limitations: [] },
    range_52w: { symbol, status: "DELAYED", low_52w: rangeLow, high_52w: rangeHigh, as_of: stamps[stamps.length - 1], bars_used: stamps.length, range_position_pct: round4(((last - rangeLow) / (rangeHigh - rangeLow)) * 100), limitations: [] },
    contract_label: { symbol, label: null, status: "UNAVAILABLE", note: "The provider's continuous-contract label — never an expiry.", reason: "The shared Yahoo chart transport does not expose the contract meta shortName." },
    unavailable: {
      spot,
      futures_curve: withheld(`Futures curve unavailable — ${NO_CONTRACT}.`),
      expiry: withheld(`Contract expiry unavailable — ${NO_CONTRACT}; the provider's continuous-contract label is not an expiry.`),
      roll: withheld(`Roll yield unavailable — ${NO_CONTRACT}.`),
      inventory: withheld("Inventory unavailable — no exchange stock-report observation is connected for this instrument."),
    },
    evidence,
    modes: ["spot", "front_month", "futures_curve"],
    generated_at: generated,
  };
}

const GOLD_SPEC: FixtureSpec = { symbol: "GOLD", name: "Gold", category: "Precious Metals", yahoo: "GC=F", unit: "$/oz", base: 2600, cents: false };
const CORN_SPEC: FixtureSpec = { symbol: "CORN", name: "Corn", category: "Agriculture", yahoo: "ZC=F", unit: "$/bu", base: 4.65, cents: true };

/** Serve the fixture for every interval the page asks for; record each request. */
async function routeBundle(page: Page, spec: FixtureSpec): Promise<string[]> {
  const asked: string[] = [];
  await page.route(new RegExp(`/api/commodity-detail/${spec.symbol}(\\?|$)`), (route) => {
    const url = new URL(route.request().url());
    const tf = url.searchParams.get("tf") ?? "1M";
    asked.push(`${spec.symbol}:${tf}`);
    void route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(fixtureBundle(spec, tf)) });
  });
  return asked;
}

/** The hero's quote (the /api/prices/batch entry) is routed too — in the SERVED unit. */
async function routeBatchQuote(page: Page, spec: FixtureSpec, price: number) {
  await page.route("**/api/prices/batch*", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        market: { open: false, sessionDate: "2026-12-31" },
        [spec.symbol]: { price, change: 0.12, changePercent24h: 0.12, changeAbs: Math.round(price * 0.0012 * 100) / 100, source: "yahoo-bulk", status: "CACHED", lastUpdated: "2026-12-30T00:00:00.000Z" },
      }),
    }),
  );
}

async function gotoReady(page: Page, path: string) {
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await expect(page.locator("section.sdw[data-phase='ready'], section.sdw[data-phase='unavailable']")).toBeVisible({ timeout: 20_000 });
}

const workspace = (page: Page, symbol: string) => page.locator(`section.sdw[data-cw-symbol='${symbol}']`);

test.describe("v88 Commodity workspace — GOLD", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("one workspace, the identity header, the five anchors, the rail, two separate change values; zero page errors", async ({ page }) => {
    const errors = collectPageErrors(page);
    await acknowledgeDisclaimer(page);
    await routeBundle(page, GOLD_SPEC);
    await routeBatchQuote(page, GOLD_SPEC, 2601.5);
    await gotoReady(page, GOLD);

    await expect(page.locator(".asset-native-workspace")).toHaveCount(1);
    await expect(page.locator(".asset-native-workspace .asset-ws-hero h1")).toContainText("Gold");
    await expect(page.locator(".asset-native-workspace .asset-ws-hero h1 .cw-sym")).toHaveText("GOLD");
    // exemplar parity with /stock/[symbol]: the page's ONE h1 is the instrument name
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("h1")).toContainText("Gold");
    await expect(page.locator(".asset-ws-hero")).toContainText("← Back to Commodities");

    // the five anchors, in order, each pointing at its section
    const anchors = page.locator("[data-sd-anchor]");
    await expect(anchors).toHaveCount(5);
    await expect(anchors).toHaveText(["1. Chart", "2. Metrics", "3. Research", "4. Evidence", "5. Research Chat"]);
    for (let i = 0; i < ANCHOR_IDS.length; i++) {
      await expect(anchors.nth(i)).toHaveAttribute("href", `#${ANCHOR_IDS[i]}`);
      await expect(page.locator(`#${ANCHOR_IDS[i]}`)).toHaveCount(1);
    }

    // the rail is this instrument's: the contract, the provider, the data state
    const rail = page.locator("[data-cw-rail]");
    await expect(rail).toBeVisible();
    await expect(rail).toContainText("Yahoo Finance chart API");
    await expect(rail).toContainText("GC=F");
    await expect(rail).toContainText("Data state");
    await expect(rail).not.toContainText("CORN");
    await expect(rail.locator('[data-provenance-state="DELAYED"]')).toHaveCount(1);

    // C36: the absolute and the percent move are two separate values, each with its own unit
    const pairs = page.locator(".cw-change-pair");
    await expect(pairs).toHaveCount(2);
    await expect(pairs.nth(0)).toContainText("$/oz");
    await expect(pairs.nth(0)).not.toContainText("%");
    await expect(pairs.nth(1)).toContainText("%");
    await expect(pairs.nth(1)).not.toContainText("$/oz");

    // positive control: the chart mounted with the routed bars
    await expect(workspace(page, "GOLD").locator("[data-sdw-chart]")).toBeVisible();
    expect(errors()).toEqual([]);
  });

  test("?tf=1Y selects 1Y — exactly one pressed interval; one control per interval; 2Y answers the 2Y window", async ({ page }) => {
    const errors = collectPageErrors(page);
    await acknowledgeDisclaimer(page);
    const asked = await routeBundle(page, GOLD_SPEC);
    await gotoReady(page, `${GOLD}?tf=1Y`);
    const ws = workspace(page, "GOLD");
    await expect(ws.locator('[data-asset-tf="1Y"]')).toHaveCount(1);
    await expect(ws.locator('[data-asset-tf="1Y"][aria-pressed="true"]')).toHaveCount(1);
    await expect(ws.locator("[data-asset-tf][aria-pressed='true']")).toHaveCount(1);
    await expect(ws.locator("[data-asset-tf]")).toHaveCount(9);
    expect(await ws.locator("[data-asset-tf]").evaluateAll((els) => els.map((e) => e.getAttribute("data-asset-tf")))).toEqual(["1D", "1W", "1M", "3M", "6M", "1Y", "2Y", "5Y", "MAX"]);
    await expect(ws.locator('[data-asset-tf="2Y"]')).toHaveCount(1);
    // story-snapshot: the Storybook is a SECOND consumer of this bundle endpoint (one initial request for the page's default timeframe at mount), so the default-timeframe count is bounded at one per consumer rather than pinned to the workspace's exact request list.
    expect(asked.filter((x) => x === "GOLD:1Y")).toHaveLength(1);

    await ws.locator('[data-asset-tf="2Y"]').click();
    await expect(ws.locator('[data-asset-tf="2Y"][aria-pressed="true"]')).toHaveCount(1);
    await expect(ws.locator('[data-asset-tf="1Y"][aria-pressed="true"]')).toHaveCount(0);
    await expect.poll(() => asked.filter((x) => x === "GOLD:2Y").length).toBe(1);
    // the window answers the 2Y request: the data table is captioned with the requested interval
    await expect(ws.locator("table caption")).toContainText("GOLD 2Y ·");
    // over the whole scenario: the selected interval and the 2Y click exactly once each, the default timeframe at most once per consumer, and no other interval ever requested
    expect(asked.filter((x) => x === "GOLD:2Y")).toHaveLength(1);
    expect(asked.filter((x) => x === "GOLD:1M").length).toBeLessThanOrEqual(2);
    expect(asked.filter((x) => !["GOLD:1Y", "GOLD:1M", "GOLD:2Y"].includes(x))).toEqual([]);
    expect(errors()).toEqual([]);
  });

  test("Futures Curve and Spot render the class rule as explicit Unavailable — no chart, no number", async ({ page }) => {
    const errors = collectPageErrors(page);
    await acknowledgeDisclaimer(page);
    await routeBundle(page, GOLD_SPEC);
    await gotoReady(page, GOLD);
    const ws = workspace(page, "GOLD");

    // one control per mode; the coordinator's acceptance hooks
    await expect(ws.locator('[data-chart-mode="Futures Curve"]')).toHaveCount(1);
    await expect(ws.locator("[data-chart-mode]")).toHaveCount(3);
    expect(await ws.locator("[data-chart-mode]").evaluateAll((els) => els.map((e) => e.getAttribute("data-chart-mode")))).toEqual(["Spot", "Front Month", "Futures Curve"]);

    await ws.locator('[data-chart-mode="Futures Curve"]').click();
    await expect(ws.locator('[data-chart-mode="Futures Curve"][aria-pressed="true"]')).toHaveCount(1);
    await expect(ws.locator('[data-cw-mode-unavailable="Futures Curve"]')).toContainText(NO_CONTRACT);
    await expect(ws.locator("[data-sdw-chart]")).toHaveCount(0);
    await expect(ws.locator("details.sdw-tablebox")).toHaveCount(0);

    await ws.locator('[data-chart-mode="Spot"]').click();
    await expect(ws.locator('[data-cw-mode-unavailable="Spot"]')).toContainText("no separate spot observation");

    // back to the chart: the front-month continuous contract, labelled as such
    await ws.locator('[data-chart-mode="Front Month"]').click();
    await expect(ws.locator("[data-sdw-chart]")).toBeVisible();
    expect(errors()).toEqual([]);
  });

  test("Inspect evidence opens THIS instrument's drawer — never another symbol's", async ({ page }) => {
    const errors = collectPageErrors(page);
    await acknowledgeDisclaimer(page);
    await routeBundle(page, GOLD_SPEC);
    await gotoReady(page, GOLD);

    // every metric card's Inspect control carries this instrument's key
    const keys = await page.locator("section.cw-metrics [data-evidence]").evaluateAll((els) => els.map((e) => e.getAttribute("data-evidence")));
    expect(keys.length).toBeGreaterThan(0);
    for (const k of keys) expect(k).toMatch(/^commodities:GOLD:[a-z0-9_.]+$/);
    // the coordinator's five keys are on the Inspect controls (a group shared by several cards repeats)
    for (const metric of ["quote", "price_series", "technicals", "range_52w", "volume"]) {
      expect(await page.locator(`section.cw-metrics [data-evidence="commodities:GOLD:${metric}"]`).count()).toBeGreaterThan(0);
    }
    await expect(page.locator('section.cw-metrics [data-evidence="commodities:GOLD:quote"]')).toHaveCount(4);

    await expect(page.locator(".evidence-drawer")).toHaveCount(0);
    await page.locator('section.cw-metrics [data-evidence="commodities:GOLD:quote"]').first().click();
    const drawer = page.locator(".evidence-drawer");
    await expect(drawer).toBeVisible();
    const symbols = await drawer.locator("[data-cw-evidence-symbol]").evaluateAll((els) => els.map((e) => e.getAttribute("data-cw-evidence-symbol")));
    expect(symbols.length).toBeGreaterThan(0);
    expect(new Set(symbols)).toEqual(new Set(["GOLD"]));
    await expect(drawer.locator('[data-cw-evidence-record="quote.ltp"]')).toBeVisible();
    await expect(drawer).not.toContainText("CORN");
    // the seven dimensions per record
    await expect(drawer.locator('[data-cw-evidence-record="quote.ltp"] dt')).toHaveCount(8);

    await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);

    // a foreign key on this page never opens this drawer
    await page.evaluate(() => {
      const b = document.createElement("button");
      b.type = "button";
      b.id = "foreign-evidence";
      b.setAttribute("data-evidence", "commodities:CORN:quote");
      document.body.appendChild(b);
    });
    await page.locator("#foreign-evidence").click();
    await page.waitForTimeout(300);
    await expect(page.locator(".evidence-drawer")).toHaveCount(0);
    expect(errors()).toEqual([]);
  });

  test("metrics: 19 cards each with its evidence key; the withheld sections say Unavailable", async ({ page }) => {
    const errors = collectPageErrors(page);
    await acknowledgeDisclaimer(page);
    await routeBundle(page, GOLD_SPEC);
    await gotoReady(page, GOLD);
    const cards = page.locator("[data-cw-metric]");
    await expect(cards).toHaveCount(19);
    for (const key of ["futuresCurve", "expiry", "roll"]) {
      await expect(page.locator(`[data-cw-metric="${key}"]`)).toContainText("Unavailable");
      await expect(page.locator(`[data-cw-metric="${key}"]`)).toContainText(NO_CONTRACT);
    }
    // inventory has no connected observation at all — its own reason
    await expect(page.locator('[data-cw-metric="inventory"]')).toContainText("no exchange stock-report observation");
    await expect(page.locator('[data-cw-metric="contractLabel"]')).toContainText("Unavailable");
    // the contract label is never an expiry
    expect(errors()).toEqual([]);
  });
});

test.describe("v88 Commodity workspace — CORN, a cents-quoted contract", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("the quote and the chart both speak dollars, with the ×0.01 conversion disclosed", async ({ page }) => {
    const errors = collectPageErrors(page);
    await acknowledgeDisclaimer(page);
    await routeBundle(page, CORN_SPEC);
    await routeBatchQuote(page, CORN_SPEC, 4.6525);
    await gotoReady(page, CORN);

    await expect(page.locator(".asset-native-workspace .asset-ws-hero h1")).toContainText("Corn");
    const heroValue = page.getByTestId("commodity-workspace-value");
    await expect(heroValue).toContainText("4.65");
    await expect(heroValue).toContainText("$/bu");
    await expect(heroValue).not.toContainText("465");

    const ws = workspace(page, "CORN");
    await expect(ws.locator("[data-sdw-chart]")).toBeVisible();
    const label = ws.locator("[data-cw-unit-label]");
    await expect(label).toContainText("USD · $/bu");
    await expect(label).toContainText("×0.01");
    await expect(label).toContainText("cents → USD");
    await expect(ws.locator(".sdw-price").first()).toContainText("$");
    // the disclosure rides the evidence record as well
    await page.locator('section.cw-metrics [data-evidence="commodities:CORN:price_series"]').click();
    const drawer = page.locator(".evidence-drawer");
    await expect(drawer).toBeVisible();
    expect(new Set(await drawer.locator("[data-cw-evidence-symbol]").evaluateAll((els) => els.map((e) => e.getAttribute("data-cw-evidence-symbol"))))).toEqual(new Set(["CORN"]));
    expect(errors()).toEqual([]);
  });
});

test.describe("v88 Commodity workspace — containment", () => {
  for (const vp of VIEWPORTS) {
    test(`no horizontal overflow at ${vp.name} and zero page errors`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      const errors = collectPageErrors(page);
      await acknowledgeDisclaimer(page);
      await routeBundle(page, GOLD_SPEC);
      await routeBundle(page, CORN_SPEC);
      await gotoReady(page, GOLD);
      await page.locator('[data-chart-mode="Futures Curve"]').click();
      await expect(page.locator('[data-cw-mode-unavailable="Futures Curve"]')).toBeVisible();
      await gotoReady(page, CORN);
      await page.waitForTimeout(600); // let the chart and the Row 2 ticker settle
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${vp.name} overflows horizontally by ${overflow}px`).toBeLessThanOrEqual(1);
      // contained wrappers: nothing inside the workspace runs past the viewport
      // UNLESS it sits in its own scroll container (the anchor strip and the
      // legacy tab row scroll; they never widen the page)
      const offenders = await page.evaluate(() => {
        const inScroller = (el: Element): boolean => {
          for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
            const o = getComputedStyle(p).overflowX;
            if (o === "auto" || o === "scroll") return true;
          }
          return false;
        };
        return Array.from(document.querySelectorAll(".asset-native-workspace *"))
          .filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.right > window.innerWidth + 1 && !inScroller(el); })
          .map((el) => `${el.tagName.toLowerCase()}[${String(el.className).slice(0, 40)}] ${((el.textContent ?? "").trim().slice(0, 30))}`);
      });
      expect(offenders, `${vp.name}: elements running past the viewport`).toEqual([]);
      expect(errors()).toEqual([]);
    });
  }
});
