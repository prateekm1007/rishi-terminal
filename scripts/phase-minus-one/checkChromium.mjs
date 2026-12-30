import { chromium } from 'playwright';
const path = chromium.executablePath();
console.log('chromium binary:', path);
try {
  const fs = (await import('node:fs')).default;
  console.log('exists:', fs.existsSync(path));
} catch (e) {
  console.log('err', e.message);
}
