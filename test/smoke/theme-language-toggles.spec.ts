/**
 * Client-side chrome after the root layout returned to ISR: theme and
 * language toggles must still work without a server-side dynamic render.
 */
import { expect, test } from "@playwright/test";

async function acknowledgeDisclaimer(page: import("@playwright/test").Page) {
  await page.addInitScript(() => {
    try {
      localStorage.setItem("rishi_disclaimer_v2", "accepted");
    } catch {
      /* persistence is best-effort */
    }
  });
}

test.describe("ISR homepage client toggles", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("theme toggle cycles Emerald Light / Dark and Saffron without a reload", async ({ page }) => {
    await acknowledgeDisclaimer(page);
    await page.goto("/", { waitUntil: "domcontentloaded" });

    const html = page.locator("html");
    await expect(html).toHaveAttribute("data-theme", "emerald-light");

    await page.getByRole("button", { name: "Switch to dark mode" }).click();
    await expect(html).toHaveAttribute("data-theme", "emerald-dark");

    await page.getByRole("button", { name: "Switch to Saffron preset" }).click();
    await expect(html).toHaveAttribute("data-theme", "saffron-dark");

    await page.getByRole("button", { name: "Switch to light mode" }).click();
    await expect(html).toHaveAttribute("data-theme", "saffron-light");

    await page.getByRole("button", { name: "Switch to Emerald preset" }).click();
    await expect(html).toHaveAttribute("data-theme", "emerald-light");

    expect(await page.evaluate(() => localStorage.getItem("rishi.theme"))).toBe("emerald-light");
  });

  test("language toggle EN ▼ switches locale client-side", async ({ page }) => {
    await acknowledgeDisclaimer(page);
    await page.goto("/", { waitUntil: "domcontentloaded" });

    const trigger = page.getByRole("button", { name: "Language: English" });
    await expect(trigger).toBeVisible();
    await expect(trigger).toContainText("EN");
    await expect(trigger).toContainText("▼");
    await trigger.click();

    await page.getByRole("button", { name: /हिंदी/ }).click();
    await expect(page.getByRole("button", { name: "Language: Hindi" })).toContainText("HI");
    await expect(page.getByText("आज", { exact: false }).first()).toBeVisible({ timeout: 15_000 });
    expect(await page.evaluate(() => localStorage.getItem("rishi_locale"))).toBe("hi");
  });
});
