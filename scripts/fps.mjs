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
// Late in a game: a dozen broken statues lie beside the board.
const PGN = '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5 d5 5. exd5 Nxd5 6. Nxf7 Kxf7 7. Qf3+ Ke6 8. Nc3 Nce7 9. d4 c6 10. Bg5 h6 11. Bxe7 Bxe7 12. O-O-O Rf8 13. Qe4 Rxf2 14. dxe5 Bg5+ 15. Kb1 Rd2 16. h4 Rxd1+ 17. Rxd1 Bxh4';
await page.evaluate((pgn) => { const c = window.__game.controller; c.begin(c.game.constructor.fromPgn(pgn), { kind: 'two' }); }, PGN);
await page.waitForTimeout(2000);
console.log('ruins', await measure(3000), await page.evaluate(() => { const { render } = window.__game.stage.renderer.info; return { calls: render.calls, triangles: render.triangles }; }));
await page.evaluate(() => { const c = window.__game.controller; c.start({ kind: 'two' }); });
console.log('awakening', await measure(3200));
await browser.close();
