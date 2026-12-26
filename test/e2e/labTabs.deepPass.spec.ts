/**
 * PR-U (deep pass) — every addressable lab/pulse tab opens under empty and
 * partial states without crashing.
 *
 * The reported defects were browser-only crashes and false signals that
 * unit tests could not see whole:
 *   - Compare tab crashed adding TCS (a verdict-less row) — ErrorBoundary
 *     swallowed the tab;
 *   - Watchlist/Portfolio rendered invented conviction/consensus over
 *     missing verdicts.
 *
 * This spec drives the REAL UI in Chromium against the production build:
 * each lab tab with nothing stored (empty portfolio/watchlist/compare),
 * Compare with exactly one verdict-less stock (TCS, seeded the way the
 * app's own persist() writes it), Watchlist with one verdict-less item,
 * and every Economy Plus (/pulse) tab by deep link. A tab "opens" when
 * its honest empty/partial face renders and the ErrorBoundary's
 * "{Name} crashed" never appears.
 *
 * Runs under the shared playwright.config.ts webServer (`npm run start`,
 * RANKINGS_ENABLED + evidence fixtures), same lifecycle as the smoke
 * suite. Live price fetches may fail offline — every surface must then
 * render its honest "—"/empty face, which is exactly what is asserted.
 */
import { test, expect, type Page } from "@playwright/test";

/** The first-visit LegalDisclaimer modal blocks interaction until
 *  accepted (same ack the smoke suite uses). */
async function acknowledgeDisclaimer(page: Page) {
  await page.addInitScript(() => {
    try {
      localStorage.setItem("rishi_disclaimer_v2", "accepted");
    } catch {}
  });
}

async function expectNoCrash(page: Page) {
  const text = await page.locator("body").innerText();
  expect(text).not.toMatch(/\bcrashed\b/);
  expect(text.length).toBeGreaterThan(200);
}

const LAB_TABS = ["overview", "holdings", "watchlist", "compare", "intelligence"] as const;

test.describe("PR-U — lab tabs open under the empty state", () => {
  for (const tab of LAB_TABS) {
    test(`/lab?tab=${tab} renders its honest empty state, no crash`, async ({ page }) => {
      await acknowledgeDisclaimer(page);
      await page.goto(`/lab?tab=${tab}`, { waitUntil: "domcontentloaded" });
      await expectNoCrash(page);
    });
  }

  test("overview empty portfolio says so", async ({ page }) => {
    await acknowledgeDisclaimer(page);
    await page.goto("/lab?tab=overview", { waitUntil: "domcontentloaded" });
    await expect(page.locator("body")).toContainText("Your Portfolio is Empty");
  });

  test("holdings empty state invites the first position", async ({ page }) => {
    await acknowledgeDisclaimer(page);
    await page.goto("/lab?tab=holdings", { waitUntil: "domcontentloaded" });
    await expect(page.locator("body")).toContainText("No positions yet");
  });

  test("watchlist empty state says the watchlist is empty", async ({ page }) => {
    await acknowledgeDisclaimer(page);
    await page.goto("/lab?tab=watchlist", { waitUntil: "domcontentloaded" });
    await expect(page.locator("body")).toContainText("Your watchlist is empty");
  });

  test("compare with no stocks shows the arena empty state", async ({ page }) => {
    await acknowledgeDisclaimer(page);
    await page.goto("/lab?tab=compare", { waitUntil: "domcontentloaded" });
    await expect(page.locator("body")).toContainText("stocks to begin the battle");
  });

  test("intelligence with no portfolio says there is nothing to analyse", async ({ page }) => {
    await acknowledgeDisclaimer(page);
    await page.goto("/lab?tab=intelligence", { waitUntil: "domcontentloaded" });
    await expect(page.locator("body")).toContainText("No Portfolio to Analyse");
  });
});

test.describe("PR-U — partial states: one verdict-less stock (TCS)", () => {
  test("Compare with a single TCS renders the matrix with the No-verdict face (the original crash)", async ({ page }) => {
    await acknowledgeDisclaimer(page);
    // Seed exactly what CompareTab.persist() writes for one added stock.
    await page.addInitScript(() => {
      try {
        localStorage.setItem(
          "rishi_compare_v2",
          JSON.stringify({ symbols: ["TCS"], viewMode: "matrix" }),
        );
      } catch {}
    });
    await page.goto("/lab?tab=compare", { waitUntil: "domcontentloaded" });
    // The chip/row for TCS renders...
    await expect(page.locator("body")).toContainText("TCS");
    await expectNoCrash(page);
    // ...and the null verdict renders honestly, never as a fabricated score.
    await expect(page.locator("body")).toContainText("No verdict");
  });

  test("Watchlist with a single TCS shows it without an invented Rishi conviction", async ({ page }) => {
    await acknowledgeDisclaimer(page);
    // Seed exactly what WatchlistTab.persist() writes for one added item.
    await page.addInitScript(() => {
      try {
        localStorage.setItem(
          "rishi_watchlist_v3",
          JSON.stringify({
            lists: {
              default: [
                { symbol: "TCS", addedDate: "2026-12-01T00:00:00.000Z", conviction: 5, notes: "" },
              ],
            },
            activeList: "default",
          }),
        );
      } catch {}
    });
    await page.goto("/lab?tab=watchlist", { waitUntil: "domcontentloaded" });
    await expect(page.locator("body")).toContainText("TCS");
    await expectNoCrash(page);
    // No verdict for TCS → no Rishi conviction is invented (PR-T2).
    await expect(page.locator("body")).toContainText("No Rishi verdict");
  });
});

test.describe("PR-U — Economy Plus (/pulse) tabs open by deep link", () => {
  const PULSE_TABS = [
    "overview",
    "macro",
    "rotation",
    "evidence",
    "currency",
    "brief",
    "breadth",
    "blocks",
  ] as const;

  for (const tab of PULSE_TABS) {
    test(`/pulse?tab=${tab} activates without crashing`, async ({ page }) => {
      await acknowledgeDisclaimer(page);
      await page.goto(`/pulse?tab=${tab}`, { waitUntil: "domcontentloaded" });
      // The deep-linked tab becomes the active one (client effect reads ?tab=).
      await expect(page.locator(".tab-btn.active")).toBeVisible();
      await expectNoCrash(page);
    });
  }
});
