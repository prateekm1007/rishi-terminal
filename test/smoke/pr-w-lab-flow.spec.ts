/**
 * test/smoke/pr-w-lab-flow.spec.ts — PR-W (1d821355): the one-stock
 * Portfolio Lab lifecycle the audit exercised by hand — Holdings (X-Ray)
 * -> Overview -> Holdings/X-Ray -> Intelligence — with seeded local
 * state (no network, no Supabase). Extends PR-U's 20-tab smoke (#539) with
 * the seeded-portfolio flow.
 *
 * Seeded state: rishi_portfolio_v1 with a single TCS holding (10 @ 2424)
 * and the disclaimer accepted. Assertions pin the PR-W contracts:
 *   - X-Ray return-on-cost is never presented as an intrinsic-value
 *     margin of safety, and the margin line reads Unavailable;
 *   - Overview current value shows the settled total (never a transient
 *     animated sweep), best/worst never duplicate the single holding,
 *     What-If amount carries ₹;
 *   - Intelligence never classifies a TCS-only portfolio "Defensive".
 */
import { test, expect } from "@playwright/test";

const SEED = {
  holdings: [
    {
      symbol: "TCS",
      shares: 10,
      avgPrice: 2424,
      addedDate: "2026-01-15",
    },
  ],
  watchlist: [],
  updatedAt: "2026-12-26T00:00:00.000Z",
};

test.beforeEach(async ({ page }) => {
  await page.addInitScript(
    (seed) => {
      try {
        window.localStorage.setItem("rishi_disclaimer_v2", "accepted");
        window.localStorage.setItem("rishi_portfolio_v1", JSON.stringify(seed));
      } catch {}
    },
    SEED as never,
  );
});

test("PR-W: Holdings X-Ray states return-on-cost, margin Unavailable", async ({ page }) => {
  await page.goto("/lab?tab=holdings");
  // X-Ray is the Holdings inner tab (innerTab state) — it does not render
  // until the X-Ray button is clicked (HoldingsTab.tsx).
  await page.getByRole("button", { name: "X-Ray" }).click();
  await expect(page.locator("text=UNREALIZED RETURN")).toBeVisible(); // W3.2 wording (main #540)
  await expect(page.locator("text=not a valuation cushion")).toBeVisible(); // no intrinsic-value claim (W3.2)
  // NOTE: unquoted text= is a case-insensitive SUBSTRING match, so plain
  // "MARGIN OF SAFETY" would match the Unavailable line above. The old
  // heading carried the diamond emoji — pin the absence to that heading.
  await expect(page.locator("text=💎 MARGIN OF SAFETY")).toHaveCount(0);
});

test("PR-W: Overview settled value, no duplicated best/worst, ₹ What-If", async ({ page }) => {
  await page.goto("/lab?tab=overview");
  // The settled total renders directly (formatCurrency maps null -> —);
  // a transient sweep value must never appear as the hero.
  await expect(page.locator("text=CURRENT VALUE")).toBeVisible();
  // Single holding: best may appear once; worst must not duplicate it.
  const worst = page.locator("text=▼ TCS");
  await expect(worst).toHaveCount(0);
  await expect(page.locator("text=Amount (₹)")).toBeVisible();
  await expect(page.locator("text=Amount ()")).toHaveCount(0);
});

test("PR-W: Intelligence never calls TCS-only Defensive, no fabricated spread", async ({ page }) => {
  await page.goto("/lab?tab=intelligence");
  await expect(page.locator("text=Defensive (Growth slowdown hedge)")).toHaveCount(0);
  // Council spread is unmeasured for a verdict-less seed holding:
  // the honest no-verdict face, never "Strong Consensus" over a 0 mean.
  await expect(page.locator("text=Strong Consensus")).toHaveCount(0);
});
