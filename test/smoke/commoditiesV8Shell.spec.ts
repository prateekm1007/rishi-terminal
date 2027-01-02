/**
 * Commodities unified v8 — sprint 1 shell (token: commodities-unified-v8-shell).
 *
 * The shared shell every /commodities* route renders (app/commodities/layout.tsx):
 * the UnifiedTopBar above the v4 CommodityRibbon, and the Ctrl+K / ⌘K command
 * palette it opens. Over `next start`, with /api/commodities/universe routed
 * to a full 23-row fixture (synthetic numbers — the assertions are about the
 * shell's behaviour, never about a market value):
 *   - the top bar is present on /commodities, /commodities/screener and
 *     /commodities/GOLD, with exactly one <h1> per route (the page's own) and
 *     zero duplicate DOM ids on each;
 *   - the shell header, the top bar and the ribbon stack as three fixed
 *     layers without overlap at 1440 and 390;
 *   - Ctrl+K opens the palette, typing "silver" narrows the results, Esc
 *     closes it and restores focus to the opener;
 *   - Enter opens the instrument's snippet drawer on the screener (in place)
 *     and from any other route via /commodities/screener?item=<id>;
 *   - Shift+Enter navigates to /commodities/<id>;
 *   - zero page errors; none of the prototype's internal-only UI ships.
 */
import { test, expect, type Page } from "@playwright/test";

const VIEWPORTS = [
  { name: "mobile-390", width: 390, height: 844 },
  { name: "desktop-1440", width: 1440, height: 900 },
] as const;
const ROUTES = ["/commodities", "/commodities/screener", "/commodities/GOLD"];
const INTERNAL_ONLY = ["Coder Audit Spec", "Prototype Schema", "Compare All 3", "vs Competitors", "Rishi Wisdom"];

interface FixtureSpec {
  id: string;
  instrumentId: string;
  name: string;
  group: string;
  scope: "global" | "mcx";
  unit: string;
  yahoo: string | null;
  /** Synthetic quote; null = an honestly withheld row. */
  price: number | null;
  pct: number | null;
  derived?: boolean;
  benchmark?: string;
}

const SPECS: FixtureSpec[] = [
  { id: "GOLD", instrumentId: "COMEX:GC:FRONT", name: "Gold", group: "Precious Metals", scope: "global", unit: "USD / troy oz", yahoo: "GC=F", price: 3588.9, pct: 1.56 },
  { id: "SILVER", instrumentId: "COMEX:SI:FRONT", name: "Silver", group: "Precious Metals", scope: "global", unit: "USD / troy oz", yahoo: "SI=F", price: 42.54, pct: -0.42 },
  { id: "PLATINUM", instrumentId: "NYMEX:PL:FRONT", name: "Platinum", group: "Precious Metals", scope: "global", unit: "USD / troy oz", yahoo: "PL=F", price: 1601.2, pct: 0.3 },
  { id: "PALLADIUM", instrumentId: "NYMEX:PA:FRONT", name: "Palladium", group: "Precious Metals", scope: "global", unit: "USD / troy oz", yahoo: "PA=F", price: 1400.5, pct: -0.2 },
  { id: "WTI", instrumentId: "NYMEX:CL:FRONT", name: "Crude Oil WTI", group: "Energy", scope: "global", unit: "USD / bbl", yahoo: "CL=F", price: 80.64, pct: 1.1 },
  { id: "BRENT", instrumentId: "ICE:BZ:FRONT", name: "Brent Crude", group: "Energy", scope: "global", unit: "USD / bbl", yahoo: "BZ=F", price: 90.26, pct: 1.2 },
  { id: "NATGAS", instrumentId: "NYMEX:NG:FRONT", name: "Natural Gas", group: "Energy", scope: "global", unit: "USD / MMBtu", yahoo: "NG=F", price: 2.697, pct: -1.86 },
  { id: "COPPER", instrumentId: "COMEX:HG:FRONT", name: "Copper", group: "Base Metals", scope: "global", unit: "USD / lb", yahoo: "HG=F", price: 6.026, pct: 9.97 },
  { id: "ALUMINUM", instrumentId: "COMEX:ALI:FRONT", name: "Aluminum", group: "Base Metals", scope: "global", unit: "USD / ton", yahoo: "ALI=F", price: 2547.75, pct: -0.9 },
  { id: "ZINC", instrumentId: "COMEX:ZNC:FRONT", name: "Zinc", group: "Base Metals", scope: "global", unit: "USD / ton", yahoo: "ZNC=F", price: null, pct: null },
  { id: "WHEAT", instrumentId: "CBOT:ZW:FRONT", name: "Wheat", group: "Agriculture", scope: "global", unit: "USD / bu", yahoo: "ZW=F", price: 5.4, pct: 0.4 },
  { id: "CORN", instrumentId: "CBOT:ZC:FRONT", name: "Corn", group: "Agriculture", scope: "global", unit: "USD / bu", yahoo: "ZC=F", price: 4.4175, pct: -0.5 },
  { id: "SOYBEAN", instrumentId: "CBOT:ZS:FRONT", name: "Soybeans", group: "Agriculture", scope: "global", unit: "USD / bu", yahoo: "ZS=F", price: 10.2, pct: 0.2 },
  { id: "COTTON", instrumentId: "ICE:CT:FRONT", name: "Cotton", group: "Agriculture", scope: "global", unit: "USD / lb", yahoo: "CT=F", price: 0.71, pct: 0.1 },
  { id: "GOLDMCX", instrumentId: "MCX:GOLD:FRONT", name: "Gold MCX", group: "Precious Metals", scope: "mcx", unit: "INR / 10g", yahoo: null, price: 124134.1, pct: 0.08, derived: true, benchmark: "GOLD" },
  { id: "SILVERMCX", instrumentId: "MCX:SILVER:FRONT", name: "Silver MCX", group: "Precious Metals", scope: "mcx", unit: "INR / kg", yahoo: null, price: 142000, pct: 0.05, derived: true, benchmark: "SILVER" },
  { id: "CRUDEOILMCX", instrumentId: "MCX:CRUDEOIL:FRONT", name: "Crude Oil MCX", group: "Energy", scope: "mcx", unit: "INR / bbl", yahoo: null, price: 7500, pct: 1.1, derived: true, benchmark: "WTI" },
  { id: "NATGASMCX", instrumentId: "MCX:NATURALGAS:FRONT", name: "Natural Gas MCX", group: "Energy", scope: "mcx", unit: "INR / MMBtu", yahoo: null, price: 251.3, pct: -1.86, derived: true, benchmark: "NATGAS" },
  { id: "COPPERMCX", instrumentId: "MCX:COPPER:FRONT", name: "Copper MCX", group: "Base Metals", scope: "mcx", unit: "INR / kg", yahoo: null, price: 1245.5, pct: 9.97, derived: true, benchmark: "COPPER" },
  { id: "ALUMCX", instrumentId: "MCX:ALUMINIUM:FRONT", name: "Aluminium MCX", group: "Base Metals", scope: "mcx", unit: "INR / kg", yahoo: null, price: 238.2, pct: -0.9, derived: true, benchmark: "ALUMINUM" },
  { id: "ZINCMCX", instrumentId: "MCX:ZINC:FRONT", name: "Zinc MCX", group: "Base Metals", scope: "mcx", unit: "INR / kg", yahoo: null, price: 290.4, pct: 0.3, derived: true, benchmark: "ZINC" },
  { id: "LEADMCX", instrumentId: "MCX:LEAD:FRONT", name: "Lead MCX", group: "Base Metals", scope: "mcx", unit: "INR / kg", yahoo: null, price: null, pct: null, derived: true },
  { id: "MENTHAOIL", instrumentId: "MCX:MENTHAOIL:FRONT", name: "Mentha Oil MCX", group: "Agriculture", scope: "mcx", unit: "INR / kg", yahoo: null, price: null, pct: null, derived: true },
];

/** The universe payload in the shape the v8 contract serves (every v4 key plus the v8 keys). */
function universeRows() {
  return SPECS.map((s) => {
    const quoted = s.price !== null;
    const status = !quoted ? "UNAVAILABLE" : s.derived ? "DERIVED" : "DELAYED";
    return {
      id: s.id,
      instrument_id: s.instrumentId,
      name: s.name,
      emoji: "",
      scope: s.scope,
      group: s.group,
      venue: s.scope === "mcx" ? "MCX India" : "Test venue",
      unit: s.unit,
      currency: s.scope === "mcx" ? "INR" : "USD",
      price: s.price,
      change_pct_1d: quoted ? s.pct : null,
      change_abs_1d: null,
      status,
      source: quoted ? (s.derived ? "mcx-derived" : "yahoo") : null,
      as_of_ist: quoted ? "2027-01-01T03:29:55+05:30" : null,
      as_of_label: quoted ? "Fri 1 Jan, 03:29 IST" : null,
      day_low: null,
      day_high: null,
      range_52w_low: null,
      range_52w_high: null,
      range_position_pct: null,
      returns: { "1W": null, "1M": null, "3M": null, "6M": null, "1Y": null, "2Y": null, "5Y": null, MAX: null },
      technicals: { sma20: null, rsi14: null, macd_hist: null, volume: null, avg_vol_20d: null },
      spread_anchor: { label: "—", value: null, unit: null, display: "—" },
      parity: s.benchmark
        ? { kind: "landed_parity", benchmark_id: s.benchmark, benchmark_instrument_id: `X:${s.benchmark}:FRONT`, benchmark_usd: null, unit_conversion: "test", duty_pct: null, usd_inr_implied: null, formula: `${s.benchmark} (USD) test × USD/INR` }
        : null,
      unavailable_reason: quoted ? null : "No test observation is served for this row.",
      missing_bar_warning: {},
      has_full_pro_charts: s.yahoo !== null,
      yahoo: s.yahoo,
      // v8 keys
      short_name: s.name,
      derived: s.derived === true,
      summary_note: "Test summary note.",
      has_curve_series: false,
      curve_unavailable_reason: "Futures curve unavailable — no dated contract-level observations.",
      has_spot_series: false,
      spot_unavailable_reason: "Spot unavailable — no separate spot observation is connected.",
      last_bar_low: null,
      last_bar_high: null,
      last_bar_date: null,
    };
  });
}

async function routeUniverse(page: Page) {
  await page.route("**/api/commodities/universe", (route) => {
    const nowMs = Date.now();
    void route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ generated_at: new Date(nowMs).toISOString(), now_ms: nowMs, rows: universeRows() }),
    });
  });
  // The overview cards and the workspace hero read /api/prices/batch; the
  // detail bundle is withheld so the dossier renders its honest unavailable
  // state without a vendor call.
  await page.route("**/api/prices/batch*", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ prices: {}, market: { open: false, ttlSeconds: 300, freshness: "close", sessionDate: "2027-01-01" } }) }),
  );
  await page.route(/\/api\/commodity-detail\/[A-Za-z]+(\?|$)/, (route) =>
    route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "unavailable" }) }),
  );
}

async function acknowledgeDisclaimer(page: Page) {
  await page.addInitScript(() => {
    try {
      localStorage.setItem("rishi_disclaimer_v2", "accepted");
    } catch {
      /* persistence is best-effort */
    }
  });
}

function collectPageErrors(page: Page): () => string[] {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  return () => errors;
}

/** Every DOM id that appears more than once on the page. */
function duplicateIds(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const seen = new Map<string, number>();
    for (const el of Array.from(document.querySelectorAll("[id]"))) seen.set(el.id, (seen.get(el.id) ?? 0) + 1);
    return [...seen.entries()].filter(([, n]) => n > 1).map(([id, n]) => `${id}×${n}`);
  });
}

const palette = (page: Page) => page.locator('[role="dialog"][aria-modal="true"][data-cu-command-palette]');
const options = (page: Page) => palette(page).locator('[role="option"]');
const activeOption = (page: Page) => palette(page).locator('[role="option"][aria-selected="true"]');
const option = (page: Page, id: string) => palette(page).locator(`[role="option"][data-cmd-id="${id}"]`);

async function gotoReady(page: Page, path: string) {
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await expect(page.locator("[data-cu-topbar]")).toBeVisible({ timeout: 20_000 });
  // …and hydrated: `is-fixed` is set by the bar's mount effect, so a keypress
  // or click issued after this point reaches a live handler. Without this wait
  // the Ctrl+K test pressed the key on the server-rendered markup and, under
  // load, the palette never opened ("element(s) not found", one run in four).
  await expect(page.locator(".cu-topbar.is-fixed")).toBeVisible({ timeout: 20_000 });
}

test.describe("commodities unified v8 shell — top bar on every route", () => {
  for (const vp of VIEWPORTS) {
    test(`${vp.name}: top bar present, one h1, zero duplicate ids, no internal-only UI, zero page errors`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, storageState: { cookies: [], origins: [] } });
      const page = await context.newPage();
      const errors = collectPageErrors(page);
      await acknowledgeDisclaimer(page);
      await routeUniverse(page);
      for (const path of ROUTES) {
        await gotoReady(page, path);
        await expect(page.locator("h1")).toHaveCount(1);
        expect(await duplicateIds(page), `${path}: duplicate ids`).toEqual([]);
        await expect(page.locator("#btnOpenCmd")).toHaveCount(1);
        await expect(page.locator("#btnOpenCmd")).toHaveAttribute("aria-haspopup", "dialog");
        // the top bar is a navigation landmark, never a second banner beside the shell header's
        await expect(page.getByRole("banner")).toHaveCount(1);
        await expect(page.getByRole("navigation", { name: "Commodities desk navigation" })).toHaveCount(1);
        const shell = await page.locator("[data-cu-topbar]").innerText();
        for (const phrase of INTERNAL_ONLY) expect(shell, `${path}: "${phrase}" must not ship`).not.toContain(phrase);
        // no horizontal overflow introduced by the fixed layers
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, `${path} overflows horizontally by ${overflow}px`).toBeLessThanOrEqual(1);
      }
      expect(errors()).toEqual([]);
      await context.close();
    });

    test(`${vp.name}: shell header, top bar and ribbon stack as fixed layers without overlap`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, storageState: { cookies: [], origins: [] } });
      const page = await context.newPage();
      await acknowledgeDisclaimer(page);
      await routeUniverse(page);
      await gotoReady(page, "/commodities/screener");
      await expect(page.locator(".cu-ribbon.is-fixed")).toBeVisible();
      await expect(page.locator(".cu-topbar.is-fixed")).toBeVisible();
      const rects = await page.evaluate(() => {
        const r = (sel: string) => {
          const el = document.querySelector(sel);
          if (!el) return null;
          const b = el.getBoundingClientRect();
          return { top: b.top, bottom: b.bottom, left: b.left, right: b.right };
        };
        return {
          header: r(".shell-header"),
          topbar: r(".cu-topbar.is-fixed"),
          ribbon: r(".cu-ribbon.is-fixed"),
          topbarSlot: r(".cu-topbar-slot"),
          ribbonSlot: r(".cu-ribbon-slot"),
        };
      });
      expect(rects.header && rects.topbar && rects.ribbon && rects.topbarSlot && rects.ribbonSlot, JSON.stringify(rects)).toBeTruthy();
      // header → top bar → ribbon: nothing overlaps the layer above it …
      expect(rects.topbar!.top, "the top bar starts at or below the shell header").toBeGreaterThanOrEqual(rects.header!.bottom - 1);
      expect(rects.ribbon!.top, "the ribbon starts where the top bar ends").toBeGreaterThanOrEqual(rects.topbar!.bottom - 1);
      // … and each fixed layer sits exactly on the in-flow slot it stands in for
      expect(Math.abs(rects.topbarSlot!.top - rects.topbar!.top), "top bar lines up with its slot").toBeLessThanOrEqual(1);
      expect(Math.abs(rects.ribbonSlot!.top - rects.ribbon!.top), "ribbon lines up with its slot").toBeLessThanOrEqual(1);
      expect(Math.abs(rects.topbar!.bottom - rects.topbarSlot!.bottom), "top bar height equals its slot").toBeLessThanOrEqual(1);
      // nothing from the page content shows through between the layers
      expect(rects.ribbonSlot!.top - rects.topbarSlot!.bottom).toBeGreaterThanOrEqual(-1);
      expect(rects.topbar!.left).toBe(0);
      expect(rects.topbar!.right).toBe(vp.width);
      await context.close();
    });
  }
});

test.describe("commodities unified v8 shell — command palette", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("Ctrl+K opens the palette, \"silver\" narrows the results, Esc closes and restores focus to the opener", async ({ page }) => {
    const errors = collectPageErrors(page);
    await acknowledgeDisclaimer(page);
    await routeUniverse(page);
    await gotoReady(page, "/commodities");
    await page.locator("#btnOpenCmd").focus();
    await expect(page.locator("#btnOpenCmd")).toBeFocused();

    await page.keyboard.press("Control+k");
    await expect(palette(page)).toBeVisible();
    await expect(palette(page)).toHaveAttribute("aria-modal", "true");
    await expect(palette(page).locator("input[role='combobox']")).toBeFocused();
    await expect(page.locator("#btnOpenCmd")).toHaveAttribute("aria-expanded", "true");
    const before = await options(page).count();
    expect(before).toBe(26); // 3 views + 23 instruments

    await page.keyboard.type("silver");
    await expect(options(page)).toHaveCount(2);
    expect(await options(page).allInnerTexts()).toEqual([
      expect.stringContaining("Silver"),
      expect.stringContaining("Silver MCX"),
    ]);
    // every visible result is a silver instrument, priced from its canonical row (one print per instrument)
    expect(await option(page, "SILVER").innerText()).toContain("$42.54");
    expect(await option(page, "SILVERMCX").innerText()).toContain("₹1,42,000.00");
    await expect(option(page, "GOLD")).toHaveCount(0);

    await page.keyboard.press("Escape");
    await expect(palette(page)).toHaveCount(0);
    await expect(page.locator("#btnOpenCmd")).toBeFocused();
    await expect(page.locator("#btnOpenCmd")).toHaveAttribute("aria-expanded", "false");
    expect(errors()).toEqual([]);
  });

  test("the palette button opens it; a click on the backdrop closes it; focus never leaves the dialog on Tab", async ({ page }) => {
    await acknowledgeDisclaimer(page);
    await routeUniverse(page);
    await gotoReady(page, "/commodities");
    await page.locator("#btnOpenCmd").click();
    await expect(palette(page)).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(palette(page).locator("input[role='combobox']")).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(palette(page).locator("input[role='combobox']")).toBeFocused();
    await page.mouse.click(5, 5);
    await expect(palette(page)).toHaveCount(0);
  });

  test("Enter on the screener opens the instrument's snippet drawer in place", async ({ page }) => {
    await acknowledgeDisclaimer(page);
    await routeUniverse(page);
    await gotoReady(page, "/commodities/screener");
    await page.keyboard.press("Control+k");
    await page.keyboard.type("gold");
    // "gold" ranks the exact symbol first; ↓ steps to the MCX leg
    await expect(activeOption(page)).toHaveAttribute("data-cmd-id", "GOLD");
    await page.keyboard.press("ArrowDown");
    await expect(activeOption(page)).toHaveAttribute("data-cmd-id", "GOLDMCX");
    await page.keyboard.press("ArrowUp");
    await expect(activeOption(page)).toHaveAttribute("data-cmd-id", "GOLD");
    await expect(palette(page).locator("input[role='combobox']")).toHaveAttribute("aria-activedescendant", /.+/);
    await page.keyboard.press("Enter");
    await expect(palette(page)).toHaveCount(0);
    await expect(page.locator('[data-drawer-for="GOLD"]')).toBeVisible();
    await expect(page.locator('[data-drawer-for="GOLD"]')).toContainText("COMEX:GC:FRONT");
    expect(new URL(page.url()).pathname).toBe("/commodities/screener");
  });

  test("a mouse click on a result behaves like Enter", async ({ page }) => {
    await acknowledgeDisclaimer(page);
    await routeUniverse(page);
    await gotoReady(page, "/commodities/screener");
    await page.locator("#btnOpenCmd").click();
    await option(page, "BRENT").click();
    await expect(page.locator('[data-drawer-for="BRENT"]')).toBeVisible();
  });

  test("Enter from another Commodities route lands on the screener with that row's drawer open", async ({ page }) => {
    await acknowledgeDisclaimer(page);
    await routeUniverse(page);
    await gotoReady(page, "/commodities");
    await page.keyboard.press("Control+k");
    await page.keyboard.type("brent");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/commodities\/screener\?item=BRENT$/);
    await expect(page.locator('[data-drawer-for="BRENT"]')).toBeVisible({ timeout: 10_000 });
  });

  test("Shift+Enter navigates to the instrument's Full Dossier", async ({ page }) => {
    await acknowledgeDisclaimer(page);
    await routeUniverse(page);
    await gotoReady(page, "/commodities/screener");
    await page.keyboard.press("Control+k");
    await page.keyboard.type("gold");
    await page.keyboard.press("Shift+Enter");
    await expect(page).toHaveURL(/\/commodities\/GOLD$/);
    await expect(palette(page)).toHaveCount(0);
    // the top bar follows the route: the breadcrumb names the instrument, the dossier segment is active
    await expect(page.locator("[data-cu-topbar]")).toContainText("Gold Full Dossier");
    await expect(page.locator(".ut-seg a[aria-current='page']")).toHaveText("Gold Full Dossier");
    await expect(page.locator(".ut-back")).toBeVisible();
  });

  test("/commodities/screener?item=BRENT opens BRENT's drawer on load; an unknown id is ignored", async ({ page }) => {
    await acknowledgeDisclaimer(page);
    await routeUniverse(page);
    await gotoReady(page, "/commodities/screener?item=BRENT");
    await expect(page.locator('[data-drawer-for="BRENT"]')).toBeVisible();
    await gotoReady(page, "/commodities/screener?item=NOT-A-SYMBOL");
    await expect(page.locator("[data-drawer-for]")).toHaveCount(0);
  });

  test("Esc inside the palette closes the palette alone — an open drawer behind it stays open", async ({ page }) => {
    await acknowledgeDisclaimer(page);
    await routeUniverse(page);
    await gotoReady(page, "/commodities/screener?item=GOLD");
    await expect(page.locator('[data-drawer-for="GOLD"]')).toBeVisible();
    await page.keyboard.press("Control+k");
    await expect(palette(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(palette(page)).toHaveCount(0);
    await expect(page.locator('[data-drawer-for="GOLD"]')).toBeVisible();
  });

  test("the view results go where they say; an unmatched query shows an honest No matches", async ({ page }) => {
    await acknowledgeDisclaimer(page);
    await routeUniverse(page);
    await gotoReady(page, "/commodities/GOLD");
    await page.keyboard.press("Control+k");
    await page.keyboard.type("zzzz-nothing");
    await expect(palette(page).getByText("No matches")).toBeVisible();
    await expect(options(page)).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Control+k");
    await page.keyboard.type("screener");
    await expect(options(page)).toHaveCount(1);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/commodities\/screener$/);
    // on the screener the ← Screener link is hidden; on the overview it is shown
    await expect(page.locator(".ut-back")).toHaveCount(0);
    await gotoReady(page, "/commodities");
    await expect(page.locator(".ut-back")).toBeVisible();
  });
  test("focus placed on the Jump button before hydration survives the bar's move into its fixed layer", async ({ page }) => {
    await acknowledgeDisclaimer(page);
    await routeUniverse(page);
    // Focus the SERVER-RENDERED button exactly once, the moment it exists —
    // before React hydrates and moves the bar into its fixed portal layer.
    await page.addInitScript(() => {
      const observer = new MutationObserver(() => {
        const button = document.getElementById("btnOpenCmd");
        if (!button) return;
        observer.disconnect();
        button.focus();
      });
      // An init script can run before <html> is parsed: start when the
      // document element exists (never a bare observe(null)).
      const start = () => observer.observe(document.documentElement, { childList: true, subtree: true });
      if (document.documentElement) start();
      else document.addEventListener("readystatechange", start, { once: true });
    });
    await gotoReady(page, "/commodities");
    await expect(page.locator(".cu-topbar.is-fixed")).toBeVisible({ timeout: 20_000 }); // the move has happened
    await page.waitForTimeout(500);
    await expect(page.locator("#btnOpenCmd")).toBeFocused();
  });
  test("focus placed on a ribbon chip before hydration survives the ribbon's move into its fixed layer", async ({ page }) => {
    await acknowledgeDisclaimer(page);
    await routeUniverse(page);
    await page.addInitScript(() => {
      const observer = new MutationObserver(() => {
        const chip = document.querySelector<HTMLElement>('.cu-ribbon [data-select-id="GOLD"]');
        if (!chip) return;
        observer.disconnect();
        chip.focus();
      });
      // An init script can run before <html> is parsed: start when the
      // document element exists (never a bare observe(null)).
      const start = () => observer.observe(document.documentElement, { childList: true, subtree: true });
      if (document.documentElement) start();
      else document.addEventListener("readystatechange", start, { once: true });
    });
    await gotoReady(page, "/commodities");
    await expect(page.locator(".cu-ribbon.is-fixed")).toBeVisible({ timeout: 20_000 }); // the move has happened
    await page.waitForTimeout(500);
    await expect(page.locator('.cu-ribbon [data-select-id="GOLD"]')).toBeFocused();
  });
});
