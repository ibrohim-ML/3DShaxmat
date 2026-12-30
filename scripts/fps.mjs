// Measures real frame times at retina resolution: quiet board, then a battle. Usage: node scripts/fps.mjs [url]
import { chromium } from '@playwright/test';

const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
const t0 = Date.now();
await page.goto(process.argv[2] ?? 'http://localhost:5178/');
await page.waitForFunction(() => document.documentElement.dataset.ready, null, { timeout: 40000 });
console.log('load ms', Date.now() - t0);
const measure = (ms) => page.evaluate((d) => new Promise((done) => {
  const times = [], start = performance.now();
  let last = start;
  requestAnimationFrame(function tick(now) {
    times.push(now - last);
    last = now;
    if (now - start < d) return requestAnimationFrame(tick);
    times.sort((a, b) => a - b);
    done({ fps: Math.round((times.length / (now - start)) * 1000), p95: +times[Math.floor(times.length * 0.95)].toFixed(1) });
  });
}), ms);
await page.evaluate(() => { const c = window.__game.controller; c.begin(c.game.constructor.fromFen('r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 3'), { kind: 'two' }); });
await page.waitForTimeout(2000);
console.log('board', await measure(3000));
await page.evaluate(() => { void window.__game.controller.play({ from: 'c4', to: 'f7' }); });
console.log('battle', await measure(5000));
await browser.close();
