import { expect, type Page } from '@playwright/test';

export async function open(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('/');
  await page.waitForFunction(() => document.documentElement.dataset.ready, null, { timeout: 40_000 });
  return errors;
}

/** Clicks where a player would: on the upper body of a statue, or on the floor of an empty square. */
export async function tap(page: Page, square: string): Promise<void> {
  const at = await page.evaluate((s) => {
    const { stage, pieces } = (window as any).__game, statue = pieces.at(s), v = stage.camera.position.clone();
    v.set((s.charCodeAt(0) - 97) * 2 - 7, statue ? statue.height * 0.72 : 0.02, 7 - (Number(s[1]) - 1) * 2).project(stage.camera);
    return { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight };
  }, square);
  await page.mouse.click(at.x, at.y);
}

export const phase = (page: Page) => page.evaluate(() => (window as any).__game.controller.phase as string);

export async function waitPhase(page: Page, ...wanted: string[]): Promise<void> {
  await expect.poll(() => phase(page), { timeout: 20_000, intervals: [60] }).toMatch(new RegExp(`^(${wanted.join('|')})$`));
}

/** Waits until the camera stops, so projected squares are where the player sees them. */
export async function settled(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const w = window as any, p = w.__game.stage.camera.position, key = [p.x, p.y, p.z].map((n: number) => n.toFixed(3)).join();
    const same = w.__cam === key;
    w.__cam = key;
    return same;
  }, null, { polling: 120, timeout: 15_000 });
}

export async function play(page: Page, ...moves: string[]): Promise<void> {
  for (const m of moves) {
    await waitPhase(page, 'idle');
    await settled(page);
    await tap(page, m.slice(0, 2));
    await waitPhase(page, 'selected');
    await tap(page, m.slice(2, 4));
    await expect.poll(() => phase(page), { intervals: [40] }).not.toBe('selected');
  }
}

/** The statues on the board must always equal the pieces in the game. */
export async function expectSameBoard(page: Page): Promise<void> {
  const { seen, real } = await page.evaluate(() => {
    const { controller, pieces } = (window as any).__game;
    return { seen: pieces.snapshot(), real: controller.game.pieces().map((p: any) => p.color + p.type + p.square).sort() };
  });
  expect(seen).toEqual(real);
}

export async function load(page: Page, fen: string, mode: object = { kind: 'two' }): Promise<void> {
  await page.evaluate(([f, m]) => {
    const { controller } = (window as any).__game;
    controller.begin(controller.game.constructor.fromFen(f), m);
  }, [fen, mode] as const);
}
