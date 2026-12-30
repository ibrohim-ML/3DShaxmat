// Films battle scenes frame by frame with a controlled clock and saves one contact sheet per scene.
// Usage: node scripts/film.mjs <outDir> [scene ...]
import { chromium } from '@playwright/test';

const SCENES = {
  pawn: ['rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', 'e4', 'd5'],
  knight: ['r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 3', 'f3', 'e5'],
  bishop: ['r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 3', 'c4', 'f7'],
  rook: ['4k3/ppp2ppp/8/4q3/8/8/PPP2PPP/4R1K1 w - - 0 1', 'e1', 'e5'],
  queen: ['r1bqkbnr/pppp1ppp/2n5/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR w KQkq - 0 3', 'h5', 'e5'],
  king: ['4k3/ppp2ppp/8/8/8/4n3/PPP1K1PP/8 w - - 0 1', 'e2', 'e3'],
  black: ['rnb1kbnr/pppp1ppp/8/4p3/4P2q/5N2/PPPP1PPP/RNBQKB1R b KQkq - 0 3', 'h4', 'e4'],
  mate: ['r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 0 4', 'h5', 'f7'],
  promote: ['7k/P5pp/8/8/8/8/5PPP/6K1 w - - 0 1', 'a7', 'a8', 'q'],
  castle: ['r1bqk2r/ppppbppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 5', 'e1', 'g1'],
  hop: ['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'g1', 'f3'],
  slide: ['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'e2', 'e4'],
};
for (const name of ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king']) SCENES[`${name}2`] = SCENES[name];
SCENES.awaken = [null];
const LENGTH = { awaken: [8, 440], mate: [20, 520], slide: [6, 220], hop: [6, 240], castle: [8, 280] };
const [out, ...only] = process.argv.slice(2);
const names = only.length ? only : Object.keys(SCENES);
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });

/** One loaded game per worker, reused for every scene. */
async function openGame() {
  const page = await browser.newPage({ viewport: { width: 1200, height: 750 } });
  page.on('pageerror', (e) => console.log(e.message));
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(m.text().slice(0, 300)));
  await page.clock.install();
  await page.goto('http://localhost:5178/');
  await page.waitForFunction(() => document.documentElement.dataset.ready, null, { timeout: 40000 });
  await page.clock.pauseAt(new Date(Date.now() + 60000));
  return page;
}

async function film(page, name) {
  const [fen, from, to, promotion] = SCENES[name], [count, gap] = LENGTH[name] ?? [12, 440];
  // A name ending in 2 films the second attack of that piece.
  await page.evaluate((n) => { const { scenes } = window.__game; scenes.fought = Object.fromEntries([...'kqbnrp'].map((p) => [p, n])); }, name.endsWith('2') ? 1 : 0);
  if (fen) await page.evaluate((f) => { const c = window.__game.controller; c.begin(c.game.constructor.fromFen(f), { kind: 'two' }); }, fen);
  else await page.evaluate(() => window.__game.controller.start({ kind: 'two' }));
  if (fen) await page.clock.runFor(2000);
  if (fen) await page.evaluate((m) => { void window.__game.controller.play(m); }, { from, to, promotion });
  const shots = [];
  for (let i = 0; i < count; i++) {
    await page.clock.runFor(gap);
    shots.push((await page.screenshot({ type: 'jpeg', quality: 82 })).toString('base64'));
  }
  const state = await page.evaluate(() => {
    const g = window.__game;
    return { phase: g.controller.phase, same: JSON.stringify(g.pieces.snapshot()) === JSON.stringify(g.controller.game.pieces().map((p) => p.color + p.type + p.square).sort()) };
  });
  console.log(name, JSON.stringify(state));
  const sheet = await browser.newPage({ viewport: { width: 1600, height: Math.ceil(count / 4) * 250 } });
  await sheet.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(4,400px);background:#000">${shots.map((s) => `<img width=400 height=250 src="data:image/jpeg;base64,${s}">`).join('')}`);
  await sheet.screenshot({ path: `${out}/film_${name}.jpg`, type: 'jpeg', quality: 85 });
  await sheet.close();
}

const queue = [...names];
await Promise.all(Array.from({ length: Math.min(3, names.length) }, async () => {
  const page = await openGame();
  for (let n; (n = queue.shift()); ) await film(page, n).catch((e) => console.log(`${n} FAILED: ${e.message.slice(0, 400)}`));
}));
await browser.close();
