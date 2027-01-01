/**
 * today-v8-integrated-today — the v8 edition in a real browser (founder
 * directive 2027-01-01 §6): responsive contract at the eight viewports,
 * news + numbers side by side on desktop and stacked at ≤900px, the
 * canonical instrument search with keyboard, prompt chips that replace the
 * composer, shared Skim / Deep + pins persistence, the v6 journal key, the
 * scenario arithmetic (when a base print exists) and a WCAG 2.2 AA scan.
 */
import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const VIEWPORTS = [1440, 1280, 1024, 900, 820, 600, 390, 360];

async function openToday(page: Page) {
  await page.addInitScript(() => {
    try { localStorage.setItem("rishi_disclaimer_v2", "accepted"); } catch {}
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Today" })).toBeVisible();
  // the edition's controls live in one lazily hydrated client island
  await expect(page.locator("[data-today-panel]")).toHaveAttribute("data-today-interactions", "ready", { timeout: 20_000 });
}

const overflowX = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe("today-v8 — responsive contract", () => {
  for (const width of VIEWPORTS) {
    test(`no document-level horizontal overflow at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await openToday(page);
      expect(await overflowX(page)).toBeLessThanOrEqual(0);
      // rail tables stay inside their own card (a card may be its own
      // intentional scroller, but must never widen the document — asserted above)
      const overflowing = await page.evaluate(() =>
        Array.from(document.querySelectorAll<HTMLElement>("#market-rail .rail-card")).filter((card) => {
          if (card.scrollWidth <= card.clientWidth + 1) return false;
          if (card.querySelector(".sc")) return false;
          const cs = getComputedStyle(card);
          return cs.overflowX !== "auto" && cs.overflowX !== "scroll";
        }).length,
      );
      expect(overflowing).toBe(0);
    });
  }

  test("news and numbers sit side by side on desktop and stack at or below 900px", async ({ page }) => {
    for (const width of [1440, 1280, 1024]) {
      await page.setViewportSize({ width, height: 900 });
      await openToday(page);
      const news = await page.locator("#news-stream").boundingBox();
      const rail = await page.locator("#market-rail").boundingBox();
      expect(news).not.toBeNull();
      expect(rail).not.toBeNull();
      expect(rail!.x).toBeGreaterThanOrEqual(news!.x + news!.width - 1);
      expect(Math.abs(rail!.y - news!.y)).toBeLessThan(60);
    }
    for (const width of [900, 820, 600, 390, 360]) {
      await page.setViewportSize({ width, height: 900 });
      await openToday(page);
      const news = await page.locator("#news-stream").boundingBox();
      const rail = await page.locator("#market-rail").boundingBox();
      expect(rail!.y).toBeGreaterThanOrEqual(news!.y + news!.height - 1);
    }
  });
});

test.describe("today-v8 — command bar, prompts and shared preferences", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openToday(page);
  });

  test("the instrument search finds NIFTY 50, opens it from the keyboard and closes on Escape", async ({ page }) => {
    // Hermetic: the smoke server has no Supabase universe, so /api/search
    // answers empty locally — mock the canonical route's wire shape (this
    // test pins the combobox wiring, not the database).
    await page.route(/\/api\/search\?/, (route) => {
      const q = (new URL(route.request().url()).searchParams.get("q") ?? "").toUpperCase();
      const rows = q.includes("NIFTY")
        ? [{ symbol: "NIFTY50", name: "NIFTY 50", category: "index", url: "/index/NIFTY50" }]
        : q.includes("SENSEX")
          ? [{ symbol: "SENSEX", name: "SENSEX", category: "index", url: "/index/SENSEX" }]
          : [];
      return route.fulfill({ contentType: "application/json", body: JSON.stringify({ results: rows }) });
    });
    const box = page.getByRole("combobox", { name: "Search instruments on Today", exact: true });
    await box.fill("NIFTY");
    const list = page.locator("[data-today-command-bar] [role='listbox']");
    await expect(list.getByRole("option").first()).toContainText("NIFTY50", { timeout: 10_000 });
    await box.press("ArrowDown");
    await expect(list.getByRole("option").first()).toHaveAttribute("aria-selected", "true");
    await Promise.all([
      page.waitForURL((u) => u.pathname === "/index/NIFTY50", { timeout: 15_000 }),
      box.press("Enter"),
    ]);
    // Escape closes an open list without navigating
    await openToday(page);
    await box.fill("SENSEX");
    await expect(list.getByRole("option").first()).toContainText("SENSEX", { timeout: 10_000 });
    await box.press("Escape");
    await expect(list).toBeHidden();
    expect(page.url()).toMatch(/\/$/);
  });

  test("an unknown query shows the honest empty state", async ({ page }) => {
    const box = page.getByRole("combobox", { name: "Search instruments on Today", exact: true });
    await box.fill("ZZNOTANINSTRUMENT");
    await expect(page.getByRole("status").filter({ hasText: "No matching instrument" })).toBeVisible({ timeout: 10_000 });
  });

  test("a standing prompt replaces the composer text", async ({ page }) => {
    const composer = page.locator('[data-today-ask-bar] input[aria-label="Ask Rishi"]');
    await composer.fill("something I typed");
    await page.locator("[data-today-ask-prompt='Explain the index divergence']").click();
    await expect(composer).toHaveValue("Why is the Nifty quiet while selected stocks are moving so much?");
    await expect(composer).toBeFocused();
  });

  test("Skim / Deep persists under the shared key in both directions", async ({ page }) => {
    await page.locator("[data-depth-btn='skim']").click();
    await expect(page.locator("[data-today-panel]")).toHaveAttribute("data-depth", "skim");
    expect(await page.evaluate(() => localStorage.getItem("rishi_pulse_depth_v3"))).toBe('"skim"');
    await page.reload();
    await expect(page.locator("[data-today-panel]")).toHaveAttribute("data-depth", "skim");
    await page.locator("[data-depth-btn='deep']").click();
    expect(await page.evaluate(() => localStorage.getItem("rishi_pulse_depth_v3"))).toBe('"deep"');
    await expect(page.locator("[data-today-panel]")).toHaveAttribute("data-depth", "deep");
  });

  test("a pin toggles the shared pin list and the My Brief count follows", async ({ page }) => {
    const pin = page.locator("[data-pin]:visible").first();
    const id = await pin.getAttribute("data-pin");
    expect(id).toBeTruthy();
    await pin.click();
    const stored = JSON.parse((await page.evaluate(() => localStorage.getItem("rishi_pulse_pins_v3"))) ?? "[]") as string[];
    expect(stored).toContain(id);
    await expect(pin).toHaveAttribute("aria-pressed", "true");
    await pin.click();
    const after = JSON.parse((await page.evaluate(() => localStorage.getItem("rishi_pulse_pins_v3"))) ?? "[]") as string[];
    expect(after).not.toContain(id);
  });

  test("the decision journal saves under the v6 key and never under the retired keys", async ({ page }) => {
    await page.locator("[data-view-thesis]").fill("Nifty stays inside a 1% band into the next close.");
    await page.locator("[data-view-falsifier]").fill("A close beyond 1% either way.");
    await page.locator("[data-view-probability]").fill("65");
    await page.locator("[data-view-save]").click();
    const raw = await page.evaluate(() => localStorage.getItem("rishi_today_v6_decision_views"));
    expect(raw).not.toBeNull();
    const views = JSON.parse(raw ?? "[]") as Array<{ thesis: string; probability: number }>;
    expect(views.at(-1)).toMatchObject({ thesis: "Nifty stays inside a 1% band into the next close.", probability: 65 });
    expect(await page.evaluate(() => localStorage.getItem("rishi_today_decision_views"))).toBeNull();
    expect(await page.evaluate(() => localStorage.getItem("rishi_today_note"))).toBeNull();
    // a second save appends — earlier views are never edited in place
    await page.locator("[data-view-thesis]").fill("A second, revised view.");
    await page.locator("[data-view-save]").click();
    const two = JSON.parse((await page.evaluate(() => localStorage.getItem("rishi_today_v6_decision_views"))) ?? "[]") as unknown[];
    expect(two.length).toBe(2);
  });

  test("the oil scenario is arithmetic on the observed base, or withheld without one", async ({ page }) => {
    const slider = page.locator("[data-oil-shock]");
    if ((await slider.count()) === 0) {
      await expect(page.locator("#scenario-lab[data-scenario-lab]")).toHaveCount(0);
      return;
    }
    const base = Number(await slider.getAttribute("data-base"));
    expect(Number.isFinite(base)).toBe(true);
    for (const shock of [-10, 0, 15]) {
      await slider.evaluate((el, v) => {
        (el as HTMLInputElement).value = v;
        el.dispatchEvent(new Event("input", { bubbles: true }));
      }, String(shock));
      await expect(page.locator("[data-oil-price]")).toHaveText(`$${(base * (1 + shock / 100)).toFixed(2)}`);
    }
  });
});

test.describe("today-v8 — accessibility", () => {
  test("the edition passes a WCAG 2.2 AA scan", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openToday(page);
    await page.waitForTimeout(1500);
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    const summary = serious.map((v) => `${v.id}: ${v.nodes.length} (${v.nodes[0]?.target.join(" ")})`);
    expect(summary, JSON.stringify(summary, null, 2)).toEqual([]);
  });
});
