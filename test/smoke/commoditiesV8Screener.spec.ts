/**
 * Commodities unified v8 — sprint 2 screener (token: commodities-unified-v8-screener).
 *
 * The All-Commodities Screener's v8 desks over `next start`, with
 * /api/commodities/universe routed to a full 23-row fixture (synthetic
 * numbers — the assertions are about the screener's behaviour, never about a
 * market value):
 *   - four preset tabs; the Spreads & Ratios Desk lists the universe's ten
 *     spread definitions with both legs' instrument_ids, hand-checked values,
 *     and UNAVAILABLE + the missing leg's reason;
 *   - the breadth bar counts exactly the visible rows and says "of N filtered";
 *   - one heat tile per filtered row; a tile opens that row's drawer; a
 *     withheld row is a neutral UNAVAILABLE tile;
 *   - the Columns chooser hides a column, persists across reload, resets, and
 *     never reaches the CSV (full 12-column header);
 *   - active chips + Reset all clear a filter, a search and a sort — but
 *     never the saved screens or the column choice;
 *   - the density toggle persists and changes only the table wrapper;
 *   - the drawer's › follows the visible order and is disabled at the ends;
 *     Copy ID reports a real success or an honest failure;
 *   - Add to Compare on two rows shows the tray; the modal (focus trap, Esc)
 *     lists both with units; a cross-currency pair shows the not-comparable
 *     note and the MCX row's disclosed landed-parity lineage;
 *   - the tray floats above the ribbon and below the drawer; the modal above
 *     the drawer and below the command palette;
 *   - exactly one <h1>, zero duplicate ids, zero page errors, none of the
 *     prototype's internal-only UI, and no horizontal overflow at 375.
 */
import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const SCREENER = "/commodities/screener";
const DESKTOP = { width: 1440, height: 900 } as const;
const INTERNAL_ONLY = ["Coder Audit Spec", "AUDIT", "Prototype Schema", "Compare All 3", "vs Competitors"];
const CSV_HEADER = "id,instrument_id,name,scope,group,venue,unit,price,change_pct_1d,status,as_of_ist,spread_anchor";
const GOLD_MCX_FORMULA = "GOLD (USD) USD/oz ÷ 31.1034768 g × 10 g × USD/INR × (1 + 15% duty)";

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
  /** Synthetic implied USD/INR the universe would disclose for a derived row. */
  implied?: number;
}

/** 20 quoted rows (13 up, 7 down, none flat) + 3 withheld rows. */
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
  { id: "GOLDMCX", instrumentId: "MCX:GOLD:FRONT", name: "Gold MCX", group: "Precious Metals", scope: "mcx", unit: "INR / 10g", yahoo: null, price: 124134.1, pct: 0.08, derived: true, benchmark: "GOLD", implied: 80.11 },
  { id: "SILVERMCX", instrumentId: "MCX:SILVER:FRONT", name: "Silver MCX", group: "Precious Metals", scope: "mcx", unit: "INR / kg", yahoo: null, price: 142000, pct: 0.05, derived: true, benchmark: "SILVER", implied: 80.22 },
  { id: "CRUDEOILMCX", instrumentId: "MCX:CRUDEOIL:FRONT", name: "Crude Oil MCX", group: "Energy", scope: "mcx", unit: "INR / bbl", yahoo: null, price: 7500, pct: 1.1, derived: true, benchmark: "WTI", implied: 80.33 },
  { id: "NATGASMCX", instrumentId: "MCX:NATURALGAS:FRONT", name: "Natural Gas MCX", group: "Energy", scope: "mcx", unit: "INR / MMBtu", yahoo: null, price: 251.3, pct: -1.86, derived: true, benchmark: "NATGAS", implied: 80.44 },
  { id: "COPPERMCX", instrumentId: "MCX:COPPER:FRONT", name: "Copper MCX", group: "Base Metals", scope: "mcx", unit: "INR / kg", yahoo: null, price: 1245.5, pct: 9.97, derived: true, benchmark: "COPPER", implied: 80.55 },
  { id: "ALUMCX", instrumentId: "MCX:ALUMINIUM:FRONT", name: "Aluminium MCX", group: "Base Metals", scope: "mcx", unit: "INR / kg", yahoo: null, price: 238.2, pct: -0.9, derived: true, benchmark: "ALUMINUM", implied: 80.66 },
  { id: "ZINCMCX", instrumentId: "MCX:ZINC:FRONT", name: "Zinc MCX", group: "Base Metals", scope: "mcx", unit: "INR / kg", yahoo: null, price: 290.4, pct: 0.3, derived: true, benchmark: "ZINC", implied: 80.77 },
  { id: "LEADMCX", instrumentId: "MCX:LEAD:FRONT", name: "Lead MCX", group: "Base Metals", scope: "mcx", unit: "INR / kg", yahoo: null, price: null, pct: null, derived: true },
  { id: "MENTHAOIL", instrumentId: "MCX:MENTHAOIL:FRONT", name: "Mentha Oil MCX", group: "Agriculture", scope: "mcx", unit: "INR / kg", yahoo: null, price: null, pct: null, derived: true },
];

const ZINC_REASON = "The quote transport returned no observation for this contract.";

function universeRows() {
  return SPECS.map((s) => {
    const quoted = s.price !== null;
    const status = !quoted ? "UNAVAILABLE" : s.derived ? "DERIVED" : "DELAYED";
    const benchmark = s.benchmark ? SPECS.find((x) => x.id === s.benchmark)! : null;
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
      parity: benchmark
        ? {
            kind: "landed_parity",
            benchmark_id: s.benchmark,
            benchmark_instrument_id: benchmark.instrumentId,
            benchmark_usd: benchmark.price,
            unit_conversion: "test conversion",
            duty_pct: s.id === "GOLDMCX" ? 15 : null,
            usd_inr_implied: s.implied ?? null,
            formula: s.id === "GOLDMCX" ? GOLD_MCX_FORMULA : `${s.benchmark} (USD) test conversion × USD/INR`,
          }
        : null,
      unavailable_reason: quoted ? null : s.id === "ZINC" ? ZINC_REASON : "No test observation is served for this row.",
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

async function duplicateIds(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const seen = new Map<string, number>();
    for (const el of Array.from(document.querySelectorAll("[id]"))) seen.set(el.id, (seen.get(el.id) ?? 0) + 1);
    return [...seen.entries()].filter(([, n]) => n > 1).map(([id, n]) => `${id}×${n}`);
  });
}

async function horizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

const tableRows = (page: Page) => page.locator("table.scr-tbl tbody tr[data-open-snippet]");
const drawer = (page: Page) => page.locator(".cu-drawer[data-drawer-for]");
const modal = (page: Page) => page.locator('[role="dialog"][aria-modal="true"][data-cu-compare-modal]');
const stored = (page: Page, key: string) => page.evaluate((k) => localStorage.getItem(k), key);

/** Loads the screener and waits for the ROUTE MOCK to land.
 *  The ISR layout regenerates about a minute after the server starts and then
 *  serves its own evidence-fixture snapshot in the RSC payload — a DIFFERENT
 *  data set that happens to quote Gold at the same $3,588.90. So Gold's price
 *  cannot signal "the mock has landed"; Platinum's can (the mock says
 *  $1,601.20, the server fixture $1,450.90), and every table preset prints it. */
async function ready(page: Page, path = SCREENER) {
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await expect(tableRows(page)).toHaveCount(23, { timeout: 20_000 });
  await expect(page.locator("table.scr-tbl")).toContainText("$1,601.20", { timeout: 20_000 });
}

async function zIndex(page: Page, selector: string): Promise<number> {
  return page.locator(selector).first().evaluate((el) => Number(getComputedStyle(el).zIndex));
}

async function downloadCsv(page: Page): Promise<string> {
  const pending = page.waitForEvent("download");
  await page.locator("[data-export-csv]").click();
  const download = await pending;
  expect(download.suggestedFilename()).toBe("rishi_commodities_screener.csv");
  const path = await download.path();
  expect(path).not.toBeNull();
  return readFileSync(path!, "utf8");
}

test.describe("commodities unified v8 screener — presets, spreads desk, breadth, heat", () => {
  test.use({ viewport: DESKTOP });

  test("four preset tabs; the Spreads & Ratios Desk lists the universe's spread definitions with both legs and honest values", async ({ page }) => {
    const errors = collectPageErrors(page);
    await acknowledgeDisclaimer(page);
    await routeUniverse(page);
    await ready(page);
    await expect(page.locator('[role="tab"][data-vt]')).toHaveText(["Overview", "Performance", "Technicals", "Spreads & Ratios"]);
    await expect(page.locator("h1")).toHaveCount(1);
    // the Performance preset no longer carries the merged spread column
    await page.locator('[data-vt="performance"]').click();
    await expect(page.locator("table.scr-tbl thead")).not.toContainText("Cross-Spread");
    await expect(tableRows(page)).toHaveCount(23);

    await page.locator('[data-vt="spreads"]').click();
    const desk = page.locator("[data-spreads-desk]");
    await expect(desk).toBeVisible();
    await expect(desk.locator("tbody tr")).toHaveCount(10);
    await expect(page.locator("[data-row-count]")).toHaveText("10 spreads · 9 with both legs quoted");
    // the desk is its own view: no filter toolbar, no instrument table
    await expect(page.locator("[data-screener-search]")).toHaveCount(0);
    await expect(tableRows(page)).toHaveCount(0);

    // Gold/Silver — 3588.9 ÷ 42.54 = 84.365 → "84.4 oz" (the universe's own ratio precision)
    const au = desk.locator('[data-spread-key="ratio:GOLD:SILVER"]');
    await expect(au).toContainText("COMEX:GC:FRONT");
    await expect(au).toContainText("COMEX:SI:FRONT");
    await expect(au.locator(".sv8-desk-value")).toHaveText("Gold/Silver 84.4 oz");
    await expect(au.locator("[data-spread-leg='GOLD'] .sv8-leg-price")).toHaveText("$3,588.90 USD / troy oz · USD");
    // Brent − WTI — 90.26 − 80.64 = +$9.62 / bbl
    const bz = desk.locator('[data-spread-key="difference:BRENT:WTI"]');
    await expect(bz).toContainText("ICE:BZ:FRONT");
    await expect(bz).toContainText("NYMEX:CL:FRONT");
    await expect(bz.locator(".sv8-desk-value")).toHaveText("Brent−WTI +$9.62 / bbl");
    // Copper / Gold — 6.026 ÷ 3588.9 = 0.001679 lb/oz
    await expect(desk.locator('[data-spread-key="ratio:COPPER:GOLD"] .sv8-desk-value')).toHaveText("Copper/Gold 0.001679 lb/oz");
    // every spread row names two legs with exchange-prefixed instrument ids
    const keys = ["ratio:GOLD:SILVER", "difference:BRENT:WTI", "ratio:COPPER:GOLD", "parity:GOLDMCX", "parity:SILVERMCX", "parity:CRUDEOILMCX", "parity:NATGASMCX", "parity:COPPERMCX", "parity:ALUMCX", "parity:ZINCMCX"];
    for (const key of keys) {
      await expect(desk.locator(`[data-spread-key="${key}"] .sv8-leg-id`).first()).toHaveText(/^[A-Z]+:[A-Z0-9]+:FRONT$/);
    }
    // the freshness column is the WORSE leg's status label and stamp (both legs share one here)
    await expect(au.locator(".sv8-fresh")).toHaveText("DELAYED · Yahoo Finance · Fri 1 Jan, 03:29 IST");
    // a landed-parity anchor shows the universe's disclosed implied rate, labelled implied, with the disclosed formula
    const gp = desk.locator('[data-spread-key="parity:GOLDMCX"]');
    await expect(gp).toContainText("MCX:GOLD:FRONT");
    await expect(gp.locator(".sv8-desk-value")).toHaveText("USD/INR ≈ 80.11 (implied)");
    await expect(gp.locator(".sv8-desk-formula")).toHaveText(GOLD_MCX_FORMULA);
    // a missing leg → UNAVAILABLE with that leg's own reason, never a one-legged number
    const zn = desk.locator('[data-spread-key="parity:ZINCMCX"]');
    await expect(zn).toHaveAttribute("data-spread-state", "unavailable");
    await expect(zn.locator(".sv8-desk-value")).toHaveText("UNAVAILABLE");
    await expect(zn.locator(".sv8-reason")).toHaveText(`ZINC: ${ZINC_REASON}`);
    await expect(zn).not.toContainText("USD/INR ≈");
    const text = await page.locator("[data-cu-screener]").innerText();
    for (const phrase of INTERNAL_ONLY) expect(text, `"${phrase}" must not ship`).not.toContain(phrase);
    expect(errors()).toEqual([]);
  });

  test("the breadth bar counts exactly the visible rows and says so; one heat tile per row opens that row's drawer", async ({ page }) => {
    await acknowledgeDisclaimer(page);
    await routeUniverse(page);
    await ready(page);
    const stats = page.locator("[data-breadth-text]");
    // All 23: 13 advancing, 7 declining, 0 flat, 3 withheld.
    await expect(stats).toContainText("13 Adv");
    await expect(stats).toContainText("7 Dec");
    await expect(stats).not.toContainText("Flat");
    await expect(stats).toContainText("3 Unavailable");
    await expect(stats).toContainText("of 23 filtered");
    const width = (seg: string) => page.locator(`[data-breadth-seg="${seg}"]`).evaluate((el) => parseFloat((el as HTMLElement).style.width));
    // The DOM serialises an inline percentage to four decimals, so that is the precision available.
    expect(await width("advancing")).toBeCloseTo((13 / 23) * 100, 3);
    expect(await width("declining")).toBeCloseTo((7 / 23) * 100, 3);
    expect(await width("unavailable")).toBeCloseTo((3 / 23) * 100, 3);

    // Energy: WTI +, Brent +, NatGas −, Crude MCX +, NatGas MCX − → 3 / 2 / 0 of 5, and exactly 5 rows.
    await page.locator('[data-flt="Energy"]').click();
    await expect(stats).toContainText("3 Adv");
    await expect(stats).toContainText("2 Dec");
    await expect(stats).toContainText("0 Unavailable");
    await expect(stats).toContainText("of 5 filtered");
    await expect(tableRows(page)).toHaveCount(5);
    await expect(page.locator("[data-heat-id]")).toHaveCount(5);
    await expect(page.locator("[data-heat-group]")).toHaveCount(1);
    await expect(page.locator('[data-heat-group="Energy"] [data-heat-id]')).toHaveCount(5);
    // a search narrows the table and the breadth the same way
    await page.locator("[data-screener-search]").fill("brent");
    await expect(stats).toContainText("1 Adv");
    await expect(stats).toContainText("of 1 filtered");
    await expect(tableRows(page)).toHaveCount(1);
    await expect(page.locator("[data-heat-id]")).toHaveCount(1);
    await page.locator("[data-reset-all]").click();

    // one tile per row, grouped by the four asset groups; a withheld row is a neutral UNAVAILABLE tile
    await expect(page.locator("[data-heat-id]")).toHaveCount(23);
    await expect(page.locator("[data-heat-group]")).toHaveCount(4);
    const zincTile = page.locator('[data-heat-id="ZINC"]');
    await expect(zincTile).toHaveClass(/unavailable/);
    await expect(zincTile).toHaveText(/UNAVAILABLE/);
    await expect(zincTile).toHaveAttribute("aria-label", "Zinc: unavailable — open snippet drawer");
    // buckets follow the prototype's thresholds
    await expect(page.locator('[data-heat-id="COPPER"]')).toHaveClass(/surge/); // +9.97 ≥ 5
    await expect(page.locator('[data-heat-id="GOLD"]')).toHaveClass(/rally/); // +1.56 ≥ 1.5
    await expect(page.locator('[data-heat-id="WTI"]')).toHaveClass(/mild-up/); // +1.1 > 0
    await expect(page.locator('[data-heat-id="SILVER"]')).toHaveClass(/mild-down/); // −0.42 > −1
    await expect(page.locator('[data-heat-id="NATGAS"]')).toHaveClass(/selloff/); // −1.86 ≤ −1
    await expect(page.locator('[data-heat-id="GOLD"] .h-pct')).toHaveText("+1.56%");

    await page.locator('[data-heat-id="SILVER"]').click();
    await expect(drawer(page)).toHaveAttribute("data-drawer-for", "SILVER");
    await expect(drawer(page)).toContainText("COMEX:SI:FRONT");
    await expect(page.locator('[data-heat-id="SILVER"]')).toHaveClass(/is-sel/);
    expect(new URL(page.url()).pathname).toBe(SCREENER);
  });
});

test.describe("commodities unified v8 screener — columns, chips, saved screens, density, CSV", () => {
  test.use({ viewport: DESKTOP });

  test("the Columns chooser hides a column, persists across reload, is per preset, resets, and never reaches the CSV", async ({ page }) => {
    await acknowledgeDisclaimer(page);
    await routeUniverse(page);
    await ready(page);
    await expect(page.locator("table.scr-tbl thead th")).toHaveCount(8);
    await page.locator("[data-columns-toggle]").click();
    await expect(page.locator("[data-columns-toggle]")).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator("[data-col-key]")).toHaveCount(7); // the anchor column is never listed
    await expect(page.locator("[data-col-key='instrument']")).toHaveCount(0);
    await page.locator('[data-col-key="group"]').uncheck();
    await expect(page.locator("table.scr-tbl thead th[data-sort='group']")).toHaveCount(0);
    await expect(page.locator("table.scr-tbl thead th")).toHaveCount(7);
    expect(await stored(page, "rishi_scr_cols_v6")).toContain('"group":false');
    // the CSV still carries the full contract
    const csv = await downloadCsv(page);
    const lines = csv.split("\n");
    expect(lines[0]).toBe(CSV_HEADER);
    expect(lines).toHaveLength(24); // header + 23 rows
    expect(lines[1].match(/","/g)).toHaveLength(11); // 12 quoted fields
    // survives a reload
    await ready(page);
    await expect(page.locator("table.scr-tbl thead th[data-sort='group']")).toHaveCount(0);
    // visibility is per preset: Performance shows all of its own columns
    await page.locator('[data-vt="performance"]').click();
    await expect(page.locator("table.scr-tbl thead th")).toHaveCount(7);
    await page.locator('[data-vt="overview"]').click();
    // Reset columns restores the default
    await page.locator("[data-columns-toggle]").click();
    await page.locator("[data-columns-reset]").click();
    await expect(page.locator("table.scr-tbl thead th[data-sort='group']")).toHaveCount(1);
    expect(await stored(page, "rishi_scr_cols_v6")).not.toContain("false");
    // an outside press closes the chooser
    await page.locator("[data-columns-toggle]").click();
    await page.mouse.click(5, 5);
    await expect(page.locator("[data-columns-toggle]")).toHaveAttribute("aria-expanded", "false");
  });

  test("Reset all clears a filter, a search and a sort — never the saved screens or the column choice", async ({ page }) => {
    await acknowledgeDisclaimer(page);
    await routeUniverse(page);
    await ready(page);
    // a column choice and a saved screen are made first, so Reset all can be seen leaving them alone
    await page.locator("[data-columns-toggle]").click();
    await page.locator('[data-col-key="group"]').uncheck();
    await page.locator('[data-flt="Energy"]').click();
    await page.locator("[data-saved-screen-name]").fill("Energy only");
    await page.locator("[data-saved-screen-save]").click();
    await expect(page.locator("[data-saved-screen]")).toHaveCount(1);
    await expect(page.locator("[data-saved-screen-status]")).toHaveText("Saved “Energy only”.");

    await expect(page.locator("[data-chip='sort']")).toHaveCount(0); // the default sort wears no chip (the Energy filter does)
    await page.locator("[data-screener-search]").fill("brent");
    await page.locator("table.scr-tbl thead th[data-sort='name']").click();
    await expect(page.locator("[data-chip='filter']")).toHaveText(/Filter: Energy/);
    await expect(page.locator("[data-chip='search']")).toHaveText(/Search: “brent”/);
    await expect(page.locator("[data-chip='sort']")).toHaveText(/Sort: Instrument ascending/);
    await expect(tableRows(page)).toHaveCount(1);
    // a chip removes just its own filter: Energy ∩ "brent" → "brent" over all rows is still Brent alone
    await page.locator("[data-chip='filter'] button").click();
    await expect(page.locator("[data-chip='filter']")).toHaveCount(0);
    await expect(page.locator("[data-chip='search']")).toHaveCount(1);
    await expect(tableRows(page)).toHaveCount(1);
    await expect(page.locator('[data-flt="Energy"]')).toHaveAttribute("aria-pressed", "false");

    await page.locator("[data-reset-all]").click();
    await expect(page.locator("[data-screener-search]")).toHaveValue("");
    await expect(tableRows(page)).toHaveCount(23);
    await expect(page.locator("[data-active-chips]")).toHaveCount(0);
    await expect(page.locator("table.scr-tbl thead th[data-sort='chg']")).toHaveAttribute("aria-sort", "descending");
    // … and left the saved screen and the hidden column alone
    await expect(page.locator("[data-saved-screen]")).toHaveCount(1);
    await expect(page.locator("table.scr-tbl thead th[data-sort='group']")).toHaveCount(0);
  });

  test("a saved screen keeps filters + search + sort, applies them back, renders its name as text, and deletes", async ({ page }) => {
    await acknowledgeDisclaimer(page);
    await routeUniverse(page);
    await ready(page);
    const xss = "<img src=x onerror=alert(1)>";
    await page.locator('[data-flt="Energy"]').click();
    await page.locator("[data-screener-search]").fill("crude");
    await page.locator("table.scr-tbl thead th[data-sort='name']").click();
    await expect(tableRows(page)).toHaveCount(3); // Crude Oil WTI, Brent Crude, Crude Oil MCX
    await page.locator("[data-saved-screen-name]").fill(xss);
    await expect(page.locator("[data-saved-screen-name]")).toHaveAttribute("maxlength", "40");
    await page.locator("[data-saved-screen-save]").click();
    await expect(page.locator("[data-saved-screen]")).toHaveCount(1);
    // the name is text, never markup
    await expect(page.locator("[data-saved-screen] img")).toHaveCount(0);
    await expect(page.locator("[data-saved-screen-apply]")).toHaveText(xss);
    expect(JSON.parse((await stored(page, "rishi_scr_presets_v6"))!)).toEqual([{ name: xss, filter: "Energy", query: "crude", sortKey: "name", sortDir: 1 }]);
    // an empty name is refused with an honest message
    await page.locator("[data-reset-all]").click();
    await page.locator("[data-saved-screen-save]").click();
    await expect(page.locator("[data-saved-screen-status]")).toHaveText("Give the screen a name first.");
    await expect(page.locator("[data-saved-screen]")).toHaveCount(1);
    // apply restores exactly what was saved
    await expect(tableRows(page)).toHaveCount(23);
    await page.locator("[data-saved-screen-apply]").click();
    await expect(page.locator('[data-flt="Energy"]')).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("[data-screener-search]")).toHaveValue("crude");
    await expect(page.locator("table.scr-tbl thead th[data-sort='name']")).toHaveAttribute("aria-sort", "ascending");
    await expect(tableRows(page)).toHaveCount(3);
    // delete
    await page.locator(".sv8-screen-del").click();
    await expect(page.locator("[data-saved-screen]")).toHaveCount(0);
    await expect(page.locator("[data-saved-screen-status]")).toHaveText(`Deleted “${xss}”.`);
    expect(await stored(page, "rishi_scr_presets_v6")).toBe("[]");
  });

  test("the density toggle changes only the table wrapper's density and persists", async ({ page }) => {
    await acknowledgeDisclaimer(page);
    await routeUniverse(page);
    await ready(page);
    const wrap = page.locator("[data-screener-scroll]");
    const rowHeight = () => tableRows(page).first().evaluate((el) => el.getBoundingClientRect().height);
    const kpiHeight = () => page.locator("[data-kpi-strip]").evaluate((el) => el.getBoundingClientRect().height);
    await expect(wrap).toHaveAttribute("data-density", "comfortable");
    const comfortable = await rowHeight();
    const kpiBefore = await kpiHeight();
    await page.locator('[data-density-btn="compact"]').click();
    await expect(wrap).toHaveAttribute("data-density", "compact");
    await expect(page.locator('[data-density-btn="compact"]')).toHaveAttribute("aria-pressed", "true");
    const compact = await rowHeight();
    expect(compact).toBeLessThan(comfortable);
    // nothing else on the page moved
    expect(await kpiHeight()).toBe(kpiBefore);
    expect(await stored(page, "rishi_scr_density_v5")).toBe("compact");
    await ready(page);
    await expect(wrap).toHaveAttribute("data-density", "compact");
    await page.locator('[data-density-btn="comfortable"]').click();
    expect(await stored(page, "rishi_scr_density_v5")).toBe("comfortable");
  });

  test("a stored view preference (the preset) survives a reload — the mount-time write never overwrites it", async ({ page }) => {
    // Regression pin: the v4 write effect runs on mount with the defaults; it must
    // stay gated until the stored preference has been read back and applied.
    await page.addInitScript(() => {
      try {
        localStorage.setItem("rishi_commodities_screener_v5", JSON.stringify({ scope: "global", layout: "table", preset: "technicals" }));
      } catch {
        /* persistence is best-effort */
      }
    });
    await acknowledgeDisclaimer(page);
    await routeUniverse(page);
    await ready(page);
    await expect(page.locator('[data-vt="technicals"]')).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("table.scr-tbl thead")).toContainText("SMA20");
    // allow any (wrong) mount-time write a moment to land, then read storage back
    await page.waitForTimeout(400);
    expect(JSON.parse((await stored(page, "rishi_commodities_screener_v5"))!).preset).toBe("technicals");
  });
});

test.describe("commodities unified v8 screener — drawer stepper, Copy ID, compare", () => {
  test.use({ viewport: DESKTOP });

  test("the drawer's › follows the visible order and is disabled at the ends; Copy ID reports a real success", async ({ context, page }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await acknowledgeDisclaimer(page);
    await routeUniverse(page);
    await ready(page);
    const order = await tableRows(page).evaluateAll((els) => els.map((el) => el.getAttribute("data-open-snippet")!));
    expect(order).toHaveLength(23);
    const goldAt = order.indexOf("GOLD");
    await page.locator('[data-open-snippet="GOLD"]').click();
    await expect(drawer(page)).toHaveAttribute("data-drawer-for", "GOLD");
    await expect(page.locator("[data-drawer-position]")).toHaveText(`Row ${goldAt + 1} of 23`);
    await page.locator('[data-drawer-step="next"]').click();
    await expect(drawer(page)).toHaveAttribute("data-drawer-for", order[goldAt + 1]);
    await expect(tableRows(page).nth(goldAt + 1)).toHaveClass(/is-selected/);
    await page.locator('[data-drawer-step="prev"]').click();
    await expect(drawer(page)).toHaveAttribute("data-drawer-for", "GOLD");
    // Copy ID: a real success, and the clipboard holds exactly the instrument_id
    await expect(page.locator("[data-copy-state]")).toHaveAttribute("data-copy-state", "idle");
    await page.locator("[data-drawer-copy]").click();
    await expect(page.locator("[data-copy-state='copied']")).toHaveText("Copied COMEX:GC:FRONT");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("COMEX:GC:FRONT");
    await expect(page.locator("[data-copy-state='failed']")).toHaveCount(0);
    // the ends: the first visible row has no ‹; the last has no › (no wrapping)
    await page.keyboard.press("Escape");
    await page.locator(`[data-open-snippet="${order[0]}"]`).click();
    await expect(page.locator('[data-drawer-position]')).toHaveText("Row 1 of 23");
    await expect(page.locator('[data-drawer-step="prev"]')).toBeDisabled();
    await expect(page.locator('[data-drawer-step="next"]')).toBeEnabled();
    await page.keyboard.press("Escape");
    await page.locator(`[data-open-snippet="${order[22]}"]`).click();
    await expect(page.locator('[data-drawer-position]')).toHaveText("Row 23 of 23");
    await expect(page.locator('[data-drawer-step="prev"]')).toBeEnabled();
    await expect(page.locator('[data-drawer-step="next"]')).toBeDisabled();
  });

  test("Copy ID never claims a false success when the clipboard is unavailable", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: () => Promise.reject(new Error("denied")) } });
    });
    await acknowledgeDisclaimer(page);
    await routeUniverse(page);
    await ready(page);
    await page.locator('[data-open-snippet="BRENT"]').click();
    await page.locator("[data-drawer-copy]").click();
    await expect(page.locator("[data-copy-state='failed']")).toHaveText("Copy failed — select the text");
    await expect(page.locator("[data-copy-state='copied']")).toHaveCount(0);
    // the id itself stays on screen as selectable text
    await expect(drawer(page).locator(".dr-id")).toHaveText("ICE:BZ:FRONT");
  });

  test("Add to Compare on two rows shows the tray; the modal lists both with units; Esc and Tab stay inside it; layers stack correctly", async ({ page }) => {
    const errors = collectPageErrors(page);
    await acknowledgeDisclaimer(page);
    await routeUniverse(page);
    await ready(page);
    await expect(page.locator("[data-compare-tray]")).toHaveCount(0);
    await page.locator('[data-compare-id="GOLD"]').click();
    await expect(page.locator('[data-compare-id="GOLD"]')).toHaveAttribute("aria-pressed", "true");
    // one instrument: the tray shows, the compare button waits for a second
    await expect(page.locator("[data-compare-tray]")).toBeVisible();
    await expect(page.locator("[data-compare-open]")).toBeDisabled();
    await page.locator('[data-compare-id="SILVER"]').click();
    await expect(page.locator("[data-compare-pill]")).toHaveCount(2);
    await expect(page.locator("[data-compare-pill='GOLD']")).toContainText("Gold");
    await expect(page.locator("[data-compare-open]")).toBeEnabled();
    // the compare click did not open the row's drawer
    await expect(drawer(page)).toHaveCount(0);

    // layering: the tray floats above the ribbon layer and below the drawer backdrop
    expect(await zIndex(page, ".cmp-tray")).toBeGreaterThan(await zIndex(page, ".cu-ribbon.is-fixed"));
    await page.locator('[data-open-snippet="WTI"]').click();
    const drawerZ = await zIndex(page, ".cu-drawer");
    expect(drawerZ).toBe(121);
    expect(await zIndex(page, ".cmp-tray")).toBeLessThan(await zIndex(page, ".cu-drawer-backdrop"));
    await page.keyboard.press("Escape");
    await expect(drawer(page)).toHaveCount(0);

    await page.locator("[data-compare-open]").click();
    await expect(modal(page)).toBeVisible();
    expect(await zIndex(page, ".cmp-backdrop")).toBeGreaterThan(drawerZ);
    await expect(modal(page).locator("h2")).toHaveText("Side-by-Side Commodity Comparison");
    await expect(modal(page).locator("[data-compare-col]")).toHaveCount(2);
    await expect(modal(page).locator("[data-compare-col='GOLD']")).toContainText("Gold");
    await expect(modal(page).locator("[data-compare-col='SILVER']")).toContainText("Silver");
    // every compared value carries its unit and currency
    const priceCells = modal(page).locator("[data-compare-row='price'] td");
    await expect(priceCells.nth(1)).toContainText("$3,588.90");
    await expect(priceCells.nth(1)).toContainText("USD / troy oz · USD");
    await expect(priceCells.nth(2)).toContainText("$42.54");
    await expect(priceCells.nth(2)).toContainText("USD / troy oz · USD");
    await expect(modal(page).locator("[data-compare-row='change1d'] td").nth(1)).toContainText("% · USD");
    await expect(modal(page).locator("[data-compare-row='instrumentId'] td").nth(1)).toHaveText("COMEX:GC:FRONT");
    // same unit → the comparable note, and no ratio of the two prices anywhere
    await expect(modal(page).locator("[data-compare-note='comparable']")).toContainText("USD / troy oz");
    await expect(modal(page).locator("[data-compare-note='not-comparable']")).toHaveCount(0);
    expect(await modal(page).innerText()).not.toContain("÷");
    // focus trap: Tab and Shift+Tab never leave the dialog
    await expect(page.locator("[data-compare-close]")).toBeFocused();
    await page.keyboard.press("Tab");
    expect(await modal(page).evaluate((el) => el.contains(document.activeElement))).toBe(true);
    await page.keyboard.press("Shift+Tab");
    expect(await modal(page).evaluate((el) => el.contains(document.activeElement))).toBe(true);
    // the command palette opens above the modal and closes alone
    await page.keyboard.press("Control+k");
    await expect(page.locator("[data-cu-command-palette]")).toBeVisible();
    expect(await zIndex(page, ".cp-backdrop")).toBeGreaterThan(await zIndex(page, ".cmp-backdrop"));
    await page.keyboard.press("Escape");
    await expect(page.locator("[data-cu-command-palette]")).toHaveCount(0);
    await expect(modal(page)).toBeVisible();
    // Esc closes the modal alone and returns focus to its opener; the tray stays
    await page.keyboard.press("Escape");
    await expect(modal(page)).toHaveCount(0);
    await expect(page.locator("[data-compare-open]")).toBeFocused();
    await expect(page.locator("[data-compare-pill]")).toHaveCount(2);
    expect(errors()).toEqual([]);
  });

  test("a cross-currency pair shows the not-comparable note and the MCX row's disclosed lineage instead of a ratio; Clear all empties the tray", async ({ page }) => {
    await acknowledgeDisclaimer(page);
    await routeUniverse(page);
    await ready(page);
    await page.locator('[data-compare-id="GOLD"]').click();
    await page.locator('[data-compare-id="GOLDMCX"]').click();
    await page.locator("[data-compare-open]").click();
    await expect(modal(page)).toBeVisible();
    const note = modal(page).locator("[data-compare-note='not-comparable']");
    await expect(note).toContainText("Raw values are not comparable");
    await expect(note).toContainText("USD / troy oz, INR / 10g");
    await expect(note).toContainText("No cross-unit conversion is computed");
    await expect(modal(page).locator("[data-compare-note='comparable']")).toHaveCount(0);
    const priceCells = modal(page).locator("[data-compare-row='price'] td");
    await expect(priceCells.nth(1)).toContainText("$3,588.90");
    await expect(priceCells.nth(1)).toContainText("USD / troy oz · USD");
    await expect(priceCells.nth(2)).toContainText("₹1,24,134.10");
    await expect(priceCells.nth(2)).toContainText("INR / 10g · INR");
    // the lineage row: the MCX column carries the disclosed formula and benchmark; the observed column says it has none
    const lineage = modal(page).locator("[data-compare-row='parity'] td");
    await expect(lineage.nth(1)).toHaveText("Observed quote — no landed-parity lineage.");
    await expect(lineage.nth(2)).toContainText(GOLD_MCX_FORMULA);
    await expect(lineage.nth(2)).toContainText("COMEX:GC:FRONT $3,588.90 USD") // printed like every other price (grouped, two decimals);
    await expect(lineage.nth(2)).toContainText("Implied USD/INR 80.11");
    // no ratio of the two prices appears anywhere in the modal
    expect(await modal(page).innerText()).not.toContain("÷ ₹");
    // Clear all empties the tray
    await page.keyboard.press("Escape");
    await expect(modal(page)).toHaveCount(0);
    await page.locator("[data-compare-clear]").click();
    await expect(page.locator("[data-compare-tray]")).toHaveCount(0);
    await expect(page.locator('[data-compare-id="GOLD"]')).toHaveAttribute("aria-pressed", "false");
  });

  test("the drawer's Add to Compare / Remove drives the same tray; a full tray refuses a fourth instrument", async ({ page }) => {
    await acknowledgeDisclaimer(page);
    await routeUniverse(page);
    await ready(page);
    await page.locator('[data-open-snippet="WTI"]').click();
    await expect(page.locator("[data-drawer-compare]")).toHaveAttribute("data-compare-state", "out");
    await page.locator("[data-drawer-compare]").click();
    await expect(page.locator("[data-drawer-compare]")).toHaveAttribute("data-compare-state", "in");
    await expect(page.locator("[data-drawer-compare]")).toHaveText("Remove from Compare");
    await expect(page.locator("[data-compare-pill='WTI']")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await page.locator('[data-compare-id="BRENT"]').click();
    await page.locator('[data-compare-id="NATGAS"]').click();
    await expect(page.locator("[data-compare-pill]")).toHaveCount(3);
    await expect(page.locator('[data-compare-id="COPPER"]')).toBeDisabled();
    await expect(page.locator("[data-compare-tray]")).toContainText("The tray holds at most 3 instruments.");
    await page.locator("[data-compare-pill='NATGAS'] button").click();
    await expect(page.locator("[data-compare-pill]")).toHaveCount(2);
    await page.locator('[data-open-snippet="BRENT"]').click();
    await expect(page.locator("[data-drawer-compare]")).toHaveAttribute("data-compare-state", "in");
    await page.locator("[data-drawer-compare]").click();
    await expect(page.locator("[data-compare-pill='BRENT']")).toHaveCount(0);
  });
});

test.describe("commodities unified v8 screener — layout contract", () => {
  test("desktop: sticky header row and a frozen anchor column (name + instrument_id); zero duplicate ids", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await acknowledgeDisclaimer(page);
    await routeUniverse(page);
    await ready(page);
    expect(await duplicateIds(page)).toEqual([]);
    await expect(page.locator("h1")).toHaveCount(1);
    const positions = await page.evaluate(() => {
      const pos = (sel: string) => getComputedStyle(document.querySelector(sel)!).position;
      return { anchorTh: pos("table.scr-tbl thead th.anchor"), anchorTd: pos("table.scr-tbl tbody td.anchor"), otherTh: pos("table.scr-tbl thead th:nth-child(2)") };
    });
    expect(positions).toEqual({ anchorTh: "sticky", anchorTd: "sticky", otherTh: "sticky" });
    const anchor = tableRows(page).first().locator("td.anchor");
    await expect(anchor.locator(".sym-name")).toHaveText(/^\s*[A-Z]/i);
    await expect(anchor.locator(".sym-id")).toHaveText(/^[A-Z]+:[A-Z0-9]+:FRONT$/);
    // the bounded scroll region is a named, keyboard-reachable region
    await expect(page.locator("[data-screener-scroll]")).toHaveAttribute("role", "region");
    await expect(page.locator("[data-screener-scroll]")).toHaveAttribute("tabindex", "0");
    await page.locator("[data-screener-scroll]").focus();
    await expect(page.locator("[data-screener-scroll]")).toBeFocused();
  });

  test("375px: the frozen column is released, nothing overflows the page, and every v8 desk fits", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.setViewportSize({ width: 375, height: 740 });
    await acknowledgeDisclaimer(page);
    await routeUniverse(page);
    await ready(page);
    expect(await page.locator("table.scr-tbl tbody td.anchor").first().evaluate((el) => getComputedStyle(el).position)).toBe("static");
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(1);
    // filters + chips + saved screen + density + columns chooser
    await page.locator('[data-flt="Energy"]').click();
    await page.locator("[data-screener-search]").fill("b");
    await page.locator("[data-saved-screen-name]").fill("narrow");
    await page.locator("[data-saved-screen-save]").click();
    await page.locator('[data-density-btn="compact"]').click();
    await page.locator("[data-columns-toggle]").click();
    await expect(page.locator("[data-col-key]").first()).toBeVisible();
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(1);
    await page.locator("[data-columns-toggle]").click();
    // clear the narrow filters (they hide Gold), then tray + modal
    await page.locator("[data-reset-all]").click();
    await expect(tableRows(page)).toHaveCount(23);
    await page.locator('[data-compare-id="GOLD"]').click();
    await page.locator('[data-compare-id="GOLDMCX"]').click();
    await expect(page.locator("[data-compare-tray]")).toBeVisible();
    const tray = await page.locator(".cmp-tray").evaluate((el) => ({ left: el.getBoundingClientRect().left, right: el.getBoundingClientRect().right }));
    expect(tray.left).toBeGreaterThanOrEqual(0);
    expect(tray.right).toBeLessThanOrEqual(375);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(1);
    await page.locator("[data-compare-open]").click();
    await expect(modal(page)).toBeVisible();
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(1);
    const box = await modal(page).evaluate((el) => ({ left: el.getBoundingClientRect().left, right: el.getBoundingClientRect().right }));
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(375);
    await page.keyboard.press("Escape");
    await expect(modal(page)).toHaveCount(0);
    // the spreads desk
    await page.locator('[data-vt="spreads"]').click();
    await expect(page.locator("[data-spreads-desk] tbody tr")).toHaveCount(10);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(1);
    expect(await duplicateIds(page)).toEqual([]);
    expect(errors()).toEqual([]);
  });
});
