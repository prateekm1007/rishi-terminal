import fs from 'node:fs';
// Phase -1: /news empty-state root cause + verified count > 0 in the live DOM.
// Usage: node scripts/phase-minus-one/news-count.cjs [baseUrl]
import { chromium } from 'playwright';
const BASE = process.argv[2] || 'https://ri-2ee86e92ce714a90a2695afa519769ee.ecs.ap-southeast-2.on.aws';

(async () => {
  // 1) API-level count (server truth)
  let api = null;
  try {
    const r = await fetch(BASE + '/api/news');
    api = JSON.parse(await r.text());
  } catch (e) {
    api = { error: e.message };
  }

  // 2) Browser-level count (what a user actually sees after hydration)
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const out = {
    gate: 'P-1 news-count',
    base: BASE,
    apiCount: api && api.count !== undefined ? api.count : null,
    apiFeedCount: api && api.feedCount !== undefined ? api.feedCount : null,
    apiGeneratedAt: api && api.generatedAt ? api.generatedAt : null,
    at: new Date().toISOString(),
  };
  try {
    await page.goto(BASE + '/news', { waitUntil: 'load', timeout: 30000 });
    // wait for the news grid, or the explicit empty/failure state (separate
    // locators — CSS and text= selectors cannot be mixed in one string)
    const card = page.locator('main .card-sacred').first();
    const empty = page.locator('text=No headlines yet');
    const failed = page.locator('text=The news feed is unavailable right now');
    await Promise.race([
      card.waitFor({ timeout: 25000 }),
      empty.waitFor({ timeout: 25000 }).then(() => {
        if (failed.isVisible()) return;
        throw new Error('empty-state: "No headlines yet" visible');
      }),
      failed.waitFor({ timeout: 25000 }).then(() => {
        throw new Error('failure-state: "The news feed is unavailable right now" visible');
      }),
    ]);
    // The grid renders progressively (300+ cards); settle before counting so
    // the artifact is the stable post-hydration count, not a transient.
    await page.waitForTimeout(10000);
    const domCards = await page.locator('main .card-sacred').count();
    const emptyVisible = await page.locator('text=No headlines yet').isVisible().catch(() => false);
    const failedVisible = await page.locator('text=The news feed is unavailable right now').isVisible().catch(() => false);
    out.domCards = domCards;
    out.emptyStateVisible = emptyVisible;
    out.failureStateVisible = failedVisible;
    out.result = domCards > 0 ? 'PASS' : 'FAIL';
  } catch (e) {
    out.result = 'FAIL';
    out.error = e.message;
  }
  await browser.close();
  console.log(JSON.stringify(out, null, 2));
  fs.writeFileSync(import.meta.dirname + '/news-count.json', JSON.stringify(out, null, 2));
})();
