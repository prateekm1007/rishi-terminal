import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

/**
 * [pulse-shell-6tab] — the verification gate for the six-tab Market Pulse
 * shell (owner directive, 2027-01-01; the repo's axe pattern is
 * test/demo/a11y-demo-path.spec.ts / E6-08).
 *
 * Contract (E6-08, unchanged): every /pulse pane the six owner-locked tabs
 * render must scan CLEAN under axe-core for the WCAG 2.0/2.1/2.2 A+AA rule
 * sets, in BOTH shell themes, at BOTH the 1440px desk and the 390px mobile
 * viewport. A violation is a defect — FIX it, never waive it.
 *
 * The default-route leg pins the routing contract: /pulse with NO query
 * param renders the Overview tab (the active strip pill is Overview).
 *
 * The screenshot legs are EVIDENCE ARTIFACTS, not a pass/fail gate: they
 * only register when PULSE_6TAB_SHOTS=1 (the round's verification run
 * writes docs/evidence/round-pulse-shell-6tab/screenshots/). CI runs the
 * gate legs only.
 */
const WCAG_AA_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

const TABS = ["overview", "global", "sectors", "macro", "deals", "evidence"] as const;
const THEMES: Array<["emerald-light" | "emerald-dark", "light" | "dark"]> = [
  ["emerald-light", "light"],
  ["emerald-dark", "dark"],
];
const SHOTS_DIR = join(process.cwd(), "docs", "evidence", "round-pulse-shell-6tab", "screenshots");
const SHOTS = process.env.PULSE_6TAB_SHOTS === "1";

/** The six owner-locked strip labels by tab key (lib/shell/subtabs.ts). */
const TAB_LABEL: Record<(typeof TABS)[number], string> = {
  overview: "Overview",
  global: "Global",
  sectors: "Sectors",
  macro: "Macro & Brief",
  deals: "Block Deals",
  evidence: "Evidence",
};

async function prepare(page: Page, theme: "emerald-light" | "emerald-dark") {
  // The DEMO-6 pattern: accept the first-visit disclaimer so the modal
  // (zIndex 9999, fixed) does not overlay every scanned state.
  await page.addInitScript(
    ([t]) => {
      try {
        window.localStorage.setItem("rishi_disclaimer_v2", "accepted");
        window.localStorage.setItem("rishi.theme", t);
      } catch {
        /* storage unavailable — the modal mounts and the legs fail loudly */
      }
    },
    [theme],
  );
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

test.describe("[pulse-shell-6tab] axe — six tabs, both themes, desk + mobile", () => {
  for (const [w, h, vpName] of [
    [1440, 900, "1440px"],
    [390, 844, "390px"],
  ] as const) {
    test.use({ viewport: { width: w, height: h } });
    for (const [theme, themeName] of THEMES) {
      for (const tab of TABS) {
        test(`axe: /pulse?tab=${tab} (${themeName}, ${vpName}) is free of WCAG 2.2 AA violations`, async ({ page }) => {
          await prepare(page, theme);
          await page.goto(`/pulse?tab=${tab}`, { waitUntil: "load", timeout: 45_000 });
          // positive control (B-18): the pane's tab key actually rendered —
          // the strip carries the six owner-locked tabs and the pill is current.
          const pill = page
            .locator(".subtab-strip")
            .getByRole("link", { name: TAB_LABEL[tab], exact: true });
          await expect(pill).toHaveAttribute("aria-current", "page", { timeout: 15_000 });
          assertClean(`/pulse?tab=${tab}`, `${themeName}, ${vpName}`, (await scan(page)).violations);
        });
      }
    }
  }
});

test.describe("[pulse-shell-6tab] the default route lands on Overview", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test("/pulse with no query param renders the Overview tab (Overview pill current, Overview pane visible)", async ({ page }) => {
    await prepare(page, "emerald-light");
    await page.goto("/pulse", { waitUntil: "load", timeout: 45_000 });
    await page.waitForTimeout(1_200);
    // the URL itself stays /pulse (no query rewrite); the TAB STATE is the
    // canonical Overview default (lib/pulse/pulseTabs.ts).
    expect(new URL(page.url()).search).toBe("");
    // exactly one strip pill is current, and it is Overview
    const current = page.locator(".subtab-strip a[aria-current='page']");
    await expect(current).toHaveCount(1);
    await expect(current).toHaveText(/overview/i);
    // the Overview pane rendered: the computed editorial headline + the tape
    await expect(page.locator(".pb-headline")).toBeVisible();
    await expect(page.locator(".pb-tape .pb-tape-name").first()).toHaveText("NIFTY 50");
    // the other panes did not render (the deals table's region is absent)
    await expect(page.getByRole("region", { name: /Block and bulk deals table/ })).toHaveCount(0);
    if (SHOTS) {
      mkdirSync(SHOTS_DIR, { recursive: true });
      await page.screenshot({ path: join(SHOTS_DIR, "default-route-overview-light.png"), fullPage: true });
    }
  });
});

// The evidence-artifact legs: one screenshot per tab per theme (1440px,
// full page). Registered only on the verification run (PULSE_6TAB_SHOTS=1)
// so CI runs the gate legs only — screenshot bytes are round evidence,
// committed once, not a per-CI artifact.
if (SHOTS) {
  test.describe("[pulse-shell-6tab] screenshots — six tabs, light + dark (evidence artifacts)", () => {
    test.use({ viewport: { width: 1440, height: 900 } });
    for (const tab of TABS) {
      for (const [theme, themeName] of THEMES) {
        test(`screenshot: /pulse?tab=${tab} (${themeName})`, async ({ page }) => {
          await prepare(page, theme);
          await page.goto(`/pulse?tab=${tab}`, { waitUntil: "load", timeout: 45_000 });
          await page.waitForTimeout(1_200);
          await page.locator(".pb-headline, h1").first().waitFor({ state: "visible", timeout: 15_000 });
          mkdirSync(SHOTS_DIR, { recursive: true });
          await page.screenshot({ path: join(SHOTS_DIR, `${tab}-${themeName}.png`), fullPage: true });
        });
      }
    }
  });
}
