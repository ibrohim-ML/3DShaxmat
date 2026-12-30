import type { PieceSymbol, Square } from '../core/events';
import type { Game } from '../core/game';

/** What the player said, before it is compared with the legal moves. */
export interface Spoken {
  piece?: PieceSymbol;
  from?: Square;
  to?: Square;
  castle?: 'short' | 'long' | 'any';
  promotion?: PieceSymbol;
  command?: 'undo' | 'hint';
}

export type Understood =
  | { kind: 'move'; from: Square; to: Square; promotion?: PieceSymbol }
  | { kind: 'ambiguous'; from: Square[]; to: Square }
  | { kind: 'command'; command: 'undo' | 'hint' }
  | { kind: 'illegal'; to: Square }
  | { kind: 'unclear' };

const words = (table: Record<string, string>) =>
  new Map(Object.entries(table).flatMap(([value, list]) => list.split(' ').map((w) => [w, value] as const)));

const LANGUAGE = {
  uz: {
    piece: words({ k: 'shoh shox shah qirol', q: 'farzin farzim vazir malika', r: 'rux ruh ruq ladya tora', b: 'fil slon', n: 'ot', p: 'piyoda piyada peshka' }),
    file: words({ a: 'a', b: 'b be bi', c: 'c se si ce tse', d: 'd de di', e: 'e ye ie', f: 'f ef if', g: 'g ge ji je', h: 'h ha he ash esh x xa' }),
    digit: words({ 1: '1 bir', 2: '2 ikki iki', 3: '3 uch', 4: '4 tort turt', 5: '5 besh', 6: '6 olti', 7: '7 yetti etti yeti', 8: '8 sakkiz sakiz' }),
    castle: words({ castle: 'rokirovka rakirovka' }),
    short: words({ short: 'qisqa kalta', long: 'uzun' }),
    command: words({ undo: 'qaytar qaytarish orqaga', hint: 'maslahat yordam' }),
  },
  en: {
    piece: words({ k: 'king', q: 'queen', r: 'rook rock tower', b: 'bishop', n: 'knight night nite horse', p: 'pawn pond' }),
    file: words({ a: 'a ay alpha', b: 'b be bee bravo', c: 'c see sea charlie', d: 'd dee delta', e: 'e echo', f: 'f ef eff foxtrot', g: 'g gee golf', h: 'h aitch age hotel' }),
    digit: words({ 1: '1 one won', 2: '2 two to too', 3: '3 three tree', 4: '4 four for fore', 5: '5 five', 6: '6 six', 7: '7 seven', 8: '8 eight ate' }),
    castle: words({ castle: 'castle castles castling' }),
    short: words({ short: 'short kingside king', long: 'long queenside queen' }),
    command: words({ undo: 'undo back', hint: 'hint help' }),
  },
} as const;

/** Uzbek endings that attach to squares, numbers and pieces: "e4ga", "otni", "e2dan". */
const ENDING = /^(.+?)(?:dagi|ning|dan|ga|ka|qa|da|ni)$/;

export function parseSpoken(text: string, lang: 'uz' | 'en'): Spoken {
  const t = LANGUAGE[lang];
  const raw = text.toLowerCase().replace(/[ʻʼ‘’`'´]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
  const lookup = (table: ReadonlyMap<string, string>, w: string | undefined) => {
    if (!w) return undefined;
    return table.get(w) ?? (lang === 'uz' ? table.get(ENDING.exec(w)?.[1] ?? '') : undefined);
  };
  const out: Spoken = {}, squares: Square[] = [];
  let castle = false, side: 'short' | 'long' | undefined;
  for (let i = 0; i < raw.length; i++) {
    const w = raw[i], stem = lang === 'uz' ? w.replace(/(\d)(?:dagi|ning|dan|ga|ka|qa|da|ni)$/, '$1') : w;
    if (/^(?:[a-h][1-8])+$/.test(stem)) {
      squares.push(...(stem.match(/../g) as Square[]));
      continue;
    }
    const file = lookup(t.file, w), digit = lookup(t.digit, raw[i + 1]);
    if (file && digit) {
      squares.push((file + digit) as Square);
      i++;
      continue;
    }
    // English "castle e4" means the rook, "castle" alone means castling.
    if (lookup(t.castle, w)) {
      castle = true;
      continue;
    }
    side ??= lookup(t.short, w) as typeof side;
    out.command ??= lookup(t.command, w) as Spoken['command'];
    const piece = lookup(t.piece, w) as PieceSymbol | undefined;
    if (!piece) continue;
    if (squares.length) out.promotion ??= piece;
    else out.piece ??= piece;
  }
  if (castle && !squares.length) return { castle: side ?? 'any' };
  if (castle) out.piece ??= 'r';
  if (squares.length) {
    out.to = squares.at(-1);
    if (squares.length > 1) out.from = squares.at(-2);
    delete out.command;
  }
  return out;
}

/** Finds the one legal move that fits what was said. */
export function understand(said: Spoken, game: Game): Understood {
  if (said.command) return { kind: 'command', command: said.command };
  const mine = game.pieces().filter((p) => p.color === game.turn);
  const legal = mine.flatMap((p) => game.legalTargets(p.square).map((m) => ({ piece: p.type, from: p.square, ...m })));
  if (said.castle) {
    const reach = legal.filter((m) => m.piece === 'k' && Math.abs(m.from.charCodeAt(0) - m.to.charCodeAt(0)) === 2);
    const wanted = reach.filter((m) => said.castle === 'any' || (m.to[0] === 'g') === (said.castle === 'short'));
    if (wanted.length === 1) return { kind: 'move', from: wanted[0].from, to: wanted[0].to };
    return { kind: 'unclear' };
  }
  if (!said.to) return { kind: 'unclear' };
  let fits = legal.filter((m) => m.to === said.to && (!said.piece || m.piece === said.piece));
  if (said.from) {
    const exact = fits.filter((m) => m.from === said.from);
    // A misheard starting square is ignored when the rest still points at one move.
    if (exact.length || !said.piece) fits = exact;
  }
  // As in written notation, a bare square means a pawn move when a pawn can go there.
  if (!said.piece && !said.from && fits.some((m) => m.piece === 'p')) fits = fits.filter((m) => m.piece === 'p');
  if (!fits.length) return { kind: 'illegal', to: said.to };
  if (fits.length > 1) return { kind: 'ambiguous', from: fits.map((m) => m.from), to: said.to };
  const [m] = fits, usable = said.promotion && 'qrbn'.includes(said.promotion);
  return { kind: 'move', from: m.from, to: m.to, promotion: m.promotion && usable ? said.promotion : undefined };
}

const VALUE: Record<Understood['kind'], number> = { move: 4, command: 3, ambiguous: 2, illegal: 1, unclear: 0 };

/** Speech services return several guesses. The one that makes sense on the board wins. */
export function bestGuess(texts: string[], lang: 'uz' | 'en', game: Game): Understood {
  let best: Understood = { kind: 'unclear' };
  for (const text of texts) for (const l of [lang, lang === 'uz' ? 'en' : 'uz'] as const) {
    const found = understand(parseSpoken(text, l), game);
    if (VALUE[found.kind] > VALUE[best.kind]) best = found;
  }
  return best;
}
