/**
 * PR-W — 1-stock Portfolio Lab flow smoke (extends the tab-coverage idea
 * from #539/PR-U to the path the audit walked by hand):
 * Holdings (1 × TCS) → Overview → X-Ray → Intelligence.
 *
 * Seeded portfolio: TCS ×10 @ ₹2,000 (the audit's exact fixture). The
 * assertions pin the PR-W honesty fixes in a real browser:
 *  - X-Ray MARGIN OF SAFETY reads "Unavailable" (P&L-on-cost is not a
 *    safety margin) and a positive stress move is never labelled Loss.
 *  - Overview What-If shows its currency, and the single holding is
 *    never rendered as BOTH ▲ best and ▼ worst.
 *  - Intelligence never classifies the one-stock IT book as
 *    "100% Defensive" / a defensive hedge.
 */
import { test, expect } from "@playwright/test";

const TCS_HOLDING = {
  holdings: [
    {
      symbol: "TCS",
      shares: 10,
      avgPrice: 2000,
      addedDate: "2026-01-15",
    },
  ],
  customWeights: [],
  createdAt: "2026-01-15T00:00:00.000Z",
  updatedAt: "2026-01-15T00:00:00.000Z",
};

async function seedOneStockPortfolio(page: import("@playwright/test").Page) {
  await page.addInitScript((holding) => {
    try {
      localStorage.setItem("rishi_disclaimer_v2", "accepted");
      localStorage.setItem("rishi_portfolio_v1", JSON.stringify(holding));
    } catch {}
  }, TCS_HOLDING);
}

test.describe("PR-W 1-stock lab flow (TCS ×10)", () => {
  test("Holdings → X-Ray: margin of safety unavailable, positive moves are gains", async ({ page }) => {
    await seedOneStockPortfolio(page);
    await page.goto("/lab?tab=holdings", { waitUntil: "domcontentloaded" });

    // Positive controls: the holding and the X-Ray both rendered.
    await expect(page.getByText("MARGIN OF SAFETY")).toBeVisible();
    await expect(page.getByText("STRESS TEST SCENARIOS")).toBeVisible();
    await expect(page.getByText("Unavailable").first()).toBeVisible();

    const body = await page.locator("body").innerText();
    expect(body).not.toMatch(/Loss:\s*\+/);
    expect(body).not.toContain("well below intrinsic value");
  });

  test("Overview: What-If currency labelled; single stock is not both best and worst", async ({ page }) => {
    await seedOneStockPortfolio(page);
    await page.goto("/lab?tab=overview", { waitUntil: "domcontentloaded" });

    await expect(page.getByText("What-If Simulator")).toBeVisible();
    await expect(page.getByText("Amount (₹)")).toBeVisible();

    const body = await page.locator("body").innerText();
    // ▲ TCS may appear as best; ▼ TCS (same stock as worst) must not.
    expect(body).not.toContain("▼ TCS");
  });

  test("Intelligence: one IT stock is never a defensive hedge", async ({ page }) => {
    await seedOneStockPortfolio(page);
    await page.goto("/lab?tab=intelligence", { waitUntil: "domcontentloaded" });

    const body = await page.locator("body").innerText();
    expect(body).not.toContain("100% Defensive");
    expect(body).not.toContain("Defensive (Growth slowdown hedge)");
  });
});
