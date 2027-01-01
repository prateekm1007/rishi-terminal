import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdirSync } from "node:fs";

/**
 * [pulse-macro-deals-evidence] owner-directive verification probe (PR #758,
 * 2027-01-01). NOT a CI spec: this file lives in the round's evidence
 * directory so an auditor can re-run it verbatim (copy it under test/ and
 * `npx playwright test <path>`); Playwright's testDir is ./test so this
 * copy is never collected, and vitest only collects *.test.ts.
 *
 * What it proves, per the owner directive:
 *   1. axe WCAG 2.2 AA (the full tag set the repo's E6-08 gate uses,
 *      color-contrast included — test/demo/a11y-demo-path.spec.ts's
 *      AxeBuilder pattern) on the Macro & Brief, Block Deals and Evidence
 *      tabs, in BOTH themes at 1440px AND 390px. A violation is a defect:
 *      fixed, never waived (no exclusions).
 *   2. Screenshots of every combination, plus the FX shock slider moved
 *      OFF 0% (+3.0%) showing the recalculated spot and sector EPS
 *      impacts — the base spot served by a deterministic live-shaped
 *      fixture so the screenshot shows the computation, not a fetch
 *      race (the honest unavailable branch is pinned by the unit suite
 *      and the no-payload smoke legs).
 */
const WCAG_AA_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const TABS = ["macro", "deals", "evidence"] as const;
const THEMES = [
  ["emerald-light", "light"],
  ["emerald-dark", "dark"],
] as const;
const VIEWPORTS = [
  ["1440", { width: 1440, height: 900 }],
  ["390", { width: 390, height: 844 }],
] as const;
const SHOT_DIR = "docs/evidence/round-pulse-macro-deals-evidence/screenshots";
mkdirSync(SHOT_DIR, { recursive: true });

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

async function boot(page: import("@playwright/test").Page, theme: string) {
  await page.addInitScript((t) => {
    try {
      window.localStorage.setItem("rishi_disclaimer_v2", "accepted");
      window.localStorage.setItem("rishi.theme", t);
    } catch {
      /* storage unavailable — the legs fail loudly */
    }
  }, theme);
}

for (const [themePreset, themeLabel] of THEMES) {
  for (const [vpLabel, viewport] of VIEWPORTS) {
    test.describe(`[mde-verify] ${themeLabel} @ ${vpLabel}px`, () => {
      test.use({ viewport });

      for (const tab of TABS) {
        test(`/pulse?tab=${tab} is WCAG 2.2 AA clean`, async ({ page }) => {
          await boot(page, themePreset);
          await page.goto(`/pulse?tab=${tab}`, { waitUntil: "load", timeout: 45_000 });
          await page.waitForTimeout(1_200); // the hydration settle beat (E6-08 pattern)
          const results = await new AxeBuilder({ page }).withTags(WCAG_AA_TAGS).analyze();
          assertClean(`/pulse?tab=${tab}`, `${themeLabel} ${vpLabel}px`, results.violations);
          await page.screenshot({
            path: `${SHOT_DIR}/${tab}-${themeLabel}-${vpLabel}.png`,
            fullPage: true,
          });
        });
      }
    });
  }
}

for (const [vpLabel, viewport] of VIEWPORTS) {
  test(`FX shock slider at +3.0% — recalculated spot and EPS impacts (${vpLabel}px, light)`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await boot(page, "emerald-light");
    await page.route(/\/api\/prices$/, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          "USD/INR": { price: 93.5, changePercent24h: -0.1, status: "CACHED", source: "yahoo", observedAt: "2027-01-01T02:00:00.000Z" },
        }),
      }),
    );
    await page.goto("/pulse?tab=macro", { waitUntil: "load", timeout: 45_000 });
    const slider = page.getByLabel("USD/INR percentage shock");
    await expect(slider).toBeVisible({ timeout: 15_000 });
    await slider.fill("3");
    const panel = page.locator(".pb-sim-panel");
    // the recalculated pair the screenshot must show: 93.5 × 1.03 = 96.3050,
    // and the IT row's published +1.8%/1% sensitivity scaled to +3% = +5.40%
    // (row by anchored accessible name — hasText "IT" would also match the
    // "Benefits from …" sensitivity cells, a case-insensitive substring)
    await expect(panel).toContainText("96.3050");
    await expect(panel.getByRole("row", { name: /^IT / })).toContainText("+5.40%");
    await expect(panel).toContainText("HEURISTIC");
    await panel.screenshot({ path: `${SHOT_DIR}/fx-slider-plus3-light-${vpLabel}.png` });
  });
}
