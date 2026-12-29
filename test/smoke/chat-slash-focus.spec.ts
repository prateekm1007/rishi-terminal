// test/smoke/chat-slash-focus.spec.ts — issue #619 P0-2 regression
// ("Chat cannot take '/'").
//
// THE DEFECT, reproduced on the deployed build a7799e47 (2026-12-29): the
// rishi chat composer on /rishis is a TEXTAREA, and the global "/" keydown
// shortcut excluded only HTMLInputElement — typing "P/E" moved focus to
// the search input ("Search instruments") and the composer kept just "P".
// The guard (lib/ui/typingTarget) now ignores INPUT, TEXTAREA, SELECT and
// contentEditable hosts. This browser test types the reported text into
// the real composer and asserts the keystrokes stay there.
//
// (Spec adapted from the parallel lane's PR #626 — same reproduction,
// guard module path adjusted to this PR's lib/ui/typingTarget.)
import { expect, test } from "@playwright/test";

test("typing 'P/E of TCS?' in the rishi chat composer does not move focus to search", async ({ page }) => {
  await page.goto("/rishis");

  // The search bar is a lazy (ssr:false) chunk: its keydown listener is
  // what the "/" shortcut rides, so wait for the LIVE input before
  // typing — otherwise there is nothing mounted to regress against.
  await expect(
    page.locator('input[aria-label="Search instruments"]:not([disabled])'),
  ).toBeVisible({ timeout: 20_000 });

  // Dismiss the entry disclaimer when present (the hydration re-render
  // can remount it, so this must follow the wait above).
  const ack = page.getByRole("button", { name: /I UNDERSTAND/i });
  if (await ack.isVisible().catch(() => false)) await ack.click();

  // The rishi chat composer (the stock picker is an input, not this).
  const composer = page.locator("textarea").first();
  await composer.click();
  await composer.pressSequentially("P/E of TCS?");

  // Every keystroke stayed in the composer — including the "/".
  await expect(composer).toHaveValue("P/E of TCS?");

  // The global search input ("Search instruments") never took focus.
  const searchStoleFocus = await page.evaluate(() => {
    const el = document.activeElement;
    if (!el || !(el instanceof HTMLInputElement)) return false;
    const label = (el.getAttribute("aria-label") ?? "").toLowerCase();
    const ph = (el.getAttribute("placeholder") ?? "").toLowerCase();
    return label.includes("search") || ph.includes("search");
  });
  expect(searchStoleFocus).toBe(false);
});
