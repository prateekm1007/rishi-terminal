import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdirSync } from "node:fs";
import path from "node:path";

// today-v7-unified-intelligence — the v7 Today edition in a real browser.
//
// Per viewport (1440px desktop, 390px mobile) and per theme — all four of
// the app's presets (emerald-light / emerald-dark / saffron-light /
// saffron-dark; the page root's own --accent* custom properties shadow the
// app's same-named tokens inside the panel, so the two saffron themes are
// scanned too, not assumed) — the home route renders the edition's
// hooks, has no horizontal overflow, and scans clean under axe WCAG 2.2 AA.
// One interaction leg drives the page's one client island: Skim / Deep, the
// frame tablist (mouse + arrow keys), the transmission paths, the desk
// filter, My Brief (the keys SHARED with Market Pulse), the decision journal
// and the daily note. Data-dependent legs (a quoted WTI print, feed items)
// assert the honest empty state when the local server has no data.
//
// Rule 24 bite, self-contained: a known WCAG-violating node is injected and
// the SAME scan must report it, so the clean legs cannot be theater.

const WCAG_AA_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const SHOTS = process.env.TODAY_V7_SHOTS_DIR ?? "test-results/today-v7";
mkdirSync(SHOTS, { recursive: true });

async function open(page: Page, theme: string): Promise<void> {
  // The app's theme mechanism: the root layout's bootstrap reads rishi.theme.
  // The DEMO-6 pattern (shell.spec, pulseShell6Tab.spec): accept the first-visit
  // disclaimer so the shell's modal never mounts over the page under test.
  await page.addInitScript((t) => {
    try {
      localStorage.setItem("rishi.theme", t);
      localStorage.setItem("rishi_disclaimer_v2", "accepted");
    } catch {
      /* storage refused: the default theme renders, the modal shows */
    }
  }, theme);
  await page.goto("/");
  await page.waitForSelector("[data-today-panel]");
  await page.waitForTimeout(1_200); // the hydration settle beat (E6-08 pattern)
}

const scan = (page: Page) => new AxeBuilder({ page }).withTags(WCAG_AA_TAGS).analyze();
const summary = (violations: Awaited<ReturnType<typeof scan>>["violations"]): string =>
  violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.length} node(s) — ${v.help}\n      first: ${v.nodes[0]?.target.join(" ")} :: ${v.nodes[0]?.html.slice(0, 160)}`).join("\n    ");

for (const [width, height] of [
  [1440, 900],
  [390, 844],
] as const) {
  for (const theme of ["emerald-light", "emerald-dark", "saffron-light", "saffron-dark"] as const) {
    test(`today-v7 ${width}px ${theme}: the edition's hooks render, no horizontal overflow, axe WCAG 2.2 AA clean`, async ({ browser }) => {
      const ctx = await browser.newContext({ viewport: { width, height } });
      const page = await ctx.newPage();
      await open(page, theme);
      await expect(page.locator("h1")).toHaveCount(1);
      await expect(page.locator("#pulseDesks a")).toHaveCount(6);
      await expect(page.locator('[data-today-glance] [data-hero-stat]')).toHaveCount(4);
      await expect(page.locator('[data-opening-cell]')).toHaveCount(3);
      await expect(page.locator("#market-rail")).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${width}px ${theme}: horizontal overflow`).toBeLessThanOrEqual(1);
      // the committed evidence keeps one light / dark pair of captures; the saffron legs are scanned, not captured
      if (theme.startsWith("emerald")) {
        await page.screenshot({ path: path.join(SHOTS, `today-${width}-${theme}.png`), fullPage: false });
      }
      const { violations } = await scan(page);
      expect(summary(violations) || "none", `${width}px ${theme}`).toBe("none");
      await ctx.close();
    });
  }
}

test("today-v7 interactions: Skim/Deep, frames (mouse + arrows), paths, desk filter, My Brief shared keys, journal, the shared (not daily) note, honest empty states", async ({ page }) => {
  await open(page, "emerald-light");
  const root = page.locator("[data-today-panel]");

  // Skim hides exactly the deep-only blocks; Deep restores them
  await page.getByRole("button", { name: "Skim", exact: true }).click();
  await expect(root).toHaveAttribute("data-depth", "skim");
  await expect(root.locator(".explain-note.deep-only").first()).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem("rishi_pulse_depth_v3"))).toBe('"skim"');
  await page.getByRole("button", { name: "Deep", exact: true }).click();
  await expect(root).toHaveAttribute("data-depth", "deep");
  await expect(root.locator(".explain-note.deep-only").first()).toBeVisible();

  // the transmission paths swap the visible story
  await root.locator('[data-path="gst"]').click();
  await expect(root.locator('[data-path="gst"]')).toHaveAttribute("aria-pressed", "true");
  await expect(root.locator('[data-path-panel="gst"]')).toBeVisible();
  await expect(root.locator('[data-path-panel="oil"]')).toBeHidden();
  await expect(root.locator('[data-path-panel="gst"]')).toContainText(/not observed/i);

  // the lead story: frames when the feed supports them, an honest note otherwise
  const tabs = root.locator('[role="tab"]');
  const frames = await tabs.count();
  const note = await root.locator("[data-lead-note]").textContent();
  if (frames > 1) {
    await tabs.nth(1).click();
    await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
    await expect(root.locator('[data-seq-panel="1"]')).toBeVisible();
    await expect(root.locator('[data-seq-panel="0"]')).toBeHidden();
    await page.keyboard.press("ArrowRight");
    await expect(tabs.nth(2)).toHaveAttribute("aria-selected", "true");
  } else {
    expect(note).toMatch(/No timestamped items|of 6 frames/);
  }

  // the desk filter, when more than one desk has items
  const market = root.locator('[data-news-filter="market"]');
  if ((await market.count()) > 0) {
    await market.click();
    await expect(root.locator('[data-home-news-col="market"]')).toBeVisible();
    await expect(root.locator('[data-home-news-col="finance"]')).toBeHidden();
    await root.locator('[data-news-filter="all"]').click();
    await expect(root.locator('[data-home-news-col="finance"]')).toBeVisible();
  }

  // My Brief: the keys and JSON shapes SHARED with Market Pulse
  await page.locator("[data-today-brief-toggle]").click();
  await expect(page.locator("#todayBriefDrawer")).toBeVisible();
  await expect(page.locator("[data-today-brief-toggle]")).toHaveAttribute("aria-expanded", "true");
  await page.locator('#todayBriefDrawer [data-pin="WTI"]').click();
  await expect(page.locator("[data-today-pin-count]")).toHaveText("1");
  expect(await page.evaluate(() => localStorage.getItem("rishi_pulse_pins_v3"))).toBe('["WTI"]');
  await expect(page.locator("#todayPinList .pin-chip")).toHaveCount(1);
  await page.locator("#todayDeskNote").fill("watch oil");
  expect(await page.evaluate(() => localStorage.getItem("rishi_pulse_note_v3"))).toBe('"watch oil"');
  await expect(page.locator("#todayNoteStatus")).toContainText("shared with Market Pulse");
  await page.locator("[data-today-clear-pins]").click();
  await expect(page.locator("[data-today-pin-count]")).toHaveText("0");
  await page.keyboard.press("Escape");
  await expect(page.locator("#todayBriefDrawer")).toBeHidden();

  // the decision journal is browser-local under rishi_today_*
  await page.locator("#v6Thesis").fill("Oil stays elevated into the next print");
  await page.locator("#v6Falsifier").fill("WTI back below its prior close");
  await page.locator("#v6Probability").evaluate((el) => {
    (el as HTMLInputElement).value = "70";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(page.locator("[data-view-probability-value]")).toHaveText("70%");
  await page.locator("#saveView").click();
  await expect(page.locator("#savedViewsList .saved-view")).toHaveCount(1);
  await expect(page.locator("#savedViewsList")).toContainText("70%");
  // today-v8-integrated-today (directive §5): the journal's canonical key
  const views = await page.evaluate(() => localStorage.getItem("rishi_today_v6_decision_views"));
  expect(views).toContain('"probability":70');
  await page.locator("#saveView").click(); // a thesis still present saves a second view
  await page.locator("#clearViewForm").click();
  await page.locator("#saveView").click(); // no thesis → refused, nothing deleted
  await expect(page.locator("#viewStatus")).toContainText("Write a thesis before saving");
  await expect(page.locator("#savedViewsList .saved-view")).toHaveCount(2);

  // today-v8-integrated-today (directive §5): the Today-only daily note is
  // retired — the ONE desk note is the shared one in My Brief (asserted above)
  await expect(page.locator("#j")).toHaveCount(0);
  await expect(page.locator("[data-today-desk-note]")).toHaveCount(1);

  // honest empty states when the local server has no data to observe
  const withheld = root.locator("[data-scenario-withheld]");
  if ((await withheld.count()) > 0) await expect(withheld).toContainText("no WTI crude base print");
  else {
    const oil = page.locator("#oilShock");
    await oil.evaluate((el) => {
      (el as HTMLInputElement).value = "15";
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await expect(page.locator("[data-oil-move]")).toHaveText("+15.0% from base");
  }
  await expect(root.locator("[data-rail-legend]")).toBeVisible();
});

test("rule 24 bite: the same scan reports an injected WCAG violation", async ({ page }) => {
  await open(page, "emerald-light");
  // Inject a known WCAG AA failure: ~1.9:1 text on white (fails 4.5:1) — the
  // same self-test node the demo-path gate uses (a SELF-TEST leg: the node
  // exists only in this browser session and never reaches a user).
  await page.evaluate(() => {
    const d = document.createElement("div");
    d.setAttribute("data-today-v7-selftest", "true");
    d.style.color = "#bbbbbb";
    d.style.background = "#ffffff";
    d.textContent = "today-v7 self-test: this low-contrast text must be reported";
    document.body.appendChild(d);
  });
  const { violations } = await scan(page);
  expect(violations.map((v) => v.id), `the injected color-contrast violation was NOT reported — the gate cannot bite (reported: ${JSON.stringify(violations.map((v) => v.id))})`).toContain("color-contrast");
});
