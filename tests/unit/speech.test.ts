import { describe, expect, it } from 'vitest';
import { Game } from '../../src/core/game';
import { bestGuess, parseSpoken, understand } from '../../src/input/speech';

const start = new Game();
const from = (fen: string) => Game.fromFen(fen);

describe('spoken moves in Uzbek', () => {
  it.each([
    ['ot f3', { piece: 'n', to: 'f3' }],
    ['Ot F3 ga yur', { piece: 'n', to: 'f3' }],
    ['piyoda e 4', { piece: 'p', to: 'e4' }],
    ['piyoda ye toʻrt', { piece: 'p', to: 'e4' }],
    ['otni ef uchga', { piece: 'n', to: 'f3' }],
    ['e2 e4', { from: 'e2', to: 'e4' }],
    ['e2dan e4ga', { from: 'e2', to: 'e4' }],
    ['e2e4', { from: 'e2', to: 'e4' }],
    ['ruxni ha birga', { piece: 'r', to: 'h1' }],
    ['a sakkiz farzin', { to: 'a8', promotion: 'q' }],
    ['qisqa rokirovka', { castle: 'short' }],
    ['uzun rokirovka', { castle: 'long' }],
    ['qaytar', { command: 'undo' }],
    ['maslahat', { command: 'hint' }],
  ])('%s', (text, wanted) => expect(parseSpoken(text, 'uz')).toEqual(wanted));
});

describe('spoken moves in English', () => {
  it.each([
    ['knight to f3', { piece: 'n', to: 'f3' }],
    ['Night 2 F3', { piece: 'n', to: 'f3' }],
    ['pawn to e4', { piece: 'p', to: 'e4' }],
    ['pawn e for', { piece: 'p', to: 'e4' }],
    ['bishop takes bee five', { piece: 'b', to: 'b5' }],
    ['castle kingside', { castle: 'short' }],
    ['castle queenside', { castle: 'long' }],
    ['castle e 1', { piece: 'r', to: 'e1' }],
    ['echo two echo four', { from: 'e2', to: 'e4' }],
    ['a8 queen', { to: 'a8', promotion: 'q' }],
    ['undo', { command: 'undo' }],
  ])('%s', (text, wanted) => expect(parseSpoken(text, 'en')).toEqual(wanted));
});

describe('finding the move on the board', () => {
  const say = (text: string, game = start) => understand(parseSpoken(text, 'uz'), game);

  it('finds the only knight that can go there', () => expect(say('ot f3')).toMatchObject({ kind: 'move', from: 'g1', to: 'f3' }));
  it('reads a bare square as a pawn move', () => expect(say('c3')).toMatchObject({ kind: 'move', from: 'c2', to: 'c3' }));
  it('refuses an illegal move', () => expect(say('farzin d5')).toEqual({ kind: 'illegal', to: 'd5' }));
  it('asks when two pieces can go', () => {
    const two = from('4k3/8/8/8/8/5N2/8/1N2K3 w - - 0 1');
    expect(say('ot d2', two)).toEqual({ kind: 'ambiguous', from: expect.arrayContaining(['b1', 'f3']), to: 'd2' });
    expect(say('ot b1 d2', two)).toMatchObject({ kind: 'move', from: 'b1', to: 'd2' });
  });
  it('castles only when it is legal', () => {
    expect(say('qisqa rokirovka', from('4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1'))).toMatchObject({ kind: 'move', from: 'e1', to: 'g1' });
    expect(say('uzun rokirovka', from('4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1'))).toMatchObject({ kind: 'move', from: 'e1', to: 'c1' });
    expect(say('rokirovka')).toEqual({ kind: 'unclear' });
  });
  it('carries the promotion', () => {
    const near = from('7k/P7/8/8/8/8/8/4K3 w - - 0 1');
    expect(say('a8 ot', near)).toMatchObject({ kind: 'move', to: 'a8', promotion: 'n' });
    expect(say('a8', near)).toEqual({ kind: 'move', from: 'a7', to: 'a8', promotion: undefined });
  });
  it('picks the guess that makes sense, in either language', () => {
    expect(bestGuess(['oh tef uch', 'ot ef uch'], 'uz', start)).toMatchObject({ kind: 'move', to: 'f3' });
    expect(bestGuess(['knight f3'], 'uz', start)).toMatchObject({ kind: 'move', to: 'f3' });
    expect(bestGuess(['bugun havo yaxshi'], 'uz', start)).toEqual({ kind: 'unclear' });
  });
});

describe('captures', () => {
  it('records where each piece broke, en passant included', () => {
    const g = new Game();
    for (const [a, b] of [['e2', 'e4'], ['a7', 'a6'], ['e4', 'e5'], ['d7', 'd5'], ['e5', 'd6'], ['c7', 'd6']] as const) g.move(a, b);
    expect(g.captures()).toEqual([
      { type: 'p', color: 'b', square: 'd5' },
      { type: 'p', color: 'w', square: 'd6' },
    ]);
  });
});
