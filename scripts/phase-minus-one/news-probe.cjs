// Probe: why only 12 .card-sacred in the DOM when /api/news?region=ALL returns 332?
const { chromium } = require('playwright');
const BASE = process.argv[2] || 'https://ri-2ee86e92ce714a90a2695afa519769ee.ecs.ap-southeast-2.on.aws';
(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const logs = [];
  page.on('console', (m) => logs.push(m.type() + ': ' + m.text().slice(0, 200)));
  page.on('requestfailed', (r) => logs.push('REQFAIL ' + r.url() + ' ' + (r.failure() && r.failure().errorText)));
  page.on('response', (r) => { if (r.url().includes('/api/news')) logs.push('RESP ' + r.url() + ' -> ' + r.status()); });
  await page.goto(BASE + '/news', { waitUntil: 'load', timeout: 30000 });
  for (const t of [3000, 8000, 15000]) {
    await page.waitForTimeout(t === 3000 ? 3000 : t - (t === 8000 ? 3000 : 8000));
    const counts = await page.evaluate(() => ({
      allCards: document.querySelectorAll('.card-sacred').length,
      mainCards: document.querySelectorAll('main .card-sacred').length,
      mains: document.querySelectorAll('main').length,
      pillAll: Array.from(document.querySelectorAll('button')).map((b) => b.textContent).find((t) => t && t.startsWith('ALL MARKETS')),
    }));
    console.log(`t=${t}ms`, JSON.stringify(counts));
  }
  console.log('--- console/request log (news-related) ---');
  for (const l of logs.filter((l) => l.includes('news') || l.includes('REQFAIL') || l.startsWith('RESP'))) console.log(l);
  await browser.close();
})();
