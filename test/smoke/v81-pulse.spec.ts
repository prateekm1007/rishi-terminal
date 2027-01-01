/**
 * v8.1 Master Storybook §4.C — Economy Plus smoke: all nine sub-tabs open
 * on the bento layer without a client error, the shared Economist Lens
 * reframes the takeaways, the rotation board is labelled SIMULATED (or
 * shows its honest unavailable state), the FX shock slider calculates from
 * the published matrix, and 390 px has no page-level horizontal overflow.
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

const TABS = ["overview", "global", "sectors", "macro", "deals", "evidence"];

test.describe("v8.1 Economy Plus — nine tabs on the bento layer", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  for (const tab of TABS) {
    test(`?tab=${tab} renders without a client error`, async ({ page }) => {
      await acceptDisclaimer(page);
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(String(e)));
      await page.goto(`/pulse?tab=${tab}`, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(900);
      expect(errors, `client errors on /pulse?tab=${tab}: ${errors.join("; ")}`).toEqual([]);
      // pulse-remove-legacy-board: the page's single <h1> is the tab's own
      // derived headline; the masthead wordmark is not a heading
      await expect(page.locator("h1")).toHaveCount(1);
      await expect(page.locator("h1.pb-headline")).toBeVisible();
      await expect(page.locator(".pb-wordmark")).toContainText("Market Pulse");
      // no regime banner above the tabs — the boxed header board is gone
      await expect(page.getByText("CURRENT MACRO REGIME")).toHaveCount(0);
    });
  }

  test("the shared Economist Lens reframes the takeaways", async ({ page }) => {
    await acceptDisclaimer(page);
    await page.goto("/pulse?tab=overview", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(600);
    // pulse-shell-6tab: on the Overview tab the reads live inside the
    // owner-locked collapsible lenses drawer ("How 3 economic lenses read
    // this tape"), which starts CLOSED — open it before asserting on the
    // reads (the locked design: "Expand · Simulated personas").
    const drawer = page.locator("details.pb-lenses");
    await expect(drawer).toBeVisible();
    await drawer.locator("summary").click();
    await expect(drawer).toHaveAttribute("open", "");
    // pulse-remove-legacy-board: the lens CHOOSER lives inside the drawer
    // too (the page-level strip is gone), so it is scoped to the drawer.
    const group = drawer.getByRole("radiogroup", { name: "Economist lens" });
    await expect(group).toBeVisible();
    await expect(page.getByRole("radiogroup", { name: "Economist lens" })).toHaveCount(1);
    await expect(page.getByText("Lens off — the figures on this tab are shown as observed, without a framing.")).toBeVisible();
    await group.getByRole("radio", { name: "Hayek" }).click();
    await expect(page.getByText(/Hayek/).first()).toBeVisible();
    await expect(page.getByText(/Simulated illustrative persona read of observed values/)).toBeVisible();
    await expect(page.getByText("Lens off — the figures on this tab are shown as observed, without a framing.")).toHaveCount(0);
    // "All" shows all three named reads
    await group.getByRole("radio", { name: "All" }).click();
    for (const lens of ["Hayek", "Friedman", "Keynes"]) {
      await expect(page.locator(".sb-callout", { hasText: lens }).first()).toBeVisible();
    }
  });

  test("the rotation board is labelled SIMULATED or honestly unavailable — never a bare RRG", async ({ page }) => {
    await acceptDisclaimer(page);
    await page.goto("/pulse?tab=sectors", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(900);
    const simulated = page.getByText("SIMULATED", { exact: true });
    const unavailable = page.getByText("Rotation board unavailable");
    await expect(simulated.or(unavailable).first()).toBeVisible();
    if (await unavailable.isVisible()) {
      // no benchmark/sector payload → the board refuses to place anything
      await expect(page.getByRole("img", { name: /four-quadrant sector rotation board/ })).toHaveCount(0);
    } else {
      await expect(page.getByText(/Not a true RRG: no historical relative-strength series/)).toBeVisible();
    }
  });

  test("the FX shock slider calculates from the published matrix", async ({ page }) => {
    await acceptDisclaimer(page);
    // pulse-macro-deals-evidence: the slider now renders its honest
    // unavailable state when no USD/INR spot is observed (the locked
    // design). A local build may have no live FX upstream — serve a
    // live-shaped observation so the slider's MATH is the thing under
    // test (the unavailable branch is pinned by the unit suite and the
    // no-payload leg below). The snapshot fetch only — since PR 2
    // (pulse-global-sectors) it is /api/prices?symbols=<parity set>, so the
    // route matches with or without a query and reads the symbols; the tenor
    // fetch (/api/prices?symbols=US3MTB,…) passes through untouched.
    await page.route(/\/api\/prices(\?.*)?$/, (route) => {
      const symbols = new URL(route.request().url()).searchParams.get("symbols") ?? "";
      if (symbols.includes("US10Y")) return route.continue();
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          "USD/INR": { price: 93.5, changePercent24h: -0.1, status: "CACHED", source: "yahoo", observedAt: "2027-01-01T02:00:00.000Z" },
        }),
      });
    });
    await page.goto("/pulse?tab=macro", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(600);
    const slider = page.getByLabel("USD/INR percentage shock");
    await expect(slider).toBeVisible();
    const panel = page.locator(".pb-sim-panel");
    // row by anchored accessible name — hasText "IT" would also match the
    // "Benefits from …" sensitivity cells (a case-insensitive substring)
    const it = panel.getByRole("row", { name: /^IT / });
    await expect(it).toContainText("0.00%");
    // pulse-table-column-gap: the right-aligned "Est. EPS Impact" column and the
    // left-aligned "Sensitivity" column that follows it keep a visible gutter
    // (measured between the text runs, not the adjacent cell boxes).
    const headerGap = () =>
      panel.evaluate((root) => {
        const box = (el: Element) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          return range.getBoundingClientRect();
        };
        return Array.from(root.querySelectorAll("table thead th")).map((th, i, all) => {
          if (i === 0) return null;
          return Math.round((box(th).left - box(all[i - 1]).right) * 10) / 10;
        }).filter((gap): gap is number => gap !== null);
      });
    expect(Math.min(...(await headerGap()))).toBeGreaterThanOrEqual(16);
    await slider.fill("5");
    // published IT sensitivity: +1.8% per 1% INR depreciation → +9.00% at +5%
    await expect(it).toContainText("+9.00%");
    // the shocked spot is computed from the observed base (93.5 × 1.05)
    await expect(panel).toContainText("98.1750");
    await expect(panel.getByText("HEURISTIC").first()).toBeVisible();
    await slider.fill("-3");
    await expect(it).toContainText("−5.40%");
    await expect(panel).toContainText("90.6950");
    // …and at 390 px the table scrolls inside its region instead of letting
    // its five columns overlap (headers ran 26 px and 67 px into each other).
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    expect(Math.min(...(await headerGap()))).toBeGreaterThanOrEqual(16);
    const scrolls = await panel.evaluate((root) => {
      const wrap = root.querySelector(".tbl-wrap") as HTMLElement;
      const table = wrap.querySelector("table") as HTMLElement;
      return { wrap: wrap.clientWidth, table: table.scrollWidth };
    });
    expect(scrolls.table).toBeGreaterThan(scrolls.wrap);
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
    await expect(page.getByText("CAUTIOUSLY BEARISH").first()).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(WCAG_AA_TAGS).analyze();
    const summary = results.violations.map((v) => `${v.id} x${v.nodes.length} — ${v.nodes[0]?.target.join(" ")}`).join("; ");
    expect(results.violations, `axe found violations with the mood readout coloured: ${summary}`).toEqual([]);
  });

  test("the yield curve and breadth never render a fabricated point without a payload", async ({ page }) => {
    await acceptDisclaimer(page);
    await page.route(/\/api\/prices\?symbols=/, (route) => route.fulfill({ status: 500, body: "{}" }));
    await page.route(/\/api\/pulse\/breadth/, (route) => route.fulfill({ status: 500, body: "{}" }));
    await page.goto("/pulse?tab=macro", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(900);
    await expect(page.getByText("No sovereign yield observation in the current payload — nothing is estimated.")).toBeVisible();
    await page.goto("/pulse?tab=sectors", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(900);
    await expect(page.getByText("No advance/decline observation in the current payload — nothing is estimated.")).toBeVisible();
    // pulse-global-sectors: the withheld line now rides both KPI cells and the
    // empty table body — assert the first visible occurrence (strict mode).
    await expect(page.getByText("No sector observation in the current payload — nothing is estimated.").first()).toBeVisible();
  });
});

test.describe("v8.1 Economy Plus — 390 px composition", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("no page-level horizontal overflow on any tab", async ({ page }) => {
    await acceptDisclaimer(page);
    for (const tab of TABS) {
      await page.goto(`/pulse?tab=${tab}`, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(500);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `horizontal overflow on /pulse?tab=${tab}: ${overflow}px`).toBeLessThanOrEqual(0);
    }
  });
});
