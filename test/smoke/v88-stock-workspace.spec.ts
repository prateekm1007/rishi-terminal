/**
 * v8.8 chart-first Stock Detail workspace (founder order) — smoke contract.
 *
 * The stock page is ONE page with four zones, no pill row:
 *   A · identity & quote header  — h1 = company, SYMBOL · exchange · sector
 *   B · chart workspace           — nine timeframes, candlestick chart (lazy)
 *   C · compact right rail        — technical pulse, quick valuation, verdict
 *   D · single-scroll research    — a scroll-aware anchor bar, seven sections
 *
 * Structure is asserted independently of the data: every leg below except the
 * two marked "populated" holds whether the stock-detail bundle answered 200 or
 * the honest 503 (CI has no upstream). The populated legs skip explicitly when
 * the bundle is unavailable, and the unavailable state is asserted in its place.
 *
 * Run: npx playwright test test/smoke/v88-stock-workspace.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";

const SYMBOL = "TCS";
const TIMEFRAMES = ["1D", "1W", "1M", "3M", "6M", "1Y", "3Y", "5Y", "MAX"];

async function acknowledgeDisclaimer(page: Page) {
  await page.addInitScript(() => {
    try { localStorage.setItem("rishi_disclaimer_v2", "accepted"); } catch {}
  });
}

/** Browser resource notices about the stock-detail API (the 503 path itself is a tested state). */
const isStockDetailResourceNotice = (text: string) =>
  /Failed to load resource/.test(text) && /\/api\/stock-detail\//.test(text);

function trackErrors(page: Page) {
  const errors = { page: [] as string[], console: [] as string[], resource: [] as string[] };
  page.on("pageerror", (e) => errors.page.push(String(e)));
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    if (isStockDetailResourceNotice(text)) errors.resource.push(text);
    else errors.console.push(text);
  });
  return errors;
}

/**
 * Every workspace locator below is scoped to the page's MAIN content (same
 * rule-23 justification as b1-panel-removed / dossier-removed): during hydration
 * React briefly keeps a second, hidden copy of the streamed page in its
 * completion container (div#S:0 — measured ~114ms on 1 load in 6), so a bare
 * strict locator over the whole page is a DOM-uniqueness claim against that
 * transient, not against the product.
 */
async function settled(page: Page, path: string) {
  await page.goto(path, { waitUntil: "load" });
  await expect(page.getByRole("main").locator("[data-stock-workspace]")).toHaveAttribute("data-stock-workspace", SYMBOL, { timeout: 20_000 });
  // the chart workspace, the quote block and the rail are lazy client chunks
  // (bundle budget — see StockPageClient): wait for the REAL blocks, not their
  // reserved placeholders
  await expect(page.getByRole("main").locator('[data-zone="chart"] .sdw-chart-card')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("main").locator("aside.sdw-rail[data-zone='rail']")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("main").locator(".sdw-quote .sdw-ltp")).toBeAttached({ timeout: 20_000 });
  await page.waitForTimeout(600); // let the bundle request settle
}

/** True when the stock-detail bundle populated (the chart's accessible table exists). */
const populated = (page: Page) => page.getByRole("main").locator('[data-zone="chart"] details.sdw-a11y-table').count().then((n) => n > 0);

test.describe("v8.8 Stock Detail workspace", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("A–D: four zones, each with its own distinct heading", async ({ page }) => {
    await acknowledgeDisclaimer(page);
    await settled(page, `/stock/${SYMBOL}`);

    const zoneA = page.getByRole("main").locator("[data-zone='identity']");
    const zoneB = page.getByRole("main").locator("[data-zone='chart']");
    const zoneC = page.getByRole("main").locator("[data-zone='rail']");
    const zoneD = page.getByRole("main").locator("[data-zone='research']");
    for (const zone of [zoneA, zoneB, zoneC, zoneD]) await expect(zone).toBeVisible();
    await expect(zoneB).toHaveCount(1);
    // the rail is lazy: its placeholder is aria-hidden, so the label means the real block landed
    await expect(zoneC).toHaveAttribute("aria-label", /\S+/);

    const headings = [
      (await zoneA.locator("h1").innerText()).trim(),
      (await zoneB.locator("#sdw-h-chart").innerText()).trim(),
      (await zoneC.getAttribute("aria-label"))?.trim() ?? "",
      (await zoneD.getAttribute("aria-label"))?.trim() ?? "",
    ];
    for (const h of headings) expect(h.length, `zone heading "${h}"`).toBeGreaterThan(2);
    expect(new Set(headings).size).toBe(4); // all four differ

    // A: identity — the symbol chip, exchange and sector beside the h1
    await expect(zoneA.locator("h1")).not.toHaveText("");
    await expect(zoneA.locator(".sdw-symbol")).toHaveText(SYMBOL);
    await expect(zoneA.locator(".sdw-meta")).toContainText("NSE");
    // B is the dominant column: wider than the rail at 1440
    const [chartBox, railBox] = await Promise.all([zoneB.boundingBox(), zoneC.boundingBox()]);
    expect(chartBox!.width).toBeGreaterThan(railBox!.width * 1.5);
    // D: seven numbered sections under the anchor bar
    await expect(zoneD.locator("nav.sdw-anchorbar a")).toHaveCount(7);
    await expect(zoneD.locator("section.sdw-section")).toHaveCount(7);
    await expect(zoneD.locator(".sdw-anchor", { hasText: "Rishi Wisdom" })).toBeVisible();
  });

  test("B: nine timeframe buttons in the contract order; ?tf=1Y selects 1Y", async ({ page }) => {
    await acknowledgeDisclaimer(page);
    await settled(page, `/stock/${SYMBOL}?tf=1Y`);
    // scoped to the chart: the Storybook shell and the Bar Replay panel also
    // carry groups named "Timeframe" (pre-existing, not this workspace's)
    const buttons = page.getByRole("main").locator('[data-zone="chart"]').getByRole("group", { name: "Timeframe", exact: true }).getByRole("button");
    await expect(buttons).toHaveCount(9);
    expect((await buttons.allInnerTexts()).map((s) => s.trim())).toEqual(TIMEFRAMES);
    for (const tf of TIMEFRAMES) {
      await expect(buttons.filter({ hasText: new RegExp(`^${tf}$`) })).toHaveAttribute("aria-pressed", String(tf === "1Y"));
    }
    // clicking a timeframe rewrites ?tf= and moves the pressed state (no scroll, no error)
    await buttons.filter({ hasText: /^3M$/ }).click();
    await expect(page).toHaveURL(/[?&]tf=3M\b/);
    await expect(buttons.filter({ hasText: /^3M$/ })).toHaveAttribute("aria-pressed", "true");
    await expect(buttons.filter({ hasText: /^1Y$/ })).toHaveAttribute("aria-pressed", "false");
  });

  test("legacy ?tab=technicals lands on the chart anchor with no page error", async ({ page }) => {
    await acknowledgeDisclaimer(page);
    const errors = trackErrors(page);
    await page.goto(`/stock/${SYMBOL}?tab=technicals`, { waitUntil: "load" });
    await expect(page.getByRole("main").locator("[data-stock-workspace]")).toHaveAttribute("data-stock-workspace", SYMBOL, { timeout: 20_000 });
    // The page is one page: exactly one chart zone in the page's MAIN content.
    // Main-scoped on purpose (same rule-23 justification as b1-panel-removed /
    // dossier-removed): during hydration React briefly keeps a second, hidden
    // copy of the streamed page in its completion container (measured: ~114ms,
    // 1 load in 6) — the contract is the zone VISIBLE in the main content.
    await expect(page.getByRole("main").locator('[data-zone="chart"]')).toHaveCount(1);
    await expect(page.getByRole("main").locator("#stock-chart")).toHaveAttribute("data-zone", "chart"); // the scroll target is the first-byte column
    await expect(page.getByRole("main").locator('[data-zone="chart"]')).toBeVisible();
    await page.waitForTimeout(2_000); // the smooth scroll settles
    expect(errors.page).toEqual([]);
    expect(errors.console).toEqual([]);
    // the legacy link scrolled toward the chart workspace (it sits below the quote header)
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0); // it really scrolled
    const chartTop = await page.getByRole("main").locator('[data-zone="chart"]').evaluate((el) => el.getBoundingClientRect().top);
    const quoteBottom = await page.getByRole("main").locator(".sdw-quote").evaluate((el) => el.getBoundingClientRect().bottom);
    expect(chartTop).toBeLessThan(400); // the chart workspace now sits at the top of the viewport
    expect(quoteBottom).toBeLessThanOrEqual(chartTop);
  });

  test("the shell strip is one Screener link; the workspace owns its sections", async ({ page }) => {
    await acknowledgeDisclaimer(page);
    await settled(page, `/stock/${SYMBOL}`);
    const shellStrip = page.getByRole("navigation", { name: "Section tabs", exact: true });
    await expect(shellStrip.getByRole("link")).toHaveCount(1);
    await expect(shellStrip.getByRole("link", { name: "Screener" })).toHaveAttribute("href", "/stocks");
    // no pill row: the eight identical pre-v8.8 tabs are gone
    await expect(page.getByRole("link", { name: "Price Action & Indicators" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Fundamentals & Consensus" })).toHaveCount(0);
    // the section links live in the workspace's own navigation
    const anchors = page.getByRole("main").locator("nav.sdw-anchorbar a");
    await expect(anchors).toHaveCount(7);
    await expect(anchors.first()).toHaveAttribute("href", "#section-fundamentals");
    await expect(anchors.last()).toHaveAttribute("href", "#section-chat");
  });

  test("zero console errors and zero page errors on the stock page", async ({ page }) => {
    await acknowledgeDisclaimer(page);
    const errors = trackErrors(page);
    await settled(page, `/stock/${SYMBOL}`);
    if (await populated(page)) {
      // one populated pass: open the accessible table, move the inspected bar
      await page.getByRole("main").locator('[data-zone="chart"] details.sdw-a11y-table summary').click();
      const out = page.getByRole("main").locator(".sdw-inspect-output");
      const before = await out.innerText();
      await page.getByRole("button", { name: "Previous bar" }).click();
      await expect(out).not.toHaveText(before);
    } else {
      // upstream down: the explicit state, with no number
      await expect(page.getByRole("main").locator('[data-zone="chart"] .sdw-chart-fallback')).toContainText(/unavailable|could not be loaded/i);
      await expect(page.getByRole("main").locator('[data-zone="chart"] .sdw-hud')).toHaveCount(0); // no HUD numbers
      await expect(page.getByRole("main").locator(".sdw-ltp")).toHaveText("—"); // no quote number
    }
    expect(errors.page, `page errors: ${errors.page.join(" | ")}`).toEqual([]);
    expect(errors.console, `console errors: ${errors.console.join(" | ")}`).toEqual([]);
    // silence is not vacuity: the page really is the workspace
    await expect(page.getByRole("main").locator(".sdw-ltp")).toBeAttached();
  });

  test("populated: the quote shows two separate change values, ONE range position feeds label and pin", async ({ page }) => {
    await acknowledgeDisclaimer(page);
    await settled(page, `/stock/${SYMBOL}`);
    test.skip(!(await populated(page)), "stock-detail bundle unavailable in this environment (CI has no upstream)");
    const zoneA = page.getByRole("main").locator("[data-zone='identity']");
    await expect(zoneA.locator(".sdw-ltp")).toHaveText(/^₹[\d,]+\.\d{2}$/);
    // absolute change (₹) and percentage change (%) are two distinct values (C36)
    const changes = zoneA.locator(".sdw-chg");
    await expect(changes.nth(0)).toHaveText(/₹/);
    await expect(changes.nth(1)).toHaveText(/%$/);
    // the pin and the label read the same range_position_pct
    const label = (await zoneA.locator(".sdw-range-pos").innerText()).trim();
    const pinRaw = await zoneA.locator(".sdw-track").getAttribute("data-range-pin");
    expect(pinRaw).not.toBeNull();
    expect(Number(label.replace("%", ""))).toBeCloseTo(Number(pinRaw), 0);
    // Yahoo is a delayed transport: never LIVE
    await expect(zoneA.locator('[data-provenance-state="LIVE"]')).toHaveCount(0);
    // every rail value is an Evidence entry point
    const evidenceButtons = page.getByRole("main").locator('[data-zone="rail"] button[aria-label^="Evidence"]');
    expect(await evidenceButtons.count()).toBeGreaterThanOrEqual(7);
    await evidenceButtons.first().click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    for (const dimension of ["1 · Provenance", "2 · Freshness", "3 · Value type", "4 · Cadence", "5 · Derivation", "6 · Observation age", "7 · Expiry"]) {
      await expect(dialog.locator("dt", { hasText: dimension }).first()).toBeVisible();
    }
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });

  test("Back to Screener returns to the screener with its query", async ({ page }) => {
    await acknowledgeDisclaimer(page);
    await page.goto("/stocks?q=tcs&sector=IT", { waitUntil: "load" });
    const row = page.locator("main table").getByRole("link", { name: SYMBOL, exact: true }).first();
    await expect(row).toBeVisible({ timeout: 20_000 });
    await expect(row).toHaveAttribute("href", /\/stock\/TCS\?from=%2Fstocks%3F/);
    // the screener's OWN href for its state (the producer: lib/screener/query stocksHref)
    const rowHref = (await row.getAttribute("href"))!;
    const screenerHref = decodeURIComponent(new URL(rowHref, "http://x").searchParams.get("from")!);
    expect(screenerHref.startsWith("/stocks?")).toBe(true);
    await row.click();
    await expect(page).toHaveURL(/\/stock\/TCS\?from=/);
    await expect(page.getByRole("main").locator("[data-stock-workspace]")).toHaveAttribute("data-stock-workspace", SYMBOL, { timeout: 20_000 });
    // "Back to Screener" returns the producer's href exactly as built
    const back = page.getByRole("link", { name: /Back to Screener/i }).first();
    await expect(back).toHaveAttribute("href", screenerHref, { timeout: 10_000 });
    await back.click();
    await expect(page).toHaveURL(screenerHref.replace(/[?]/g, "\?"));
    // the remembered scroll position is restored by the lazy screener-return module
    await expect(page.locator("main table")).toBeVisible();
    await expect(page.locator("main table")).toBeVisible();
  });
});

for (const width of [390, 768, 1440]) {
  test.describe(`overflow @ ${width}`, () => {
    test.use({ viewport: { width, height: width === 390 ? 844 : 900 } });
    test(`no horizontal overflow at ${width}px`, async ({ page }) => {
      await acknowledgeDisclaimer(page);
      await settled(page, `/stock/${SYMBOL}`);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `document overflows horizontally by ${overflow}px at ${width}px`).toBeLessThanOrEqual(1);
      // the chart column never exceeds the viewport either (contained wrappers)
      const box = await page.getByRole("main").locator('[data-zone="chart"]').boundingBox();
      expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
      if (width <= 1100) {
        // ≤ ~1100px the rail stacks BELOW the chart
        const [chartBox, railBox] = await Promise.all([
          page.getByRole("main").locator('[data-zone="chart"]').boundingBox(),
          page.getByRole("main").locator('[data-zone="rail"]').boundingBox(),
        ]);
        expect(railBox!.y).toBeGreaterThanOrEqual(chartBox!.y + chartBox!.height - 2);
      }
      if (width === 390) {
        // ≥ 44×44px targets for the primary controls on mobile
        for (const selector of ['nav.sdw-anchorbar a', '[data-zone="chart"] .sdw-toolbar .sdw-btn', '[data-zone="rail"] .sdw-rail-item']) {
          const boxes = await page.getByRole("main").locator(selector).evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
          for (const h of boxes) expect(h, `${selector} target height ${h}`).toBeGreaterThanOrEqual(43.5);
        }
      }
    });
  });
}
