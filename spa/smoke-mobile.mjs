import { chromium } from 'playwright';
const browser = await chromium.launch();
// iPhone-ish viewport to reproduce the native webview layout
const ctx = await browser.newContext({
  viewport: { width: 393, height: 852 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
});
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle', timeout: 20000 });
await page.waitForTimeout(1500);
await page.screenshot({ path: 'smoke-mobile.png' });
await browser.close();
console.log('mobile screenshot saved; errors:', errors.length, errors);
