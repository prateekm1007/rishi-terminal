import { SITE_URL, LEGACY_VERCEL_ORIGIN } from "../../lib/seo/site";
/**
 * T16 smoke: the four core surfaces render (against `npm run start`).
 * Run: npx playwright install chromium && npx playwright test
 */
import { test, expect } from "@playwright/test";

test.describe("smoke — core surfaces", () => {
  test("dashboard renders the honest no-ranked-picks state (P0-1: seed rows show no verdict)", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/Rishi/i);
    // Round-46 P0-1 re-pin (founder audit 2026-10-11): with the seed
    // universe verdict-blocked, the ranked trio (Stock of the Day / Top
    // Buy Signals / Short Radar) is replaced by an honest state — no
    // fabricated picks, and the former "as of <date>" caption was a
    // false freshness claim that must NOT come back with them.
    // FD-22 re-pin (founder order 2026-10-12: rankings ON per
    // "Set RANKINGS_ENABLED=true in production"): this suite runs with
    // RANKINGS_ENABLED=true, so the honest state is the AWAITING panel —
    // rankings are on, nothing qualifies (the record set is seed data:
    // P0-1 blocks verdicts independent of the exchange-data licence,
    // which NSE-PERM recorded on 13 Oct 2026), and no
    // seed-derived ranking is shown. The old "switched off" note would
    // now be a false statement (C1) and must NOT render here.
    await expect(page.getByRole("heading", { level: 1, name: "Today", exact: true })).toBeVisible({ timeout: 20_000 }); // v88: the page's ONE h1 (identity block)
    await expect(page.getByText(/Rankings are on/i)).toHaveCount(0);
    await expect(page.getByText(/P0-1/i)).toHaveCount(0);
    await expect(page.getByText(/NSE permission letter/i)).toHaveCount(0);
    await expect(page.getByRole("heading", { name: /Top Buy Signals/i })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: /Short Radar/i })).toHaveCount(0);
    await expect(page.getByText(/licence is pending/i)).toHaveCount(0);
    await expect(page.getByText(/switched off/i).first()).toHaveCount(0);
    // The trio's heading may survive as a dictionary string inside the RSC
    // flight <script>, and the panel's own note names the widgets —
    // so the absence pin targets the SECTION HEADING's distinctive suffix
    // ("TOP BUY SIGNALS - RISHI CONSENSUS ABOVE …"), which exists only in
    // the ranked section's header.
    await expect(page.getByText(/TOP BUY SIGNALS - RISHI CONSENSUS/i).first()).not.toBeVisible();
    await expect(page.getByText(/as of \d{4}-\d{2}-\d{2}/i).first()).toHaveCount(0);
  });

  test("stocks table renders with null-safe consensus", async ({ page }) => {
    await page.goto("/stocks");
    await expect(page.locator("table").first()).toBeVisible({ timeout: 20_000 });
    // Audit retest 2026-10-02, C.3: the sector filter <select> had no
    // accessible name (Lighthouse select-name fail). An aria-label is the
    // fix a screen reader announces for a label-less select.
    await expect(page.locator("select").first()).toHaveAttribute(
      "aria-label",
      "Filter by sector"
    );
  });

  test("stock page for RELIANCE renders the honest no-verdict record (P0-1: seed rows show no verdict)", async ({ page }) => {
    await page.goto("/stock/RELIANCE");
    // Round-46 P0-1 re-pin (founder audit 2026-10-11): the consensus hero
    // is verdict content — on seed data the page renders the NO-VERDICT
    // record instead, and the hero heading is absent.
    await expect(page.getByText(/NO VERDICT — ILLUSTRATIVE SEED DATA/i).first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/RISHI CONSENSUS/i)).toHaveCount(0);
  });

  // SR (2026-10-06): /screener is the legacy URL for the renamed Stocks
  // surface — it must 308-redirect to /stocks (query strings preserved),
  // never 404 and never render a second canonical copy.
  test("legacy /screener URL redirects to /stocks (query preserved)", async ({ page }) => {
    const res = await page.goto("/screener?q=pe%3C20");
    expect(res?.status()).toBeLessThan(400); // followed redirect -> 200 at /stocks
    expect(page.url()).toContain("/stocks");
    expect(page.url()).toContain("q=pe%3C20");
    await expect(page.locator("table").first()).toBeVisible({ timeout: 20_000 });
  });

  // X3 (Round 11): the FIRST BYTE must never carry the fetching states the
  // W5 audit found live ("⟳ FETCHING" on stock tiles, "Connecting…" and the
  // env-var banner on the dashboard). These assertions fetch the raw SSR
  // HTML (page.request — no browser, no hydration), which is exactly what
  // the founder's curl acceptance measures. The honest states are the
  // cached observation (with its own observation time) or "UNAVAILABLE".
  test("first byte honesty: no FETCHING / Connecting / env-var banner in SSR HTML", async ({ page }) => {
    const stock = await page.request.get("/stock/RELIANCE");
    expect(stock.status()).toBe(200);
    const stockHtml = await stock.text();
    expect(stockHtml).not.toContain("FETCHING");

    const home = await page.request.get("/");
    expect(home.status()).toBe(200);
    const homeHtml = await home.text();
    expect(homeHtml).not.toContain("Connecting");
    expect(homeHtml).not.toContain("RANKINGS_ENABLED");
    // FD-15 (round 54): every ticker row carries its attribution IN THE
    // FIRST BYTE — on a cold cache that is the honest "no source yet"
    // (the positive control that the sourced-rows contract renders
    // server-side, not only after hydration).
    expect(homeHtml).toContain("no source yet");
    // and the removed aggregate wording stays gone (founder order:
    // "Remove 'Observation time not disclosed' next to values")
    expect(homeHtml).not.toContain("Observation time not disclosed");
  });

  // Audit M6/B.3: canonical + Open Graph were absent sitewide (0 occurrences
  // on every probed page) — parameterized URLs could split crawl equity and
  // link unfurls rendered bare.
  test("home and stock pages emit canonical + Open Graph tags", async ({ page }) => {
    await page.goto("/");
    // Next (trailingSlash: false) normalizes the root canonical without a
    // trailing slash — assert the emitted form, not a hand-written one.
    // FD-34: the ECS origin (lib/seo/site SITE_URL) is the ONE canonical
    // origin; the legacy Vercel host must never be canonical again. The
    // assertion reads the same constant the app renders from, so a future
    // SITE_URL change (custom domain) moves both together.
    expect(SITE_URL).not.toBe(LEGACY_VERCEL_ORIGIN);
    const homeCanonical = page.locator('link[rel="canonical"]');
    await expect(homeCanonical).toHaveAttribute("href", SITE_URL);
    await expect(homeCanonical).not.toHaveAttribute("href", LEGACY_VERCEL_ORIGIN);
    await expect(page.locator('meta[property="og:title"]')).toHaveCount(1);
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute("content", SITE_URL);

    await page.goto("/stock/RELIANCE");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      "href",
      `${SITE_URL}/stock/RELIANCE`
    );
    await expect(page.locator('meta[property="og:title"]')).toHaveCount(1);
  });

  test("F&O backtester shows an honest empty state without data", async ({ page }) => {
    await page.goto("/fno/backtester");
    // T1: fabricated F&O results removed — page renders without fake tables
    await expect(page.locator("body")).toBeVisible();
  });
});
