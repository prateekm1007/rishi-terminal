/**
 * today-v9-editorial-intelligence — the v9 engagement layer in a real
 * browser: the continuity strip reads the SHARED keys and recounts on every
 * pin change, the You Call It cards reveal their own observation (one
 * guess per card → correct/wrong → score), the copy-brief buttons answer
 * "Copied ✓" or "Copy unavailable" (never silence, never a fabricated
 * clipboard), the reading-progress bar tracks scroll, a desk filter that
 * matches nothing shows the empty note instead of a blank column, and the
 * finish line closes the page with computed checkpoints. Data-dependent
 * legs assert the honest empty state when the local server has no data
 * (Rule 24: these must pass on BOTH a populated and an empty render).
 */
import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const WCAG_AA_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function open(page: Page) {
  await page.addInitScript(() => {
    try {
      localStorage.setItem("rishi_disclaimer_v2", "accepted");
    } catch {
      /* the disclaimer modal then shows; the tests below still run */
    }
  });
  await page.goto("/");
  await expect(page.locator("[data-today-panel]")).toHaveAttribute("data-today-interactions", "ready", { timeout: 20_000 });
}

test.describe("today-v9 — the engagement layer", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  test("the continuity strip reads the shared keys and updates on a save", async ({ page }) => {
    await open(page);
    const summary = page.locator("[data-continuity-summary]");
    await expect(summary).toBeVisible();
    // after mount the island paints the shared-store state (the SSR zero-state
    // sentence is pinned by the render test — this one waits past hydration)
    await expect(summary).toContainText("Nothing pinned or followed yet");
    // open My Brief, pin WTI through the palette, then the strip recounts
    await page.locator("[data-today-brief-toggle]").click();
    await page.locator('[data-today-pin-palette] [data-pin="WTI"]').click();
    await expect(summary).toContainText("Since you're here: 1 pinned");
    await page.locator("[data-today-clear-pins]").click();
    await expect(summary).toContainText("Nothing pinned or followed yet");
    // a saved thesis counts too (directive §5.C: pinned + followed + theses)
    await page.locator("[data-view-thesis]").fill("A test thesis for the continuity count");
    await page.locator("[data-view-save]").click();
    await expect(summary).toContainText("1 saved thesis");
  });

  test("the strip's quick jumps land on their anchored areas (scroll-margin clears the sticky shell)", async ({ page }) => {
    await open(page);
    for (const anchor of ["#news-stream", "#market-rail", "#scenario-lab"]) {
      await page.locator(`.continuity-actions a[href="${anchor}"]`).click();
      await page.waitForTimeout(250);
      const inView = await page.evaluate(
        (a) => {
          const el = document.querySelector(a);
          if (!el) return false;
          const r = el.getBoundingClientRect();
          return r.top >= 60 && r.bottom > 0;
        },
        anchor,
      );
      expect(inView, `${anchor} quick jump lands`).toBe(true);
    }
  });

  test("You Call It: one guess per card reveals the page's own observation and the score counts", async ({ page }) => {
    await open(page);
    const cards = page.locator("[data-yci]");
    const total = await cards.count();
    if (total === 0) {
      await expect(page.locator("[data-yci-empty]")).toBeVisible();
      await expect(page.locator("[data-yci-score]")).toHaveText("—");
      return;
    }
    await expect(page.locator("[data-yci-score]")).toHaveText(`0 / ${total} checked`);
    // guess on the first card — right or wrong, the mechanics are identical
    const first = cards.first();
    const options = first.locator("[data-yci-choice]");
    const optCount = await options.count();
    await options.first().click();
    await expect(first.locator("[data-yci-reveal]")).toBeVisible();
    await expect(first.locator("[data-yci-reveal]")).toContainText("OBSERVED:");
    await expect(first.locator('.yci-opt[data-yci-choice="correct"]')).toHaveClass(/is-correct/);
    for (let i = 0; i < optCount; i++) {
      await expect(options.nth(i)).toBeDisabled();
    }
    await expect(page.locator("[data-yci-score]")).toHaveText(new RegExp(`^1 / ${total} checked · [01] right$`));
  });

  test("the copy-brief button answers copied or unavailable — never silence", async ({ page }) => {
    await open(page);
    const btns = page.locator("[data-copy-brief]");
    const count = await btns.count();
    if (count === 0) {
      // no observed input → neither the buttons nor the payload script render;
      // the honest unavailable copy stands instead of a fabricated brief
      await expect(page.locator("#todayBriefLines")).toHaveCount(0);
      return;
    }
    const btn = btns.first();
    await btn.click();
    // the label flips within the 1800 ms revert window
    await expect
      .poll(async () => (await btn.textContent()) ?? "", { timeout: 1_500 })
      .toMatch(/^(Copied ✓|Copy unavailable)$/);
  });

  test("the finish line renders with computed checkpoints (or their honest empty)", async ({ page }) => {
    await open(page);
    const finish = page.locator("[data-finish-line]");
    await expect(finish).toBeVisible();
    await expect(finish.locator("h2")).toContainText("edition");
    const items = finish.locator("ul li");
    if ((await items.count()) === 0) {
      await expect(finish.locator("[data-finish-empty]")).toBeVisible();
    } else {
      expect(await items.count()).toBeLessThanOrEqual(3);
      for (const li of await items.all()) {
        await expect(li).toContainText("Checkpoint:");
      }
    }
  });

  test("the reading-progress bar tracks scroll", async ({ page }) => {
    await open(page);
    await expect(page.locator("#readingProgress")).toHaveCount(1);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect
      .poll(
        async () => Number.parseFloat((await page.evaluate(() => document.getElementById("readingProgress")?.style.width ?? "")) || "0"),
        { timeout: 5_000 },
      )
      .toBeGreaterThanOrEqual(90);
  });

  test("a desk filter with no items shows the empty note, not a blank column", async ({ page }) => {
    await open(page);
    const filters = page.locator("[data-news-filter]");
    if ((await filters.count()) < 2) return; // single-desk renders carry no filter
    const guard = page.locator("[data-news-empty-guard]");
    for (const f of await filters.all()) {
      const desk = await f.getAttribute("data-news-filter");
      if (!desk || desk === "all") continue;
      await f.click();
      const visible = await page.locator("[data-home-news-col]:not([hidden])").count();
      if (visible === 0) {
        await expect(guard).toBeVisible();
        await expect(guard).toContainText("No items for this desk");
        return;
      }
    }
    // every desk had items — the guard must stay hidden on a populated view
    await expect(guard).toHaveCount(0);
  });

  test("axe WCAG 2.2 AA stays clean with the new surfaces — both themes, 1440 and 390", async ({ page }) => {
    for (const width of [1440, 390]) {
      const browser = page.context().browser();
      const ctx = await browser!.newContext({ viewport: { width, height: 900 } });
      const p = await ctx.newPage();
      await p.addInitScript(() => {
        try {
          localStorage.setItem("rishi_disclaimer_v2", "accepted");
        } catch {
          /* the default theme then renders */
        }
      });
      // light leg
      await p.goto("/");
      await expect(p.locator("[data-today-panel]")).toHaveAttribute("data-today-interactions", "ready", { timeout: 20_000 });
      await p.waitForTimeout(1_200);
      // await FIRST — Playwright's expect does not auto-await promise actuals
      // (verified empirically: expect(Promise.resolve(0)).toBeLessThanOrEqual(1) fails)
      const overflow = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${width}px light horizontal overflow`).toBeLessThanOrEqual(1);
      let results = await new AxeBuilder({ page: p }).withTags(WCAG_AA_TAGS).analyze();
      expect(violationsOf(results), `${width}px light`).toEqual([]);
      // dark leg — the app's own toggle, not a fabricated storage key
      await p.getByRole("button", { name: "Switch to dark mode" }).click();
      await expect(p.locator("html")).toHaveAttribute("data-theme", "emerald-dark");
      await p.waitForTimeout(300);
      results = await new AxeBuilder({ page: p }).withTags(WCAG_AA_TAGS).analyze();
      expect(violationsOf(results), `${width}px dark`).toEqual([]);
      await ctx.close();
    }
  });
});

function violationsOf(results: Awaited<ReturnType<AxeBuilder["analyze"]>>) {
  return results.violations.map((v) => `${v.id} ×${v.nodes.length}: ${v.nodes[0]?.target.join(" ") ?? "?"}`);
}
