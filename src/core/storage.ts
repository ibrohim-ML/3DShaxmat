import type { Color } from './events';

export type Level = 'apprentice' | 'knight' | 'master';
export type Mode = { kind: 'two' } | { kind: 'ai'; level: Level; human: Color };
export type ViewName = 'classic' | 'battle' | 'king' | 'top';

export interface Settings {
  lang: 'uz' | 'en';
  sound: boolean;
  fastBattles: boolean;
  turnCamera: boolean;
  symbols: boolean;
  view: ViewName;
  /** The player has read how speech recognition handles the voice. */
  voiceNoted: boolean;
}

export interface SavedGame {
  pgn: string;
  mode: Mode;
}

export type Records = Record<Level, { won: number; lost: number; drawn: number }>;

// The game's first name. Changing it would lose the games and settings players already have.
const KEY = 'tosh-shoh';

export const DEFAULT_SETTINGS: Settings = {
  lang: 'uz',
  sound: true,
  fastBattles: false,
  turnCamera: true,
  symbols: false,
  view: 'classic',
  voiceNoted: false,
};

const emptyRecords = (): Records => ({
  apprentice: { won: 0, lost: 0, drawn: 0 },
  knight: { won: 0, lost: 0, drawn: 0 },
  master: { won: 0, lost: 0, drawn: 0 },
});

/** localStorage can be blocked or full. The game must keep working without it. */
function read<T>(name: string): Partial<T> | null {
  try {
    const raw = localStorage.getItem(`${KEY}:${name}`);
    return raw ? (JSON.parse(raw) as Partial<T>) : null;
  } catch {
    return null;
  }
}

function write(name: string, value: unknown): void {
  try {
    if (value === null) localStorage.removeItem(`${KEY}:${name}`);
    else localStorage.setItem(`${KEY}:${name}`, JSON.stringify(value));
  } catch {
    // Not saving is acceptable, crashing mid-game is not.
  }
}

export const storage = {
  settings: (): Settings => ({ ...DEFAULT_SETTINGS, ...read<Settings>('settings') }),
  saveSettings: (s: Settings) => write('settings', s),
  game: (): SavedGame | null => {
    const saved = read<SavedGame>('game');
    return saved?.pgn && saved.mode ? (saved as SavedGame) : null;
  },
  saveGame: (g: SavedGame | null) => write('game', g),
  records: (): Records => ({ ...emptyRecords(), ...read<Records>('records') }),
  saveRecords: (r: Records) => write('records', r),
};
