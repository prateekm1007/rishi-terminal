/**
 * Cold-load /commodities cache race + /bonds AVG DURATION pill containment.
 * The commodities case holds every batch that includes BRENT so the Row 2
 * ticker (no BRENT) is the only source of GOLD/SILVER/WTI until release.
 */
import { test, expect } from "@playwright/test";

const TICKER_QUOTES: Record<string, { price: number; changePercent24h: number }> = {
  GOLD: { price: 3644.1, changePercent24h: -0.07 },
  SILVER: { price: 42.77, changePercent24h: 0.04 },
  WTI: { price: 79.99, changePercent24h: -1.16 },
  BRENT: { price: 87.25, changePercent24h: -1.1 },
};

function quoteEntry(symbol: string) {
  const row = TICKER_QUOTES[symbol];
  if (!row) {
    return { status: "UNAVAILABLE", price: null, lastUpdated: null, source: null };
  }
  return {
    price: row.price,
    change: row.changePercent24h,
    changePercent24h: row.changePercent24h,
    volume24h: null,
    status: "CACHED",
    source: "yahoo",
    lastUpdated: "2026-12-28T01:16:53.000Z",
  };
}

async function acceptDisclaimer(page: import("@playwright/test").Page) {
  await page.addInitScript(() => {
    try {
      localStorage.setItem("rishi_disclaimer_v2", "accepted");
    } catch {
      /* persistence is best-effort */
    }
  });
}

test.describe("v3 homepage empty boxes and the 2-category news bento", () => {
  // SPORTS REMOVAL (founder order, live audit 2027-01-01): Sports left
  // the homepage bento and /news — this spec SUPERSEDES the 2026-12-28
  // "restores the Sports tab" override (both cases below). The bento is
  // Market/Finance (2 columns); the sports surfaces are pinned ABSENT.
  test("/ has no empty SOD/verdicts boxes and renders the Market/Finance bento with no Sports column, in Emerald Light and Dark", async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 937 },
      storageState: { cookies: [], origins: [] },
    });
    const page = await context.newPage();
    await acceptDisclaimer(page);
    await page.goto("/", { waitUntil: "domcontentloaded" });

    await expect(page.getByText("Stock of the Day: — no live pick yet")).toHaveCount(0);
    await expect(page.getByText("Verdicts produced today: none")).toHaveCount(0);
    await expect(page.locator("[data-today-sod-empty]")).toHaveCount(0);
    await expect(page.locator("[data-today-verdicts-empty]")).toHaveCount(0);

    const bento = page.locator("[data-home-news-bento]");
    await expect(bento).toBeVisible({ timeout: 15_000 });
    await expect(bento.getByText("Market News", { exact: true })).toBeVisible();
    await expect(bento.getByText("Finance News", { exact: true })).toBeVisible();
    // the sports column is gone (supersedes the 2026-12-28 3-column pin)
    await expect(bento.getByText("Sports News", { exact: true })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "View All News →" })).toBeVisible();
    await expect(page.locator("[data-today-tracking-footer]")).toContainText("Forward-return tracking");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "emerald-light");

    await page.getByRole("button", { name: "Switch to dark mode" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "emerald-dark");
    await expect(bento.getByText("Market News", { exact: true })).toBeVisible();
    await expect(bento.getByText("Finance News", { exact: true })).toBeVisible();
    await expect(bento.getByText("Sports News", { exact: true })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "View All News →" })).toBeVisible();

    await context.close();
  });

  test("/news has no SPORTS region tab (supersedes the 2026-12-28 restore)", async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 937 },
      storageState: { cookies: [], origins: [] },
    });
    const page = await context.newPage();
    await acceptDisclaimer(page);
    await page.goto("/news", { waitUntil: "domcontentloaded" });
    // positive control: the public region pills render (ALL leads)
    await expect(page.getByRole("button", { name: /^ALL/ })).toBeVisible({ timeout: 20_000 });
    // the SPORTS region tab is gone, by founder order
    await expect(page.getByRole("button", { name: /SPORTS/ })).toHaveCount(0);
    await context.close();
  });
});

test.describe("v3 commodities cold-load and bonds KPI containment", () => {
  test("/commodities cards render ticker quotes before the slow BRENT batch", async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 937 },
      storageState: { cookies: [], origins: [] },
    });
    const page = await context.newPage();

    let releaseSlow: () => void = () => {};
    const slowGate = new Promise<void>((resolve) => {
      releaseSlow = resolve;
    });

    await page.route("**/api/prices/batch", async (route) => {
      const body = route.request().postDataJSON() as { symbols?: string[] };
      const symbols = Array.isArray(body?.symbols) ? body.symbols : [];
      if (symbols.includes("BRENT")) {
        await slowGate;
      }
      const prices: Record<string, ReturnType<typeof quoteEntry>> = {};
      for (const symbol of symbols) prices[symbol] = quoteEntry(symbol);
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          prices,
          market: { open: false, ttlSeconds: 300, freshness: "close", sessionDate: "2026-12-27" },
        }),
      });
    });

    await page.goto("/commodities", { waitUntil: "domcontentloaded" });
    await expect(page.locator('[data-ticker-symbol="GOLD"] .shell-ticker-val')).toContainText("3,644", {
      timeout: 15_000,
    });
    await expect(page.locator('[aria-label="Gold — open details"]')).toContainText("3,644", {
      timeout: 4_000,
    });
    await expect(page.locator('[aria-label="Silver — open details"]')).toContainText("42.77", {
      timeout: 4_000,
    });
    await expect(page.locator('[aria-label="Crude Oil WTI — open details"]')).toContainText("79.99", {
      timeout: 4_000,
    });

    releaseSlow();
    await expect(page.locator('[aria-label="Brent Crude — open details"]')).toContainText("87.25", {
      timeout: 10_000,
    });
    await context.close();
  });

  test("/bonds AVG DURATION pill stays inside the card at 1280/1440/768/390", async ({ browser }) => {
    for (const width of [1280, 1440, 768, 390]) {
      const context = await browser.newContext({
        viewport: { width, height: 937 },
        storageState: { cookies: [], origins: [] },
      });
      const page = await context.newPage();
      await page.goto("/bonds", { waitUntil: "domcontentloaded" });
      await expect(page.getByText("AVG DURATION", { exact: true })).toBeVisible({ timeout: 15_000 });

      const measured = await page.evaluate(() => {
        const label = Array.from(document.querySelectorAll("span")).find((el) => el.textContent === "AVG DURATION");
        const card = label?.closest("div[style*='overflow']") as HTMLElement | null;
        const pill = card
          ? Array.from(card.querySelectorAll("span")).find((el) => el.textContent === "UNAVAILABLE")
          : null;
        if (!label || !card || !pill) {
          return { ok: false, reason: "missing label/card/pill" };
        }
        const cardRect = card.getBoundingClientRect();
        const pillRect = pill.getBoundingClientRect();
        const labelRects = label.getClientRects();
        return {
          ok: true,
          pillRight: pillRect.right,
          cardRight: cardRect.right,
          labelLines: labelRects.length,
          labelHeight: labelRects[0]?.height ?? 0,
        };
      });

      expect(measured.ok, JSON.stringify(measured)).toBe(true);
      expect(measured.pillRight!).toBeLessThanOrEqual(measured.cardRight! - 1);
      expect(measured.labelLines).toBe(1);
      await context.close();
    }
  });
});
