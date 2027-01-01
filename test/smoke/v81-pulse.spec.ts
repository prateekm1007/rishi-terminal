/**
 * Founder TRACK A (locked 6-tab "WSJ meets Storybook" Market Pulse,
 * 2027-01-01) smoke — supersedes the nine-tab Economy Plus smoke (this file
 * drove the legacy shell; the locked shell replaced it, so every intent is
 * re-pinned against the locked surfaces):
 *
 *   - all SIX tabs open without a client error; every legacy Economy Plus
 *     tab id (rotation/currency/brief/breadth/blocks/markets) lands on
 *     OVERVIEW — the default-landing contract;
 *   - the Macro & Brief tab renders the regime label exactly once (the
 *     P0-PARITY double-render defect stays dead);
 *   - the 3 economic lenses read the tape from a collapsible drawer that
 *     is labelled Simulated personas;
 *   - the sector rotation map is labelled SIMULATED (or honestly
 *     unavailable) — never a bare RRG;
 *   - the FX shock slider calculates from the published matrix and says
 *     HEURISTIC;
 *   - the metric registry still publishes its nine entries (#metric-registry);
 *   - with a live-shaped breadth payload the mood readout passes axe WCAG
 *     2.2 AA;
 *   - nothing renders a fabricated point without a payload (yield curve,
 *     breadth face, sector rows all refuse);
 *   - 390 px has no page-level horizontal overflow on any locked tab.
 *
 * Runs against the same `npm run start` webServer as the core smoke
 * (playwright.config.ts); SMOKE_BASE_URL points it at production.
 */
import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const WCAG_AA_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function acceptDisclaimer(page: Page) {
  await page.addInitScript(() => {
    try { localStorage.setItem("rishi_disclaimer_v2", "accepted"); } catch {}
  });
}

const LOCKED_TABS = ["overview", "global", "sectors", "macro", "deals", "evidence"];
// The legacy Economy Plus tab ids — the locked shell must land them on
// Overview (never a missing surface, never a 404, never a stale render).
const LEGACY_TABS = ["rotation", "currency", "brief", "breadth", "blocks", "markets"];

test.describe("Market Pulse — the locked six tabs (founder TRACK A)", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  for (const tab of LOCKED_TABS) {
    test(`?tab=${tab} renders without a client error`, async ({ page }) => {
      await acceptDisclaimer(page);
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(String(e)));
      await page.goto(`/pulse?tab=${tab}`, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(900);
      expect(errors, `client errors on /pulse?tab=${tab}: ${errors.join("; ")}`).toEqual([]);
      // positive control: the locked broadsheet shell rendered, exactly one
      // pill is active, and the route note names THIS tab
      await expect(page.locator(".mp-wordmark")).toContainText("Market Pulse");
      await expect(page.locator(".mp-tab.active")).toHaveCount(1);
      await expect(page.locator(".mp-tabbar-note")).toHaveText(`/pulse?tab=${tab}`);
    });
  }

  for (const tab of LEGACY_TABS) {
    test(`legacy Economy Plus tab id ?tab=${tab} lands on OVERVIEW`, async ({ page }) => {
      await acceptDisclaimer(page);
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(String(e)));
      await page.goto(`/pulse?tab=${tab}`, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(900);
      expect(errors, `client errors on /pulse?tab=${tab}: ${errors.join("; ")}`).toEqual([]);
      // the locked default-landing contract: Overview is active, never a
      // missing panel
      await expect(page.locator(".mp-tab.active")).toHaveText("Overview");
      await expect(page.locator("#panel-overview")).toBeVisible();
    });
  }

  test("the Macro & Brief tab renders the regime label exactly once — never a duplicate", async ({ page }) => {
    // P0-PARITY: the regime card rendered twice on the legacy page (banner,
    // then again under the lens bar). The locked tab renders its withheld
    // regime label exactly once.
    await acceptDisclaimer(page);
    await page.goto("/pulse?tab=macro", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(900);
    await expect(page.getByText("Monthly Regime Unsourced")).toHaveCount(1);
  });

  test("the 3 economic lenses read the tape from a collapsible, simulated-persona drawer", async ({ page }) => {
    await acceptDisclaimer(page);
    await page.goto("/pulse?tab=overview", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(600);
    const drawer = page.locator("details.mp-lenses");
    await expect(drawer).toBeAttached();
    await drawer.locator("summary").click();
    await expect(page.getByText("Simulated personas")).toBeVisible();
    // "All three named lenses" — the drawer carries one card per lens
    for (const lens of ["Friedman", "Hayek", "Keynes"]) {
      await expect(page.locator(".mp-lenses-grid h3", { hasText: lens }).first()).toBeVisible();
    }
  });

  test("the sector rotation map is labelled SIMULATED — never a bare RRG", async ({ page }) => {
    await acceptDisclaimer(page);
    await page.goto("/pulse?tab=sectors", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(900);
    await expect(page.getByText("SIMULATED", { exact: true })).toBeVisible();
    await expect(page.getByText(/relative to the NIFTY 50/).first()).toBeVisible();
    await expect(page.getByText(/Not a true multi-week RRG/)).toBeVisible();
  });

  test("the FX shock slider calculates from the published matrix", async ({ page }) => {
    await acceptDisclaimer(page);
    await page.goto("/pulse?tab=macro", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(600);
    const slider = page.getByLabel(/USD\/INR shock|Base USD\/INR|USD\/INR level not observed/);
    await expect(slider).toBeAttached();
    const it = page.locator(".card", { has: page.locator("#fx-shock") }).locator("tr", { hasText: "IT" });
    await expect(it).toContainText("0.00%");
    await slider.fill("5");
    // published IT sensitivity: +1.8% per 1% INR depreciation → +9.00% at +5%
    await expect(it).toContainText("+9.00%");
    await expect(page.locator(".hint-box", { hasText: "HEURISTIC" }).first()).toBeVisible();
    await slider.fill("-3");
    await expect(it).toContainText("-5.40%");
  });

  test("the nine-field registry (QA fragment #metric-registry) lists the Pulse derived metrics — never the empty state", async ({ page }) => {
    await acceptDisclaimer(page);
    // v8.7 §07: the raw registry is internal tooling — no shell button. QA opens
    // the page's own published entries through the #metric-registry URL fragment.
    await page.goto("/pulse?tab=overview#metric-registry", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(600);
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    for (const id of ["pulse.yield.2s10s", "pulse.yield.inUs10y", "pulse.rotation.board", "pulse.lens.reads", "pulse.fx.sensitivity"]) {
      await expect(dialog.locator(`[data-metric-id="${id}"]`), `registry entry ${id}`).toHaveCount(1);
    }
    await expect(dialog.locator("[data-registry-empty]")).toHaveCount(0);
    // the rotation entry is honest either way: SIMULATED when a sector payload placed sectors,
    // UNAVAILABLE when none did — never a bare "RRG"
    await expect(dialog.locator('[data-metric-id="pulse.rotation.board"]')).toContainText(/SIMULATED|UNAVAILABLE/);
  });

  test("with a live-shaped breadth payload the mood readout still passes axe WCAG 2.2 AA", async ({ page }) => {
    await acceptDisclaimer(page);
    // CI has live NSE access and a local build may not — mock the payload so the coloured
    // mood path (CAUTIOUSLY BEARISH) is always exercised
    await page.route(/\/api\/pulse\/breadth/, (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ equityBreadth: { advances: 14, declines: 18 }, breadth: { advances: 14, declines: 18, unchanged: 2 }, generatedAt: new Date().toISOString(), allIndices: [] }) }),
    );
    await page.goto("/pulse?tab=overview", { waitUntil: "load" });
    await page.waitForTimeout(1200);
    await expect(page.getByText(/Market Mood:/).first()).toBeVisible();
    // 14 advances / 18 declines → score 44 → the shared band says Cautiously Bearish
    await expect(page.getByText("Cautiously Bearish").first()).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(WCAG_AA_TAGS).analyze();
    const summary = results.violations.map((v) => `${v.id} x${v.nodes.length} — ${v.nodes[0]?.target.join(" ")}`).join("; ");
    expect(results.violations, `axe found violations with the mood readout coloured: ${summary}`).toEqual([]);
  });

  test("the yield curve, breadth face and sector rows never render a fabricated point without a payload", async ({ page }) => {
    await acceptDisclaimer(page);
    await page.route(/\/api\/prices\?symbols=/, (route) => route.fulfill({ status: 500, body: "{}" }));
    await page.route(/\/api\/pulse\/breadth/, (route) => route.fulfill({ status: 500, body: "{}" }));
    // the yield curve lives on the locked Macro & Brief tab
    await page.goto("/pulse?tab=macro", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(900);
    await expect(page.getByText("No sovereign yield observation in the current payload — nothing is estimated.")).toBeVisible();
    // the breadth face and the sector figure live on the locked Overview tab
    await page.goto("/pulse?tab=overview", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(900);
    await expect(page.getByText("breadth unavailable")).toBeVisible();
    await expect(page.getByText(/Market Mood: — unavailable/)).toBeVisible();
    await expect(page.getByText("No sector observations are on record for this snapshot — nothing is estimated.")).toBeVisible();
    await expect(page.getByText(/no sector observations on this snapshot/)).toBeVisible();
  });
});

test.describe("Market Pulse — 390 px composition (locked six)", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("no page-level horizontal overflow on any locked tab", async ({ page }) => {
    await acceptDisclaimer(page);
    for (const tab of LOCKED_TABS) {
      await page.goto(`/pulse?tab=${tab}`, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(500);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `horizontal overflow on /pulse?tab=${tab}: ${overflow}px`).toBeLessThanOrEqual(0);
    }
  });
});
