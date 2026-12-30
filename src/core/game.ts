import { Chess, type Move } from 'chess.js';
import type { Capture, Color, GameResult, MoveEvent, PieceSymbol, PlacedPiece, Square } from './events';

const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

export const other = (color: Color): Color => (color === 'w' ? 'b' : 'w');

/** En passant takes a pawn that stands beside the target square. */
function captureOf(m: Move): Capture | undefined {
  if (!m.captured) return undefined;
  return { type: m.captured, color: other(m.color), square: (m.isEnPassant() ? m.to[0] + m.from[1] : m.to) as Square };
}

/** Thin rules layer over chess.js. The single source of truth for the whole game. */
export class Game {
  private chess = new Chess();
  private resigned: Color | null = null;

  static fromPgn(pgn: string): Game {
    const game = new Game();
    game.chess.loadPgn(pgn);
    return game;
  }

  static fromFen(fen: string): Game {
    const game = new Game();
    game.chess.load(fen);
    return game;
  }

  get turn(): Color {
    return this.chess.turn();
  }

  get fen(): string {
    return this.chess.fen();
  }

  get pgn(): string {
    return this.chess.pgn();
  }

  get inCheck(): boolean {
    return this.chess.inCheck();
  }

  get plies(): number {
    return this.chess.history().length;
  }

  history(): string[] {
    return this.chess.history();
  }

  pieces(): PlacedPiece[] {
    return this.chess.board().flat().filter((p) => p !== null);
  }

  pieceAt(square: Square): { type: PieceSymbol; color: Color } | undefined {
    return this.chess.get(square);
  }

  kingSquare(color: Color): Square {
    return this.chess.findPiece({ type: 'k', color })[0];
  }

  /** Distinct target squares. A promotion appears once, not four times. */
  legalTargets(from: Square): { to: Square; capture: boolean; promotion: boolean }[] {
    if (this.result()) return [];
    const seen = new Map<Square, { to: Square; capture: boolean; promotion: boolean }>();
    for (const m of this.chess.moves({ square: from, verbose: true })) {
      seen.set(m.to, { to: m.to, capture: m.isCapture() || m.isEnPassant(), promotion: m.isPromotion() });
    }
    return [...seen.values()];
  }

  /** Plays the move, or returns null and changes nothing when it is illegal. */
  move(from: Square, to: Square, promotion?: PieceSymbol): MoveEvent | null {
    if (this.result()) return null;
    const legal = this.chess
      .moves({ square: from, verbose: true })
      .find((m) => m.to === to && (m.promotion ?? undefined) === promotion);
    if (!legal) return null;
    return this.toEvent(this.chess.move({ from, to, promotion }));
  }

  undo(plies = 1): number {
    this.resigned = null;
    let undone = 0;
    while (undone < plies && this.chess.undo()) undone++;
    return undone;
  }

  resign(color: Color): void {
    if (!this.result()) this.resigned = color;
  }

  result(): GameResult | undefined {
    if (this.resigned) return { winner: other(this.resigned), reason: 'resign' };
    if (this.chess.isCheckmate()) return { winner: other(this.turn), reason: 'checkmate' };
    if (this.chess.isStalemate()) return { winner: null, reason: 'stalemate' };
    if (this.chess.isInsufficientMaterial()) return { winner: null, reason: 'material' };
    if (this.chess.isThreefoldRepetition()) return { winner: null, reason: 'repetition' };
    if (this.chess.isDrawByFiftyMoves()) return { winner: null, reason: 'fifty' };
    return undefined;
  }

  /** Every capture so far, in the order it happened. */
  captures(): Capture[] {
    return this.chess.history({ verbose: true }).filter((m) => m.captured).map((m) => captureOf(m)!);
  }

  /** Pieces of the opponent that `color` has taken, strongest first. */
  capturedBy(color: Color): PieceSymbol[] {
    return this.captures().filter((c) => c.color !== color).map((c) => c.type).sort((a, b) => VALUE[b] - VALUE[a]);
  }

  /** Material lead of `color` on the board, counting promoted pieces at full value. */
  lead(color: Color): number {
    return this.pieces().reduce((sum, p) => sum + (p.color === color ? VALUE[p.type] : -VALUE[p.type]), 0);
  }

  private toEvent(m: Move): MoveEvent {
    const event: MoveEvent = {
      piece: m.piece,
      color: m.color,
      from: m.from,
      to: m.to,
      san: m.san,
      check: this.inCheck,
    };
    const captured = captureOf(m);
    if (captured) event.captured = captured;
    if (m.isKingsideCastle() || m.isQueensideCastle()) {
      const rank = m.from[1];
      const [from, to] = m.isKingsideCastle() ? ['h', 'f'] : ['a', 'd'];
      event.castleRook = { from: (from + rank) as Square, to: (to + rank) as Square };
    }
    if (m.promotion) event.promotion = m.promotion;
    const result = this.result();
    if (result) event.result = result;
    return event;
  }
}
