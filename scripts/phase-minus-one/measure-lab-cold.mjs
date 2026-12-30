import fs from 'node:fs';
// Phase -1 gate measurement: 10 consecutive cold /lab loads, 0 timeouts.
// Cold = a fresh chromium process each load (no shared caches/warm workers).
// Usage: node scripts/phase-minus-one/measure-lab-cold.cjs [baseUrl] [count]
import { chromium } from 'playwright';
const BASE = process.argv[2] || 'https://ri-2ee86e92ce714a90a2695afa519769ee.ecs.ap-southeast-2.on.aws';
const COUNT = Math.max(10, parseInt(process.argv[3] || '10', 10));
const TIMEOUT = 30000;

(async () => {
  const loads = [];
  let timeouts = 0;
  let otherErrors = 0;
  for (let i = 0; i < COUNT; i++) {
    const browser = await chromium.launch();
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    const t0 = Date.now();
    let ok = false;
    let ms = TIMEOUT;
    try {
      await page.goto(BASE + '/lab', { waitUntil: 'load', timeout: TIMEOUT });
      ms = Date.now() - t0;
      ok = true;
    } catch (e) {
      if (String(e.message).toLowerCase().includes('timeout')) timeouts++;
      else otherErrors++;
    }
    loads.push({ i: i + 1, ms, ok });
    await browser.close();
  }
  const out = {
    gate: 'P-1 lab-cold-loads',
    base: BASE,
    count: COUNT,
    timeouts,
    otherErrors,
    loads,
    result: timeouts === 0 && otherErrors === 0 ? 'PASS' : 'FAIL',
    target: '10 consecutive cold loads, 0 timeouts',
    at: new Date().toISOString(),
  };
  console.log(JSON.stringify(out, null, 2));
  fs.writeFileSync(import.meta.dirname + '/lab-cold-loads.json', JSON.stringify(out, null, 2));
})();
