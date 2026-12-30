// Takes screenshots of dev pages in parallel. Usage: node scripts/shot.mjs <outDir> name=path[@WxH] ...
import { chromium } from '@playwright/test';

const [out, ...specs] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
await Promise.all(
  specs.map(async (spec) => {
    const [, name, path, w = 1280, h = 720] = /^([^=]+)=(.+?)(?:@(\d+)x(\d+))?$/.exec(spec);
    const page = await browser.newPage({ viewport: { width: +w, height: +h } });
    page.on('pageerror', (e) => console.log(`${name}: ${e.message}`));
    page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(`${name}: ${m.text().slice(0, 600)}`));
    await page.goto(`http://localhost:5178/${path}`);
    await page.waitForFunction(() => document.title === 'ready', null, { timeout: 25000 });
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${out}/${name}.png` });
  }),
);
await browser.close();
