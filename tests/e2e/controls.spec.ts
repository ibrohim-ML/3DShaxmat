import { expect, test, type Page } from '@playwright/test';
import { expectSameBoard, open, waitPhase } from './helpers';

const plies = (page: Page) => page.evaluate(() => (window as any).__game.controller.game.plies as number);
const pieceAt = (page: Page, square: string) => page.evaluate((s) => (window as any).__game.controller.game.pieceAt(s)?.type, square);

test('a whole move can be made with the keyboard', async ({ page }) => {
  const errors = await open(page);
  await page.getByRole('button', { name: 'Ikki o‘yinchi' }).click();
  await waitPhase(page, 'idle');
  await page.keyboard.press('ArrowUp');
  await expect(page.locator('.reader')).toHaveText('E2, oq piyoda');
  await page.keyboard.press('Enter');
  await waitPhase(page, 'selected');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect(page.locator('.reader')).toHaveText('E4, bo‘sh');
  await page.keyboard.press('Enter');
  await expect.poll(() => plies(page)).toBe(1);
  await waitPhase(page, 'idle');
  expect(await pieceAt(page, 'e4')).toBe('p');
  await expectSameBoard(page);
  expect(errors).toEqual([]);
});

test.describe('voice', () => {
  // A stand-in for the browser's speech service: it "hears" whatever the test puts into window.__say.
  test.beforeEach(({ page }) => page.addInitScript(() => {
    class Fake extends EventTarget {
      lang = '';
      start() {
        const say = (window as any).__say;
        setTimeout(() => {
          if (say.error) this.dispatchEvent(Object.assign(new Event('error'), { error: say.error }));
          else {
            const result = Object.assign(say.map((transcript: string) => ({ transcript })), { isFinal: true });
            this.dispatchEvent(Object.assign(new Event('result'), { results: [result] }));
          }
          this.dispatchEvent(new Event('end'));
        }, 60);
      }
      abort() {}
    }
    (window as any).SpeechRecognition = Fake;
  }));
  const say = async (page: Page, words: string[] | { error: string }) => {
    await page.evaluate((w) => ((window as any).__say = w), words);
    await page.getByRole('button', { name: 'Ovoz bilan yurish' }).click();
  };

  test('explains itself once, then moves the statue that was named', async ({ page }) => {
    const errors = await open(page);
    await page.getByRole('button', { name: 'Ikki o‘yinchi' }).click();
    await waitPhase(page, 'idle');
    await say(page, ['oh tef uch', 'ot f 3']);
    await expect(page.getByRole('dialog')).toContainText('brauzer aylantiradi');
    await page.getByRole('button', { name: 'Mikrofonni yoqish' }).click();
    await expect.poll(() => plies(page)).toBe(1);
    await waitPhase(page, 'idle');
    expect(await pieceAt(page, 'f3')).toBe('n');
    await say(page, ['piyoda e5']);
    await expect.poll(() => plies(page)).toBe(2);
    await waitPhase(page, 'idle');
    await say(page, ['farzin h5']);
    await expect(page.getByRole('status')).toContainText('H5 ga bunday yurib bo‘lmaydi');
    await say(page, ['qaytar']);
    await expect.poll(() => plies(page)).toBe(1);
    await expectSameBoard(page);
    expect(errors).toEqual([]);
  });

  test('a blocked microphone gives a clear message', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Ikki o‘yinchi' }).click();
    await waitPhase(page, 'idle');
    await say(page, { error: 'not-allowed' });
    await page.getByRole('button', { name: 'Mikrofonni yoqish' }).click();
    await expect(page.getByRole('status')).toContainText('Mikrofonga ruxsat berilmadi');
    await waitPhase(page, 'idle');
  });
});

test('the end of the game shows the winners, and the board can be looked at again', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => {
    const { controller } = (window as any).__game;
    controller.begin(controller.game.constructor.fromPgn('1. f3 e5 2. g4'), { kind: 'two' });
    void controller.play({ from: 'd8', to: 'h4' });
  });
  await expect(page.getByRole('dialog')).toContainText('Qoralar yutdi', { timeout: 15_000 });
  expect(await page.evaluate(() => (window as any).__game.rig.isFilming)).toBe(true);
  await page.getByRole('button', { name: 'Taxtani ko‘rish' }).click();
  expect(await page.evaluate(() => (window as any).__game.rig.isFilming)).toBe(false);
  await expectSameBoard(page);
  expect(errors).toEqual([]);
});
