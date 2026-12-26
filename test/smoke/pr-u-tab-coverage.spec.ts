/**
 * PR-U (consultant deep-pass, item 5) — tab-coverage smoke: open EVERY
 * addressable tab, including the empty/partial states that unit tests
 * cannot reach (the Compare-with-one-stock crash class). Each route must
 * render without a client error and show its shell markers.
 *
 * Runs against the same `npm run start` webServer as the core smoke
 * (see playwright.config.ts) and SMOKE_BASE_URL for production checks.
 */
import { test, expect } from "@playwright/test";

async function acceptDisclaimer(page: import("@playwright/test").Page) {
  await page.addInitScript(() => {
    try { localStorage.setItem("rishi_disclaimer_v2", "accepted"); } catch {}
  });
}

test.describe("PR-U — every addressable tab opens (empty/partial states)", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  const STATIC_TABS = [
    { path: "/", marker: /RISHI TERMINAL|Dashboard/i },
    { path: "/stocks", marker: /Screener|stocks/i },
    { path: "/crypto", marker: /Crypto/i },
    { path: "/forex", marker: /Forex|FOREX/i },
    { path: "/forex/rishis", marker: /Soros/i }, // canonical roster renders
    { path: "/commodities", marker: /Commodit|GOLD|Gold/i },
    { path: "/bonds", marker: /Bond/i },
    { path: "/pulse", marker: /Pulse|Macro/i },
    { path: "/news", marker: /News|headline/i },
    { path: "/rishis", marker: /Rishi/i },
    { path: "/alerts", marker: /Alert|Tripwire/i },
    { path: "/methodology", marker: /Methodology/i },
    { path: "/pricing", marker: /Pricing/i },
    { path: "/privacy", marker: /Privacy/i },
    { path: "/terms", marker: /Terms/i },
    { path: "/auth/signin", marker: /sign|Sign/i },
  ];

  for (const { path, marker } of STATIC_TABS) {
    test(`${path} renders without a client crash`, async ({ page }) => {
      await acceptDisclaimer(page);
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(String(e)));
      await page.goto(path, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(800); // let client fetches settle
      expect(errors, `client errors on ${path}: ${errors.join("; ")}`).toEqual([]);
      await expect(page.locator("body")).toContainText(marker);
    });
  }

  test("Compare with a single verdict-less stock (TCS) renders honestly", async ({ page }) => {
    await acceptDisclaimer(page);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto("/lab", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(600);
    // the Compare tab
    const compareTab = page.getByRole("link", { name: /Compare/i }).first();
    await compareTab.click();
    await page.waitForTimeout(400);
    // add TCS through the symbol input
    const input = page.locator("input").first();
    await input.fill("TCS");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(1200); // verdict upgrade fetch + render
    expect(errors, `Compare(TCS) client errors: ${errors.join("; ")}`).toEqual([]);
    // honest state: a score cell shows either a number or the em dash —
    // never "null"/"NaN"/"undefined" text
    const body = await page.locator("body").innerText();
    expect(body).not.toMatch(/\bnull\b|\bNaN\b|\bundefined\b/);
  });

  test("Watchlist tab renders with an empty list (no fabricated conviction)", async ({ page }) => {
    await acceptDisclaimer(page);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto("/lab", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(600);
    await page.getByRole("link", { name: /Watchlist/i }).first().click();
    await page.waitForTimeout(400);
    expect(errors).toEqual([]);
    // the raw humanized i18n leak class ("Score Header", "Promote Button")
    const body = await page.locator("body").innerText();
    expect(body).not.toMatch(/Score Header|Promote Button/);
  });

  test("Portfolio (Overview) tab renders with no holdings", async ({ page }) => {
    await acceptDisclaimer(page);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto("/lab", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(600);
    await page.getByRole("link", { name: /Overview|Portfolio/i }).first().click();
    await page.waitForTimeout(400);
    expect(errors).toEqual([]);
    // no fabricated council verdict over an empty portfolio
    const body = await page.locator("body").innerText();
    expect(body).not.toMatch(/Strong Consensus.*consistent conviction/);
  });

  test("Economy Plus (pulse macro tab) renders", async ({ page }) => {
    await acceptDisclaimer(page);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto("/pulse?tab=macro", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(800);
    expect(errors).toEqual([]);
    await expect(page.locator("body")).toContainText(/Macro|Economy|regime/i);
  });
});
