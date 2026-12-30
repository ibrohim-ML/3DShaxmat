import type { Color, PieceSymbol, Square } from 'chess.js';

export type { Color, PieceSymbol, Square };

export type EndReason = 'checkmate' | 'stalemate' | 'repetition' | 'fifty' | 'material' | 'resign';

export interface GameResult {
  winner: Color | null;
  reason: EndReason;
}

export interface MoveEvent {
  piece: PieceSymbol;
  color: Color;
  from: Square;
  to: Square;
  san: string;
  /** En passant takes a pawn that is not on `to`, so the square is stored separately. */
  captured?: { type: PieceSymbol; color: Color; square: Square };
  castleRook?: { from: Square; to: Square };
  promotion?: PieceSymbol;
  check: boolean;
  result?: GameResult;
}

export interface PlacedPiece {
  type: PieceSymbol;
  color: Color;
  square: Square;
}
