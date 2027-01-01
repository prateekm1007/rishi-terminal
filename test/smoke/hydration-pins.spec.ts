/**
 * HYD-PINS (founder direction, 2026-10-10) — the three hydrated-or-empty
 * state pins, kept as committed CI guards AND run against production for
 * the round-43 legs:
 *
 *   1. /news — headlines render hydrated (>= 1 story card with its
 *      accessible name) or the page shows an EXPLICIT honest empty state
 *      ("The news feed is unavailable right now." / "No headlines yet."
 *      — the round-53 DELIV-4 wording; the pre-round-53 texts
 *      "Live news is unavailable right now." / "No stories available
 *      right now." no longer render and were re-pinned in round 54
 *      after the #404 copy change left this locator matching nothing).
 *      The list is client-fetched, so the browser-level settled state is
 *      the honest proof (the first-byte empty state is pinned in
 *      ssr-content.spec.ts).
 *   2. /pulse FX — the currency section settles to labelled live FX
 *      (>= 1 pair card) or the honest unavailable state; the transient
 *      "Fetching live currency rates…" is never terminal. The
 *      failure-injection leg (the route 503s) proves the resolution is
 *      failure-driven — the pre-fix tree stranded at "Fetching…" on
 *      failure (RED: docs/evidence/round43/red-hyd-pins.txt).
 *   3. /stocks — the per-row Rishi drawer affordance keeps its accessible
 *      name, its 28 px minimum touch target (the WCAG 2.2 floor by
 *      construction; the production leg records the measured ~50x28
 *      box), and a DESIGNED visible keyboard focus (the scoped
 *      focus-visible rule extended to the badge — the pre-fix tree only
 *      had the browser-default outline, RED in the same capture).
 */
import { test, expect } from "@playwright/test";

test.describe("HYD-PINS — hydrated-or-empty states on the real surfaces", () => {
  test("/news settles to hydrated headlines or an explicit honest empty state", async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem("rishi_disclaimer_v2", "accepted"));
    await page.goto("/news");

    // The settled-state poll (the R43 atomic discipline): the page shows
    // EITHER >= 1 hydrated story card (a role=link card with an accessible
    // name — the headline) OR one of the explicit honest empty texts.
    // A skeleton grid alone never satisfies the poll.
    //
    // Round 54 + 55 (the CI race, caught 13 Oct): the bare "No headlines
    // yet." line is ALSO the server-rendered FIRST BYTE (the NEWS-SSR
    // change) — matching it let the poll pass on the transient pre-fetch
    // state, and the visibility assertion below then raced the in-flight
    // fetch (CI failure: element(s) not found while the skeleton showed).
    // The poll now requires the POST-FETCH settled markers: the
    // unavailable text (fetch failed) or the verified-empty subline
    // ("The feed is empty right now" — hasFetched). The no-JS first-byte
    // state is pinned separately by the SSR content spec (ssr-content).
    const settledEmpty = page.getByText(
      /The news feed is unavailable right now\.|The feed is empty right now/,
    );
    await expect(async () => {
      const cards = await page.locator("main [role='link'][aria-label]").count();
      const empty = await settledEmpty.count();
      expect(cards >= 1 || empty >= 1, `settled state expected, cards=${cards} empty=${empty}`).toBe(true);
    }).toPass({ timeout: 30_000 });

    // Positive control on the hydrated branch: the card's accessible name
    // is a real headline (non-empty, not a skeleton artifact).
    const cards = await page.locator("main [role='link'][aria-label]").count();
    if (cards >= 1) {
      const label = await page.locator("main [role='link'][aria-label]").first().getAttribute("aria-label");
      expect((label ?? "").trim().length).toBeGreaterThan(10);
      // and the honest empty texts are NOT shown alongside data (the two
      // states are mutually exclusive by construction)
      await expect(settledEmpty).toHaveCount(0);
    } else {
      // the honest branch: the settled empty state is VISIBLE content
      await expect(settledEmpty.first()).toBeVisible();
      // and the founder-named headline line rides with it (RESP-2: the
      // exact words "No headlines yet." on the empty state).
      await expect(page.getByText("No headlines yet.")).toBeVisible();
    }
  });

  test("/pulse FX settles to labelled live FX or the honest unavailable state", async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem("rishi_disclaimer_v2", "accepted"));
    await page.goto("/pulse?tab=macro");

    // The currency section (the default macro tab). Scope by the section
    // heading — the RSC payload carries the same string, but the locator
    // matches the rendered card containing the FX states.
    // pulse-remove-legacy-board: the contract rides the Macro & Brief FX
    // shock panel (the legacy CURRENCY IMPACT tile is gone). Scope by the
    // panel's class — the RSC payload carries the same strings, but the
    // locator matches the rendered panel containing the FX states.
    const fxPanel = page.locator(".pb-sim-panel").first();
    await expect(fxPanel).toBeVisible({ timeout: 20_000 });

    // Settled-state poll: the simulator on an observed base spot (its
    // slider) or the honest withheld text. Nothing transient ever
    // satisfies the poll — a loading state is never a terminal state.
    const withheld = fxPanel.getByText("USD/INR spot not observed right now");
    const slider = fxPanel.locator('input[type="range"]');
    await expect(async () => {
      const live = await slider.count();
      const empty = await withheld.count();
      expect(live === 1 || empty === 1, `FX must settle, slider=${live} withheld=${empty}`).toBe(true);
    }).toPass({ timeout: 30_000 });

    // On the observed branch, the panel names the base spot it computes
    // from — labelled live FX, not bare numbers.
    if ((await slider.count()) === 1) {
      await expect(fxPanel.getByText(/base spot \d+\.\d{4}/)).toBeVisible();
    }
  });

  test("/pulse FX resolves to the honest unavailable state when the route fails (failure-driven, never stranded)", async ({ page }) => {
    // The bite leg: the pre-fix tree kept currencies === null on a
    // non-OK response and stranded at "Fetching live currency rates…"
    // forever. The fix resolves every failure to the honest state.
    await page.addInitScript(() => window.localStorage.setItem("rishi_disclaimer_v2", "accepted"));
    // pulse-remove-legacy-board: the FX state is the quote snapshot's
    // (/api/prices) — the legacy /api/pulse/currency tile is gone.
    await page.route(/\/api\/prices(\?.*)?$/, (route) =>
      route.fulfill({ status: 503, contentType: "application/json", body: '{"error":"unavailable"}' }),
    );
    await page.goto("/pulse?tab=macro");

    const fxPanel = page.locator(".pb-sim-panel").first();
    await expect(fxPanel).toBeVisible({ timeout: 20_000 });
    await expect(fxPanel.getByText("USD/INR spot not observed right now")).toBeVisible({ timeout: 15_000 });
    // no simulator renders without an observed base spot, and the stranding
    // text is gone once settled
    await expect(fxPanel.locator('input[type="range"]')).toHaveCount(0);
    await expect(fxPanel.getByText("Fetching live currency rates")).toHaveCount(0);
  });

  test("/stocks Rishi affordance: accessible name, >= 28px target, designed visible keyboard focus", async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem("rishi_disclaimer_v2", "accepted"));
    await page.goto("/stocks", { waitUntil: "networkidle" });

    const badges = page.locator("[data-intelligence-badge]");
    // Positive control: the affordances exist at breadth — the F008 page
    // slice equals PAGE_SIZE (50 rows) on every /stocks page; the full
    // 896-row universe stays reachable via the server-rendered
    // pagination nav (asserted below, C9: the guard travels with the
    // optimization).
    const count = await badges.count();
    expect(count).toBeGreaterThanOrEqual(50);

    // C9 paired breadth guard: pagination must not silently shrink the
    // reachable universe. The nav is server-rendered by app/stocks/page.tsx
    // as <nav aria-label="Pagination"> with one numbered <a> per page —
    // the CI seed universe is 896 rows / 50 per page = 18 pages, so
    // >= 18 links proves every row stays one server-rendered hop away.
    // (The nav is the page's ONLY aria-label="Pagination" element —
    // verified by grep across app/ and components/.)
    const paginationLinks = page.locator('nav[aria-label="Pagination"] a');
    const linkCount = await paginationLinks.count();
    expect(linkCount).toBeGreaterThanOrEqual(18);

    const badge = badges.first();
    // the accessible name contract (the D2 pin: the opener tells you what
    // it opens, and for which server-resolved symbol)
    const name = await badge.getAttribute("aria-label");
    expect(name).toMatch(/^Open Rishi intelligence for [A-Z0-9&_.=/-]+$/);

    // the touch target: 28 px tall by construction (inline style, global
    // border-box); width >= the 24 px WCAG 2.2 minimum. The production
    // leg records the measured ~50x28 box (content adds width).
    const box = await badge.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { w: r.width, h: r.height };
    });
    expect(box.h).toBe(28);
    expect(box.w).toBeGreaterThanOrEqual(28);

    // the DESIGNED visible keyboard focus: the scoped focus-visible rule
    // covers the badge (extended in this change; the pre-fix tree had
    // only the browser-default outline — RED in the fail-first capture).
    await page.keyboard.press("Tab");
    await badge.focus();
    const focus = await badge.evaluate((el) => {
      const cs = getComputedStyle(el);
      return {
        focusVisible: el.matches(":focus-visible"),
        outlineStyle: cs.outlineStyle,
        outlineWidth: parseFloat(cs.outlineWidth),
      };
    });
    expect(focus.focusVisible).toBe(true);
    expect(focus.outlineStyle).toBe("solid");
    expect(focus.outlineWidth).toBeGreaterThanOrEqual(2);
  });
});
