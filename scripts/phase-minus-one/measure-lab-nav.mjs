import fs from 'node:fs';
// Phase -1 gate measurement: >=100 warm /lab navigations, P95 target < 2.5s.
// Usage: node scripts/phase-minus-one/measure-lab-nav.cjs [baseUrl] [count]
import { chromium } from 'playwright';
const BASE = process.argv[2] || 'https://ri-2ee86e92ce714a90a2695afa519769ee.ecs.ap-southeast-2.on.aws';
const COUNT = Math.max(100, parseInt(process.argv[3] || '100', 10));
const TIMEOUT = 30000; // 30 s navigation budget; anything longer is a failure

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const times = [];
  let timeouts = 0;
  let errors = 0;
  for (let i = 0; i < COUNT; i++) {
    const t0 = Date.now();
    try {
      await page.goto(BASE + '/lab', { waitUntil: 'load', timeout: TIMEOUT });
      times.push(Date.now() - t0);
    } catch (e) {
      const msg = String(e.message).toLowerCase();
      if (msg.includes('timeout')) timeouts++;
      else errors++;
      times.push(TIMEOUT); // record the budget as the time; it is a failed gate
    }
    if (i % 25 === 24) console.log(`  ${i + 1}/${COUNT} done`);
  }
  await browser.close();
  const sorted = [...times].sort((a, b) => a - b);
  const p = (q) => sorted[Math.min(sorted.length - 1, Math.floor((q / 100) * sorted.length))];
  const out = {
    gate: 'P-1 lab-navigation-latency',
    base: BASE,
    count: COUNT,
    timeouts,
    otherErrors: errors,
    p50ms: p(50),
    p95ms: p(95),
    p99ms: p(99),
    maxMs: sorted[sorted.length - 1],
    allTimesMs: times,
    result: times.length === COUNT && timeouts === 0 && p(95) < 2500 ? 'PASS' : 'FAIL',
    target: 'P95 < 2500ms over >=100 navigations, 0 timeouts',
    at: new Date().toISOString(),
  };
  console.log(JSON.stringify({ ...out, allTimesMs: undefined }, null, 2));
  fs.writeFileSync(
    import.meta.dirname + '/lab-nav-times.json',
    JSON.stringify(out, null, 2)
  );
})();
