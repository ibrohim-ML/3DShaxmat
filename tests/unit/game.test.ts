import { describe, expect, it } from 'vitest';
import { Game } from '../../src/core/game';
import { parseBestMove } from '../../src/ai/engine';
import type { Square } from '../../src/core/events';

const play = (game: Game, line: string) =>
  line.split(' ').map((m) => {
    const event = game.move(m.slice(0, 2) as Square, m.slice(2, 4) as Square, m[4] as never);
    if (!event) throw new Error(`illegal: ${m}`);
    return event;
  });

describe('Game', () => {
  it('rejects illegal moves without changing the position', () => {
    const game = new Game();
    const before = game.fen;
    expect(game.move('e2', 'e5')).toBeNull();
    expect(game.move('e7', 'e5')).toBeNull();
    expect(game.fen).toBe(before);
  });

  it('reports captures with the square of the victim', () => {
    const e = play(new Game(), 'e2e4 d7d5 e4d5').at(-1)!;
    expect(e.captured).toEqual({ type: 'p', color: 'b', square: 'd5' });
  });

  it('reports en passant on the square behind the target', () => {
    const e = play(new Game(), 'e2e4 a7a6 e4e5 d7d5 e5d6').at(-1)!;
    expect(e.to).toBe('d6');
    expect(e.captured).toEqual({ type: 'p', color: 'b', square: 'd5' });
  });

  it.each([
    ['r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'e1', 'g1', { from: 'h1', to: 'f1' }],
    ['r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'e1', 'c1', { from: 'a1', to: 'd1' }],
    ['r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1', 'e8', 'g8', { from: 'h8', to: 'f8' }],
    ['r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1', 'e8', 'c8', { from: 'a8', to: 'd8' }],
  ] as const)('moves the rook when castling (%s %s%s)', (fen, from, to, rook) => {
    expect(Game.fromFen(fen).move(from, to)?.castleRook).toEqual(rook);
  });

  it('asks for a promotion piece and lists the target once', () => {
    const game = Game.fromFen('1n5k/P7/8/8/8/8/8/K7 w - - 0 1');
    expect(game.legalTargets('a7')).toHaveLength(2);
    expect(game.legalTargets('a7').every((t) => t.promotion)).toBe(true);
    expect(game.move('a7', 'a8')).toBeNull();
    const e = game.move('a7', 'b8', 'q')!;
    expect(e.promotion).toBe('q');
    expect(e.captured?.type).toBe('n');
    expect(e.check).toBe(true);
  });

  it('ends on checkmate and then refuses moves', () => {
    const game = new Game();
    const e = play(game, 'f2f3 e7e5 g2g4 d8h4').at(-1)!;
    expect(e.check).toBe(true);
    expect(e.result).toEqual({ winner: 'b', reason: 'checkmate' });
    expect(game.move('a2', 'a3')).toBeNull();
    expect(game.legalTargets('a2')).toEqual([]);
  });

  it.each([
    ['stalemate', '7k/5Q2/8/8/8/8/8/K7 b - - 0 1'],
    ['material', '7k/8/8/8/8/8/8/K6B w - - 0 1'],
    ['fifty', '7k/8/8/8/8/8/8/KR6 w - - 100 90'],
  ])('detects a draw by %s', (reason, fen) => {
    expect(Game.fromFen(fen).result()).toEqual({ winner: null, reason });
  });

  it('detects threefold repetition', () => {
    const game = new Game();
    const e = play(game, 'g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8').at(-1)!;
    expect(e.result).toEqual({ winner: null, reason: 'repetition' });
  });

  it('undoes moves and resignations', () => {
    const game = new Game();
    const start = game.fen;
    play(game, 'e2e4 e7e5');
    game.resign('w');
    expect(game.result()).toEqual({ winner: 'b', reason: 'resign' });
    expect(game.undo(2)).toBe(2);
    expect(game.fen).toBe(start);
    expect(game.result()).toBeUndefined();
    expect(game.undo()).toBe(0);
  });

  it('survives a save and load with history intact', () => {
    const game = new Game();
    play(game, 'e2e4 d7d5 e4d5 d8d5 b1c3');
    const copy = Game.fromPgn(game.pgn);
    expect(copy.fen).toBe(game.fen);
    expect(copy.history()).toEqual(game.history());
    expect(copy.capturedBy('w')).toEqual(['p']);
    expect(copy.lead('w')).toBe(0);
  });
});

describe('parseBestMove', () => {
  it('reads moves, promotions and the no-move reply', () => {
    expect(parseBestMove('bestmove e2e4 ponder e7e5')).toEqual({ from: 'e2', to: 'e4', promotion: undefined });
    expect(parseBestMove('bestmove a7a8q')).toEqual({ from: 'a7', to: 'a8', promotion: 'q' });
    expect(parseBestMove('bestmove (none)')).toBeNull();
  });
});
