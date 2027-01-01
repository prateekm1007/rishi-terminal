import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/**
 * [pulse-v7-overview-editorial] — the v7 Overview editorial layer in a real
 * browser: the three-question curiosity rail (persisted "Explored", the
 * hand-off jump params), the sector spotlight pills (rows dimmed, caption
 * count, `&spot=` in the URL), the morning calibration card (persisted
 * picks, "Spot on." feedback, Reset), the marginalia toggle, the Copy
 * one-liner's local status line, the absence of hydration warnings, and
 * axe WCAG 2.2 AA + screenshots on the Overview tab at 1440px and 390px in
 * light and dark (a violation is a defect — fix it, never waive it).
 *
 * The mocks are HONEST test fixtures (clearly non-production values,
 * deterministic timestamps, none of them the designer file's exemplar
 * figures) so the legs run against the populated real components.
 */

const WCAG_AA_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag22aa"];
const SHOT_DIR = "docs/evidence/round-pulse-v7-overview-editorial/screenshots";
const OBSERVED_AT = "2027-01-12T10:12:00.000Z";
const US_PRINT = "2027-01-12T03:59:00.000Z";

const PRICES: Record<string, { price: number; changePercent24h: number | null; observedAt: string }> = {
  NIFTY50: { price: 24810.4, changePercent24h: 0.61, observedAt: OBSERVED_AT },
  SENSEX: { price: 81234.1, changePercent24h: 0.48, observedAt: OBSERVED_AT },
  SPX: { price: 5712.3, changePercent24h: -0.37, observedAt: US_PRINT },
  IXIC: { price: 20233.75, changePercent24h: -0.52, observedAt: US_PRINT },
  DJI: { price: 42110.55, changePercent24h: -0.21, observedAt: US_PRINT },
  "USD/INR": { price: 86.412, changePercent24h: 0.08, observedAt: OBSERVED_AT },
  GOLD: { price: 2765.4, changePercent24h: 0.93, observedAt: OBSERVED_AT },
  WTI: { price: 72.18, changePercent24h: 2.74, observedAt: OBSERVED_AT },
  SILVER: { price: 31.06, changePercent24h: 1.87, observedAt: OBSERVED_AT },
  BTC: { price: 96870.25, changePercent24h: -1.12, observedAt: OBSERVED_AT },
};

const sector = (name: string, chg: number | null, last: number, high: number | null, low: number | null) => ({
  sector: name,
  last,
  open: high === null ? undefined : last * 0.995,
  high: high ?? undefined,
  low: low ?? undefined,
  prevClose: chg === null ? undefined : last / (1 + chg / 100),
  changePct: chg,
});

const SECTORS = [
  sector("NIFTY 50", 0.61, 24810.4, 24825.0, 24622.3),
  sector("Metal", 1.62, 11042.6, 11050.0, 10861.4),
  sector("Realty", 1.51, 912.35, 912.9, 899.1),
  sector("Auto", 1.39, 27640.2, 27655.4, 27401.0),
  sector("Energy", 0.84, 36065.6, null, null), // no day range
  sector("FMCG", 0.52, 47120.0, 47120.0, 47120.0), // high = low
  sector("IT", 0.31, 32010.0, 32011.0, 31702.0),
  sector("Midcap", 0.27, 60100.0, 60320.0, 59800.0),
  sector("Infra", null, 9164.65, 9200.0, 9080.0), // unobserved change
  sector("Banking", -0.44, 62459.55, 62800.0, 62300.0),
  sector("Pharma", -0.73, 31290.4, 31560.0, 31200.0),
];

async function seed(page: Page, theme: "emerald-light" | "emerald-dark") {
  await page.addInitScript(
    (t) => {
      try {
        window.localStorage.setItem("rishi_disclaimer_v2", "accepted");
        window.localStorage.setItem("rishi.theme", t as string);
      } catch {
        /* storage unavailable — the legs fail loudly below */
      }
    },
    theme,
  );
}

/** Install the one observed snapshot every Overview layer reads. */
async function mockSnapshot(page: Page) {
  await page.route(/\/api\/prices\?symbols=/, (route) => {
    const url = route.request().url();
    // the yield-curve tenors ride the same route with their own symbol list
    const body = url.includes("US10Y")
      ? { US10Y: { price: 4.42, observedAt: US_PRINT }, US2Y: { price: 4.18, observedAt: US_PRINT } }
      : PRICES;
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  });
  await page.route(/\/api\/pulse\/breadth/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        sectors: SECTORS,
        equityBreadth: { advances: 31, declines: 18, unchanged: 1 },
        breadth: { advances: 31, declines: 18, unchanged: 1, unknown: 0, advanceDeclineRatio: 1.72 },
        generatedAt: OBSERVED_AT,
        status: "CACHED",
      }),
    }),
  );
  await page.route(/\/api\/pulse\/blocks/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        deals: [
          { symbol: "ACMELAB", side: "DISTRIBUTION", value: 41.2, changePct: -2.1, quantity: 1000, price: 412, series: "BL" },
          { symbol: "ZENPHARMA", side: "DISTRIBUTION", value: 57.35, changePct: -1.25, quantity: 2000, price: 286.75, series: "BL" },
          { symbol: "NORTHFOOD", side: "ACCUMULATION", value: 12.85, changePct: 0.64, quantity: 500, price: 257, series: "BL" },
        ],
        count: 3,
        timestamp: "12-Jan-2027 14:05:00 IST",
        generatedAt: OBSERVED_AT,
      }),
    }),
  );
  // (the macro / crypto routes stay unmocked — the Overview does not read
  //  them, and the real local routes answer their honest unavailable states)
}

async function openOverview(page: Page) {
  await page.goto("/pulse?tab=overview", { waitUntil: "domcontentloaded" });
  await expect(page.locator("#curiosityGrid .pb-curiosity-card")).toHaveCount(3, { timeout: 20_000 });
  // settle gate: the computed question must carry the mocked prints
  await expect(page.locator("#curiosityGrid .pb-q-title").first()).toContainText("+0.61%", { timeout: 20_000 });
}

function captureHydration(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error" && /hydrat|did not match|server rendered/i.test(m.text())) errors.push(m.text());
  });
  return errors;
}

async function scan(page: Page) {
  await page.waitForTimeout(1_200); // the hydration settle beat (E6-08 pattern)
  return new AxeBuilder({ page }).withTags(WCAG_AA_TAGS).analyze();
}

function assertClean(state: string, violations: Awaited<ReturnType<AxeBuilder["analyze"]>>["violations"]) {
  const summary = violations
    .map((v) => `${v.id} [${v.impact ?? "none"}] x${v.nodes.length} — ${v.help}\n      e.g. ${v.nodes[0]?.target.join(" ") ?? "(no target)"}`)
    .join("\n    ");
  expect(violations, `axe found ${violations.length} violation kinds on the Overview (${state}):\n    ${summary}`).toEqual([]);
}

test.describe("[pulse-v7-overview-editorial] the curiosity rail, spotlight and calibration in a browser", () => {
  test("three computed questions; opening one records Explored and jumps with the hand-off param", async ({ page }) => {
    await seed(page, "emerald-light");
    await mockSnapshot(page);
    await openOverview(page);

    const titles = await page.locator("#curiosityGrid .pb-q-title").allInnerTexts();
    expect(titles[0]).toBe("Why did Nifty 50 move +0.61% while Nasdaq moved −0.52%?");
    expect(await page.locator("#curiosityGrid .pb-curiosity-card").nth(2).locator(".pb-q-title").innerText()).toContain("₹111.40 Cr");
    await expect(page.locator("#curiosityGrid .pb-q-read")).toHaveCount(0);

    await page.locator("#curiosityGrid .pb-curiosity-card").nth(1).click();
    await expect(page).toHaveURL(/\/pulse\?tab=sectors&sort=rangePos$/);
    expect(await page.evaluate(() => window.localStorage.getItem("rishi_pulse_qs_v3"))).toBe('["q_range"]');

    await openOverview(page);
    await expect(page.locator("#curiosityGrid .pb-curiosity-card").nth(1)).toContainText("Explored ✓");
    await expect(page.locator("#curiosityGrid .pb-curiosity-card").nth(0)).toContainText("Open →");
    await expect(page.locator("#curiosityGrid .pb-curiosity-card").nth(0)).toHaveAttribute("href", "/pulse?tab=global&ca=india_us");
  });

  test("the spotlight pills dim the non-matching rows, state the count, and persist in &spot=", async ({ page }) => {
    await seed(page, "emerald-light");
    await mockSnapshot(page);
    await openOverview(page);

    const chart = page.locator(".pb-sector-chart");
    await expect(chart.locator(".pb-sector-row")).toHaveCount(10);
    await expect(chart.locator(".pb-sector-row.svg-dim")).toHaveCount(0);
    await expect(page.locator("#sectorSpotPills .pb-pill")).toHaveCount(4);
    await expect(page.locator('#sectorSpotPills [data-spot="all"]')).toHaveAttribute("aria-pressed", "true");

    await page.locator('#sectorSpotPills [data-spot="leaders"]').click();
    // Metal and Realty clear the +1.4% bar; the other eight rows stay in the DOM, dimmed
    await expect(chart.locator(".pb-sector-row")).toHaveCount(10);
    await expect(chart.locator(".pb-sector-row.svg-dim")).toHaveCount(8);
    await expect(page.locator("#overviewSectorCap")).toContainText('Highlighting 2 of 10 NSE sector indices matching "Leaders (> +1.4%)"');
    await expect(page.locator('#sectorSpotPills [data-spot="leaders"]')).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator('#sectorSpotPills [data-spot="all"]')).toHaveAttribute("aria-pressed", "false");
    await expect(page).toHaveURL(/spot=leaders/);

    // the near-high spotlight discloses the rows that carry no day range
    await page.locator('#sectorSpotPills [data-spot="highs"]').click();
    await expect(chart.locator(".pb-sector-row.svg-dim")).toHaveCount(7);
    await expect(page.locator("#overviewSectorCap")).toContainText("3 of 10");
    await expect(page.locator("#overviewSectorCap")).toContainText("2 carry no usable day range");

    // the URL is the source: a reload renders the spotlight in the first byte
    await page.goto("/pulse?tab=overview&spot=laggard", { waitUntil: "domcontentloaded" });
    await expect(chart.locator(".pb-sector-row.svg-dim")).toHaveCount(8);
    await expect(page.locator('#sectorSpotPills [data-spot="laggard"]')).toHaveAttribute("aria-pressed", "true");
    // the rows are inspectable per the shared DOM contract
    await expect(chart.locator('.pb-sector-row[data-inspect="Pharma"]')).toHaveAttribute("role", "button");
    await expect(chart.locator('.pb-sector-row[data-inspect="Pharma"]')).toHaveAttribute("tabindex", "0");
  });

  test("the calibration card derives its answers, persists picks, and resets", async ({ page }) => {
    await seed(page, "emerald-light");
    await mockSnapshot(page);
    await openOverview(page);

    await expect(page.locator("#pulseCheckBox .pb-cal-row")).toHaveCount(3);
    await expect(page.locator("#calScoreText")).toHaveText("0 / 3 checked");
    await expect(page.locator("#pulseCheckBox")).toContainText("Which NSE sector led the session outright?");
    await expect(page.locator("#pulseCheckBox")).toContainText("S&P 500 −0.37%");

    await page.locator('#calList [data-cal-id="c_deals"][data-cal-val="accumulation"]').click();
    await expect(page.locator("#calList .pb-cal-feedback")).toHaveText(/Close\./);
    await expect(page.locator("#calScoreText")).toHaveText("0 / 1 spot on (1/3)");

    await page.locator('#calList [data-cal-id="c_sec"][data-cal-val="Metal"]').click();
    await expect(page.locator("#calList .pb-cal-feedback").nth(1)).toContainText("Spot on.");
    await expect(page.locator("#calScoreText")).toHaveText("1 / 2 spot on (2/3)");
    const stored = await page.evaluate(() => window.localStorage.getItem("rishi_pulse_cal_v4"));
    expect(JSON.parse(stored ?? "{}")).toMatchObject({ c_deals: { p: "accumulation", a: "distribution" }, c_sec: { p: "Metal", a: "Metal" } });

    // the picks survive a reload
    await openOverview(page);
    await expect(page.locator("#calScoreText")).toHaveText("1 / 2 spot on (2/3)");

    await page.locator("#resetCalBtn").click();
    await expect(page.locator("#calScoreText")).toHaveText("0 / 3 checked");
    await expect(page.locator("#calList .pb-cal-feedback")).toHaveCount(0);
  });

  test("the marginalia toggle, the causal chain and the copy status line respond to the reader", async ({ page }) => {
    await seed(page, "emerald-light");
    await mockSnapshot(page);
    await openOverview(page);
    const hydration = captureHydration(page);

    const toggle = page.locator(".pb-marg-toggle");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator("#marg-breadth")).toBeHidden();
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator("#marg-breadth")).toBeVisible();
    await expect(page.locator("#marg-breadth")).toContainText("1.72");

    await expect(page.locator("#causalNodes .pb-causal-node")).toHaveCount(4);
    await expect(page.locator("#causalExplain")).toContainText("Step 1:");
    await page.locator('#causalNodes [data-causal="2"]').click();
    await expect(page.locator("#causalExplain")).toContainText("Step 3:");
    await expect(page.locator("#causalExplain")).toContainText("WTI crude moves +2.74%");
    await expect(page.locator('#causalNodes [data-causal="2"]')).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#causalExplain a")).toHaveAttribute("href", "/pulse?tab=global&ca=Commodity");

    await expect(page.locator("#inlineBrevityList .pb-brevity-beat")).toHaveCount(3);
    await expect(page.locator("#inlineBrevityList")).toContainText("1.13 pp");

    // the two sentiment bars never share a scale; the crypto box is withheld in words
    await expect(page.locator(".pb-sentiment-box .pb-sent-row")).toHaveCount(2);
    await expect(page.locator(".pb-sentiment-box")).toContainText("63 / 100");
    await expect(page.locator(".pb-sentiment-box")).toContainText("— / 100");
    await expect(page.locator(".pb-sentiment-box")).toContainText("separate scales");

    // the copy feedback is a local polite live region (the shell toast is not assumed here)
    await page.locator("#copyOneLinerBtn").click();
    await expect(page.locator(".pb-copy-status")).toHaveAttribute("role", "status");
    await expect(page.locator(".pb-copy-status")).toHaveText(/Copied 1-line summary|Copy unavailable in this browser/);

    // the tape carries the shared DOM contract (inspect + pin) on every cell
    await expect(page.locator(".pb-tape .pb-tape-item[data-inspect]")).toHaveCount(6);
    await expect(page.locator(".pb-tape .pin-btn[data-pin]")).toHaveCount(6);
    await expect(page.locator('.pb-tape .pin-btn[data-pin="NIFTY 50"]')).toHaveAttribute("aria-label", "Pin NIFTY 50 to My Brief");

    expect(hydration, "hydration warnings in the console").toEqual([]);
  });
});

test.describe("[pulse-v7-overview-editorial] axe WCAG 2.2 AA + screenshots (light/dark × 1440/390)", () => {
  const COMBOS = [
    { theme: "emerald-light", w: 1440, h: 900 },
    { theme: "emerald-light", w: 390, h: 844 },
    { theme: "emerald-dark", w: 1440, h: 900 },
    { theme: "emerald-dark", w: 390, h: 844 },
  ] as const;

  for (const { theme, w, h } of COMBOS) {
    test(`axe + screenshot: Overview ${theme} @ ${w}px (default, spotlight, calibration answered, marginalia open)`, async ({ page }) => {
      await seed(page, theme);
      await mockSnapshot(page);
      await page.setViewportSize({ width: w, height: h });
      await openOverview(page);

      assertClean(`overview, ${theme} @ ${w}`, (await scan(page)).violations);
      await page.screenshot({ path: `${SHOT_DIR}/overview-${theme}-${w}.png`, fullPage: true });

      await page.locator('#sectorSpotPills [data-spot="leaders"]').click();
      await page.locator("#pulseCheckBox").scrollIntoViewIfNeeded();
      await page.locator('#calList [data-cal-id="c_div"][data-cal-val="WTI"]').click();
      await page.locator('.pb-marg-toggle').click();
      assertClean(`overview with spotlight + calibration + marginalia, ${theme} @ ${w}`, (await scan(page)).violations);
      await page.locator("#pulseCheckBox").screenshot({ path: `${SHOT_DIR}/overview-calibration-${theme}-${w}.png` });

      // no horizontal overflow at either width
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `horizontal overflow at ${w}px`).toBeLessThanOrEqual(0);
    });
  }
});
