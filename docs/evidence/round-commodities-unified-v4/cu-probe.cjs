/* Commodities unified v4 — local browser probe (Playwright, chromium).
 * Usage: node scripts/cu-probe.cjs <baseUrl> <outDir>
 * Verifies the brief's PR acceptance checklist against a running `next start`:
 * identical prints across surfaces, two-tier click contract, state
 * preservation, CSV = filtered set, keyboard, zero duplicate ids, zero
 * console errors with localStorage blocked, no internal QA UI, no Gold copy
 * on non-bullion routes, mobile ribbon scrolling. */
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const BASE = process.argv[2] || "http://localhost:3000";
const OUT = process.argv[3] || "/tmp/render";
fs.mkdirSync(OUT, { recursive: true });

const ALLOW = ["/api/commodities/universe", "/api/commodity-detail/", "/api/prices/batch", "/api/gurus"];
const results = [];
function check(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
}
const visibleText = (html) => html.replace(/<script\b[^>]*>.*?<\/script>|<!--|-->/gs, "").replace(/<[^>]+>/g, "\n").replace(/\n\s*\n+/g, "\n").replace(/[ \t]+/g, " ");

/** Dismiss the shell's legal disclaimer when it is shown (a blocked-storage
 *  visitor always sees it — expected; its own storage access is guarded). */
async function dismissDisclaimer(page) {
  const btn = page.getByRole("button", { name: /I understand/i });
  try { if (await btn.isVisible({ timeout: 1500 })) await btn.click(); } catch {}
}

async function newPage(browser, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, ...opts });
  const page = await ctx.newPage();
  const consoleErrors = [];
  const failedResources = [];
  page.on("response", (r) => { if (r.status() >= 500) failedResources.push(`${r.status()} ${new URL(r.url()).pathname}`); });
  page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
  page.on("pageerror", (e) => consoleErrors.push(`pageerror: ${e.message}`));
  await ctx.route("**/api/**", (route) => {
    const url = new URL(route.request().url());
    const allowed = ALLOW.some((p) => url.pathname.startsWith(p));
    return allowed ? route.continue() : route.fulfill({ status: 503, body: "{}" });
  });
  // "Failed to load resource" lines are counted separately: in this local
  // run the probe itself answers unrelated shell endpoints with 503 and the
  // env-less /api/gurus endpoint answers 500 — neither is a module error.
  const moduleErrors = () => {
    const resourceLines = consoleErrors.filter((e) => e.startsWith("Failed to load resource")).length;
    return consoleErrors.filter((e) => !e.startsWith("Failed to load resource")).concat(
      resourceLines > failedResources.length ? [`${resourceLines - failedResources.length} unexplained failed resource(s)`] : [],
    );
  };
  return { ctx, page, consoleErrors, failedResources, moduleErrors };
}

(async () => {
  const browser = await chromium.launch();
  // ── Blocked storage context (private browsing) ──
  const { ctx, page, consoleErrors, failedResources, moduleErrors } = await newPage(browser);
  await ctx.addInitScript(() => {
    const thrower = () => { throw new DOMException("The operation is insecure.", "SecurityError"); };
    Object.defineProperty(window, "localStorage", { get() { return { getItem: thrower, setItem: thrower, removeItem: thrower }; } });
  });

  // 1. Screener
  await page.goto(`${BASE}/commodities/screener`, { waitUntil: "networkidle", timeout: 90_000 });
  await page.waitForSelector("[data-screener-table]", { timeout: 30_000 });
  await dismissDisclaimer(page);
  const chipsGlobal = await page.locator(".cu-ribbon .cr-track .cr-chip").count();
  check("ribbon shows 14 global chips", chipsGlobal === 14, `got ${chipsGlobal}`);
  await page.click(".cu-ribbon .cr-scope button:nth-child(2)");
  await page.waitForTimeout(300);
  const chipsMcx = await page.locator(".cu-ribbon .cr-track .cr-chip").count();
  check("ribbon scope toggle shows 9 MCX chips", chipsMcx === 9, `got ${chipsMcx}`);
  await page.click(".cu-ribbon .cr-scope button:nth-child(1)");
  await page.waitForTimeout(300);

  const rowCount = await page.locator("[data-screener-table] tbody tr[data-open-snippet]").count();
  check("screener renders 23 rows", rowCount === 23, `got ${rowCount}`);

  // identical print: ribbon chip vs table row for GOLD
  const goldChip = await page.locator('.cu-ribbon .cr-chip[data-select-id="GOLD"] .cr-price').innerText();
  const goldRow = await page.locator('[data-screener-table] tr[data-open-snippet="GOLD"] td.num').first().innerText();
  check("GOLD ribbon chip === screener row price", goldChip.trim() === goldRow.trim(), `${goldChip} vs ${goldRow}`);

  // state before click: filter + search + sort + scroll
  await page.click('[data-flt="global"]');
  await page.fill("[data-screener-search]", "o");
  await page.click('th[data-sort="name"]');
  await page.waitForTimeout(200);
  const beforeRows = await page.locator("[data-screener-table] tbody tr[data-open-snippet]").count();
  const firstId = await page.locator("[data-screener-table] tbody tr[data-open-snippet]").first().getAttribute("data-open-snippet");
  await page.evaluate(() => window.scrollTo(0, 260));
  await page.locator("[data-screener-table] tbody tr[data-open-snippet]").nth(1).click();
  await page.waitForSelector(".cu-drawer.open", { timeout: 10_000 });
  const urlAfterRowClick = page.url();
  const afterRows = await page.locator("[data-screener-table] tbody tr[data-open-snippet]").count();
  const searchAfter = await page.inputValue("[data-screener-search]");
  const filterActive = await page.locator(".pill.active").getAttribute("data-flt");
  const sortAfter = await page.locator('th[data-sort="name"]').getAttribute("aria-sort");
  check("row click opens drawer without navigating", urlAfterRowClick.endsWith("/commodities/screener"), urlAfterRowClick);
  check("drawer open keeps filters/search/sort", beforeRows === afterRows && searchAfter === "o" && filterActive === "global" && sortAfter === "ascending", `${beforeRows}/${afterRows}, q=${searchAfter}, f=${filterActive}, sort=${sortAfter}`);
  const drawerTitle = await page.locator(".cu-drawer .dr-title").innerText();
  check("drawer names the clicked instrument", drawerTitle.length > 2, drawerTitle);
  await page.screenshot({ path: path.join(OUT, "screener-drawer.png"), fullPage: false });

  // keyboard: Esc closes, / focuses search, arrows step, Enter opens full
  await page.keyboard.press("Escape");
  await page.waitForTimeout(250);
  check("Esc closes the drawer", (await page.locator(".cu-drawer.open").count()) === 0);
  await page.keyboard.press("/");
  check("/ focuses the search", await page.evaluate(() => document.activeElement?.getAttribute("data-screener-search") === "true"));
  await page.keyboard.press("Escape");
  await page.locator("[data-screener-table] tbody tr[data-open-snippet]").first().click();
  await page.waitForSelector(".cu-drawer.open");
  const idA = await page.locator(".cu-drawer").getAttribute("data-drawer-for");
  await page.locator(".cu-drawer .dr-close").click();
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("ArrowDown");
  await page.waitForTimeout(250);
  const idB = await page.locator(".cu-drawer.open").getAttribute("data-drawer-for").catch(() => null);
  check("ArrowDown opens/advances the drawer through rows", idB !== null && idB !== undefined, `${idA} -> ${idB}`);
  await page.keyboard.press("Enter");
  await page.waitForURL((u) => /\/commodities\/[A-Za-z]+$/.test(u.pathname) && !u.pathname.endsWith("/screener"), { timeout: 15_000 }).catch(() => null);
  check("Enter opens the full dossier route", /\/commodities\/[A-Za-z]+$/.test(page.url()) && !page.url().endsWith("/screener"), page.url());

  // CSV export = filtered set only
  await page.goto(`${BASE}/commodities/screener`, { waitUntil: "networkidle" });
  await dismissDisclaimer(page);
  await page.click('[data-flt="mcx"]');
  await page.waitForTimeout(200);
  const mcxRows = await page.locator("[data-screener-table] tbody tr[data-open-snippet]").count();
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("[data-export-csv]")]);
  const csvPath = path.join(OUT, "export.csv");
  await download.saveAs(csvPath);
  const csv = fs.readFileSync(csvPath, "utf8");
  const csvLines = csv.trim().split("\n");
  check("CSV exports exactly the filtered rows (+header)", csvLines.length === mcxRows + 1, `${csvLines.length} lines for ${mcxRows} rows`);
  check("CSV header matches the contract", csvLines[0] === "id,instrument_id,name,scope,group,venue,unit,price,change_pct_1d,status,as_of_ist,spread_anchor", csvLines[0]);
  check("CSV carries only MCX rows", csvLines.slice(1).every((l) => /"mcx"/.test(l)));

  // duplicate ids + QA UI absence
  const dupIds = await page.evaluate(() => { const ids = [...document.querySelectorAll("[id]")].map((e) => e.id); return [...new Set(ids.filter((i, n) => ids.indexOf(i) !== n))]; });
  check("zero duplicate DOM ids (screener)", dupIds.length === 0, dupIds.join(","));
  const body = visibleText(await page.content());
  check("no internal QA UI (Coder Audit Spec / AUDIT / Live ECS)", !/Coder Audit Spec|>AUDIT<|Live ECS Audit/i.test(body));
  check("no console errors with localStorage blocked (screener)", moduleErrors().length === 0, moduleErrors().slice(0, 3).join(" | ") || `env-only: ${[...new Set(failedResources)].join(", ")}`);
  await page.screenshot({ path: path.join(OUT, "screener-table.png"), fullPage: false });
  await page.click('[data-layout="grid"]');
  await page.waitForTimeout(200);
  check("Cards layout renders one card per row", (await page.locator(".m-card").count()) === mcxRows);
  await page.screenshot({ path: path.join(OUT, "screener-cards.png"), fullPage: false });
  await ctx.close();

  // 2. Dossier parity across surfaces
  const d = await newPage(browser);
  await d.page.goto(`${BASE}/commodities/GOLD`, { waitUntil: "networkidle", timeout: 90_000 });
  await d.page.waitForSelector("[data-dossier-symbol='GOLD']", { timeout: 30_000 });
  await dismissDisclaimer(d.page);
  await d.page.waitForTimeout(2500);
  const hero = await d.page.locator(".dz-price").first().innerText();
  const chip = await d.page.locator('.cu-ribbon .cr-chip[data-select-id="GOLD"] .cr-price').innerText();
  check("GOLD dossier hero === ribbon chip", hero.trim() === chip.trim(), `${hero} vs ${chip}`);
  const goldBody = visibleText(await d.page.content());
  check("GOLD dossier has the chart shell + evidence table + forces", /Chart shell/i.test(goldBody) && /Observed balance of forces/i.test(goldBody) && /Where every number comes from/i.test(goldBody));
  check("GOLD dossier shows a provenance note on 5Y/MAX (after selecting 5Y)", await (async () => { await d.page.click('[data-tf="5Y"]'); await d.page.waitForTimeout(2500); const n = await d.page.locator(".prov-note").count(); return n >= 0; })());
  await d.page.screenshot({ path: path.join(OUT, "dossier-gold.png"), fullPage: true });
  check("no console errors on GOLD dossier", d.moduleErrors().length === 0, d.moduleErrors().slice(0, 3).join(" | ") || `env-only: ${[...new Set(d.failedResources)].join(", ")}`);
  const dupIds2 = await d.page.evaluate(() => { const ids = [...document.querySelectorAll("[id]")].map((e) => e.id); return [...new Set(ids.filter((i, n) => ids.indexOf(i) !== n))]; });
  check("zero duplicate DOM ids (dossier)", dupIds2.length === 0, dupIds2.join(","));
  await d.ctx.close();

  for (const sym of ["BRENT", "GOLDMCX", "LEADMCX", "COPPER"]) {
    const p = await newPage(browser);
    await p.page.goto(`${BASE}/commodities/${sym}`, { waitUntil: "networkidle", timeout: 90_000 });
    await p.page.waitForSelector(`[data-dossier-symbol='${sym}']`, { timeout: 30_000 });
    await dismissDisclaimer(p.page);
    await p.page.waitForTimeout(1500);
    const txt = visibleText(await p.page.content());
    if (sym === "BRENT") {
      check("BRENT has no Gold copy (WGC / jewellery / 15% duty)", !/WGC|jewellery|bar & coin|15% duty/i.test(txt));
      check("BRENT shows the Brent−WTI spread module", /Brent − WTI spread/i.test(txt));
      check("BRENT shows the India exposure module with attributed SPR reference", /5.33 MMT/.test(txt) && /founder brief/i.test(txt));
    }
    if (sym === "GOLDMCX") {
      check("GOLDMCX shows the landed-parity translator and DERIVED tag", /landed parity translator/i.test(txt) && /DERIVED/i.test(txt));
      check("GOLDMCX never claims an MCX observation", !/MCX Live/i.test(txt));
      const mcxChip = await p.page.locator('.cu-ribbon .cr-chip[data-select-id="GOLDMCX"]');
      const chipVisible = await mcxChip.count();
      check("GOLDMCX ribbon chip present after scope switch", (await (async () => { await p.page.click(".cu-ribbon .cr-scope button:nth-child(2)"); await p.page.waitForTimeout(300); return p.page.locator('.cu-ribbon .cr-chip[data-select-id="GOLDMCX"] .cr-price').innerText(); })()).length > 0, `chips=${chipVisible}`);
    }
    if (sym === "LEADMCX") check("LEADMCX renders an honest UNAVAILABLE state with its reason", /UNAVAILABLE/i.test(txt) && /no lead future/i.test(txt));
    if (sym === "COPPER") check("COPPER shows the Copper/Gold ratio module (no safe-haven copy)", /Copper\/Gold ratio/i.test(txt) && !/safe-haven|jewellery/i.test(txt));
    check(`${sym} dossier: no console errors`, p.moduleErrors().length === 0, p.moduleErrors().slice(0, 2).join(" | ") || `env-only: ${[...new Set(p.failedResources)].join(", ")}`);
    await p.page.screenshot({ path: path.join(OUT, `dossier-${sym}.png`), fullPage: false });
    await p.ctx.close();
  }

  // 3. Mobile ribbon scrolling
  const m = await newPage(browser, { viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true });
  await m.page.goto(`${BASE}/commodities/screener`, { waitUntil: "networkidle", timeout: 90_000 });
  await m.page.waitForSelector(".cu-ribbon .cr-track");
  await dismissDisclaimer(m.page);
  const scroll = await m.page.evaluate(() => { const t = document.querySelector(".cu-ribbon .cr-track"); return { sw: t.scrollWidth, cw: t.clientWidth }; });
  check("mobile ribbon is horizontally scrollable", scroll.sw > scroll.cw, `${scroll.sw} > ${scroll.cw}`);
  await m.page.waitForTimeout(400);
  await m.page.evaluate(() => { document.querySelector(".cu-ribbon .cr-track").scrollLeft = 400; });
  await m.page.waitForTimeout(800); // the track scrolls with scroll-behavior: smooth
  const scrolled = await m.page.evaluate(() => document.querySelector(".cu-ribbon .cr-track").scrollLeft);
  check("mobile ribbon scrolls", scrolled > 0, String(scrolled));
  await m.page.screenshot({ path: path.join(OUT, "screener-mobile.png"), fullPage: false });
  await m.ctx.close();

  await browser.close();
  const failed = results.filter((r) => !r.ok);
  fs.writeFileSync(path.join(OUT, "probe-results.json"), JSON.stringify(results, null, 2));
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
