/**
 * v88 — Today page information hierarchy (founder order 2026-12-30).
 *
 * Production (1440px) stacked TWO identities and then mixed modules with no
 * hierarchy: a "Rishi Terminal / Dashboard" crumb + "GLOBAL COMMAND BRIEFING"
 * eyebrow + dense indices line, THEN an H1 "Today — Market Overview" + a
 * duplicated "Observed:" source line; the Economist Lens sat mid-page under
 * the KPI cards. The v8.8 spec (§02 — "Avoid isolated sub-apps and duplicate
 * global headers") lists Today's sections in ONE order with the Economist
 * Lens anchored lowest.
 *
 * Browser contract over `npm run start` (same webServer as the smoke suite):
 *   - ONE h1 and it reads "Today"; the Ask Rishi bar is present;
 *   - the briefing strip is gone, with the benchmark card as positive control;
 *   - the titled sections render in spec order, the Lens after Market mood;
 *   - no horizontal overflow at 390 / 768 / 1440, contained wrappers;
 *   - 44px primary targets on mobile; zero page errors on every visit.
 */
import { test, expect, type Page } from "@playwright/test";

const ROOT = "/";
const VIEWPORTS = [
  { name: "mobile-390", width: 390, height: 844 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "desktop-1440", width: 1440, height: 900 },
] as const;

/** The first-visit LegalDisclaimer modal blocks pointer interaction until
 * accepted — acknowledge it up front (the shell.spec.ts seed). */
async function acknowledgeDisclaimer(page: Page) {
  await page.addInitScript(() => {
    try { localStorage.setItem("rishi_disclaimer_v2", "accepted"); } catch {}
  });
}

/** Every uncaught exception on the page; asserted empty at the end of each test. */
function collectPageErrors(page: Page): () => string[] {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  return () => errors;
}

/** A sourced row: "Source · <IST stamp>", or the source's em-dash as-of, or the honest sourceless state. */
const SOURCED_OR_HONEST = /no source yet|[A-Za-z][A-Za-z .]* · (\w{3} \d{1,2} \w{3}, \d{2}:\d{2} IST|—)/;

test.describe("v88 Today hierarchy — one identity, titled sections, the Lens last", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("exactly one h1 and it reads Today; the Ask Rishi bar is present; zero page errors", async ({ page }) => {
    const errors = collectPageErrors(page);
    await acknowledgeDisclaimer(page);
    await page.goto(ROOT, { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1, { timeout: 20_000 });
    await expect(page.getByRole("heading", { level: 1, name: "Today", exact: true })).toBeVisible();
    await expect(page.locator("[data-today-ask-bar] input[aria-label='Ask Rishi']")).toBeVisible();
    await expect(page.locator("[data-today-ask-submit]")).toBeVisible();
    await expect(page.locator("[data-today-ask-bar] .prompt-chip").first()).toBeVisible();
    expect(errors()).toEqual([]);
  });

  test("the duplicate identity is gone — the benchmark card still renders every value with its source", async ({ page }) => {
    const errors = collectPageErrors(page);
    await acknowledgeDisclaimer(page);
    await page.goto(ROOT, { waitUntil: "domcontentloaded" });
    await expect(page.locator("[data-today-identity]")).toHaveCount(1, { timeout: 20_000 });
    await expect(page.locator("[data-today-subtitle]")).toHaveCount(1);
    // the as-of line carries the state chip and ONE source disclosure
    await expect(page.locator("[data-today-subtitle] .status-badge")).toHaveCount(1);
    await expect(page.locator("[data-today-subtitle]")).toContainText(/DELAYED|STALE/);
    const body = await page.locator("body").innerText();
    expect(body).not.toContain("GLOBAL COMMAND BRIEFING");
    expect(body).not.toContain("Rishi Terminal / Dashboard");
    expect(body).not.toContain("Observed:");
    expect(body).not.toContain("Market Overview");
    // POSITIVE CONTROL (C10): the India Benchmarks card renders its three rows
    const rows = page.locator("[data-home-indices] [data-index-card]");
    await expect(rows).toHaveCount(3);
    for (let i = 0; i < 3; i++) {
      const t = (await rows.nth(i).innerText()).replace(/\s+/g, " ");
      expect(t, `row ${i} carries a source, or the honest sourceless state`).toMatch(SOURCED_OR_HONEST);
      // an observed value carries a source; a sourceless one renders no number
      if (t.includes("no source yet")) expect(t).toContain("—");
      else expect(t).not.toContain("no source yet");
    }
    expect(errors()).toEqual([]);
  });

  test("the titled sections render in spec order as labelled regions; the Lens follows Market mood and the moves", async ({ page }) => {
    const errors = collectPageErrors(page);
    await acknowledgeDisclaimer(page);
    await page.goto(ROOT, { waitUntil: "domcontentloaded" });
    await expect(page.locator("[data-today-identity]")).toHaveCount(1, { timeout: 20_000 });
    const ORDER = ["Your book", "India Benchmarks", "Market Mood", "US Treasury Yield Curve", "Important moves", "News drivers", "Economist Lens"];
    const titles = await page.evaluate(() =>
      Array.from(document.querySelectorAll("[data-today-panel] h2")).map((h) => (h.textContent ?? "").trim()),
    );
    for (const t of ORDER) expect(titles.filter((x) => x === t).length, `${t} renders exactly once`).toBe(1);
    const pos = ORDER.map((t) => titles.indexOf(t));
    expect(pos).toEqual([...pos].sort((a, b) => a - b));

    const dom = await page.evaluate(() => {
      const q = (s: string) => document.querySelector(s);
      const lens = q("[data-p1-lens]");
      const mood = q("[data-home-mood]");
      const moves = q("[data-today-section='important-moves']");
      const news = q("[data-p1-five-things]");
      const panel = q("[data-today-panel]");
      if (!lens || !mood || !moves || !news || !panel) return null;
      const after = (a: Node, b: Node) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
      const labelled = Array.from(document.querySelectorAll("[data-today-panel] section[aria-labelledby]")).every((s) => {
        const id = s.getAttribute("aria-labelledby");
        const target = id ? document.getElementById(id) : null;
        return Boolean(target && target.tagName === "H2" && s.contains(target));
      });
      return {
        lensAfterMood: after(mood, lens),
        lensAfterMoves: after(moves, lens),
        lensAfterNews: after(news, lens),
        lensIsLast: panel.lastElementChild === lens,
        everyLabelledRegionResolves: labelled,
      };
    });
    expect(dom).toEqual({
      lensAfterMood: true,
      lensAfterMoves: true,
      lensAfterNews: true,
      lensIsLast: true,
      everyLabelledRegionResolves: true,
    });
    // headings descend without a skipped level (h1 -> h2 -> h3)
    const levels = await page.evaluate(() =>
      Array.from(document.querySelectorAll("h1, h2, h3, h4, h5, h6")).map((h) => Number(h.tagName[1])),
    );
    expect(levels[0]).toBe(1);
    for (let i = 1; i < levels.length; i++) expect(levels[i], `heading ${i} skips a level`).toBeLessThanOrEqual(levels[i - 1]! + 1);
    expect(errors()).toEqual([]);
  });

  test("the Ask bar hands its question to the shell's ONE Ask sheet, prefilled (PR #676 behaviour intact)", async ({ page }) => {
    const errors = collectPageErrors(page);
    await acknowledgeDisclaimer(page);
    await page.goto(ROOT, { waitUntil: "domcontentloaded" });
    const input = page.locator("[data-today-ask-bar] input[aria-label='Ask Rishi']");
    await expect(input).toBeVisible({ timeout: 20_000 });
    await expect(page.locator("[data-today-ask-submit]")).toBeDisabled();
    // X2 (Round 11) applies here too: the bar is server-rendered, so toBeVisible
    // passes BEFORE hydration attaches the controlled input's onChange. A
    // pre-hydration fill never reaches React state and the submit stays
    // disabled (run 52876402730 attempt 1, on the docs-only #692 — a slow,
    // fetch-storm CI minute; the same code passed #686/#691 minutes earlier).
    // Absorbed by re-filling inside a bounded window; the assertion stays hard.
    await page.waitForLoadState("load");
    await expect(async () => {
      await input.fill("Why did NIFTY 50 move today?");
      await expect(page.locator("[data-today-ask-submit]")).toBeEnabled({ timeout: 3_000 });
    }).toPass({ timeout: 30_000 });
    await page.locator("[data-today-ask-submit]").click();
    // the shared sheet (role=dialog, labelled by its heading) opens with the question prefilled
    const sheet = page.getByRole("dialog").filter({ has: page.locator("#ask-rishi-title") });
    await expect(sheet).toBeVisible({ timeout: 15_000 });
    await expect(sheet.getByLabel("Question for Rishi")).toHaveValue("Why did NIFTY 50 move today?");
    // the page still has exactly one h1 — the sheet adds an h2, never a second identity
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    expect(errors()).toEqual([]);
  });
});

for (const vp of VIEWPORTS) {
  test.describe(`v88 Today hierarchy @ ${vp.name} (${vp.width}x${vp.height})`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test("no horizontal overflow; the panel's descendants stay inside the viewport", async ({ page }) => {
      const errors = collectPageErrors(page);
      await acknowledgeDisclaimer(page);
      await page.goto(ROOT, { waitUntil: "domcontentloaded" });
      await expect(page.locator("[data-today-identity]")).toHaveCount(1, { timeout: 20_000 });
      await page.waitForTimeout(600); // let client price fetches settle
      const overflow = await page.evaluate(() => {
        const doc = document.documentElement;
        return doc.scrollWidth - doc.clientWidth;
      });
      expect(overflow, `${ROOT} overflows horizontally by ${overflow}px`).toBeLessThanOrEqual(1);
      // contained wrappers: nothing inside the Today panel extends past the viewport
      const offenders = await page.evaluate(() =>
        Array.from(document.querySelectorAll("[data-today-panel] *"))
          .filter((el) => {
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.right > window.innerWidth + 1;
          })
          .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)}`),
      );
      expect(offenders).toEqual([]);
      expect(errors()).toEqual([]);
    });

    if (vp.width <= 640) {
      test("primary targets reach 44px on mobile", async ({ page }) => {
        await acknowledgeDisclaimer(page);
        await page.goto(ROOT, { waitUntil: "domcontentloaded" });
        await expect(page.locator("[data-today-identity]")).toHaveCount(1, { timeout: 20_000 });
        for (const sel of ["[data-today-ask-submit]", ".today-identity .home-btn-primary", ".today-identity .home-btn-secondary"]) {
          const box = await page.locator(sel).boundingBox();
          expect(box, `${sel} renders`).not.toBeNull();
          expect(box!.height, `${sel} target height`).toBeGreaterThanOrEqual(44);
        }
      });
    }

    test("light and dark: the identity text keeps its contrast tokens (no transparent heading)", async ({ page }) => {
      await acknowledgeDisclaimer(page);
      await page.goto(ROOT, { waitUntil: "domcontentloaded" });
      const h1 = page.getByRole("heading", { level: 1, name: "Today", exact: true });
      await expect(h1).toHaveCount(1, { timeout: 20_000 });
      const light = await h1.evaluate((el) => getComputedStyle(el).color);
      await page.evaluate(() => document.documentElement.setAttribute("data-theme", "emerald-dark"));
      await expect(page.locator("html")).toHaveAttribute("data-theme", "emerald-dark");
      const dark = await h1.evaluate((el) => getComputedStyle(el).color);
      expect(light).not.toBe("rgba(0, 0, 0, 0)");
      expect(dark).not.toBe("rgba(0, 0, 0, 0)");
      expect(light).not.toBe(dark);
    });
  });
}
