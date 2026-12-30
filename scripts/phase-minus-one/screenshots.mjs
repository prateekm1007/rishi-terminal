// Phase -1: verification screenshots at 390 / 768 / 1440 x light / dark.
// Theme presets: emerald-light (default) and emerald-dark (localStorage "rishi.theme").
// Usage: node scripts/phase-minus-one/screenshots.cjs [baseUrl] [outDir]
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
const BASE = process.argv[2] || 'https://ri-2ee86e92ce714a90a2695afa519769ee.ecs.ap-southeast-2.on.aws';
const OUT = path.resolve(process.argv[3] || import.meta.dirname);

const ROUTES = [
  '/', '/lab', '/pulse', '/pulse/markets', '/stocks', '/rishis', '/news',
  '/crypto', '/forex', '/commodities', '/bonds', '/alerts', '/pricing',
];
const VIEWS = [390, 768, 1440];
const THEMES = [
  { key: 'light', value: 'emerald-light' },
  { key: 'dark', value: 'emerald-dark' },
];

const slug = (r) => (r === '/' ? 'home' : r.replace(/[\/]/g, '_').replace(/^_/, ''));

(async () => {
  const browser = await chromium.launch();
  const manifest = [];
  for (const route of ROUTES) {
    for (const width of VIEWS) {
      for (const theme of THEMES) {
        const name = `${slug(route)}-${width}-${theme.key}.png`;
        const file = path.join(OUT, name);
        const context = await browser.newContext({
          viewport: { width, height: width === 390 ? 844 : width === 768 ? 1024 : 900 },
          isMobile: width === 390,
          hasTouch: width === 390,
        });
        const p = await context.newPage();
        const entry = { route, width, theme: theme.key, file: name, status: 'ok' };
        try {
          await p.goto(BASE + route, { waitUntil: 'load', timeout: 45000 });
          if (theme.key === 'dark') {
            await p.evaluate((v) => localStorage.setItem('rishi.theme', v), theme.value);
            await p.reload({ waitUntil: 'load', timeout: 45000 });
          }
          // settle client-side fetches (quotes/news/health)
          await p.waitForTimeout(4000);
          const metrics = await p.evaluate(() => ({
            theme: document.documentElement.getAttribute('data-theme'),
            scrollWidth: document.documentElement.scrollWidth,
            innerWidth: window.innerWidth,
          }));
          entry.themeActual = metrics.theme;
          entry.overflow =
            width === 390 && metrics.scrollWidth > metrics.innerWidth
              ? `horizontal overflow: scrollWidth ${metrics.scrollWidth} > ${metrics.innerWidth}`
              : null;
          await p.screenshot({ path: file, fullPage: false });
        } catch (e) {
          entry.status = 'error: ' + String(e.message).split('\n')[0];
        }
        manifest.push(entry);
        await context.close();
      }
    }
  }
  await browser.close();
  fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify({ at: new Date().toISOString(), base: BASE, items: manifest }, null, 2));
  console.log(JSON.stringify(manifest, null, 2));
})();
