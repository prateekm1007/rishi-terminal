/**
 * V88 Phase 1 smoke — canonical equity identity in the chart-first
 * workspace, plus the nine-interval control contract (incl. 3Y) and
 * per-symbol isolation in a real browser.
 *
 * The stock-detail BUNDLE is mocked at the network boundary so the spec is
 * deterministic and never depends on Yahoo/CI egress; the identity fields
 * under test are the production contract fields the server builder emits
 * from the generated identity table. The first-visit disclaimer is
 * pre-accepted (same pattern as every other smoke spec).
 */
import { test, expect, type Page } from "@playwright/test";
import type { StockDetailBundle } from "../../lib/stockDetail/bundle";

const NOW = Date.UTC(2026, 11, 30, 10, 0);

function bundleFor(symbol: "TCS" | "LUPIN"): StockDetailBundle {
  const isin = symbol === "TCS" ? "INE467B01029" : "INE326A01037";
  const name = symbol === "TCS" ? "Tata Consultancy Services" : "Lupin Limited";
  const base = symbol === "TCS" ? 2400 : 2100;
  const n = 60;
  const timestamps = Array.from({ length: n }, (_, i) => NOW - (n - 1 - i) * 7 * 86_400_000);
  const close = timestamps.map((_, i) => base + (i % 7) * 3);
  const open = close.map((c) => c - 1);
  const high = close.map((c) => c + 2);
  const low = close.map((c) => c - 3);
  const volume = timestamps.map((_, i) => 10000 + i * 137);
  const flat = (v: number) => timestamps.map(() => v);
  return {
    symbol,
    instrument: {
      symbol,
      instrument_id: `NSE:${symbol}:${isin}`,
      isin,
      identity_status: "OFFICIAL",
      identity_source: "nse:equity_l:2026-10-01",
      listed_on: symbol === "TCS" ? "2004-08-25" : "2001-09-10",
      company_name: name,
      exchange: "NSE",
      currency: "INR",
      instrument_type: "EQUITY",
      identifiers: { symbol, yahoo_symbol: `${symbol}.NS`, yahoo_meta_symbol: `${symbol}.NS` },
    },
    quote: {
      symbol, status: "DELAYED", observed_at: timestamps[n - 1]!, ltp: close[n - 1]!,
      previous_close: close[n - 2]!, absolute_change: 3, percentage_change: 0.12, limitations: [],
    },
    range: {
      symbol, status: "DELAYED", low_52w: base - 200, high_52w: base + 300, as_of: timestamps[n - 1]!,
      bars_used: n, adjustment_basis: "unadjusted", range_position_pct: 55, limitations: [],
    },
    price_series: {
      symbol, provider_meta: null, yahoo_symbol: `${symbol}.NS`, timeframe: "1Y", interval: "1wk",
      range: "3y", cadence: "weekly", adjustment_basis: "unadjusted", dividend_adjusted: false,
      adjustment_note: "test fixture", adjclose_parity: { present: false, last_adjclose: null, last_close: null, identical: null },
      warm_up: 0, visible_bars: n, bars_dropped: 0, observed_at: timestamps[n - 1]!, fetched_at: NOW,
      source: "yahoo", status: "DELAYED", timestamps, open, high, low, close, volume,
      freshness: { state: "DELAYED", expires_at: null }, limitations: [],
    },
    technicals: {
      symbol, timeframe: "1Y", status: "DELAYED", observed_at: timestamps[n - 1]!, bars: n,
      parameters: {} as never,
      series: {
        sma20: flat(base + 5),
        bollinger: { upper: flat(base + 20), middle: flat(base + 5), lower: flat(base - 10) },
        rsi14: flat(52),
        macd: { macd: flat(1.2), signal: flat(1.0), histogram: flat(0.2) },
        adx14: { adx: flat(22), plus_di: flat(20), minus_di: flat(18) },
      },
      last_valid_value: {
        sma20: base + 5, bollinger_upper: base + 20, bollinger_middle: base + 5, bollinger_lower: base - 10,
        rsi14: 52, macd: 1.2, macd_signal: 1.0, macd_histogram: 0.2, adx14: 22, plus_di14: 20, minus_di14: 18,
      },
      warm_up_policy: {} as never,
    },
    evidence: [
      {
        symbol, metric_id: "quote.ltp", value: close[n - 1]!, unit: "INR", source: "test fixture",
        limitations: [], status: "DELAYED", provenance: "test", freshness: "delayed", valueType: "observed",
        cadence: "ok", derivation: { kind: "DIRECT", lineage: null },
        observationAge: new Date(timestamps[n - 1]!).toISOString(), expiry: null,
      },
    ],
    generated_at: new Date(NOW).toISOString(),
  } as unknown as StockDetailBundle;
}

async function installBundleRoute(page: Page) {
  await page.route("**/api/stock-detail/**", async (route) => {
    const url = new URL(route.request().url());
    const symbol = url.pathname.split("/").pop()?.toUpperCase() === "LUPIN" ? "LUPIN" : "TCS";
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(bundleFor(symbol)) });
  });
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    try { window.localStorage.setItem("rishi_disclaimer_v2", "accepted"); } catch { /* noop */ }
  });
  await installBundleRoute(page);
});

test("identity line + evidence drawer show the canonical id/ISIN; nine interval controls render and 3Y switches request/state", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));

  await page.goto("/stock/TCS", { waitUntil: "domcontentloaded" });
  // Identity is a SERVER prop, so the header line is present on first paint
  // (it does not wait for the mocked market bundle).
  const line = page.getByTestId("sdw-identity-line");
  await expect(line).toBeVisible({ timeout: 30000 });
  await expect(line).toContainText("NSE:TCS:INE467B01029");
  await expect(line).toContainText("INE467B01029");
  await expect(page.getByTestId("sdw-identity-status")).toHaveText("OFFICIAL");

  // Full provenance lives in the shared Evidence drawer (overlay → no CLS).
  await page.getByRole("button", { name: "Identity & registry" }).click();
  const drawer = page.getByTestId("sdw-identity-drawer");
  await expect(drawer).toBeVisible({ timeout: 10000 });
  await expect(drawer).toContainText("nse:equity_l:2026-10-01");
  await expect(drawer).toContainText("2004-08-25");
  await expect(drawer).toContainText("BSE equity registry is not connected");
  await page.keyboard.press("Escape").catch(() => {});

  const labels = await page.locator('.sdw-controls[aria-label="Chart timeframe"] button').allInnerTexts();
  expect(labels).toEqual(["1D", "1W", "1M", "3M", "6M", "1Y", "3Y", "5Y", "MAX"]);

  const threeY = page.locator('.sdw-controls[aria-label="Chart timeframe"] button', { hasText: "3Y" });
  const respP = page.waitForRequest((r) => r.url().includes("tf=3Y"), { timeout: 15000 });
  await threeY.click();
  await respP;
  await expect(threeY).toHaveAttribute("aria-pressed", "true");

  expect(pageErrors).toEqual([]);
});

test("switching symbols replaces identity — TCS ISIN never leaks onto LUPIN", async ({ page }) => {
  await page.goto("/stock/TCS", { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("sdw-identity-line")).toContainText("INE467B01029", { timeout: 30000 });

  await page.goto("/stock/LUPIN", { waitUntil: "domcontentloaded" });
  const line = page.getByTestId("sdw-identity-line");
  await expect(line).toBeVisible({ timeout: 30000 });
  await expect(line).toContainText("NSE:LUPIN:INE326A01037");
  await expect(line).toContainText("INE326A01037");
  await expect(line).not.toContainText("INE467B01029");
});

test("story-snapshot: the page's two bundle consumers (workspace + Storybook) share ONE /api/stock-detail request on load", async ({ page }) => {
  // The workspace and the Storybook both read GET /api/stock-detail/<SYMBOL>?tf=<the workspace's initial interval>.
  // The client boundary shares one request per URL (lib/stockDetail/clientBundle), so the ~100 KB bundle —
  // which the route serves with s-maxage only, no browser max-age — is downloaded once, not twice.
  const asked: string[] = [];
  page.on("request", (r) => { if (r.url().includes("/api/stock-detail/")) asked.push(r.url()); });
  const pageErrors: string[] = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));

  // stocks-unified-v9 (founder order 2027-01-02): the dossier is nine tabs and a tab body mounts
  // the first time its tab is opened, so the Storybook is reached through its tab (was: on load).
  // The workspace consumes on load; opening the Story tab mounts the second consumer.
  await page.goto("/stock/TCS", { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("sdw-identity-line")).toBeVisible({ timeout: 30000 });
  await page.getByRole("tab", { name: /Story/ }).click();
  await expect(page.locator("[data-storybook-root]")).toBeVisible({ timeout: 30000 });
  // both consumers have settled: the Story's hero carries the shared bundle's quote, not the not-observed state
  await page.waitForLoadState("networkidle");
  await expect(page.locator(".sb-hero-headline")).not.toContainText("no live price observation", { timeout: 15000 });

  expect(asked).toHaveLength(1);
  expect(asked[0]).toContain("/api/stock-detail/TCS?tf=1Y");
  expect(pageErrors).toEqual([]);
});
