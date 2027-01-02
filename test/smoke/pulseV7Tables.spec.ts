import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

/**
 * [pulse-v7-tables-explorers] — the verification gate for the v7 tables &
 * explorers on Market Pulse (owner directive, 2027-01-01; the repo's axe
 * pattern is test/smoke/pulseShell6Tab.spec.ts / E6-08).
 *
 * Contract (E6-08, unchanged): every surface this token upgrades — Global
 * (its three sub-views), Sectors, Macro & Brief, Block Deals and Evidence —
 * scans CLEAN under axe-core for the WCAG 2.0/2.1/2.2 A+AA rule sets, in
 * BOTH shell themes, at BOTH the 1440px desk and the 390px mobile viewport,
 * with no horizontal overflow at 390px. A violation is a defect — FIX it,
 * never waive it (no exclusions).
 *
 * The explorer behaviours (baseline toggle, spotlight, search + Clear,
 * return mode, keyboard sort, FX presets, evidence pills + deep link) run
 * against DETERMINISTIC route fixtures shaped like the live wires, so the
 * legs assert the computation and never a fetch race. Every figure in the
 * fixtures is a test input — none is the designer file's exemplar.
 *
 * The screenshot legs are EVIDENCE ARTIFACTS, not a pass/fail gate: they only
 * register when PULSE_V7T_SHOTS=1 (the round's verification run writes
 * docs/evidence/round-pulse-v7-tables-explorers/screenshots/).
 */
const WCAG_AA_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

const SURFACES = [
  ["global", "/pulse?tab=global"],
  ["global-crypto", "/pulse?tab=global&sub=crypto"],
  ["global-forex", "/pulse?tab=global&sub=forex"],
  ["sectors", "/pulse?tab=sectors"],
  ["macro", "/pulse?tab=macro"],
  ["deals", "/pulse?tab=deals"],
  ["evidence", "/pulse?tab=evidence"],
] as const;

const THEMES = [
  ["emerald-light", "light"],
  ["emerald-dark", "dark"],
] as const;

const VIEWPORTS = [
  ["1440", { width: 1440, height: 900 }],
  ["390", { width: 390, height: 844 }],
] as const;

const SHOT_DIR = join(process.cwd(), "docs", "evidence", "round-pulse-v7-tables-explorers", "screenshots");
const SHOTS = process.env.PULSE_V7T_SHOTS === "1";

// ── deterministic fixtures (shaped like the live wires) ─────────────────────

const AT = "2026-12-31T10:15:00.000Z";
const QUOTES: Record<string, Record<string, unknown>> = {
  NIFTY50: { price: 24310.55, change: 121.1, changePercent24h: 0.5, status: "CACHED", source: "nse", observedAt: AT },
  SENSEX: { price: 80210.4, change: 319.2, changePercent24h: 0.4, status: "CACHED", source: "nse", observedAt: AT },
  BANK_NIFTY: { price: 52100.1, change: 100.2, changePercent24h: 0.19, status: "CACHED", source: "nse", observedAt: AT },
  SPX: { price: 6120.4, change: -37.0, changePercent24h: -0.6, status: "CACHED", source: "yahoo", observedAt: "2026-12-31T21:30:00.000Z" },
  DJI: { price: 44100.2, change: -221.6, changePercent24h: -0.5, status: "CACHED", source: "yahoo", observedAt: "2026-12-31T21:30:00.000Z" },
  IXIC: { price: 20110.7, change: -141.6, changePercent24h: -0.7, status: "CACHED", source: "yahoo", observedAt: "2026-12-31T21:30:00.000Z" },
  DAX: { price: 20210.3, change: 40.4, changePercent24h: 0.2, status: "CACHED", source: "yahoo", observedAt: "2026-12-30T14:30:00.000Z" },
  FTSE: { price: 8270.6, change: 8.3, changePercent24h: 0.1, status: "CACHED", source: "yahoo", observedAt: "2026-12-30T16:35:00.000Z" },
  HSI: { price: 20400.9, change: -40.9, changePercent24h: -0.2, status: "CACHED", source: "yahoo", observedAt: "2026-12-31T08:15:00.000Z" },
  WTI: { price: 71.2, change: 1.67, changePercent24h: 2.4, status: "CACHED", source: "yahoo", observedAt: "2026-12-31T21:35:00.000Z" },
  SILVER: { price: 31.4, change: 0.34, changePercent24h: 1.1, status: "CACHED", source: "yahoo", observedAt: "2026-12-31T21:35:00.000Z" },
  GOLD: { price: 2710.5, change: 16.2, changePercent24h: 0.6, status: "CACHED", source: "yahoo", observedAt: "2026-12-31T21:35:00.000Z" },
  BTC: { price: 68400, change: 610, changePercent24h: 0.9, status: "CACHED", source: "coingecko", observedAt: "2026-12-31T21:30:00.000Z" },
  ETH: { price: 3520.4, change: 48.6, changePercent24h: 1.4, status: "CACHED", source: "coingecko", observedAt: "2026-12-31T21:30:00.000Z" },
  SOL: { price: 190.2, change: -0.57, changePercent24h: -0.3, status: "CACHED", source: "coingecko", observedAt: "2026-12-31T21:30:00.000Z" },
  "USD/INR": { price: 84.1, change: -0.042, changePercent24h: -0.05, status: "CACHED", source: "openexchange", observedAt: AT },
  "EUR/USD": { price: 1.0912, change: -0.0044, changePercent24h: -0.4, status: "LIVE", source: "openexchange", observedAt: AT },
  "GBP/USD": { price: 1.287, change: 0.0026, changePercent24h: 0.2, status: "LIVE", source: "openexchange", observedAt: AT },
  "USD/JPY": { price: 155.2, change: null, changePercent24h: null, status: "CACHED", source: "openexchange", observedAt: AT },
  "EUR/INR": { price: 91.77, change: -0.3, changePercent24h: -0.33, status: "CACHED", source: "openexchange", observedAt: AT },
  "GBP/INR": { price: 108.24, change: -0.1, changePercent24h: -0.09, status: "CACHED", source: "openexchange", observedAt: AT },
  "JPY/INR": { price: 0.542, change: -0.001, changePercent24h: -0.18, status: "CACHED", source: "openexchange", observedAt: AT },
  "AUD/USD": { price: 0.6512, change: 0.0004, changePercent24h: 0.06, status: "LIVE", source: "openexchange", observedAt: AT },
  "NZD/USD": { price: 0.5881, change: -0.0015, changePercent24h: -0.25, status: "LIVE", source: "openexchange", observedAt: AT },
  "USD/CHF": { price: 0.8592, change: null, changePercent24h: null, status: "CACHED", source: "openexchange", observedAt: AT },
};

const TENORS: Record<string, Record<string, unknown>> = {
  US3MTB: { price: 4.12, status: "CACHED", source: "fred", observedAt: "2026-12-29T00:00:00.000Z" },
  US2Y: { price: 4.31, status: "CACHED", source: "fred", observedAt: "2026-12-29T00:00:00.000Z" },
  US5Y: { price: 4.4, status: "CACHED", source: "fred", observedAt: "2026-12-29T00:00:00.000Z" },
  US10Y: { price: 4.52, status: "CACHED", source: "fred", observedAt: "2026-12-29T00:00:00.000Z" },
  US30Y: { price: 4.78, status: "CACHED", source: "fred", observedAt: "2026-12-29T00:00:00.000Z" },
  IN10YS: { price: 6.71, status: "CACHED", source: "yahoo-etf-proxy", observedAt: "2026-08-01T00:00:00.000Z" },
};

const SECTOR = (name: string, last: number, chg: number, open: number, high: number, low: number, prevClose: number) => ({
  sector: name,
  last,
  changePct: chg,
  open,
  high,
  low,
  prevClose,
});

const BREADTH = {
  generatedAt: AT,
  status: "CACHED",
  equityBreadth: { advances: 31, declines: 18, unchanged: 1 },
  sectors: [
    SECTOR("NIFTY 50", 24310.55, 0.5, 24200.1, 24320.9, 24150.3, 24189.45),
    SECTOR("Metal", 9870.4, 1.3, 9750.2, 9880.6, 9720.1, 9743.6),
    SECTOR("Realty", 912.3, 0.8, 905.1, 914.9, 901.4, 905.07),
    SECTOR("IT", 33210.7, -0.4, 33350.2, 33400.1, 33150.6, 33343.65),
    SECTOR("Banking", 61200.3, 0.6, 60850.9, 61250.4, 60790.2, 60834.49),
    SECTOR("Pharma", 22100.6, -0.9, 22290.4, 22310.2, 22050.7, 22300.91),
  ],
};

const BLOCKS = {
  timestamp: "31 Dec 2026, 14:05 IST",
  count: 2,
  deals: [
    { symbol: "ACME", quantity: 12000, price: 1500.5, value: 18.006, changePct: -1.1, side: "DISTRIBUTION", series: "BL" },
    { symbol: "ZENCO", quantity: 8000, price: 320.25, value: 2.562, changePct: 0.4, side: "ACCUMULATION", series: "BL" },
  ],
};

const ANALYTICS = {
  global: { totalMarketCapUsd: 2.4e12, totalVolume24hUsd: 9.1e10, btcDominancePct: 57.3, asOf: AT, source: "CoinMarketCap" },
  fearGreed: { value: 42, classification: "Fear", asOf: AT, yesterday: 39 },
  coins: { BTC: { rsi14: 48.2 }, ETH: { rsi14: 51.7, volume24h: 2.1e10 }, SOL: { rsi14: 44.1, volume24h: 4.5e9 } },
};

/** Every wire the pulse page reads, answered deterministically. */
async function fixtures(page: Page) {
  await page.route(/\/api\/prices/, (route) => {
    const url = new URL(route.request().url());
    const symbols = (url.searchParams.get("symbols") ?? "").split(",");
    const body = symbols.includes("US3MTB") ? TENORS : Object.fromEntries(Object.entries(QUOTES).filter(([k]) => symbols.includes(k)));
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  });
  await page.route(/\/api\/pulse\/breadth/, (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(BREADTH) }));
  await page.route(/\/api\/pulse\/blocks/, (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(BLOCKS) }));
  await page.route(/\/api\/crypto\/analytics/, (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(ANALYTICS) }));
  await page.route(/\/api\/macro\/(live|worldbank)/, (route) => route.fulfill({ status: 503, contentType: "application/json", body: "{}" }));
}

async function boot(page: Page, theme: string) {
  // The fixtures above are dated (AT, the tenors' 29 Dec observation…), so
  // the page's clock is pinned to the same reference instant — otherwise every
  // freshness verdict drifts with the wall clock: the 4-day yield budget
  // turned the fixtures' `CACHED · 29 Dec 2026` toast STALE on 2 Jan 2027 and
  // the run failed with no code change. `setFixedTime` freezes Date.now()
  // only; timers keep running, so hydration and polling behave as usual.
  await page.clock.setFixedTime(new Date(AT));
  // The DEMO-6 pattern: accept the first-visit disclaimer so the modal does
  // not overlay every scanned state; the theme preset is the shell's own key.
  await page.addInitScript((t) => {
    try {
      window.localStorage.setItem("rishi_disclaimer_v2", "accepted");
      window.localStorage.setItem("rishi.theme", t);
    } catch {
      /* storage unavailable — the legs fail loudly */
    }
  }, theme);
}

function assertClean(route: string, state: string, violations: Awaited<ReturnType<AxeBuilder["analyze"]>>["violations"]) {
  const summary = violations
    .map((v) => `${v.id} [${v.impact ?? "none"}] x${v.nodes.length} — ${v.help}\n      e.g. ${v.nodes[0]?.target.join(" ") ?? "(no target)"}`)
    .join("\n    ");
  expect(violations, `axe found ${violations.length} violation kinds on ${route} (${state}):\n    ${summary}`).toEqual([]);
}

/** The positive control per surface: the v7 id that must be in the DOM (B-18).
 *  Block Deals adds no id — its control is the table's own Pin column header. */
const V7_ID: Record<Exclude<(typeof SURFACES)[number][0], "deals">, string> = {
  global: "crossAssetSvg",
  "global-crypto": "marg-cvol",
  "global-forex": "crossAssetSvg",
  sectors: "sectorSearch",
  macro: "fxScenarioPills",
  evidence: "evidencePills",
};

async function settle(page: Page, route: string) {
  await page.goto(route, { waitUntil: "load", timeout: 45_000 });
  await page.waitForTimeout(1_200); // the hydration settle beat (E6-08 pattern)
}

test.describe("[pulse-v7-tables] axe — seven surfaces, both themes, desk + mobile", () => {
  if (SHOTS) mkdirSync(SHOT_DIR, { recursive: true });
  // one describe per viewport: test.use applies to its whole describe scope
  for (const [vpLabel, viewport] of VIEWPORTS) {
    test.describe(`${vpLabel}px`, () => {
    test.use({ viewport });
    for (const [themePreset, themeLabel] of THEMES) {
      for (const [name, route] of SURFACES) {
        test(`axe + no overflow: ${route} (${themeLabel}, ${vpLabel}px)`, async ({ page }) => {
          await boot(page, themePreset);
          await fixtures(page);
          await settle(page, route);
          // positive control: the surface's own v7 control rendered
          if (name === "deals") await expect(page.locator(".pb-deals th", { hasText: "Pin" })).toHaveCount(1);
          else await expect(page.locator(`[id="${V7_ID[name]}"]`).first()).toBeAttached({ timeout: 15_000 });
          const results = await new AxeBuilder({ page }).withTags(WCAG_AA_TAGS).analyze();
          assertClean(route, `${themeLabel} ${vpLabel}px`, results.violations);
          const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
          expect(overflow, `horizontal overflow on ${route} (${vpLabel}px)`).toBeLessThanOrEqual(1);
          if (SHOTS) await page.screenshot({ path: join(SHOT_DIR, `${name}-${themeLabel}-${vpLabel}.png`), fullPage: true });
        });
      }
    }
    });
  }
});

test.describe("[pulse-v7-tables] explorer behaviours (deterministic fixtures)", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("Global: the spotlight pill dims non-matching rows and writes &ca=; the baseline toggle re-centres in pp", async ({ page }) => {
    await boot(page, "emerald-light");
    await fixtures(page);
    await settle(page, "/pulse?tab=global");
    const rows = page.locator("#crossAssetSvg g[data-inspect]");
    await expect(rows).toHaveCount(15);
    await expect(page.locator("#crossAssetSvg g.pb-svg-dim")).toHaveCount(0);
    await page.locator('#caSpotPills [data-ca="Crypto"]').click();
    await expect(page.locator('#caSpotPills [data-ca="Crypto"]')).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#crossAssetSvg g.pb-svg-dim")).toHaveCount(12);
    await expect(page.locator("#crossAssetCap")).toContainText("Highlighting 3 of 15");
    expect(new URL(page.url()).searchParams.get("ca")).toBe("Crypto");
    // the deep link renders the same spotlight on the first response
    await settle(page, "/pulse?tab=global&ca=india_us");
    await expect(page.locator("#crossAssetSvg g.pb-svg-dim")).toHaveCount(10);
    await expect(page.locator('[data-ca="india_us"]')).toHaveAttribute("aria-pressed", "true");
    // baseline: every print minus Nifty's own +0.50%
    await page.locator('[data-ca-base="nifty"]').click();
    await expect(page.locator("#caFigTitle")).toContainText("Relative to Nifty 50 (+0.50%)");
    await expect(page.locator("#crossAssetSvg")).toContainText("+1.90 pp");
    await expect(page.locator("#crossAssetSvg")).not.toContainText("+2.40%");
    await page.locator('[data-ca-base="spx"]').click();
    await expect(page.locator("#caFigTitle")).toContainText("Relative to S&P 500 (−0.60%)");
    await expect(page.locator("#crossAssetSvg")).toContainText("+3.00 pp");
  });

  test("Global: the sub-nav links carry &sub= and the forex rows are inspectable and pinnable", async ({ page }) => {
    await boot(page, "emerald-light");
    await fixtures(page);
    await settle(page, "/pulse?tab=global");
    await page.locator('.pb-sub-nav a[data-sub="forex"]').click();
    await expect(page).toHaveURL(/tab=global&sub=forex/);
    const open = page.locator('table tr[data-inspect="USD/INR"] button.pb-row-open');
    await expect(open).toHaveAttribute("aria-label", "Inspect USD/INR");
    await open.focus();
    await expect(open).toBeFocused();
    await expect(page.locator('button.pin-btn[data-pin="USD/INR"]')).toHaveText("+");
    await expect(page.locator('button.pin-btn[data-pin="USD/INR"]')).toHaveAttribute("aria-label", "Pin USD/INR to My Brief");
    // the non-simultaneous-print disclosure stays on the forex sub-view
    await expect(page.locator("text=Non-simultaneous print: each pair")).toBeVisible();
  });

  test("Sectors: search + Clear, the return-mode toggle (&sec=), keyboard sort (&sort=) and the Near Session Highs KPI", async ({ page }) => {
    await boot(page, "emerald-light");
    await fixtures(page);
    await settle(page, "/pulse?tab=sectors");
    // Metal (9870.4 − 9720.1) ÷ (9880.6 − 9720.1) ≈ 94% and Banking (61200.3 − 60790.2) ÷ (61250.4 − 60790.2)
    // ≈ 89% close at ≥ 85% of their band; Realty ≈ 81%, IT ≈ 27%, Pharma ≈ 15% → two near-highs of five
    await expect(page.locator(".pb-kpi-cell", { hasText: "Near Session Highs" })).toContainText("2 / 5");
    const bodyRows = page.locator("table.pb-table tbody tr[data-inspect]");
    await expect(bodyRows).toHaveCount(6);
    await page.locator("#sectorSearch").fill("meta");
    await expect(bodyRows).toHaveCount(2); // the pinned benchmark + Metal
    await page.locator("#sectorSearch").fill("zzz");
    await expect(page.locator("table.pb-table tbody")).toContainText('No sector matches "zzz".');
    await page.locator("#clearSectorSearch").click();
    await expect(bodyRows).toHaveCount(6);
    await expect(page.locator("#sectorSearch")).toBeFocused();
    // return mode
    await page.locator('[data-sec-mode="rel"]').click();
    await expect(page.locator("#sectorChgHeader")).toContainText("vs. Nifty (pp)");
    await expect(page.locator("tr.pb-bench-row")).toContainText("0.00 pp base");
    await expect(page.locator('tr[data-inspect="Metal"]')).toContainText("+0.80 pp");
    expect(new URL(page.url()).searchParams.get("sec")).toBe("rel");
    // keyboard sort on Close in Range: Enter on the header button sorts and sets aria-sort
    const rangeBtn = page.locator('button.pb-sort-btn[data-sort="rangePos"]');
    await rangeBtn.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator('th:has(button[data-sort="rangePos"])')).toHaveAttribute("aria-sort", "descending");
    expect(new URL(page.url()).searchParams.get("sort")).toBe("rangePos");
    const first = page.locator("table.pb-table tbody tr[data-inspect]").nth(1);
    await expect(first).toHaveAttribute("data-inspect", "Metal");
    // Space reverses it
    await page.keyboard.press(" ");
    await expect(page.locator('th:has(button[data-sort="rangePos"])')).toHaveAttribute("aria-sort", "ascending");
  });

  test("Macro & Brief: the scenario presets move the slider and the active pill follows it", async ({ page }) => {
    await boot(page, "emerald-light");
    await fixtures(page);
    await settle(page, "/pulse?tab=macro");
    const slider = page.getByLabel("USD/INR percentage shock");
    await expect(slider).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('#fxScenarioPills [data-shock="0"]')).toHaveAttribute("aria-pressed", "true");
    await page.locator('#fxScenarioPills [data-shock="8"]').click();
    await expect(slider).toHaveValue("8");
    await expect(page.locator("#fxShockPct")).toHaveText("+8.0%");
    await expect(page.locator("#fxShockSpot")).toHaveText("90.8280"); // 84.1 × 1.08
    await expect(page.locator('#fxScenarioPills [data-shock="8"]')).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator('#fxScenarioPills [data-shock="0"]')).toHaveAttribute("aria-pressed", "false");
    // the slider off every preset lights no pill
    await slider.fill("2.5");
    await expect(page.locator("#fxScenarioPills [aria-pressed=true]")).toHaveCount(0);
    // the yield-curve points carry a computed toast on focusable targets
    const point = page.locator('svg[aria-label="US Treasury yield curve versus India 10Y G-Sec"] g[data-toast]').first();
    await expect(point).toHaveAttribute("role", "button");
    await expect(point).toHaveAttribute("tabindex", "0");
    await expect(point).toHaveAttribute("data-toast", /US 3M Treasury: 4\.12% \(CACHED · 29 Dec 2026\)/);
  });

  test("Evidence: the pill counts equal the rendered roster; search + Clear; the &ev= deep link", async ({ page }) => {
    await boot(page, "emerald-light");
    await fixtures(page);
    await settle(page, "/pulse?tab=evidence");
    const pill = (state: string) => page.locator(`#evidencePills [data-state="${state}"]`);
    const liveCount = Number(((await pill("LIVE").textContent()) ?? "").match(/\((\d+)\)/)?.[1]);
    const allCount = Number(((await pill("ALL").textContent()) ?? "").match(/\((\d+)\)/)?.[1]);
    expect(liveCount).toBe(4); // EUR/USD, GBP/USD, AUD/USD, NZD/USD carry LIVE
    expect(allCount).toBeGreaterThan(liveCount);
    await expect(page.locator("table.pb-table tbody tr")).toHaveCount(allCount);
    await pill("LIVE").click();
    await expect(page.locator("table.pb-table tbody tr")).toHaveCount(liveCount);
    await expect(pill("LIVE")).toHaveAttribute("aria-pressed", "true");
    expect(new URL(page.url()).searchParams.get("ev")).toBe("LIVE");
    await settle(page, "/pulse?tab=evidence&ev=STALE");
    await expect(pill("STALE")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("table.pb-table tbody")).toContainText("India 10Y G-Sec");
    await page.locator("#evidenceSearch").fill("usd/inr");
    await expect(page.locator("table.pb-table tbody")).toContainText("No evidence row matches");
    await page.locator("#clearEvidenceSearch").click();
    await expect(page.locator("table.pb-table tbody")).toContainText("India 10Y G-Sec");
  });

  test("Block Deals: every row is inspectable with a pin button; no hydration warning on any surface", async ({ page }) => {
    await boot(page, "emerald-light");
    await fixtures(page);
    const hydration: string[] = [];
    page.on("console", (m) => {
      if (/hydrat/i.test(m.text()) && m.type() === "error") hydration.push(m.text());
    });
    await settle(page, "/pulse?tab=deals");
    const rows = page.locator("table.pb-table tbody tr[data-inspect]");
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toHaveAttribute("data-inspect", "ACME");
    await expect(page.locator('button.pin-btn[data-pin="ACME"]')).toHaveCount(1);
    await expect(page.locator("table.pb-table thead th", { hasText: "Pin" })).toHaveCount(1);
    for (const route of ["/pulse?tab=global&sub=crypto", "/pulse?tab=sectors", "/pulse?tab=macro", "/pulse?tab=evidence"]) {
      await settle(page, route);
    }
    expect(hydration, "hydration errors in the console").toEqual([]);
  });
});
