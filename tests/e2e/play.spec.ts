import { expect, test } from '@playwright/test';
import { expectSameBoard, load, open, phase, play, settled, tap, waitPhase } from './helpers';

test.beforeEach(({ page }) => page.addInitScript(() => {
  if (!localStorage.length) localStorage.setItem('__fresh', '1');
}));

test('two players reach checkmate with real clicks', async ({ page }) => {
  const errors = await open(page);
  await page.getByRole('button', { name: 'Ikki o‘yinchi' }).click();
  await play(page, 'f2f3', 'e7e5', 'g2g4', 'd8h4');
  await waitPhase(page, 'gameOver');
  await expect(page.getByRole('dialog')).toContainText('Qoralar yutdi', { timeout: 15_000 });
  await expectSameBoard(page);
  await page.getByRole('button', { name: 'Yana o‘ynash' }).click();
  await waitPhase(page, 'idle');
  await expectSameBoard(page);
  expect(errors).toEqual([]);
});

test('clicking during a battle skips it and the board stays right', async ({ page }) => {
  const errors = await open(page);
  await page.getByRole('button', { name: 'Ikki o‘yinchi' }).click();
  await play(page, 'e2e4', 'd7d5', 'e4d5');
  await page.waitForTimeout(1200);
  expect(await phase(page)).toBe('animating');
  for (let i = 0; i < 4; i++) await page.mouse.click(500, 300);
  await waitPhase(page, 'idle', 'selected');
  await expectSameBoard(page);
  await page.getByRole('button', { name: 'Qaytarish' }).click();
  await waitPhase(page, 'idle');
  await expectSameBoard(page);
  expect(await page.evaluate(() => (window as any).__game.controller.game.plies)).toBe(2);
  expect(errors).toEqual([]);
});

test('the computer answers and the game continues after a reload', async ({ page }) => {
  const errors = await open(page);
  await page.getByRole('button', { name: 'Kompyuterga qarshi' }).click();
  await page.getByRole('radio', { name: /Ritsar/ }).click();
  await page.getByRole('button', { name: 'Boshlash' }).click();
  await play(page, 'e2e4');
  await expect.poll(() => page.evaluate(() => (window as any).__game.controller.game.plies), { timeout: 20_000 }).toBe(2);
  await waitPhase(page, 'idle');
  await expectSameBoard(page);
  const fen = await page.evaluate(() => (window as any).__game.controller.game.fen);
  await open(page);
  await page.getByRole('button', { name: 'Davom etish' }).click();
  await waitPhase(page, 'idle');
  expect(await page.evaluate(() => (window as any).__game.controller.game.fen)).toBe(fen);
  await page.getByRole('button', { name: 'Maslahat' }).click();
  await page.waitForTimeout(1600);
  expect(errors).toEqual([]);
});

test('a missing engine gives a message and two players still works', async ({ page }) => {
  await page.route('**/engine/**', (r) => r.abort());
  await open(page);
  await page.getByRole('button', { name: 'Kompyuterga qarshi' }).click();
  await page.getByRole('radio', { name: 'Qora' }).click();
  await page.getByRole('button', { name: 'Boshlash' }).click();
  await expect(page.getByRole('alert')).toContainText('ishga tushmadi', { timeout: 25_000 });
  await page.getByRole('button', { name: 'Pauza' }).click();
  await page.getByRole('button', { name: 'Bosh menyu' }).click();
  await page.getByRole('button', { name: 'Ikki o‘yinchi' }).click();
  await play(page, 'e2e4');
  await waitPhase(page, 'idle');
  await expectSameBoard(page);
});

test('promotion can be cancelled and then chosen', async ({ page }) => {
  const errors = await open(page);
  await load(page, '7k/P5pp/8/8/8/8/5PPP/6K1 w - - 0 1');
  await settled(page);
  await tap(page, 'a7');
  await tap(page, 'a8');
  await page.getByRole('button', { name: 'Orqaga' }).click();
  expect(await phase(page)).toBe('selected');
  await tap(page, 'a8');
  await page.getByRole('button', { name: 'Ot' }).click();
  await waitPhase(page, 'idle');
  await expectSameBoard(page);
  expect(await page.evaluate(() => (window as any).__game.pieces.snapshot())).toContain('wna8');
  expect(errors).toEqual([]);
});

test('language and other settings are kept', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Sozlamalar' }).click();
  await page.getByRole('button', { name: 'English' }).click();
  await page.getByRole('switch', { name: /Quick battles/ }).click();
  await page.getByRole('button', { name: 'Close' }).click();
  await open(page);
  await expect(page.getByRole('button', { name: 'Two players' })).toBeVisible();
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByRole('switch', { name: /Quick battles/ })).toHaveAttribute('aria-checked', 'true');
});

for (const seed of [1, 2]) {
  test(`random game ${seed}: statues match the rules after every move`, async ({ page }) => {
    const errors = await open(page);
    await page.getByRole('button', { name: 'Ikki o‘yinchi' }).click();
    await waitPhase(page, 'idle');
    const result = await page.evaluate(async (start) => {
      const { controller, pieces } = (window as any).__game;
      let s = start * 7919, plies = 0;
      const random = (n: number) => (s = (s * 48271) % 2147483647) % n;
      const wait = (ms: number) => new Promise((f) => setTimeout(f, ms));
      const seen = { capture: 0, castle: 0, promotion: 0 };
      while (plies < 160 && !controller.game.result()) {
        const game = controller.game, side = game.turn;
        const moves = game.pieces().filter((p: any) => p.color === side)
          .flatMap((p: any) => game.legalTargets(p.square).map((t: any) => ({ from: p.square, ...t })));
        const m = moves[random(moves.length)];
        const done = controller.play({ from: m.from, to: m.to, promotion: m.promotion ? 'qrbn'[random(4)] : undefined });
        seen.capture += +m.capture;
        seen.promotion += +m.promotion;
        // Some scenes run for a while before they are skipped, some are cut at once.
        await wait(plies % 12 === 0 ? 350 : 4);
        while (controller.phase === 'animating' || (controller.phase === 'gameOver' && !document.querySelector('.dialog'))) {
          controller.skip();
          await wait(4);
        }
        await done;
        plies++;
        const want = game.pieces().map((p: any) => p.color + p.type + p.square).sort().join();
        if (pieces.snapshot().join() !== want) return { plies, wrong: game.fen };
      }
      return { plies, seen, wrong: null };
    }, seed);
    console.log(JSON.stringify(result));
    expect(result.wrong).toBeNull();
    expect(result.plies).toBeGreaterThan(20);
    expect(errors).toEqual([]);
  });
}
