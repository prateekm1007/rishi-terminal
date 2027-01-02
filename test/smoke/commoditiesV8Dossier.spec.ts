/**
 * Commodities unified v8 — sprint 3 dossier modules (token:
 * commodities-unified-v8-dossier).
 *
 * The Full Dossier (/commodities/GOLD) over `next start`, with
 * /api/commodities/universe routed to a fixture row and /api/commodity-detail/
 * routed to a fixture bundle (synthetic numbers — the assertions are about the
 * modules' behaviour, never about a market value):
 *   - the horizon row offers 1D through MAX (the class contract's nine);
 *   - the 1D horizon follows the suppression rule: an UNAVAILABLE 1D bundle
 *     renders the honest box with the API's OWN reason and no chart, while a
 *     served intraday 1D series is labelled intraday and stamped in IST;
 *   - the Spot · Front Month · Futures Curve switch: Futures Curve selects
 *     into "Unavailable — <the row's reason>" (positive control: Front Month
 *     shows the chart);
 *   - the technicals matrix shows SMA20, RSI14 and MACD from the mocked
 *     bundle and — where the mock omits a value;
 *   - the 60-Sec Brief button opens a dialog holding the mocked price; focus
 *     is trapped; Esc closes it and returns focus to the opener;
 *   - a falsification note survives a reload and is rendered as literal text;
 *   - the storyboard steps through four steps, each showing a real return or —;
 *   - the India transmission lab shows its derivation and its attribution;
 *   - exactly one <h1>, zero duplicate DOM ids, no internal-only UI, no
 *     "Rishi Wisdom", zero page errors.
 *
 * The 1D bundle is requested only when 1D is selected — never on mount — so
 * the v88 workspace spec's exact bundle-request pin keeps holding.
 */
import { test, expect, type Page } from "@playwright/test";

const GOLD = "/commodities/GOLD";
const SYMBOL = "GOLD";
// The shell spec's known-good list (a bare "AUDIT" would false-fail on legitimate page text).
const INTERNAL_ONLY = ["Coder Audit Spec", "Prototype Schema", "Compare All 3", "vs Competitors", "Rishi Wisdom"];
const CURVE_REASON = "TEST CURVE REASON — no dated contract-level observations on the test transport.";
const SPOT_REASON = "TEST SPOT REASON — no separate spot observation on the test transport.";
const ONE_DAY_REASON = "TEST 1D REASON — the test transport declares no intraday range.";
const DAY = 86_400_000;

async function acknowledgeDisclaimer(page: Page) {
  await page.addInitScript(() => {
    try {
      localStorage.setItem("rishi_disclaimer_v2", "accepted");
    } catch {
      /* persistence is best-effort */
    }
  });
}

function collectPageErrors(page: Page): () => string[] {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  return () => errors;
}

function duplicateIds(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const seen = new Map<string, number>();
    for (const el of Array.from(document.querySelectorAll("[id]"))) seen.set(el.id, (seen.get(el.id) ?? 0) + 1);
    return [...seen.entries()].filter(([, n]) => n > 1).map(([id, n]) => `${id}×${n}`);
  });
}

/* ── Universe fixture (the v8 contract's row shape; synthetic numbers) ──── */

function universeRows() {
  const gold = {
    id: SYMBOL, instrument_id: "COMEX:GC:FRONT", name: "Gold", emoji: "", scope: "global", group: "Precious Metals", venue: "COMEX / Global",
    unit: "USD / troy oz", currency: "USD", price: 3588.9, change_pct_1d: 1.56, change_abs_1d: 55.1, status: "DELAYED", source: "yahoo",
    as_of_ist: "2027-01-01T03:29:55+05:30", as_of_label: "Fri 1 Jan, 03:29 IST", day_low: 3550, day_high: 3601.2,
    range_52w_low: 3000, range_52w_high: 4000, range_position_pct: 58.89,
    returns: { "1W": 1.1, "1M": 2.5, "3M": null, "6M": 4, "1Y": 12.3, "2Y": null, "5Y": null, MAX: null },
    technicals: { sma20: 3500.12, rsi14: 61.5, macd_hist: 1.1, volume: 120_000, avg_vol_20d: 100_000 },
    spread_anchor: { label: "Gold/Silver", value: 84.4, unit: "oz", display: "84.4 oz" }, parity: null, unavailable_reason: null,
    missing_bar_warning: {}, has_full_pro_charts: true, yahoo: "GC=F", short_name: "Gold", derived: false, summary_note: "Test summary note.",
    has_curve_series: false, curve_unavailable_reason: CURVE_REASON, has_spot_series: false, spot_unavailable_reason: SPOT_REASON,
    last_bar_low: 3550, last_bar_high: 3601.2, last_bar_date: "2026-12-30",
  };
  // An MCX parity row: the only source of an implied USD/INR the labs may open with.
  const mcx = {
    ...gold, id: "GOLDMCX", instrument_id: "MCX:GOLD:FRONT", name: "Gold MCX", scope: "mcx", venue: "MCX India", unit: "INR / 10g", currency: "INR",
    price: 124_134.1, change_pct_1d: 0.08, status: "DERIVED", source: "mcx-derived", has_full_pro_charts: false, yahoo: null, derived: true,
    parity: { kind: "landed_parity", benchmark_id: "GOLD", benchmark_instrument_id: "COMEX:GC:FRONT", benchmark_usd: 3588.9, unit_conversion: "USD/oz ÷ 31.1034768 g × 10 g", duty_pct: 15, usd_inr_implied: 85.5, formula: "GOLD (USD) ÷ 31.1034768 × 10 × USD/INR × 1.15" },
    spread_anchor: { label: "Landed parity", value: null, unit: null, display: "—" }, returns: { "1W": null, "1M": null, "3M": null, "6M": null, "1Y": null, "2Y": null, "5Y": null, MAX: null },
  };
  return [gold, mcx];
}

async function routeUniverse(page: Page) {
  await page.route("**/api/commodities/universe", (route) => {
    const nowMs = Date.now();
    void route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ generated_at: new Date(nowMs).toISOString(), now_ms: nowMs, rows: universeRows() }) });
  });
  await page.route("**/api/prices/batch*", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ prices: {}, market: { open: false, ttlSeconds: 300, freshness: "close", sessionDate: "2027-01-01" } }) }),
  );
}

/* ── Bundle fixture (the builder's shape; every record bound to GOLD) ───── */

function evidence(symbol: string, metric_id: string, value: number | null, unit: string | null) {
  return {
    symbol, metric_id, value, unit, source: "Yahoo Finance chart API", limitations: [], status: "DELAYED", provenance: "yahoo-chart",
    freshness: "delayed", valueType: "derived", cadence: "daily", derivation: { kind: "derived", lineage: `${metric_id} of the served series` },
    observationAge: "2026-12-30T00:00:00.000Z", expiry: 30 * 60_000,
  };
}

/** 60 daily bars (bar open 00:00 UTC) — enough for every indicator's warm-up. */
function dailyBars() {
  const timestamps = Array.from({ length: 60 }, (_, i) => i * DAY);
  const flat = timestamps.map(() => 3);
  return { timestamps, open: flat, high: flat, low: flat, close: flat, volume: timestamps.map(() => 1) };
}

/** 78 five-minute bars on one session from 09:15 IST (03:45 UTC); the newest opens 15:40 IST. */
function intradayStamps(n: number): number[] {
  const start = Date.UTC(2026, 11, 30, 3, 45); // 09:15 IST
  return Array.from({ length: n }, (_, i) => start + i * 5 * 60_000);
}

/** @param oneDay "unavailable" mirrors the live transport's declared 1D state; "intraday" serves a real intraday series. */
function fixtureBundle(tf: string, oneDay: "unavailable" | "intraday") {
  const symbol = SYMBOL;
  const unavailable = (reason: string) => ({ symbol, status: "UNAVAILABLE", reason });
  const lastValid = { sma20: 3500.12, rsi14: 61.5, macd: 4.2, macd_signal: null, macd_histogram: null };
  const daily = dailyBars();
  const intraday = (() => {
    const timestamps = intradayStamps(78);
    return { timestamps, open: timestamps.map((_, i) => 3580 + i * 0.1), high: timestamps.map((_, i) => 3581 + i * 0.1), low: timestamps.map((_, i) => 3579 + i * 0.1), close: timestamps.map((_, i) => 3580.5 + i * 0.1), volume: timestamps.map(() => 900) };
  })();
  const isIntraday = tf === "1D" && oneDay === "intraday";
  const isOff = tf === "1D" && oneDay === "unavailable";
  const bars = isIntraday ? intraday : daily;
  const seriesBase = { symbol, timeframe: tf, timeframe_fetched: tf, yahoo_symbol: "GC=F", yahoo_meta_symbol: "GC=F", interval: isIntraday ? "5m" : "1d", range: isIntraday ? "1d" : "1mo", provider_meta: null, unit_conversion: null, adjustment_basis: "unadjusted", observed_at: bars.timestamps[bars.timestamps.length - 1], fetched_at: 0, source: "yahoo", warm_up: 0, visible_bars: bars.close.length, bars_dropped: 0, ...bars };
  const techBase = { symbol, timeframe: tf, observed_at: bars.timestamps[bars.timestamps.length - 1], bars: bars.close.length, parameters: { sma20: { period: 20 }, bollinger20: { period: 20, k: 2, stddev_convention: "population" }, rsi14: { period: 14, smoothing: "wilder" }, macd: { fast: 12, slow: 26, signal: 9 } }, sma20: [], bollinger: { upper: [], middle: [], lower: [] }, rsi14: [], macd: { macd: [], signal: [], histogram: [] } };
  return {
    symbol,
    instrument: {
      instrument_id: symbol, symbol, name: "Gold", category: "Precious Metals", unit: "USD / troy oz", currency: "USD",
      instrument_kind: "continuous_front_month_future", yahoo_instrument: "GC=F", requires_cents_normalisation: false,
      identifiers: { instrument_id: symbol, registry_symbol: symbol, yahoo_symbol: "GC=F", yahoo_meta_symbol: "GC=F" },
    },
    quote: { symbol, status: "DELAYED", value_type: "observed", observed_at: 0, ltp: 3588.9, previous_close: 3533.8, absolute_change: 55.1, percentage_change: 1.56, unit: "USD / troy oz", currency: "USD", derivation: null, limitations: [] },
    price_series: isOff
      ? { ...seriesBase, ...daily, status: "UNAVAILABLE", cadence: "intraday", interval: "5m", range: "1d", unavailable_reason: ONE_DAY_REASON, timestamps: [], open: [], high: [], low: [], close: [], volume: [], visible_bars: 0, freshness: { state: "UNAVAILABLE", expires_at: null }, limitations: [`unavailable: ${ONE_DAY_REASON}`] }
      : { ...seriesBase, status: "DELAYED", cadence: isIntraday ? "intraday" : "daily", freshness: { state: "DELAYED", expires_at: null }, limitations: [] },
    technicals: isOff
      ? { ...techBase, status: "UNAVAILABLE", last_valid_value: null, unavailable_reason: ONE_DAY_REASON, limitations: [`unavailable: ${ONE_DAY_REASON}`] }
      : { ...techBase, status: "DELAYED", last_valid_value: lastValid, limitations: [] },
    volume: isOff
      ? { symbol, status: "UNAVAILABLE", latest: null, avg_20d: null, cadence: null, unavailable_reason: ONE_DAY_REASON, limitations: [`unavailable: ${ONE_DAY_REASON}`] }
      : { symbol, status: "DELAYED", latest: 120_000, avg_20d: 100_000, cadence: isIntraday ? "intraday" : "daily", limitations: [] },
    range_52w: { symbol, status: "DELAYED", low_52w: 3000, high_52w: 4000, as_of: 0, bars_used: 250, range_position_pct: 58.89, limitations: [] },
    contract_label: { symbol, label: "Gold Futures", status: "DELAYED", note: "The provider's own label — not an expiry.", reason: null },
    unavailable: {
      spot: unavailable("no separate spot observation"),
      futures_curve: unavailable("no dated contract-level observations"),
      expiry: unavailable("no dated contract-level observations"),
      roll: unavailable("no dated contract-level observations"),
      inventory: unavailable("no exchange stock report observation is connected"),
    },
    evidence: [
      evidence(symbol, "quote.ltp", 3588.9, "USD / troy oz"),
      evidence(symbol, "technicals.sma20", isOff ? null : lastValid.sma20, "USD / troy oz"),
      evidence(symbol, "technicals.rsi14", isOff ? null : lastValid.rsi14, null),
      evidence(symbol, "technicals.macd", isOff ? null : lastValid.macd, "USD / troy oz"),
      evidence(symbol, "technicals.macd_signal", null, "USD / troy oz"),
      evidence(symbol, "technicals.macd_histogram", null, "USD / troy oz"),
      evidence(symbol, "volume.latest", isOff ? null : 120_000, null),
      evidence(symbol, "volume.avg_20d", isOff ? null : 100_000, null),
    ],
    modes: ["spot", "front_month", "futures_curve"],
    generated_at: "2027-01-02T00:00:00.000Z",
  };
}

/** Serve the fixture for every interval the page asks for and record each request. */
async function routeBundle(page: Page, oneDay: "unavailable" | "intraday" = "unavailable"): Promise<string[]> {
  const asked: string[] = [];
  await page.route(new RegExp(`/api/commodity-detail/${SYMBOL}(\\?|$)`), (route) => {
    const tf = new URL(route.request().url()).searchParams.get("tf") ?? "1M";
    asked.push(`${SYMBOL}:${tf}`);
    void route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(fixtureBundle(tf, oneDay)) });
  });
  return asked;
}

const dossier = (page: Page) => page.locator(`section.cu-dossier[data-dossier-symbol="${SYMBOL}"]`);
const chartSvg = (page: Page) => dossier(page).locator('svg[aria-label$="closes"]');

async function gotoDossier(page: Page, path = GOLD) {
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await expect(page.locator("[data-cu-topbar]")).toBeVisible({ timeout: 20_000 });
  await expect(dossier(page)).toBeVisible({ timeout: 20_000 });
}

test.describe("commodities unified v8 — dossier modules (GOLD)", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("the horizon row offers 1D through MAX; 1D is requested only when selected", async ({ page }) => {
    const errors = collectPageErrors(page);
    await acknowledgeDisclaimer(page);
    await routeUniverse(page);
    const asked = await routeBundle(page);
    await gotoDossier(page);

    const horizons = dossier(page).locator("[data-v8-horizons] button");
    await expect(horizons).toHaveCount(9);
    expect(await horizons.evaluateAll((els) => els.map((e) => e.textContent?.trim()))).toEqual(["1D", "1W", "1M", "3M", "6M", "1Y", "2Y", "5Y", "MAX"]);
    await expect(dossier(page).locator('[data-tf="1D"]')).not.toHaveAttribute("aria-disabled", /.*/);
    await expect(dossier(page).locator('[data-tf="1M"][aria-pressed="true"]')).toHaveCount(1);

    // on mount the page asked for the default horizon only — never a 1D prefetch
    await expect.poll(() => asked.length).toBeGreaterThan(0);
    expect(asked).toEqual([`${SYMBOL}:1M`]);

    // positive control: the default horizon's mocked bundle draws the chart
    await expect(chartSvg(page)).toBeVisible();
    expect(errors()).toEqual([]);
  });

  test("1D suppression rule: an UNAVAILABLE 1D bundle renders the API's own reason and no chart", async ({ page }) => {
    const errors = collectPageErrors(page);
    await acknowledgeDisclaimer(page);
    await routeUniverse(page);
    const asked = await routeBundle(page, "unavailable");
    await gotoDossier(page);
    await expect(chartSvg(page)).toBeVisible();

    await dossier(page).locator('[data-tf="1D"]').click();
    await expect(dossier(page).locator('[data-tf="1D"][aria-pressed="true"]')).toHaveCount(1);
    await expect.poll(() => asked).toContain(`${SYMBOL}:1D`);
    const box = dossier(page).locator("[data-v8-series-unavailable='1D']");
    await expect(box).toBeVisible();
    await expect(box).toContainText("Chart unavailable for this horizon.");
    await expect(box).toContainText(ONE_DAY_REASON);
    // no chart, and no indicator cards borrowed from another horizon
    await expect(chartSvg(page)).toHaveCount(0);
    await expect(dossier(page).locator("[data-ind]")).toHaveCount(0);
    // the technicals matrix for the 1D bundle is honest: — with the reason
    await expect(dossier(page).locator('[data-v8-technicals] [data-metric="sma20"] [data-v8-value]')).toHaveText("—");
    await expect(dossier(page).locator('[data-v8-technicals] [data-metric="sma20"] .v8d-reason')).toHaveText(ONE_DAY_REASON);
    expect(errors()).toEqual([]);
  });

  test("a served intraday 1D series is labelled intraday and stamped in IST", async ({ page }) => {
    const errors = collectPageErrors(page);
    await acknowledgeDisclaimer(page);
    await routeUniverse(page);
    await routeBundle(page, "intraday");
    await gotoDossier(page, `${GOLD}?tf=1D`);
    await expect(dossier(page).locator('[data-tf="1D"][aria-pressed="true"]')).toHaveCount(1);
    await expect(chartSvg(page)).toBeVisible();
    await expect(dossier(page).locator("[data-v8-bar-kind='intraday']")).toHaveText("Intraday bars · stamped in IST");
    await expect(dossier(page).locator("[data-v8-series-unavailable]")).toHaveCount(0);
    // the newest bullets name the intraday bar and carry its IST stamp (78 five-minute bars from 09:15 IST)
    await expect(page.locator(".cu-dossier")).toContainText("1D intraday bar 78 of 78");
    await expect(page.locator(".cu-dossier")).toContainText("15:40 IST");
    await expect(page.locator(".cu-dossier")).toContainText("1D intraday bar 77 of 78");
    await expect(page.locator(".cu-dossier")).toContainText("15:35 IST");
    expect(errors()).toEqual([]);
  });

  test("Futures Curve selects into Unavailable with the ROW's reason; Front Month shows the chart", async ({ page }) => {
    const errors = collectPageErrors(page);
    await acknowledgeDisclaimer(page);
    await routeUniverse(page);
    await routeBundle(page);
    await gotoDossier(page);

    const modes = dossier(page).locator("[data-v8-contract-switch] button");
    expect(await modes.evaluateAll((els) => els.map((e) => e.textContent?.trim()))).toEqual(["Spot", "Front Month", "Futures Curve"]);
    await expect(dossier(page).locator('[data-cmode="front"][aria-pressed="true"]')).toHaveCount(1);

    await dossier(page).locator('[data-cmode="curve"]').click();
    await expect(dossier(page).locator('[data-cmode="curve"][aria-pressed="true"]')).toHaveCount(1);
    const box = dossier(page).locator("[data-v8-contract-unavailable='curve']");
    await expect(box).toBeVisible();
    await expect(box).toContainText("Unavailable");
    // the fixture's reason — proving the box quotes the row, not a hardcoded string
    await expect(box).toContainText(CURVE_REASON);
    await expect(chartSvg(page)).toHaveCount(0);

    await dossier(page).locator('[data-cmode="spot"]').click();
    await expect(dossier(page).locator("[data-v8-contract-unavailable='spot']")).toContainText(SPOT_REASON);
    await expect(chartSvg(page)).toHaveCount(0);

    // positive control: back to the served series
    await dossier(page).locator('[data-cmode="front"]').click();
    await expect(chartSvg(page)).toBeVisible();
    await expect(dossier(page).locator("[data-v8-contract-unavailable]")).toHaveCount(0);
    expect(errors()).toEqual([]);
  });

  test("the technicals matrix shows SMA20, RSI14 and MACD from the mocked bundle and — where the mock omits a value", async ({ page }) => {
    const errors = collectPageErrors(page);
    await acknowledgeDisclaimer(page);
    await routeUniverse(page);
    await routeBundle(page);
    await gotoDossier(page);

    const matrix = dossier(page).locator("[data-v8-technicals]");
    await expect(matrix).toBeVisible();
    const value = (id: string) => matrix.locator(`[data-metric="${id}"] [data-v8-value]`);
    // SMA(20) prints in the row's price unit (whole units, like the KPI tile and the evidence table)
    await expect(value("sma20")).toHaveText("$3,500");
    await expect(value("rsi14")).toHaveText("61.50");
    await expect(value("macd")).toHaveText("+4.20");
    // omitted by the fixture → —
    await expect(value("macd_signal")).toHaveText("—");
    await expect(value("macd_histogram")).toHaveText("—");
    // volume vs the 20-day average: 120,000 / 100,000 = 1.20×
    await expect(value("volume_vs_avg")).toHaveText("120,000 vs 100,000 · 1.20×");
    await expect(matrix).toContainText("Read from the served 1M bundle");
    // the basis column states the bundle's bar count and the warm-up each indicator needs
    await expect(matrix.locator('[data-metric="sma20"] .v8d-basis')).toHaveText("60 bars · needs 20");
    await expect(matrix.locator('[data-metric="macd"] .v8d-basis')).toHaveText("60 bars · needs 35");
    expect(errors()).toEqual([]);
  });

  test("the 60-Sec Brief opens a dialog holding the mocked price, traps focus, and Esc closes it back to the opener", async ({ page }) => {
    const errors = collectPageErrors(page);
    await acknowledgeDisclaimer(page);
    await routeUniverse(page);
    await routeBundle(page);
    await gotoDossier(page);

    const opener = dossier(page).locator("[data-v8-brief-open]");
    await opener.click();
    const dialog = dossier(page).locator('[role="dialog"][aria-modal="true"][data-v8-brief]');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Gold — 60-Sec Brief");
    await expect(dialog).toContainText("$3,588.90 · +1.56%");
    await expect(dialog).toContainText("Fri 1 Jan, 03:29 IST");
    await expect(dialog).toContainText("58.89%");
    await expect(dialog).toContainText("1M +2.50% · 1Y +12.30%");
    await expect(dialog).toContainText("spot · futures curve");

    // focus is inside the dialog and never leaves it on Tab
    await expect.poll(() => page.evaluate(() => document.activeElement?.closest('[role="dialog"]') !== null)).toBe(true);
    for (let i = 0; i < 4; i++) await page.keyboard.press("Tab");
    expect(await page.evaluate(() => document.activeElement?.closest('[role="dialog"]') !== null)).toBe(true);

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(opener).toBeFocused();
    expect(errors()).toEqual([]);
  });

  test("a falsification note survives a reload and is rendered as literal text", async ({ page }) => {
    const errors = collectPageErrors(page);
    await acknowledgeDisclaimer(page);
    await routeUniverse(page);
    await routeBundle(page);
    await gotoDossier(page);

    const card = dossier(page).locator("[data-v8-falsify]");
    await expect(card).toContainText("Saved on this device only — not monitored; no alerts are evaluated");
    const input = card.locator("[data-v8-falsify-input]");
    const note = "<img src=x onerror=alert(1)> Brent closes above $100";
    await input.fill(note);
    await card.locator("[data-v8-falsify-add]").click();
    const saved = card.locator("[data-v8-falsify-note]");
    await expect(saved).toHaveCount(1);
    await expect(saved).toContainText(note);
    // markup typed as a note stays literal text — nothing is injected
    await expect(card.locator("[data-v8-falsify-note] img")).toHaveCount(0);

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(dossier(page).locator("[data-v8-falsify-note]")).toHaveCount(1, { timeout: 20_000 });
    await expect(dossier(page).locator("[data-v8-falsify-note]")).toContainText(note);

    // removing it clears the instrument
    await dossier(page).locator("[data-v8-falsify-remove]").click();
    await expect(dossier(page).locator("[data-v8-falsify-note]")).toHaveCount(0);
    expect(errors()).toEqual([]);
  });

  test("the storyboard steps through four steps, each showing a real return or —", async ({ page }) => {
    const errors = collectPageErrors(page);
    await acknowledgeDisclaimer(page);
    await routeUniverse(page);
    await routeBundle(page);
    await gotoDossier(page);

    const board = dossier(page).locator("[data-v8-storyboard]");
    await expect(board).toBeVisible();
    await expect(board).toHaveAttribute("data-v8-step", "1");
    await expect(board.locator("[data-v8-step-label]")).toHaveText("Step 1 of 4");
    await expect(board.locator("[data-v8-step-prev]")).toBeDisabled();

    const value = (slot: string) => board.locator(`[data-v8-metric="${slot}"]`).getAttribute("data-v8-metric-value");
    // step 1 — a real 1Y return and an explicit — for the 3M return the fixture withholds
    await expect.poll(() => value("return_1y")).toBe("+12.30%");
    expect(await value("return_3m")).toBe("—");

    for (const n of [2, 3, 4]) {
      await board.locator("[data-v8-step-next]").click();
      await expect(board).toHaveAttribute("data-v8-step", String(n));
    }
    await expect(board.locator("[data-v8-step-label]")).toHaveText("Step 4 of 4");
    await expect(board.locator("[data-v8-step-next]")).toBeDisabled();
    // step 4 pairs the India landing step with this instrument's own anchor and range position
    expect(await value("spread_anchor")).toBe("84.4 oz");
    expect(await value("range_position")).toBe("58.89%");
    // every step showed at least one metric, each a value or an explicit —
    const all = await board.locator("[data-v8-metric]").evaluateAll((els) => els.map((e) => e.getAttribute("data-v8-metric-value") ?? ""));
    expect(all.length).toBeGreaterThan(0);
    expect(all.every((v) => v === "—" || /[%]$|oz$/.test(v))).toBe(true);

    await board.locator("[data-v8-step-prev]").click();
    await expect(board).toHaveAttribute("data-v8-step", "3");
    expect(await value("rsi14")).toBe("61.50");
    expect(errors()).toEqual([]);
  });

  test("the India transmission lab shows its derivation with the reference attribution; one h1, zero duplicate ids, no internal-only UI", async ({ page }) => {
    const errors = collectPageErrors(page);
    await acknowledgeDisclaimer(page);
    await routeUniverse(page);
    await routeBundle(page);
    await gotoDossier(page);

    const lab = dossier(page).locator("[data-v8-lab='precious']");
    await expect(lab).toBeVisible();
    // the duty default is the reference constant's, labelled and editable
    await expect(lab).toContainText("Default 15% = 10% BCD + 5% AIDC — editable");
    await expect(lab.locator("[data-v8-reference]")).toContainText("Founder brief 2027-01-02");
    await expect(lab.locator("[data-v8-reference]")).toContainText("as of 2027-01-02");
    // the formula and its inputs are disclosed beside the result
    await expect(lab.locator("[data-v8-lab-out]")).toContainText("÷ 31.1034768 ×");
    await expect(lab.locator("[data-v8-lab-out]")).toContainText("× 1.15");
    // the lab's legs FOLLOW the live row: once the polled row arrives the
    // implied USD/INR (85.5 from the MCX leg) pre-fills the rate and the landed
    // price computes; a keyboard step on the slider changes the result
    const landed = lab.locator("[data-v8-lab-value]").first();
    await expect(landed).not.toHaveText("—");
    const fxSlider = lab.locator("[data-v8-lab-input='fx']");
    await expect(fxSlider).toHaveValue("85.5");
    const before = await landed.textContent();
    await fxSlider.focus();
    await page.keyboard.press("ArrowRight");
    await expect(fxSlider).toHaveValue("85.55");
    await expect.poll(async () => (await landed.textContent()) !== before).toBe(true);

    // page-level invariants: exactly one <h1> (the workspace's), zero duplicate ids
    await expect(page.locator("h1")).toHaveCount(1);
    expect(await duplicateIds(page), "duplicate ids").toEqual([]);
    // The DOSSIER ships none of the prototype's internal-only UI. This is
    // scoped to the dossier section deliberately: the v8.8.4 workspace mounted
    // below it already renders a "Rishi Wisdom" tab label on the base commit
    // (CommodityDetailClient.tsx), which is outside this sprint — the shell
    // spec likewise checks its own top bar only.
    const dossierText = await dossier(page).innerText();
    for (const phrase of INTERNAL_ONLY) expect(dossierText, `internal-only UI shipped in the dossier: ${phrase}`).not.toContain(phrase);
    expect(errors()).toEqual([]);
  });
});
