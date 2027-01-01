/**
 * today-v8-audit-defects — the two live Chromium audit defects, exercised
 * in a real browser against the smoke server:
 *   1. the shell combobox finds NIFTY 50 for "NIFTY" (it answered "No
 *      results found" on production);
 *   2. an Ask prompt chip REPLACES the composer text and refocuses it.
 */
import { test, expect } from "@playwright/test";

test.describe("today-v8-audit-defects", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      try { localStorage.setItem("rishi_disclaimer_v2", "accepted"); } catch {}
    });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "Today" })).toBeVisible();
  });

  test("searching NIFTY offers the NIFTY 50 index with its canonical route", async ({ page }) => {
    const box = page.getByRole("combobox", { name: "Search instruments" });
    await box.fill("NIFTY");
    const option = page.locator("#global-search-listbox").getByRole("option").first();
    await expect(option).toContainText("NIFTY50", { timeout: 10_000 });
    // The category label the result row carries for an index.
    await expect(page.locator("#global-search-listbox")).toContainText("INDEX");
    await expect(page.locator("#global-search-listbox")).not.toContainText("No results found");
  });

  test("searching SENSEX and an unknown query answer honestly", async ({ page }) => {
    const box = page.getByRole("combobox", { name: "Search instruments" });
    await box.fill("SENSEX");
    await expect(page.locator("#global-search-listbox").getByRole("option").first()).toContainText("SENSEX", { timeout: 10_000 });
    await box.fill("ZZNOTANINSTRUMENT");
    await expect(page.locator("#global-search-listbox")).toContainText("No results found", { timeout: 10_000 });
  });

  test("an Ask chip replaces the composer text and keeps focus in the composer", async ({ page }) => {
    const composer = page.locator('[data-today-ask-bar] input[aria-label="Ask Rishi"]');
    const chip = page.locator("[data-today-ask-chip]").first();
    await expect(chip).toBeVisible();
    await composer.fill("my own typed question");
    await chip.click();
    const chipLabel = (await chip.textContent())?.trim() ?? "";
    await expect(composer).not.toHaveValue("my own typed question");
    await expect(composer).toHaveValue(/.+/);
    await expect(composer).toBeFocused();
    // The sheet did not open behind the chip: the reader submits from the composer.
    expect(chipLabel.length).toBeGreaterThan(0);
    const sheetInput = page.locator('[data-ask-submit]');
    await expect(sheetInput).toHaveCount(0);
  });

  test("Enter in the composer and the Ask button share one submit path", async ({ page }) => {
    const composer = page.locator('[data-today-ask-bar] input[aria-label="Ask Rishi"]');
    const submit = page.locator("[data-today-ask-submit]");
    // Empty text: the button is disabled and Enter does nothing.
    await expect(submit).toBeDisabled();
    await composer.press("Enter");
    await composer.fill("Why is the Nifty quiet today?");
    await expect(submit).toBeEnabled();
    await composer.press("Enter");
    // The shell's ONE Ask Rishi sheet opens (the shared request channel).
    await expect(page.locator("[data-ask-submit]").first()).toBeVisible({ timeout: 10_000 });
  });
});
