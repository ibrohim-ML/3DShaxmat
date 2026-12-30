import type { Color, Square } from '../core/events';

export const APP = { name: { uz: 'Tosh Shoh', en: 'Stone King' } } as const;

/** Where the source of the bundled chess engine can be found, as its licence asks. */
export const ENGINE_SOURCE = 'https://github.com/nmrugg/stockfish.js';

/** World size of one board square. The board is centred on the origin with its top at y = 0. */
export const SQUARE = 2;
export const FLOOR_Y = -0.9;

export const TINT = {
  move: 0x1f8cff,
  capture: 0xff3b24,
  select: 0xffc56b,
  ember: 0xff8a3c,
  frost: 0x7fb8ff,
  gold: 0xffcf7a,
} as const;

export function squareToWorld(square: Square): { x: number; z: number } {
  return {
    x: (square.charCodeAt(0) - 97 - 3.5) * SQUARE,
    z: (3.5 - (Number(square[1]) - 1)) * SQUARE,
  };
}

export function worldToSquare(x: number, z: number): Square | null {
  const file = Math.floor(x / SQUARE + 4);
  const rank = Math.floor(4 - z / SQUARE);
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return null;
  return (String.fromCharCode(97 + file) + (rank + 1)) as Square;
}

/** White looks towards -z, black towards +z. Statues are modelled facing +z. */
export const homeYaw = (color: Color): number => (color === 'w' ? Math.PI : 0);
