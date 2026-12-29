const { chromium } = require('playwright');
const path = chromium.executablePath();
console.log('chromium binary:', path);
try {
  const fs = require('fs');
  console.log('exists:', fs.existsSync(path));
} catch (e) {
  console.log('err', e.message);
}
