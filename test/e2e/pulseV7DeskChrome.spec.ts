import { test, expect, type Locator, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

/**
 * [pulse-v7-desk-chrome] — the verification gate for the v7 desk shell on
 * /pulse (the repo's axe pattern: test/smoke/pulseShell6Tab.spec.ts).
 *
 * Axe contract (E6-08): every desk SURFACE — the closed page, the command
 * palette, the 60-Sec Brief modal, the My Brief drawer and the signal
 * inspector — scans clean under axe-core for the WCAG 2.0/2.1/2.2 A+AA rule
 * sets, in BOTH shell themes, at the 1440px desk and the 390px mobile
 * viewport. A violation is a defect — FIX it, never waive it.
 *
 * Behaviour legs never depend on live market data: the sibling tabs emit the
 * shared DOM contract (`data-inspect`, `data-pin`), so the legs inject
 * exactly those attributes into the pulse root and assert on structure,
 * persistence, focus and the console — not on a quote being present.
 *
 * Screenshots are EVIDENCE ARTIFACTS (PULSE_DESK_SHOTS=1 writes them to
 * docs/evidence/round-pulse-v7-desk-chrome/screenshots/); CI runs the gate
 * legs only.
 */
const WCAG_AA_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const THEMES: Array<["emerald-light" | "emerald-dark", "light" | "dark"]> = [
  ["emerald-light", "light"],
  ["emerald-dark", "dark"],
];
const SHOTS_DIR = join(process.cwd(), "docs", "evidence", "round-pulse-v7-desk-chrome", "screenshots");
const SHOTS = process.env.PULSE_DESK_SHOTS === "1";

async function prepare(page: Page, theme: "emerald-light" | "emerald-dark") {
  // The DEMO-6 pattern: accept the first-visit disclaimer so the modal
  // does not overlay every scanned state; pin the theme.
  await page.addInitScript(
    ([t]) => {
      try {
        window.localStorage.setItem("rishi_disclaimer_v2", "accepted");
        window.localStorage.setItem("rishi.theme", t);
      } catch {
        /* storage unavailable — the legs fail loudly below */
      }
    },
    [theme],
  );
}

/**
 * Hydration errors are a desk defect (persisted state must never mismatch
 * SSR). A production build reports them as React's minified error codes
 * (#418/#423/#425/#426), not as the word "hydration" — both are caught, and
 * so is any uncaught exception.
 */
const HYDRATION_ERROR = /hydrat|react(?:js)?\.org\/errors\/(?:418|423|425|426)\b|react\.dev\/errors\/(?:418|423|425|426)\b/i;
function pageErrors(page: Page): { hydration: string[]; uncaught: string[] } {
  const found = { hydration: [] as string[], uncaught: [] as string[] };
  page.on("console", (msg) => {
    if (msg.type() === "error" && HYDRATION_ERROR.test(msg.text())) found.hydration.push(msg.text());
  });
  page.on("pageerror", (err) => {
    const text = String(err);
    if (HYDRATION_ERROR.test(text)) found.hydration.push(text);
    else found.uncaught.push(text);
  });
  return found;
}

/** The route hint a pulse URL must show (the shell's own derivation, restated). */
function expectedHint(path: string): string {
  const q = new URL(path, "http://localhost").searchParams;
  const tab = q.get("tab") ?? "overview";
  const sub = q.get("sub");
  return tab === "global" && (sub === "crypto" || sub === "forex") ? `/pulse?tab=global&sub=${sub}` : `/pulse?tab=${tab}`;
}

async function openPulse(page: Page, path = "/pulse") {
  await page.goto(path, { waitUntil: "load", timeout: 45_000 });
  // Anchor on the NEW document: wait until its route hint names the target
  // URL (a same-path goto that changes only the query can briefly expose the
  // outgoing document to the locator engine; a page-world predicate cannot
  // see two documents at once).
  // ...and until hydration has settled: while React completes the page's
  // streaming Suspense segment (its hidden `S:0` container), the streamed
  // copy and the mounted copy of the desk coexist for a few milliseconds.
  await page.waitForFunction(
    (hint) =>
      document.querySelectorAll("#openCmdPalette").length === 1 && document.querySelector("#routeHint")?.textContent === hint,
    expectedHint(path),
    { timeout: 15_000 },
  );
  // the desk is hydrated once the masthead utilities are interactive.
  // The settle above can be followed by ANOTHER segment swap (count 1 → 2 → 1
  // again), and a strict locator throws on the transient pair without
  // retrying (CI runs 53278380494 and 53287195662: "resolved to 2 elements").
  // The streamed copy is never visible, so the assertion targets the visible
  // copy and lets Playwright retry until it is on screen.
  await expect(page.locator("#openCmdPalette").filter({ visible: true }).last()).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(600);
}

/**
 * A dialog's control must be the top-most element at its own centre. An
 * overlay that sits UNDER the shell's sticky header (z-index 100) still
 * passes a plain visibility check, so this gate asks the page itself what
 * is on top — it caught the desk's original z-index band.
 */
async function coveredBy(locator: Locator): Promise<string | null> {
  await expect(locator).toBeVisible();
  return locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    const onTop = top !== null && (top === el || el.contains(top));
    return onTop
      ? null
      : `${top ? `${top.tagName.toLowerCase()}${top.id ? "#" + top.id : ""}.${String((top as HTMLElement).className).split(" ")[0]}` : "nothing"}`;
  });
}

async function expectOnTop(locator: Locator) {
  expect(await coveredBy(locator), `${locator} is covered by another element`).toBeNull();
}

/** The element's box lies entirely inside the viewport (nothing runs off-screen). */
async function expectInsideViewport(locator: Locator) {
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  const viewport = locator.page().viewportSize();
  expect(viewport).not.toBeNull();
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(viewport!.height + 0.5);
}

/** Inject a sibling tab's contract element into the pulse root. */
async function inject(page: Page, html: string) {
  await page.evaluate((markup) => {
    const host = document.createElement("div");
    host.id = "desk-contract-probe";
    host.innerHTML = markup;
    host.style.position = "fixed";
    host.style.bottom = "8px";
    host.style.left = "8px";
    host.style.zIndex = "10";
    host.style.background = "var(--pb-paper, #fff)";
    host.style.padding = "4px";
    document.querySelector(".pulse-broadsheet")?.appendChild(host);
  }, html);
}

const SURFACES: Array<[string, (page: Page) => Promise<void>]> = [
  ["closed", async () => {}],
  ["palette", async (page) => {
    await page.locator("#openCmdPalette").click();
    await expect(page.locator("#cmdModal")).toBeVisible();
    // above the sticky shell header, and the whole card on screen
    await expectOnTop(page.locator("#cmdInput"));
    await expectInsideViewport(page.locator("#cmdModal"));
    await expectInsideViewport(page.locator("#cmdInput"));
  }],
  ["brief", async (page) => {
    await page.locator("#openBriefModal").click();
    await expect(page.locator("#briefModal")).toBeVisible();
    await expectOnTop(page.locator("#briefModalTitle"));
    await expectOnTop(page.locator("#briefModal button", { hasText: "Close" }));
    await expectInsideViewport(page.locator("#briefModalTitle"));
  }],
  ["drawer", async (page) => {
    await page.locator("#toggleDeskDrawer").click();
    await expect(page.locator("#deskDrawer")).toBeVisible();
    await expectOnTop(page.locator("#copyMemoBtn"));
    await expectOnTop(page.locator("#deskNoteInput"));
  }],
  ["inspector", async (page) => {
    await inject(page, '<button type="button" data-inspect="NIFTY 50">probe</button>');
    await page.locator("#desk-contract-probe button").click();
    await expect(page.locator("#inspectDrawer")).toBeVisible();
    await expectOnTop(page.locator("#inspectTitle"));
    await expectOnTop(page.locator("#inspectDrawer button", { hasText: "Close" }));
  }],
];

async function scan(page: Page) {
  await page.waitForTimeout(500);
  return new AxeBuilder({ page }).withTags(WCAG_AA_TAGS).analyze();
}

function assertClean(
  surface: string,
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
    `axe found ${violations.length} violation kinds on the ${surface} desk surface (${state}):\n    ${summary}`,
  ).toEqual([]);
}

// Each viewport gets its OWN describe: test.use() applies to its whole
// suite, so a loop of test.use() calls inside one describe would leave every
// leg on the last viewport.
for (const [w, h, vpName] of [
  [1440, 900, "1440px"],
  [390, 844, "390px"],
] as const) {
  test.describe(`[pulse-v7-desk-chrome] axe — five desk surfaces, both themes, ${vpName}`, () => {
    test.use({ viewport: { width: w, height: h } });
    for (const [theme, themeName] of THEMES) {
      for (const [surface, open] of SURFACES) {
        test(`axe: /pulse — ${surface} (${themeName}, ${vpName}) is free of WCAG 2.2 AA violations`, async ({ page }) => {
          await prepare(page, theme);
          await openPulse(page);
          await open(page);
          // positive control (B-18): the surface really is on screen
          if (surface !== "closed") await expect(page.locator(surface === "inspector" ? "#inspectDrawer" : `#${surface === "palette" ? "cmdModal" : surface === "brief" ? "briefModal" : "deskDrawer"}`)).toBeVisible();
          assertClean(surface, `${themeName}, ${vpName}`, (await scan(page)).violations);
          if (SHOTS) {
            mkdirSync(SHOTS_DIR, { recursive: true });
            await page.screenshot({ path: join(SHOTS_DIR, `${surface}-${themeName}-${vpName}.png`), fullPage: surface === "closed" });
          }
        });
      }
    }
  });
}

test.describe("[pulse-v7-desk-chrome] the depth toggle", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("default Deep; Skim hides .deep-only, shows the banner, persists across reload, and returns to Deep", async ({ page }) => {
    await prepare(page, "emerald-light");
    const errors = pageErrors(page);
    await openPulse(page);
    const root = page.locator(".pulse-broadsheet");
    await expect(root).toHaveAttribute("data-depth", "deep");
    await expect(page.locator('[data-depth-btn="deep"]').first()).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#skimBanner")).toHaveCount(0);
    // a sibling tab's deep-only element
    await inject(page, '<p class="deep-only" id="deep-probe">deep only</p>');
    await expect(page.locator("#deep-probe")).toBeVisible();

    await page.locator('.pvd-seg-toggle [data-depth-btn="skim"]').click();
    await expect(root).toHaveAttribute("data-depth", "skim");
    await expect(page.locator('[data-depth-btn="skim"]').first()).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#skimBanner")).toBeVisible();
    await expect(page.locator("#deep-probe")).toBeHidden();
    expect(await page.evaluate(() => window.localStorage.getItem("rishi_pulse_depth_v3"))).toBe('"skim"');

    // persisted: the stored depth is what the hydrated page reads
    await openPulse(page);
    await expect(root).toHaveAttribute("data-depth", "skim");
    await expect(page.locator("#skimBanner")).toBeVisible();

    // the banner's own way back
    await page.locator("#skimBanner [data-depth-btn]").click();
    await expect(root).toHaveAttribute("data-depth", "deep");
    await expect(page.locator("#skimBanner")).toHaveCount(0);
    expect(await page.evaluate(() => window.localStorage.getItem("rishi_pulse_depth_v3"))).toBe('"deep"');
    // no hydration mismatch and no uncaught exception across the whole flow
    expect(errors.hydration).toEqual([]);
    expect(errors.uncaught).toEqual([]);
  });

  test("the route hint names the tab and a non-default Global sub-view", async ({ page }) => {
    await prepare(page, "emerald-light");
    await openPulse(page, "/pulse?tab=global&sub=crypto");
    await expect(page.locator("#routeHint")).toHaveText("/pulse?tab=global&sub=crypto");
    await openPulse(page, "/pulse?tab=sectors");
    await expect(page.locator("#routeHint")).toHaveText("/pulse?tab=sectors");
  });

  test("the next-tab row advances, then wraps back to Overview", async ({ page }) => {
    await prepare(page, "emerald-light");
    await openPulse(page, "/pulse?tab=macro");
    await expect(page.locator(".next-tab-row a")).toHaveText("Next: Block Deals →");
    await expect(page.locator(".next-tab-row a")).toHaveAttribute("href", "/pulse?tab=deals");
    await openPulse(page, "/pulse?tab=evidence");
    await expect(page.locator(".next-tab-row a")).toHaveText("Back to Overview ↺");
    // the row is not a footer: exactly one of it, and it sits ABOVE the page's
    // own advice line in document order (the shell's #740 site footer follows)
    await expect(page.locator(".next-tab-row")).toHaveCount(1);
    const rowBeforeAdvice = await page.evaluate(() => {
      const row = document.querySelector(".next-tab-row");
      const advice = Array.from(document.querySelectorAll("div")).find((d) => d.childElementCount === 0 && (d.textContent ?? "").startsWith("NOT INVESTMENT ADVICE"));
      return !!row && !!advice && (row.compareDocumentPosition(advice) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    });
    expect(rowBeforeAdvice).toBe(true);
  });
});

test.describe("[pulse-v7-desk-chrome] the command palette", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("opens from Jump, Ctrl+K and /, filters, runs with Enter, closes on Esc and returns focus", async ({ page }) => {
    await prepare(page, "emerald-light");
    await openPulse(page);
    const jump = page.locator("#openCmdPalette");
    await jump.click();
    await expect(page.locator("#cmdModal")).toBeVisible();
    await expect(page.locator("#cmdInput")).toBeFocused();
    // the short list before typing, with the active option announced
    const options = page.locator("#cmdList [role=option]");
    expect(await options.count()).toBe(14);
    await expect(page.locator("#cmdInput")).toHaveAttribute("aria-activedescendant", "cmd-opt-0");

    // Esc closes only the palette and focus returns to the opener
    await page.keyboard.press("Escape");
    await expect(page.locator("#cmdModal")).toHaveCount(0);
    await expect(jump).toBeFocused();

    // the keyboard routes: Ctrl+K and /
    await page.keyboard.press("Control+k");
    await expect(page.locator("#cmdModal")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.keyboard.press("/");
    await expect(page.locator("#cmdModal")).toBeVisible();
    await expect(page.locator("#cmdInput")).toBeFocused();

    // filter over label + kind + sub; a structural item is always present
    await page.keyboard.type("macro");
    await expect(page.locator("#cmdList [role=option]")).toHaveCount(1);
    await expect(page.locator("#cmdList [role=option]")).toContainText("Go to Macro & Brief");
    // a no-match query states it honestly
    await page.keyboard.type("zzzz");
    await expect(page.locator(".pvd-cmd-empty")).toContainText("No match for");
    await page.keyboard.press("Escape");

    // Enter runs the selected item through the URL mechanism
    await jump.click();
    await page.keyboard.type("evidence");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/pulse\?tab=evidence/);
    await expect(page.locator("#cmdModal")).toHaveCount(0);
  });

  test("a backdrop click closes the palette; the backdrop itself does not run an item", async ({ page }) => {
    await prepare(page, "emerald-light");
    await openPulse(page);
    await page.locator("#openCmdPalette").click();
    await expect(page.locator("#cmdModal")).toBeVisible();
    await page.mouse.click(20, 20);
    await expect(page.locator("#cmdModal")).toHaveCount(0);
    await expect(page).toHaveURL(/\/pulse$/);
  });
});

test.describe("[pulse-v7-desk-chrome] pins, the drawer and the clipboard", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("a sibling's + button pins, the shell owns the pressed state, the chip appears, the memo carries the pin", async ({ page, context }) => {
    await prepare(page, "emerald-light");
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await openPulse(page);
    await inject(page, '<button type="button" class="pin-btn" data-pin="Metal">+</button>');
    const pin = page.locator("#desk-contract-probe .pin-btn");
    await expect(pin).toHaveText("+");
    await expect(pin).toHaveAttribute("aria-label", "Pin Metal to My Brief");
    await expect(page.locator("#toggleDeskDrawer")).toHaveText("My Brief (0)");

    await pin.click();
    await expect(pin).toHaveText("✓");
    await expect(pin).toHaveAttribute("aria-pressed", "true");
    await expect(pin).toHaveAttribute("aria-label", "Unpin Metal");
    await expect(page.locator("#toggleDeskDrawer")).toHaveText("My Brief (1)");
    await expect(page.locator("#toast")).toHaveText("Pinned Metal to My Brief");
    await expect(page.locator("#toast")).toHaveAttribute("role", "status");
    await expect(page.locator("#toast")).toHaveAttribute("aria-live", "polite");
    // the toast leaves after its 2.5 s life
    await expect(page.locator("#toast")).not.toHaveClass(/show/, { timeout: 5_000 });

    // a re-rendered sibling row comes back as a plain + and is refreshed
    await page.evaluate(() => {
      const btn = document.querySelector("#desk-contract-probe .pin-btn");
      if (btn) btn.textContent = "+";
    });
    await expect(pin).toHaveText("✓");

    // the drawer lists the pin; the memo text carries it
    await page.locator("#toggleDeskDrawer").click();
    await expect(page.locator("#deskDrawer")).toBeVisible();
    await expect(page.locator("#pinChipList")).toContainText("Metal");
    await expect(page.locator("#pinChipList [data-unpin]")).toHaveAttribute("aria-label", "Unpin Metal");
    await page.locator("#copyMemoBtn").click();
    await expect(page.locator("#toast")).toHaveText(/Copied Markdown desk memo|Copy unavailable/);
    const memo = await page.evaluate(() => navigator.clipboard.readText());
    if (await page.locator("#toast").textContent().then((t) => t?.startsWith("Copied"))) {
      expect(memo).toContain("### Rishi Market Pulse — Desk Memo");
      expect(memo).toContain("  - Metal");
    }

    // × unpins through the delegated handler
    await page.locator("#pinChipList [data-unpin]").click();
    await expect(page.locator("#toggleDeskDrawer")).toHaveText("My Brief (0)");
    await expect(pin).toHaveText("+");
    await expect(page.locator("#pinChipList")).toContainText("No signals pinned yet");
  });

  test("the desk note persists and Esc closes the drawer with focus returned to its toggle", async ({ page }) => {
    await prepare(page, "emerald-light");
    await openPulse(page);
    await page.locator("#toggleDeskDrawer").click();
    const note = page.locator("#deskNoteInput");
    await note.fill("Watching the range before the next session.");
    expect(await page.evaluate(() => window.localStorage.getItem("rishi_pulse_note_v3"))).toBe('"Watching the range before the next session."');
    await page.keyboard.press("Escape");
    await expect(page.locator("#deskDrawer")).toBeHidden();
    await expect(page.locator("#toggleDeskDrawer")).toBeFocused();
    await openPulse(page);
    await page.locator("#toggleDeskDrawer").click();
    await expect(page.locator("#deskNoteInput")).toHaveValue("Watching the range before the next session.");
  });
});

test.describe("[pulse-v7-desk-chrome] the inspector and the brief", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("the top-most gate bites: an overlay pushed back under the shell's sticky header is detected (negative control)", async ({ page }) => {
    await prepare(page, "emerald-light");
    await openPulse(page);
    // the mockup's original z-index, below the live shell header's 100
    await page.addStyleTag({ content: ".pvd-slide-backdrop { z-index: 95 !important; }" });
    await inject(page, '<button type="button" data-inspect="NIFTY 50">probe</button>');
    await page.locator("#desk-contract-probe button").click();
    const title = page.locator("#inspectTitle");
    await expect(title).toBeVisible();
    // the gate reports a cover, and the cover is the shell's sticky header
    expect(await coveredBy(title)).not.toBeNull();
    const coveredByShellHeader = await title.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return top !== null && top.closest(".shell-header") !== null;
    });
    expect(coveredByShellHeader).toBe(true);
  });

  test("data-inspect opens the slide-over, Enter opens it from a focused row, an unknown key opens nothing", async ({ page }) => {
    await prepare(page, "emerald-light");
    await openPulse(page);
    await inject(
      page,
      '<div role="button" tabindex="0" data-inspect="S&P 500">row</div><button type="button" data-inspect="NOPE-SUCH-KEY">bad</button>',
    );
    const row = page.locator("#desk-contract-probe [role=button]");
    await row.focus();
    await page.keyboard.press("Enter");
    const drawer = page.locator("#inspectDrawer");
    await expect(drawer).toBeVisible();
    await expect(drawer).toHaveAttribute("role", "dialog");
    await expect(drawer).toHaveAttribute("aria-modal", "true");
    await expect(drawer).toContainText("S&P 500");
    for (const label of ["Snapshot Print", "Session Change", "Observed", "Owning Desk", "Compare side-by-side"]) {
      await expect(drawer).toContainText(label);
    }
    // Esc closes the topmost surface and focus comes back to the row
    await page.keyboard.press("Escape");
    await expect(page.locator("#inspectBackdrop")).toHaveCount(0);
    await expect(row).toBeFocused();

    await page.locator('#desk-contract-probe button[data-inspect="NOPE-SUCH-KEY"]').click();
    await expect(page.locator("#inspectBackdrop")).toHaveCount(0);
  });

  test("Esc closes palette → inspector → brief in order, one surface at a time", async ({ page }) => {
    await prepare(page, "emerald-light");
    await openPulse(page);
    await page.locator("#openBriefModal").click();
    await expect(page.locator("#briefModal")).toBeVisible();
    await expect(page.locator("#briefModal")).toContainText("Your 60-Second Brief");
    for (const kicker of ["1 · The Big Move", "2 · The Biggest Divergence", "3 · What"]) {
      await expect(page.locator("#briefModal")).toContainText(kicker);
    }
    await page.keyboard.press("Control+k");
    await expect(page.locator("#cmdModal")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("#cmdModal")).toHaveCount(0);
    // the brief underneath is still open — Esc closed the topmost only
    await expect(page.locator("#briefModal")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("#briefModal")).toHaveCount(0);
    await expect(page.locator("#openBriefModal")).toBeFocused();
  });

  test("keys 1–6 switch tabs when not typing, and do nothing inside a text field", async ({ page }) => {
    await prepare(page, "emerald-light");
    await openPulse(page);
    await page.keyboard.press("3");
    await expect(page).toHaveURL(/\/pulse\?tab=sectors/);
    await page.locator("#toggleDeskDrawer").click();
    await page.locator("#deskNoteInput").fill("");
    await page.locator("#deskNoteInput").type("4");
    await expect(page.locator("#deskNoteInput")).toHaveValue("4");
    await expect(page).toHaveURL(/\/pulse\?tab=sectors/);
  });
});
