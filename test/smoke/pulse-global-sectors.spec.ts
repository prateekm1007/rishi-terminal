import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/**
 * [pulse-global-sectors] — the owner-directed verification pass (2027-01-01)
 * on the rebuilt Global and Sectors panes of the six-tab Market Pulse.
 *
 * Two legs, per the owner directive:
 *
 * 1. TICKER PARITY (§1): the Global tab's World/Crypto/Forex numbers for
 *    the shell-ticker symbols must match the shell's top TickerStrip for
 *    the same snapshot — one source, identical values. Both quote lanes
 *    (/api/prices for the pulse's snapshot, /api/prices/batch for the
 *    shell ticker) are fulfilled from ONE fixed observation set, so the
 *    assertion exercises the two real render paths (tickerRowFace vs the
 *    broadsheet card faces) agreeing on the same source numbers.
 *
 * 2. AXE WCAG 2.2 AA + screenshots: the Global tab and all three
 *    sub-views (World, Crypto, Forex) plus the Sectors tab, in light AND
 *    dark themes, at 1440px AND 390px. A violation is a defect — FIX it,
 *    never waive it (the ENG-4 contract; no exclusions). Screenshots land
 *    in docs/evidence/round-pulse-global-sectors/screenshots/.
 *
 * The mocks are HONEST test fixtures (clearly non-production values,
 * deterministic timestamps) — they exist so the parity and a11y legs run
 * against populated real components, not keyless-local "—" states.
 */

const WCAG_AA_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag22aa"];
const SHOT_DIR = "docs/evidence/round-pulse-global-sectors/screenshots";

/** ONE observation set — the single source both quote lanes are fulfilled
 *  from (the parity rule: one source, identical values). */
const OBSERVED_AT = "2027-01-01T02:30:00.000Z";
interface Obs {
  price: number;
  pct: number | null;
  status: "LIVE" | "CACHED";
}
const OBS: Record<string, Obs> = {
  NIFTY50: { price: 25250.5, pct: 0.85, status: "CACHED" },
  SENSEX: { price: 82100.1, pct: 0.65, status: "CACHED" },
  BANK_NIFTY: { price: 62900.75, pct: 0.42, status: "CACHED" },
  SPX: { price: 7300.12, pct: 0.55, status: "CACHED" },
  DJI: { price: 49500.34, pct: -0.42, status: "CACHED" },
  IXIC: { price: 24400.56, pct: -0.61, status: "CACHED" },
  DAX: { price: 26550.78, pct: 0.31, status: "CACHED" },
  FTSE: { price: 10950.9, pct: 0.12, status: "CACHED" },
  HSI: { price: 22700.66, pct: 0.19, status: "CACHED" },
  BTC: { price: 49500.25, pct: 1.25, status: "CACHED" },
  ETH: { price: 1600.4, pct: 1.75, status: "CACHED" },
  SOL: { price: 60.35, pct: 1.42, status: "CACHED" },
  GOLD: { price: 3590.8, pct: 1.1, status: "CACHED" },
  SILVER: { price: 42.1, pct: 4.2, status: "CACHED" },
  WTI: { price: 80.2, pct: 5.1, status: "CACHED" },
  "USD/INR": { price: 93.45, pct: -0.12, status: "CACHED" },
  // crypto roster beyond the ticker
  BNB: { price: 462.1, pct: 1.0, status: "CACHED" },
  ADA: { price: 0.125, pct: 0.8, status: "CACHED" },
  AVAX: { price: 5.6, pct: 0.4, status: "CACHED" },
  DOT: { price: 0.53, pct: 0.1, status: "CACHED" },
  POL: { price: 0.065, pct: -1.5, status: "CACHED" },
  LINK: { price: 7.5, pct: 0.6, status: "CACHED" },
  UNI: { price: 4.85, pct: 0.3, status: "CACHED" },
  AAVE: { price: 95.1, pct: 1.9, status: "CACHED" },
  SKY: { price: 0.045, pct: -1.6, status: "CACHED" },
  // forex roster beyond the ticker — two rows carry NO disclosed change
  // (the honest "—" path the parity rule demands, never a guessed 0%)
  "EUR/USD": { price: 1.0525, pct: -0.5, status: "LIVE" },
  "GBP/USD": { price: 1.2655, pct: -0.25, status: "LIVE" },
  "USD/JPY": { price: 162.1, pct: null, status: "CACHED" },
  "EUR/INR": { price: 98.8, pct: -0.3, status: "CACHED" },
  "GBP/INR": { price: 118.6, pct: -0.15, status: "CACHED" },
  "JPY/INR": { price: 0.5725, pct: -0.28, status: "CACHED" },
  "AUD/USD": { price: 0.647, pct: 0.05, status: "LIVE" },
  "NZD/USD": { price: 0.5315, pct: -0.48, status: "LIVE" },
  "USD/CHF": { price: 0.869, pct: null, status: "CACHED" },
};

function quoteEntry(o: Obs) {
  return {
    price: o.price,
    change: null,
    changePercent24h: o.pct,
    status: o.status,
    source: "testwire",
    observedAt: OBSERVED_AT,
    lastUpdated: OBSERVED_AT,
  };
}

/** Seed the customer states (disclaimer accepted, chosen theme) before
 *  any page script runs — the DEMO-6 / theme-bootstrap patterns. */
async function seed(page: Page, theme: "emerald-light" | "emerald-dark") {
  await page.addInitScript(
    ([d, t]) => {
      try {
        window.localStorage.setItem("rishi_disclaimer_v2", "accepted");
        window.localStorage.setItem("rishi.theme", t as string);
      } catch {
        /* storage unavailable — the modal mounts and the legs fail loudly */
      }
    },
    ["accepted", theme] as const,
  );
}

/** Install the ONE-source quote mocks: both /api/prices (the pulse's
 *  snapshot) and /api/prices/batch (the shell ticker) are fulfilled from
 *  the same OBS set, plus the aggregates/breadth wires the panes read. */
async function mockOneSnapshot(page: Page) {
  const snapshot: Record<string, ReturnType<typeof quoteEntry>> = {};
  for (const [sym, o] of Object.entries(OBS)) snapshot[sym] = quoteEntry(o);

  await page.route(/\/api\/prices\?symbols=/, (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(snapshot) }),
  );
  await page.route(/\/api\/prices\/batch/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ prices: snapshot }),
    }),
  );
  await page.route(/\/api\/crypto\/analytics/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        global: {
          totalMarketCapUsd: 1_790_000_000_000,
          totalVolume24hUsd: 559_800_000_000,
          btcDominancePct: 55.56,
          asOf: OBSERVED_AT,
          source: "testmetrics",
        },
        fearGreed: { value: 19, classification: "Extreme Fear", asOf: OBSERVED_AT, yesterday: 10, lastWeek: 28, lastMonth: 40, source: "testmetrics" },
        coins: {
          BTC: { rsi14: 43.1, volume24h: 25_000_000_000, marketCap: 980_000_000_000 },
          ETH: { rsi14: 46.2, volume24h: 12_000_000_000, marketCap: 190_000_000_000 },
          BNB: { rsi14: 44.8, volume24h: 1_800_000_000, marketCap: 66_000_000_000 },
          SOL: { rsi14: 47.5, volume24h: 2_100_000_000, marketCap: 30_000_000_000 },
          ADA: { rsi14: 45.9, volume24h: 400_000_000, marketCap: 4_400_000_000 },
          AVAX: { rsi14: 44.2, volume24h: 350_000_000, marketCap: 2_300_000_000 },
          DOT: { rsi14: 42.7, volume24h: 180_000_000, marketCap: 800_000_000 },
          POL: { rsi14: 41.3, volume24h: 120_000_000, marketCap: 700_000_000 },
          LINK: { rsi14: 48.4, volume24h: 300_000_000, marketCap: 4_000_000_000 },
          UNI: { rsi14: 49.1, volume24h: 210_000_000, marketCap: 2_900_000_000 },
          AAVE: { rsi14: 52.2, volume24h: 240_000_000, marketCap: 1_400_000_000 },
          SKY: { rsi14: 38.9, volume24h: 90_000_000, marketCap: 450_000_000 },
        },
        servedAt: OBSERVED_AT,
      }),
    }),
  );
  // breadth: 10 sector rows + the NIFTY 50 benchmark + constituent counts
  const sector = (name: string, last: number, chg: number) => ({
    sector: name,
    last,
    open: last * 0.995,
    high: last * 1.004,
    low: last * 0.993,
    prevClose: last / (1 + chg / 100),
    changePct: chg,
  });
  await page.route(/\/api\/pulse\/breadth/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        sectors: [
          sector("NIFTY 50", 25250.5, 0.85),
          sector("Metal", 11298.2, 2.15),
          sector("Realty", 934.55, 1.98),
          sector("Auto", 28129.65, 1.46),
          sector("Energy", 36065.6, 1.17),
          sector("FMCG", 47206.85, 1.12),
          sector("IT", 32097.05, 1.09),
          sector("Midcap", 60870.75, 0.75),
          sector("Infra", 9164.65, 0.57),
          sector("Banking", 62959.55, 0.49),
          sector("Pharma", 31290.4, -1.05),
        ],
        equityBreadth: { advances: 36, declines: 14, unchanged: 0 },
        breadth: { advances: 36, declines: 14, unchanged: 0, unknown: 0, advanceDeclineRatio: 2.57 },
        generatedAt: OBSERVED_AT,
        allIndices: [],
      }),
    }),
  );
}

/** Parse a rendered price/change face into a number — "▲ 0.85%" → 0.85,
 *  "▼ 0.42%" → -0.42, "$49,500.25" → 49500.25, "—" → null. */
function parseFace(text: string): number | null {
  const t = text.replace(/[$,\s]/g, "");
  if (t === "—" || t === "") return null;
  const m = t.match(/^(▲|▼|–|−|-|\+)?(-?\d+(?:\.\d+)?)/);
  if (!m) return null;
  const v = Number(m[2]);
  if (!Number.isFinite(v)) return null;
  if (m[1] === "▼" || m[1] === "−" || m[1] === "–" || m[1] === "-") return -v;
  return v;
}

async function scan(page: Page) {
  await page.waitForTimeout(1_200); // the hydration settle beat (E6-08 pattern)
  return new AxeBuilder({ page }).withTags(WCAG_AA_TAGS).analyze();
}

function assertClean(
  route: string,
  state: string,
  violations: Awaited<ReturnType<AxeBuilder["analyze"]>>["violations"],
) {
  const summary = violations
    .map(
      (v) =>
        `${v.id} [${v.impact ?? "none"}] x${v.nodes.length} — ${v.help}` +
        `\n      e.g. ${v.nodes[0]?.target.join(" ") ?? "(no target)"}`,
    )
    .join("\n    ");
  expect(
    violations,
    `axe found ${violations.length} violation kinds on ${route} (${state}):\n    ${summary}`,
  ).toEqual([]);
}

test.describe("[pulse-global-sectors] ticker parity — one source, identical values", () => {
  for (const theme of ["emerald-light", "emerald-dark"] as const) {
    test(`Global matches the shell ticker for every overlap symbol (${theme})`, async ({ page }) => {
      await seed(page, theme);
      await mockOneSnapshot(page);
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto("/pulse?tab=global", { waitUntil: "domcontentloaded" });

      // settle gate: both lanes must have RENDERED their numbers before
      // any comparison (a read while either still shows the honest "—"
      // would compare nulls — that masks a real parity break).
      await expect
        .poll(async () => (await page.locator('[data-ticker-symbol="NIFTY50"] .shell-ticker-val').first().innerText()).trim())
        .not.toBe("—");
      await expect
        .poll(async () => (await page.locator('.pb-index-card[data-sym="NIFTY50"] [data-price]').first().innerText()).trim())
        .not.toBe("—");

      // the shell ticker renders from the batch mock; the world cards
      // render from the pulse's snapshot mock — the SAME OBS set.
      const tickerFace = (sym: string, cls: string) =>
        page.locator(`[data-ticker-symbol="${sym}"] .shell-ticker-${cls}`).first().innerText();

      for (const sym of ["NIFTY50", "SENSEX", "SPX", "DJI", "IXIC", "DAX", "FTSE", "HSI"] as const) {
        const card = page.locator(`.pb-index-card[data-sym="${sym}"]`).first();
        await expect(card).toBeVisible({ timeout: 15_000 });
        const cardPrice = parseFace(await card.locator("[data-price]").innerText());
        const tickerPrice = parseFace(await tickerFace(sym, "val"));
        expect(cardPrice, `${sym}: Global card price vs ticker value`).toBe(tickerPrice);
        expect(cardPrice, `${sym}: the OBS price must render (not the honest dash)`).toBe(OBS[sym].price);
        const cardChg = parseFace(await card.locator(".pb-index-chg").innerText());
        const tickerChg = parseFace(await tickerFace(sym, "chg"));
        expect(cardChg, `${sym}: Global card change vs ticker change`).toBe(tickerChg);
      }

      // the crypto sub-view: BTC/ETH/SOL rows must agree with the ticker too
      await page.locator(".pb-sub-nav").getByRole("tab", { name: /Crypto \(/ }).click();
      await expect
        .poll(async () => (await page.locator('tr[data-sym="BTC"] [data-price]').first().innerText()).trim())
        .not.toBe("—");
      for (const sym of ["BTC", "ETH", "SOL"] as const) {
        const row = page.locator(`tr[data-sym="${sym}"]`).first();
        await expect(row).toBeVisible({ timeout: 15_000 });
        const rowPrice = parseFace(await row.locator("[data-price]").innerText());
        const tickerPrice = parseFace(await page.locator(`[data-ticker-symbol="${sym}"] .shell-ticker-val`).first().innerText());
        expect(rowPrice, `${sym}: crypto row price vs ticker value`).toBe(tickerPrice);
      }

      // the forex sub-view: USD/INR is in the directive's parity set but
      // NOT in the shell's TICKER_SYMS (15 symbols carry no USD/INR), so
      // its parity rule reads "renders the pulse's snapshot value" — the
      // one source — asserted directly. GOLD/SILVER/WTI/BANK NIFTY render
      // no number on the Global tab (ticker-only symbols), so no Global
      // number can diverge from the ticker for them either.
      await page.locator(".pb-sub-nav").getByRole("tab", { name: /Forex \(/ }).click();
      await expect
        .poll(async () => (await page.locator(".pb-kpi-cell").filter({ hasText: "USD / INR" }).locator(".pb-kpi-val").first().innerText()).trim())
        .not.toBe("—");
      const usdInr = parseFace(
        await page.locator(".pb-kpi-cell").filter({ hasText: "USD / INR" }).locator(".pb-kpi-val").innerText(),
      );
      expect(usdInr, "USD/INR KPI must render the pulse's snapshot value").toBe(OBS["USD/INR"].price);
    });
  }
});

test.describe("[pulse-global-sectors] axe WCAG 2.2 AA + screenshots (light/dark × 1440/390)", () => {
  const COMBOS = [
    { theme: "emerald-light", w: 1440, h: 900 },
    { theme: "emerald-light", w: 390, h: 844 },
    { theme: "emerald-dark", w: 1440, h: 900 },
    { theme: "emerald-dark", w: 390, h: 844 },
  ] as const;

  for (const { theme, w, h } of COMBOS) {
    test(`axe + screenshot: ${theme} @ ${w}px (world, crypto, forex, sectors)`, async ({ page }) => {
      await seed(page, theme);
      await mockOneSnapshot(page);
      await page.setViewportSize({ width: w, height: h });

      await page.goto("/pulse?tab=global", { waitUntil: "domcontentloaded" });
      await expect
        .poll(async () => (await page.locator('.pb-index-card[data-sym="NIFTY50"] [data-price]').first().innerText()).trim())
        .not.toBe("—");
      assertClean("/pulse?tab=global", `world sub-view, ${theme} @ ${w}`, (await scan(page)).violations);
      await page.screenshot({ path: `${SHOT_DIR}/global-world-${theme}-${w}.png`, fullPage: false });

      await page.locator(".pb-sub-nav").getByRole("tab", { name: /Crypto \(/ }).click();
      await expect(page.locator('tr[data-sym="BTC"]').first()).toBeVisible({ timeout: 15_000 });
      assertClean("/pulse?tab=global", `crypto sub-view, ${theme} @ ${w}`, (await scan(page)).violations);
      await page.screenshot({ path: `${SHOT_DIR}/global-crypto-${theme}-${w}.png`, fullPage: false });

      await page.locator(".pb-sub-nav").getByRole("tab", { name: /Forex \(/ }).click();
      await expect(page.locator(".pb-table").first()).toBeVisible({ timeout: 15_000 });
      assertClean("/pulse?tab=global", `forex sub-view, ${theme} @ ${w}`, (await scan(page)).violations);
      await page.screenshot({ path: `${SHOT_DIR}/global-forex-${theme}-${w}.png`, fullPage: false });

      await page.goto("/pulse?tab=sectors", { waitUntil: "domcontentloaded" });
      await expect
        .poll(async () => (await page.locator(".pb-bench-row").first().innerText()).trim())
        .not.toBe("");
      assertClean("/pulse?tab=sectors", `sectors tab, ${theme} @ ${w}`, (await scan(page)).violations);
      await page.screenshot({ path: `${SHOT_DIR}/sectors-${theme}-${w}.png`, fullPage: false });
    });
  }
});
