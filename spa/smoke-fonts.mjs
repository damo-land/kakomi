import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto('http://localhost:5173/about', { waitUntil: 'networkidle', timeout: 20000 });
await page.waitForTimeout(1200);
const bodyFont = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
const serif = await page.evaluate(() => {
  const el = [...document.querySelectorAll('*')].find(e => /Kakomi/.test(e.textContent ?? '') && e.className?.includes?.('font-serif'));
  return el ? getComputedStyle(el).fontFamily : '(no serif el found)';
});
await browser.close();
console.log('BODY  font-family:', bodyFont);
console.log('SERIF font-family:', serif);
console.log('PAGE ERRORS:', errors.length, errors);
