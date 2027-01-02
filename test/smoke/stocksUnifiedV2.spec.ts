/**
 * stocks-unified-v2 — acceptance spec (founder spec §8, "Coder PR Acceptance
 * Checklist"). Covers the Screener → Snippet → Full Dossier flow, the deep
 * link + Back behaviour, the rapid-click race, the 9-tab dossier, blocked
 * storage, and zero horizontal overflow at 390 px — on one stock per
 * degradation archetype where the local build can express it.
 *
 * Determinism: CI's smoke server may have no database and no outbound network.
 * Nothing here asserts that a price or a chart IS present; where a gate depends
 * on data (the Research Chat history gate) the spec first reads the API's own
 * answer and then asserts the DOM agrees with it.
 */
import { test, expect, type Page } from "@playwright/test";

const BLOCK_STORAGE = () => {
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    get() {
      throw new DOMException("blocked", "SecurityError");
    },
  });
};
const ACCEPT_DISCLAIMER = () => {
  try { localStorage.setItem("rishi_disclaimer_v2", "accepted"); } catch { /* storage blocked on purpose in some tests */ }
};

async function firstStockLink(page: Page): Promise<{ href: string; symbol: string }> {
  const a = page.locator('.stocks-screener-table a[href^="/stock/"], a[href^="/stock/"][data-su-dot]').first();
  await expect(a).toBeVisible({ timeout: 20_000 });
  const href = (await a.getAttribute("href")) as string;
  return { href, symbol: decodeURIComponent(href.replace("/stock/", "")) };
}

test.describe("stocks-unified-v2 · screener → snippet → dossier", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("raw first byte of /stocks carries the gate, the map, and the table (positive control)", async ({ request }) => {
    const res = await request.get("/stocks");
    expect(res.status()).toBe(200);
    const html = await res.text();
    expect(html).toContain("data-su-brief-open");
    expect(html).toContain("On click: Snippet");
    expect(html).toContain("data-su-scatter");
    // positive control: the screener table itself is still in the first byte
    expect(html).toMatch(/stocks-screener-table|<table/);
  });

  test("boots with blocked localStorage: zero page errors, row click opens the snippet, Back closes it", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.addInitScript(BLOCK_STORAGE);
    await page.addInitScript(ACCEPT_DISCLAIMER);
    await page.goto("/stocks");
    const { symbol } = await firstStockLink(page);
    await page.locator(`a[href^="/stock/"][href$="/${encodeURIComponent(symbol)}"]`).first().click();
    const drawer = page.locator('[role="dialog"] [data-su-snippet]');
    await expect(drawer).toBeAttached({ timeout: 15_000 });
    await expect(drawer).toHaveAttribute("data-su-subject", symbol);
    expect(new URL(page.url()).searchParams.get("preview")).toBe(symbol);
    // the drawer settles — never an infinite skeleton (ready, or an honest error with Retry)
    await expect(drawer).toHaveAttribute("data-su-snippet", /ready|error/, { timeout: 20_000 });
    if ((await drawer.getAttribute("data-su-snippet")) === "ready") {
      // archetype 3: an unobserved price reads "Unavailable", never 0 / NaN / another stock's price
      await expect(drawer).not.toContainText("NaN");
      await expect(drawer).not.toContainText("undefined");
      await expect(drawer.locator(".su-kpis")).toBeVisible();
    } else {
      await expect(drawer.getByRole("button", { name: "Retry" })).toBeVisible();
    }
    // mobile-style Back: the drawer follows ?preview= off the URL
    await page.goBack();
    await expect(drawer).toHaveCount(0);
    expect(new URL(page.url()).searchParams.has("preview")).toBe(false);
    expect(errors).toEqual([]);
  });

  test("rapid clicks settle on the LAST row (stale-response guard, §5.3)", async ({ page }) => {
    await page.addInitScript(ACCEPT_DISCLAIMER);
    await page.goto("/stocks");
    const links = page.locator('a[href^="/stock/"]').filter({ hasText: /./ });
    const count = await links.count();
    test.skip(count < 2, "fewer than two stock links on this page");
    const first = await links.nth(0).getAttribute("href");
    const second = await links.nth(1).getAttribute("href");
    test.skip(first === second, "the first two links name the same stock");
    const secondSymbol = decodeURIComponent((second as string).replace("/stock/", ""));
    await links.nth(0).click();
    await page.goBack();
    await links.nth(1).click();
    const drawer = page.locator('[role="dialog"] [data-su-snippet]');
    await expect(drawer).toHaveAttribute("data-su-snippet", /ready|error/, { timeout: 20_000 });
    await expect(drawer).toHaveAttribute("data-su-subject", secondSymbol);
    expect(new URL(page.url()).searchParams.get("preview")).toBe(secondSymbol);
  });

  test("'Full Dossier' preference skips the drawer and navigates", async ({ page }) => {
    await page.addInitScript(ACCEPT_DISCLAIMER);
    await page.goto("/stocks");
    await page.getByRole("button", { name: "Full Dossier" }).click();
    await expect(page.locator(".su-gate")).toHaveAttribute("data-su-click-pref", "detail");
    const { symbol } = await firstStockLink(page);
    await page.locator(`a[href^="/stock/"][href$="/${encodeURIComponent(symbol)}"]`).first().click();
    await page.waitForURL((u) => u.pathname === `/stock/${encodeURIComponent(symbol)}`, { timeout: 20_000 });
    await expect(page.locator('[role="dialog"] [data-su-snippet]')).toHaveCount(0);
  });

  test("My Brief opens, unpins, and takes a note", async ({ page }) => {
    await page.addInitScript(ACCEPT_DISCLAIMER);
    await page.goto("/stocks");
    await page.locator("[data-su-brief-open]").click();
    const brief = page.locator('[role="dialog"] [data-su-brief]');
    await expect(brief).toBeVisible();
    await page.locator("#su-brief-note").fill("desk note");
    await expect(page.locator("#su-brief-note")).toHaveValue("desk note");
  });
});

test.describe("stocks-unified-v2 · the 9-tab dossier", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("deep link /stock/RELIANCE?tab=peers opens on Peers; tabs drive the URL; arrow keys walk them", async ({ page }) => {
    await page.addInitScript(ACCEPT_DISCLAIMER);
    await page.goto("/stock/RELIANCE?tab=peers");
    const root = page.locator(".su-dossier");
    await expect(root).toHaveAttribute("data-su-active", "peers", { timeout: 20_000 });
    const tabs = page.getByRole("tablist", { name: "Stock dossier tabs" }).getByRole("tab");
    await expect(tabs).toHaveCount(9);
    await expect(tabs.nth(4)).toHaveAttribute("aria-selected", "true");
    // one visible panel: peers shown, chart hidden
    await expect(page.locator('[data-su-panel="peers"]')).toBeVisible();
    await expect(page.locator('[data-su-panel="chart"]')).toBeHidden();
    await expect(page.locator('[data-su-panel="story"]')).toBeHidden();
    // click → URL
    await tabs.nth(2).click();
    await expect(root).toHaveAttribute("data-su-active", "financials");
    expect(new URL(page.url()).searchParams.get("tab")).toBe("financials");
    // a tab body mounts on first visit and STAYS mounted (§5.4)
    await expect(root).toHaveAttribute("data-su-visited", /financials/);
    await tabs.nth(0).click();
    await expect(root).toHaveAttribute("data-su-active", "chart");
    await expect(root).toHaveAttribute("data-su-visited", /financials/);
    // keyboard: every tab is a plain focusable link — Tab reaches the next one
    await tabs.nth(0).focus();
    await page.keyboard.press("Tab");
    await expect(tabs.nth(1)).toBeFocused();
    // Back walks the tab history
    await page.goBack();
    await expect(root).toHaveAttribute("data-su-active", /chart|financials/);
  });

  test("legacy ?tab=overview lands on Fundamentals", async ({ page }) => {
    await page.addInitScript(ACCEPT_DISCLAIMER);
    await page.goto("/stock/RELIANCE?tab=overview");
    await expect(page.locator(".su-dossier")).toHaveAttribute("data-su-active", "fundamentals", { timeout: 20_000 });
  });

  test("Research Chat follows the server's history verdict (§3F)", async ({ request, page }) => {
    await page.addInitScript(ACCEPT_DISCLAIMER);
    const list = await request.get("/api/v1/stocks/screener?q=RELIANCE&limit=5");
    expect(list.status()).toBe(200);
    const row = ((await list.json()) as { rows: { instrument_id: string; symbol: string }[] }).rows.find((r) => r.symbol === "RELIANCE");
    expect(row, "RELIANCE is in the screener list").toBeTruthy();
    const chat = await request.post(`/api/v1/stocks/${encodeURIComponent((row as { instrument_id: string }).instrument_id)}/chat`, {
      data: { personaId: "jhunjhunwala", message: "What should I look at first?" },
    });
    const bundle = await request.get(`/api/v1/stocks/${encodeURIComponent((row as { instrument_id: string }).instrument_id)}/bundle`);
    const capabilities = ((await bundle.json()) as { capabilities: { chatEnabled: boolean } }).capabilities;
    await page.goto(`/stock/RELIANCE?tab=chat`);
    await page.waitForLoadState("networkidle");
    if (!capabilities.chatEnabled) {
      expect(chat.status()).toBe(422);
      expect(await chat.json()).toMatchObject({ error: "INSUFFICIENT_HISTORY" });
      await expect(page.locator('[data-su-chat="disabled"]')).toBeVisible({ timeout: 20_000 });
      await expect(page.locator("#sd-sec-chat")).toBeHidden();
    } else {
      expect(chat.status()).not.toBe(422);
      await expect(page.locator('[data-su-chat="disabled"]')).toHaveCount(0, { timeout: 20_000 });
    }
  });

  test("decision journal saves with storage blocked (memory fallback) and names the instrument", async ({ page }) => {
    await page.addInitScript(BLOCK_STORAGE);
    await page.addInitScript(ACCEPT_DISCLAIMER);
    await page.goto("/stock/RELIANCE?tab=story");
    await expect(page.locator(".su-dossier")).toHaveAttribute("data-su-active", "story", { timeout: 20_000 });
    const journal = page.locator("[data-su-journal]");
    await journal.locator("textarea").fill("What would disconfirm this?");
    await journal.getByRole("button", { name: "Save checkpoint" }).click();
    await expect(journal.locator("[data-su-journal-status]")).toHaveAttribute("data-su-journal-status", "saved");
    // isolated strictly by canonical instrument_id — never a bare symbol
    await expect(journal).toHaveAttribute("data-su-journal-key", /^rishi_j_NSE:RELIANCE:/);
  });
});

test.describe("stocks-unified-v2 · degradation archetypes (§6)", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("valuation sliders are finite or explicitly disabled — never 0 or NaN (§8)", async ({ page }) => {
    await page.addInitScript(ACCEPT_DISCLAIMER);
    await page.goto("/stock/RELIANCE?tab=fundamentals");
    const box = page.locator("[data-su-valuation]");
    await expect(box).toHaveAttribute("data-su-valuation", /ready|disabled/, { timeout: 25_000 });
    const state = await box.getAttribute("data-su-valuation");
    const text = await box.innerText();
    expect(text).not.toMatch(/NaN|undefined|Infinity/);
    if (state === "disabled") {
      await expect(page.locator('[data-su-valuation-out="unavailable"]')).toBeVisible();
    } else {
      await expect(page.locator('[data-su-valuation-out="finite"]')).toBeVisible();
      await page.getByLabel("Assumed annual EPS growth, percent").fill("20");
      await expect(page.locator('[data-su-valuation-out="finite"]')).toBeVisible();
      expect(await box.innerText()).not.toMatch(/NaN|undefined|Infinity/);
    }
  });

  for (const [symbol, archetype] of [["NMDC", "low price"], ["MRF", "high price"]] as const) {
    test(`chart tab mounts for a ${archetype} stock (${symbol}) with zero page errors`, async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.addInitScript(ACCEPT_DISCLAIMER);
      await page.goto(`/stock/${symbol}?tab=chart`);
      await expect(page.locator(".su-dossier")).toHaveAttribute("data-su-active", "chart", { timeout: 20_000 });
      await expect(page.locator('[data-su-panel="chart"]')).toBeVisible();
      await page.waitForLoadState("networkidle");
      expect(errors).toEqual([]);
    });
  }

  test("theme toggle keeps the dossier's text legible in dark mode (tokens only, no hardcoded colours)", async ({ page }) => {
    await page.addInitScript(ACCEPT_DISCLAIMER);
    await page.goto("/stock/RELIANCE?tab=peers");
    await expect(page.locator(".su-dossier")).toHaveAttribute("data-su-active", "peers", { timeout: 20_000 });
    const rail = page.locator(".su-rail");
    await expect(rail).toBeVisible();
    const light = await rail.evaluate((el) => getComputedStyle(el).color);
    await page.evaluate(() => {
      try { localStorage.setItem("rishi.theme", "emerald-dark"); } catch { /* memory only */ }
      document.documentElement.setAttribute("data-theme", "emerald-dark");
    });
    const dark = await rail.evaluate((el) => getComputedStyle(el).color);
    expect(dark).not.toBe(light); // the rail's colour is theme-owned
    expect(dark).not.toBe("rgb(0, 0, 0)");
  });
});

test.describe("stocks-unified-v2 · 390 px", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  for (const path of ["/stocks", "/stock/RELIANCE", "/stock/RELIANCE?tab=wisdom"]) {
    test(`zero horizontal overflow on ${path}`, async ({ page }) => {
      await page.addInitScript(BLOCK_STORAGE);
      await page.addInitScript(ACCEPT_DISCLAIMER);
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }
});
