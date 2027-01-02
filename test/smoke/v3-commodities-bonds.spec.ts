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

test.describe("v3 homepage empty boxes and 3-category news bento", () => {
  test("/ has no empty SOD/verdicts boxes and renders Market/Finance/Sports bento in Emerald Light and Dark", async ({ browser }) => {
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
    await expect(bento.getByText("Sports News", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "View All News →" })).toBeVisible();
    await expect(page.locator("[data-today-tracking-footer]")).toContainText("Forward-return tracking");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "emerald-light");

    await page.getByRole("button", { name: "Switch to dark mode" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "emerald-dark");
    await expect(bento.getByText("Market News", { exact: true })).toBeVisible();
    await expect(bento.getByText("Finance News", { exact: true })).toBeVisible();
    await expect(bento.getByText("Sports News", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "View All News →" })).toBeVisible();

    await context.close();
  });

  test("/news restores the Sports tab", async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 937 },
      storageState: { cookies: [], origins: [] },
    });
    const page = await context.newPage();
    await acceptDisclaimer(page);
    await page.goto("/news", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("button", { name: /SPORTS/ })).toBeVisible({ timeout: 20_000 });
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

    // Commodities unified v4: the cards read the canonical universe payload
    // (one print per instrument), so the same fixtures are served there too.
    await page.route("**/api/commodities/universe", async (route) => {
      const nowMs = Date.now();
      const rows = Object.keys(TICKER_QUOTES).map((id) => {
        const q = quoteEntry(id);
        return {
          id, instrument_id: id, name: id, emoji: "", scope: "global", group: "Energy", venue: "Test", unit: "USD / x", currency: "USD",
          price: q.price, change_pct_1d: q.changePercent24h, change_abs_1d: null, status: "CACHED", source: "yahoo",
          as_of_ist: "2026-12-28T06:46:53+05:30", as_of_label: "Mon 28 Dec, 06:46 IST",
          day_low: null, day_high: null, range_52w_low: null, range_52w_high: null, range_position_pct: null,
          returns: { "1W": null, "1M": null, "3M": null, "6M": null, "1Y": null, "2Y": null, "5Y": null, MAX: null },
          technicals: { sma20: null, rsi14: null, macd_hist: null, volume: null, avg_vol_20d: null },
          spread_anchor: { label: "—", value: null, unit: null, display: "—" }, parity: null, unavailable_reason: null,
          missing_bar_warning: {}, has_full_pro_charts: true, yahoo: null,
        };
      });
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ generated_at: new Date(nowMs).toISOString(), now_ms: nowMs, rows }) });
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
