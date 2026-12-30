import { Group } from 'three';
import type { Color, PieceSymbol, PlacedPiece, Square } from '../core/events';
import { Statue, type StatueSet } from './statue';

/** Keeps the statues on the board equal to the pieces in the game. */
export class Pieces {
  readonly root = new Group();
  private all: Statue[] = [];

  constructor(private assets: StatueSet) {}

  get standing(): Statue[] {
    return this.all.filter((s) => s.square);
  }

  at(square: Square): Statue | undefined {
    return this.all.find((s) => s.square === square);
  }

  king(color: Color): Statue | undefined {
    return this.all.find((s) => s.square && s.type === 'k' && s.color === color);
  }

  /** A statue that is not on the board, for promotions. */
  spare(type: PieceSymbol, color: Color): Statue {
    const free = this.all.find((s) => !s.square && s.type === type && s.color === color);
    if (free) return free;
    const made = new Statue(this.assets[type], color);
    made.reset(null);
    this.all.push(made);
    this.root.add(made.root);
    return made;
  }

  /** The one way back to a correct board, used after every scene, skip, undo and load. */
  sync(placed: PlacedPiece[]): void {
    const wanted = new Map(placed.map((p) => [p.square, p]));
    for (const s of this.all) {
      const want = s.square && wanted.get(s.square);
      if (want && want.type === s.type && want.color === s.color) {
        s.reset();
        wanted.delete(want.square);
      } else {
        s.reset(null);
      }
    }
    for (const p of wanted.values()) this.spare(p.type, p.color).reset(p.square);
  }

  /** What the scene shows, for checking it against the game. */
  snapshot(): string[] {
    return this.standing.map((s) => s.color + s.type + s.square).sort();
  }
}
