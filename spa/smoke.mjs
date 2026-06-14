import { chromium } from 'playwright';

const URL = process.argv[2] || 'http://localhost:5173/play/test123';
const errors = [];
const consoleMsgs = [];

const browser = await chromium.launch();
const page = await browser.newPage();
page.on('console', (m) => {
  consoleMsgs.push(`[${m.type()}] ${m.text()}`);
  if (m.type() === 'error') errors.push(m.text());
});
page.on('pageerror', (e) => errors.push(`PAGEERROR: ${e.message}`));

await page.goto(URL, { waitUntil: 'networkidle', timeout: 20000 }).catch((e) => errors.push(`GOTO: ${e.message}`));
await page.waitForTimeout(1500);

const rootChildren = await page.evaluate(() => document.getElementById('root')?.childElementCount ?? 0);
const bodyBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const text = (await page.evaluate(() => document.body.innerText)).slice(0, 200).replace(/\n+/g, ' | ');
const finalUrl = page.url();

await page.screenshot({ path: 'smoke.png', fullPage: true });
await browser.close();

console.log('FINAL URL :', finalUrl);
console.log('ROOT KIDS :', rootChildren, '(>0 = React mounted)');
console.log('BODY BG   :', bodyBg, '(non-default = globals.css applied)');
console.log('VISIBLE   :', text);
console.log('ERRORS    :', errors.length);
for (const e of errors) console.log('  -', e);
process.exit(errors.length ? 1 : 0);
