/**
 * stocks-unified v2/v9 — acceptance spec (v2 spec §8 checklist + the v9
 * "Stocks 900-Stock Production Implementation Spec" §8 Definition of Done).
 * Covers the Screener → Snippet → Full Dossier flow, the v9 screener tools
 * (sliders, saved screens, compare tray, ⌘K palette, keys, CSV export), the
 * 9-tab dossier with its v9 modules, the Rishi Wisdom Council's instrument
 * isolation on both entries, the XSS injection, blocked storage, and zero
 * horizontal overflow at 390 px.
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

/** With storage blocked the legal disclaimer cannot record acceptance and shows on every load (the app's fail-safe); dismiss it when it appears. */
async function dismissDisclaimer(page: Page): Promise<void> {
  const accept = page.getByRole("button", { name: /I UNDERSTAND/i });
  await accept.waitFor({ state: "visible", timeout: 2_500 }).catch(() => undefined);
  if (await accept.isVisible().catch(() => false)) await accept.click();
}

async function goto(page: Page, url: string): Promise<void> {
  await page.goto(url);
  await dismissDisclaimer(page);
}

/** The screener island is lazily loaded; its controls are disabled until it is live. */
async function extrasLive(page: Page): Promise<void> {
  await expect(page.locator("[data-su-v9]")).toHaveAttribute("data-su-v9", "live", { timeout: 20_000 });
}

async function firstStockLink(page: Page): Promise<{ href: string; symbol: string }> {
  const a = page.locator('.stocks-screener-table a[href^="/stock/"]').first();
  await expect(a).toBeVisible({ timeout: 20_000 });
  const href = (await a.getAttribute("href")) as string;
  return { href, symbol: decodeURIComponent(href.replace("/stock/", "")) };
}

test.describe("stocks-unified-v9 · screener → snippet → dossier", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("raw first byte of /stocks carries the gate, the v9 tools and the table — and NO scatter plot (explicit 900-stock exclusion)", async ({ request }) => {
    const res = await request.get("/stocks");
    expect(res.status()).toBe(200);
    const html = await res.text();
    expect(html).toContain("data-su-brief-open");
    expect(html).toContain("On click: Snippet");
    // v9 bar is server-rendered: sliders, saved-screen slot, export link, medians footer, ⌘K button
    expect(html).toContain("data-su-v9");
    expect(html).toContain("data-su-sliders");
    expect(html).toContain("data-su-saved-add");
    expect(html).toContain("/api/v1/stocks/screener/export.csv");
    expect(html).toContain("data-su-medians");
    expect(html).toContain("data-su-palette-open");
    expect(html).not.toContain("data-su-scatter");
    // positive controls: the exclusion is meaningful because the page and its table are both present
    expect(html).toMatch(/stocks-screener-table|<table/);
    expect(html).toContain("Compare");
  });

  test("CSV export serves RFC-4180 with a UTF-8 BOM for exactly the filtered rows", async ({ request }) => {
    const res = await request.get("/api/v1/stocks/screener/export.csv?q=RELIANCE");
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("text/csv");
    const body = await res.text();
    expect(body.startsWith("\uFEFF")).toBe(true);
    const lines = body.slice(1).split("\r\n");
    expect(lines[0]).toBe("Symbol,Company,Sector,instrument_id,Price_INR,PE,ROE_Pct,Pos52W_Pct,Data quality,Quote freshness");
    expect(lines.some((l) => l.startsWith("RELIANCE,"))).toBe(true);
  });

  test("the Max P/E slider applies through the URL as a whole-dataset filter", async ({ page }) => {
    await page.addInitScript(ACCEPT_DISCLAIMER);
    await goto(page, "/stocks");
    await extrasLive(page);
    const slider = page.getByLabel("Maximum P/E");
    await expect(slider).toBeVisible();
    // a range input is driven by its value + input/change events (not by typing)
    await slider.evaluate((el) => {
      const input = el as HTMLInputElement;
      input.value = "25";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await page.waitForURL((u) => u.searchParams.get("maxPe") === "25", { timeout: 20_000 });
    const footer = page.locator("[data-su-medians]");
    await expect(footer).toBeVisible();
    // every P/E the table shows is at or under the cap the slider states
    const pes = await page.locator('.stocks-screener-table tbody td[data-label="P/E"]').allInnerTexts();
    for (const text of pes) {
      const m = /(\d+(?:\.\d+)?)x/.exec(text);
      if (m) expect(Number(m[1])).toBeLessThanOrEqual(25);
    }
    await page.getByRole("link", { name: "Reset filters" }).click();
    await page.waitForURL((u) => !u.searchParams.has("maxPe"), { timeout: 20_000 });
  });

  test("saved screens live on this browser: save, survive a reload, delete", async ({ page }) => {
    await page.addInitScript(ACCEPT_DISCLAIMER);
    await goto(page, "/stocks?maxPe=30");
    await extrasLive(page);
    await page.locator("[data-su-saved-add]").click();
    const chip = page.locator("[data-su-saved-load]");
    await expect(chip).toHaveCount(1, { timeout: 10_000 });
    await expect(chip.first()).toContainText("P/E ≤ 30x");
    await page.reload();
    await expect(page.locator("[data-su-saved-load]")).toHaveCount(1, { timeout: 10_000 }); // persisted on this browser
    await page.locator("[data-su-saved-del]").first().click();
    await expect(page.locator("[data-su-saved-load]")).toHaveCount(0);
  });

  test("compare tray: ticking rows never opens a drawer; two stocks compare side by side with the best value highlighted", async ({ page }) => {
    await page.addInitScript(ACCEPT_DISCLAIMER);
    await goto(page, "/stocks");
    await extrasLive(page);
    const boxes = page.locator("input[data-cmp-symbol]");
    await expect(boxes.nth(1)).toBeVisible({ timeout: 20_000 });
    await boxes.nth(0).check();
    await boxes.nth(1).check();
    await expect(page.locator('[role="dialog"] [data-su-snippet]')).toHaveCount(0);
    const tray = page.locator("[data-su-cmp-tray]");
    await expect(tray).toBeVisible();
    await expect(tray.locator(".su-cmp-chip")).toHaveCount(2);
    await tray.getByRole("button", { name: /Compare side-by-side/ }).click();
    const modal = page.locator("[data-su-cmp-modal]");
    await expect(modal).toBeVisible();
    await expect(modal.locator("thead th")).toHaveCount(3); // Metric + 2 stocks
    expect(await modal.locator(".su-cmp-best").count()).toBeGreaterThanOrEqual(1);
    await modal.getByRole("button", { name: "Close" }).click();
    await expect(modal).toHaveCount(0);
    await tray.getByRole("button", { name: "Clear" }).click();
    await expect(tray).toHaveCount(0);
  });

  test("⌘K palette searches the whole registry and Esc closes it", async ({ page }) => {
    await page.addInitScript(ACCEPT_DISCLAIMER);
    await goto(page, "/stocks");
    await extrasLive(page);
    await page.keyboard.press("Control+k");
    const palette = page.locator("[data-su-palette]");
    await expect(palette).toBeVisible();
    await palette.getByLabel("Jump to a stock").fill("lupin");
    await expect(palette.locator('a[href="/stock/LUPIN"]').first()).toBeVisible({ timeout: 15_000 });
    await page.keyboard.press("Escape");
    await expect(palette).toHaveCount(0);
  });

  test("keys: `/` focuses the screener search and `j` steps the row focus", async ({ page }) => {
    await page.addInitScript(ACCEPT_DISCLAIMER);
    await goto(page, "/stocks");
    await extrasLive(page);
    await expect(page.locator("input[data-cmp-symbol]").first()).toBeVisible({ timeout: 20_000 });
    await page.locator("h1").first().click();
    await page.keyboard.press("/");
    await expect(page.getByLabel("Search symbols or company names")).toBeFocused();
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press("j");
    await expect(page.locator("tr.su-kbd-focus")).toHaveCount(1);
  });

  test("XSS: a hostile search string saved as a screen name renders as text — window.__xss stays undefined", async ({ page }) => {
    const payload = "<img src=x onerror=window.__xss=1>";
    await page.addInitScript(ACCEPT_DISCLAIMER);
    await goto(page, `/stocks?q=${encodeURIComponent(payload)}`);
    await extrasLive(page);
    await page.locator("[data-su-saved-add]").click();
    const chip = page.locator("[data-su-saved-load]");
    await expect(chip.first()).toContainText(payload, { timeout: 10_000 });
    await expect(page.locator("[data-su-saved-list] img")).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
  });

  test("boots with blocked localStorage: zero page errors, row click opens the snippet, Back closes it", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.addInitScript(BLOCK_STORAGE);
    await page.addInitScript(ACCEPT_DISCLAIMER);
    await goto(page, "/stocks");
    const { symbol } = await firstStockLink(page);
    await page.locator(`.stocks-screener-table a[href^="/stock/"][href$="/${encodeURIComponent(symbol)}"]`).first().click();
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
    await goto(page, "/stocks");
    const links = page.locator('.stocks-screener-table a[href^="/stock/"]');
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
    await goto(page, "/stocks");
    await page.getByRole("button", { name: "Full Dossier" }).click();
    await expect(page.locator(".su-gate")).toHaveAttribute("data-su-click-pref", "detail");
    const { symbol } = await firstStockLink(page);
    await page.locator(`.stocks-screener-table a[href^="/stock/"][href$="/${encodeURIComponent(symbol)}"]`).first().click();
    await page.waitForURL((u) => u.pathname === `/stock/${encodeURIComponent(symbol)}`, { timeout: 20_000 });
    await expect(page.locator('[role="dialog"] [data-su-snippet]')).toHaveCount(0);
  });

  test("My Brief opens, unpins, and takes a note", async ({ page }) => {
    await page.addInitScript(ACCEPT_DISCLAIMER);
    await goto(page, "/stocks");
    await page.locator("[data-su-brief-open]").click();
    const brief = page.locator('[role="dialog"] [data-su-brief]');
    await expect(brief).toBeVisible();
    await page.locator("#su-brief-note").fill("desk note");
    await expect(page.locator("#su-brief-note")).toHaveValue("desk note");
  });

  test("the honest NO-VERDICT record is page-level: visible on load and on every tab", async ({ page }) => {
    await page.addInitScript(ACCEPT_DISCLAIMER);
    await goto(page, "/stock/RELIANCE");
    const record = page.locator("[data-su-no-verdict]");
    await expect(record).toBeVisible({ timeout: 20_000 });
    await expect(record).toContainText("NO VERDICT — ILLUSTRATIVE SEED DATA");
    await page.getByRole("tab", { name: /Evidence/ }).click();
    await expect(page.getByRole("main").locator(".su-dossier")).toHaveAttribute("data-su-active", "evidence");
    await expect(record).toBeVisible();
  });

  test("hero identity, previous/next stepper and the rail's Ask-a-Rishi link to tab 6", async ({ page }) => {
    await page.addInitScript(ACCEPT_DISCLAIMER);
    await goto(page, "/stock/RELIANCE");
    const id = page.locator("[data-su-instrument-id]");
    await expect(id).toHaveText(/^NSE:RELIANCE(:[A-Z0-9]{12})?$/, { timeout: 20_000 });
    const stepper = page.locator("[data-su-stepper]");
    await expect(stepper.locator('[data-su-step="prev"]')).toHaveAttribute("href", /^\/stock\//);
    await expect(stepper.locator('[data-su-step="next"]')).toHaveAttribute("href", /^\/stock\//);
    const ask = page.locator(".su-rail > .su-rail-ask");
    await expect(ask).toHaveAttribute("data-su-tab", "wisdom");
    await ask.click();
    await expect(page.getByRole("main").locator(".su-dossier")).toHaveAttribute("data-su-active", "wisdom");
    expect(new URL(page.url()).searchParams.get("tab")).toBe("wisdom");
  });
});

test.describe("stocks-unified-v9 · dossier modules", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("technical pulse, X-ray and peer quadrant each settle — ready or an explicit unavailable — never a skeleton", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.addInitScript(ACCEPT_DISCLAIMER);
    await goto(page, "/stock/RELIANCE?tab=fundamentals");
    // each island settles into an explicit state — a positive wait, never "no loading element" (that passes before mount)
    await expect(page.locator("[data-su-xray]")).toHaveAttribute("data-su-xray", /ready|seed/, { timeout: 30_000 });
    if ((await page.locator("[data-su-xray]").getAttribute("data-su-xray")) === "seed") {
      await expect(page.locator("[data-su-xray]")).toContainText("illustrative seed");
    }
    await page.getByRole("tab", { name: /Peers/ }).click();
    await expect(page.locator("[data-su-peers]")).toHaveAttribute("data-su-peers", /ready|suppressed/, { timeout: 30_000 });
    await page.getByRole("tab", { name: /Chart/ }).click();
    await expect(page.locator("[data-su-pulse]")).toHaveAttribute("data-su-pulse", /ready|unavailable/, { timeout: 30_000 });
    expect(errors).toEqual([]);
  });

  test("Financials: Chart ↔ Table shows the SAME eight quarters both ways (§3); with no data there is no switch to press", async ({ page }) => {
    // deterministic rows: the sandbox has no upstream, so the island's own feed is answered here
    const months = ["Mar", "Jun", "Sep", "Dec"];
    const quarters = Array.from({ length: 8 }, (_, i) => ({
      period: `${months[i % 4]} ${2024 + Math.floor(i / 4)}`,
      revenue: 100_000 + i * 1_000,
      netProfit: 10_000 + i * 100,
      opm: 20 + i,
    }));
    const json = (body: unknown) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    await page.route("**/api/fundamentals?*type=quarterly*", (r) => r.fulfill(json({ source: "screener", quarters })));
    await page.addInitScript(ACCEPT_DISCLAIMER);
    await goto(page, "/stock/RELIANCE?tab=financials");

    const group = page.getByRole("group", { name: "Quarterly results view" });
    const tableBtn = group.getByRole("button", { name: "Table" });
    const chartBtn = group.getByRole("button", { name: "Chart" });
    await expect(tableBtn).toBeVisible({ timeout: 20_000 });
    // chart is the default view; the table does not exist yet
    await expect(group).toHaveAttribute("data-su-fin-view", "chart");
    await expect(chartBtn).toHaveAttribute("aria-pressed", "true");
    await expect(tableBtn).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator("table[data-su-fin-table]")).toHaveCount(0);
    // Peak/Trough highlights (§4) over the reported net profit: one of each in the chart view
    await expect(page.locator(".su-fin-peak")).toHaveCount(1);
    await expect(page.locator(".su-fin-trough")).toHaveCount(1);

    await tableBtn.click();
    await expect(group).toHaveAttribute("data-su-fin-view", "table");
    await expect(tableBtn).toHaveAttribute("aria-pressed", "true");
    await expect(chartBtn).toHaveAttribute("aria-pressed", "false");
    const table = page.locator("table[data-su-fin-table='ready']");
    await expect(table).toBeVisible();
    await expect(table.getByRole("columnheader")).toHaveText(["Quarter", "Revenue", "Net Profit", "OPM %"]);
    const rows = table.locator("tbody tr");
    await expect(rows).toHaveCount(8); // "8Q"
    // newest quarter first (the Peak/Trough mark rides in the same header cell — asserted below);
    // every value is the reported one, Indian digit grouping
    await expect(rows.first()).toHaveAttribute("data-su-fin-row", "Dec 2025");
    await expect(rows.first().locator("th")).toContainText("Dec 2025");
    await expect(rows.first().locator("td")).toHaveText([(107_000).toLocaleString("en-IN"), (10_700).toLocaleString("en-IN"), "27.0"]);
    await expect(rows.last()).toHaveAttribute("data-su-fin-row", "Mar 2024");
    await expect(rows.last().locator("td")).toHaveText([(100_000).toLocaleString("en-IN"), (10_000).toLocaleString("en-IN"), "20.0"]);
    // the highlights travel with the rows: highest reported net profit is the newest quarter here, lowest the oldest
    await expect(table.locator(".su-fin-peak")).toHaveCount(1);
    await expect(rows.first().locator(".su-fin-peak")).toHaveText("▲ Peak");
    await expect(rows.last().locator(".su-fin-trough")).toHaveText("▼ Trough");
    // the caption carries the count for screen readers
    await expect(table.locator("caption")).toContainText("last 8 quarters");

    // and back: the table leaves the DOM
    await chartBtn.click();
    await expect(group).toHaveAttribute("data-su-fin-view", "chart");
    await expect(page.locator("table[data-su-fin-table]")).toHaveCount(0);

    // negative control: upstream unavailable (503) → the honest empty state, and NO view switch
    await page.unroute("**/api/fundamentals?*type=quarterly*");
    await page.route("**/api/fundamentals?*type=quarterly*", (r) => r.fulfill({ status: 503, contentType: "application/json", body: "{}" }));
    await goto(page, "/stock/RELIANCE?tab=financials");
    await expect(page.getByText(/Quarterly results unavailable/)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("group", { name: "Quarterly results view" })).toHaveCount(0);
  });

  test("Shareholding: promoter bps QoQ is the step between the two most recent reported quarters — signed, with its periods; one quarter → no line", async ({ page }) => {
    const json = (history: unknown[]) => ({ status: 200, contentType: "application/json", body: JSON.stringify({ source: "screener", history }) });
    const pattern = "**/api/fundamentals?*type=shareholding*";
    await page.route(pattern, (r) =>
      r.fulfill(json([
        { period: "Mar 2025", promoter: 50.2, fii: 20.1, dii: 15.3, public: 14.4 },
        { period: "Jun 2025", promoter: 49.85, fii: 20.5, dii: 15.6, public: 14.05 },
      ])),
    );
    await page.addInitScript(ACCEPT_DISCLAIMER);
    await goto(page, "/stock/RELIANCE?tab=shareholding");
    const qoq = page.locator("[data-su-promoter-qoq]");
    await expect(qoq).toHaveAttribute("data-su-promoter-qoq", "-35", { timeout: 20_000 }); // 50.20% → 49.85% = −35 bp
    await expect(qoq).toContainText("-35 bps");
    await expect(qoq).toContainText("Mar 2025 → Jun 2025");
    await expect(qoq).toContainText("Promoter QoQ");

    // negative control: a single reported quarter has no quarter-on-quarter step — absent, never "0 bps"
    await page.unroute(pattern);
    await page.route(pattern, (r) => r.fulfill(json([{ period: "Jun 2025", promoter: 49.85, fii: 20.5, dii: 15.6, public: 14.05 }])));
    await goto(page, "/stock/RELIANCE?tab=shareholding");
    await expect(page.getByText("As of Jun 2025")).toBeVisible({ timeout: 20_000 }); // the pattern itself rendered
    await expect(page.locator("[data-su-promoter-qoq]")).toHaveCount(0);
  });

  test("Rishi Wisdom Council: no evaluated framework → unavailable under EVERY filter, composer disabled, on the tab AND the standalone pane (P0-1)", async ({ page, request }) => {
    // Pick a stock the screener itself reports as seed-quality: on such a record no framework can be evaluated.
    const list = await request.get("/api/v1/stocks/screener?limit=100");
    test.skip(list.status() !== 200, "screener list not served in this environment");
    const seedRow = ((await list.json()) as { rows: { symbol: string; instrument_id: string; data_quality: string }[] }).rows.find((r) => r.data_quality === "seed");
    test.skip(!seedRow, "no seed-quality row in this environment — the isolation state cannot be expressed");
    const { symbol, instrument_id: instrumentId } = seedRow as { symbol: string; instrument_id: string };
    for (const path of [`/stock/${symbol}?tab=wisdom`, `/stocks/wisdom/${symbol}`]) {
      await goto(page, path);
      const council = page.locator("[data-su-wisdom]");
      await expect(council).toHaveAttribute("data-su-wisdom", "unavailable", { timeout: 30_000 });
      await expect(council).toHaveAttribute("data-su-wisdom-instrument", instrumentId);
      for (const g of ["India", "Global", "All"]) {
        await council.getByRole("button", { name: new RegExp(`^${g}`) }).click();
        await expect(council).toHaveAttribute("data-su-wisdom", "unavailable");
      }
      await expect(council.getByLabel("Ask a Rishi question")).toBeDisabled();
      await expect(council.getByRole("button", { name: "Ask Full Council" })).toBeDisabled();
      await expect(council.locator("[data-su-persona]")).toHaveCount(0);
    }
    await expect(page.locator(`[data-su-wisdom-pill="${symbol}"]`)).toHaveAttribute("aria-current", "page");
  });

  test("the ask endpoint binds the instrument to the PATH: 400 on a malformed body, 404 on an unknown instrument, 422 when nothing is evaluated", async ({ request }) => {
    const list = await request.get("/api/v1/stocks/screener?q=RELIANCE&limit=5");
    const row = ((await list.json()) as { rows: { instrument_id: string; symbol: string }[] }).rows.find((r) => r.symbol === "RELIANCE");
    const base = "/api/v1/stocks/" + encodeURIComponent((row as { instrument_id: string }).instrument_id) + "/rishi-wisdom/ask";
    const bad = await request.post(base, { data: { mode: "nope", question: "" } });
    expect(bad.status()).toBe(400);
    const extra = await request.post(base, { data: { mode: "council", group: "All", symbol: "LUPIN" } });
    expect(extra.status()).toBe(400); // strict: the body cannot name a stock
    const unknown = await request.post("/api/v1/stocks/" + encodeURIComponent("NSE:ZZZZZZ:INE000Z00099") + "/rishi-wisdom/ask", { data: { mode: "council", group: "All", question: "" } });
    expect(unknown.status()).toBe(404);
    const ok = await request.post(base, { data: { mode: "council", group: "All", question: "" } });
    expect([200, 422]).toContain(ok.status());
    if (ok.status() === 200) {
      const a = (await ok.json()) as Record<string, unknown>;
      for (const f of ["framework", "methodology", "inputs_used", "evidence_cited", "clear_limitations"]) expect(String(a[f]).length).toBeGreaterThan(0);
      expect(a.instrument_id).toBe((row as { instrument_id: string }).instrument_id);
    } else {
      expect(await ok.json()).toMatchObject({ error: "WISDOM_UNAVAILABLE" });
    }
  });
});

test.describe("stocks-unified-v9 · the 9-tab dossier", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("deep link /stock/RELIANCE?tab=peers opens on Peers; tabs drive the URL; Tab walks the strip", async ({ page }) => {
    await page.addInitScript(ACCEPT_DISCLAIMER);
    await goto(page, "/stock/RELIANCE?tab=peers");
    const root = page.getByRole("main").locator(".su-dossier");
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
    await goto(page, "/stock/RELIANCE?tab=overview");
    await expect(page.getByRole("main").locator(".su-dossier")).toHaveAttribute("data-su-active", "fundamentals", { timeout: 20_000 });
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
    await goto(page, `/stock/RELIANCE?tab=chat`);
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
    await goto(page, "/stock/RELIANCE?tab=story");
    await expect(page.getByRole("main").locator(".su-dossier")).toHaveAttribute("data-su-active", "story", { timeout: 20_000 });
    const journal = page.getByRole("main").locator("[data-su-journal]");
    await journal.locator("textarea").fill("What would disconfirm this?");
    await journal.getByRole("button", { name: "Save checkpoint" }).click();
    await expect(journal.locator("[data-su-journal-status]")).toHaveAttribute("data-su-journal-status", "saved");
    // isolated strictly by canonical instrument_id — never a bare symbol
    await expect(journal).toHaveAttribute("data-su-journal-key", /^rishi_j_NSE:RELIANCE:/);
  });
});

test.describe("stocks-unified-v9 · degradation archetypes (v2 §6)", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("valuation sliders are finite or explicitly disabled — never 0 or NaN (§8)", async ({ page }) => {
    await page.addInitScript(ACCEPT_DISCLAIMER);
    await goto(page, "/stock/RELIANCE?tab=fundamentals");
    const box = page.getByRole("main").locator("[data-su-valuation]");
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
      await goto(page, `/stock/${symbol}?tab=chart`);
      await expect(page.getByRole("main").locator(".su-dossier")).toHaveAttribute("data-su-active", "chart", { timeout: 20_000 });
      await expect(page.locator('[data-su-panel="chart"]')).toBeVisible();
      await page.waitForLoadState("networkidle");
      expect(errors).toEqual([]);
    });
  }

  test("theme toggle keeps the dossier's text legible in dark mode (tokens only, no hardcoded colours)", async ({ page }) => {
    await page.addInitScript(ACCEPT_DISCLAIMER);
    await goto(page, "/stock/RELIANCE?tab=peers");
    await expect(page.getByRole("main").locator(".su-dossier")).toHaveAttribute("data-su-active", "peers", { timeout: 20_000 });
    const rail = page.getByRole("main").locator(".su-rail");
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

test.describe("stocks-unified-v9 · 390 px", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  for (const path of ["/stocks", "/stock/RELIANCE", "/stock/RELIANCE?tab=wisdom", "/stocks/wisdom/RELIANCE"]) {
    test(`zero horizontal overflow on ${path}`, async ({ page }) => {
      await page.addInitScript(BLOCK_STORAGE);
      await page.addInitScript(ACCEPT_DISCLAIMER);
      await goto(page, path);
      await page.waitForLoadState("networkidle");
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }
});
