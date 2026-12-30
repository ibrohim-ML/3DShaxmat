import type { PieceSymbol, Square } from '../core/events';
import type { Level } from '../core/storage';

export interface EngineMove {
  from: Square;
  to: Square;
  promotion?: PieceSymbol;
}

const ENGINE_URL = 'engine/stockfish-19-lite-single.js';
const START_TIMEOUT = 20_000;

const LEVELS: Record<Level, { options: Record<string, string | number>; go: string }> = {
  apprentice: { options: { UCI_LimitStrength: 'false', 'Skill Level': 0 }, go: 'go depth 1' },
  knight: { options: { UCI_LimitStrength: 'true', UCI_Elo: 1600, 'Skill Level': 20 }, go: 'go movetime 500' },
  master: { options: { UCI_LimitStrength: 'false', 'Skill Level': 20 }, go: 'go movetime 1000' },
};

export function parseBestMove(line: string): EngineMove | null {
  const m = /^bestmove ([a-h][1-8])([a-h][1-8])([qrbn])?/.exec(line);
  return m ? { from: m[1] as Square, to: m[2] as Square, promotion: m[3] as PieceSymbol | undefined } : null;
}

/** Stockfish in a Web Worker, spoken to over UCI. Requests run one at a time. */
export class Engine {
  private worker: Worker | null = null;
  private ready: Promise<void> | null = null;
  private listeners = new Set<(line: string) => void>();
  private queue: Promise<unknown> = Promise.resolve();

  start(): Promise<void> {
    this.ready ??= this.boot().catch((error) => {
      this.dispose();
      throw error;
    });
    return this.ready;
  }

  bestMove(fen: string, level: Level): Promise<EngineMove | null> {
    const run = async () => {
      await this.start();
      const { options, go } = LEVELS[level];
      for (const [name, value] of Object.entries(options)) this.send(`setoption name ${name} value ${value}`);
      this.send(`position fen ${fen}`);
      const line = this.waitFor((l) => l.startsWith('bestmove'), 15_000);
      this.send(go);
      return parseBestMove(await line);
    };
    const result = this.queue.then(run, run);
    this.queue = result.catch(() => {});
    return result;
  }

  dispose(): void {
    this.worker?.terminate();
    this.worker = null;
    this.ready = null;
    this.listeners.clear();
  }

  private async boot(): Promise<void> {
    const worker = new Worker(new URL(ENGINE_URL, document.baseURI));
    this.worker = worker;
    const failed = new Promise<never>((_, reject) => {
      worker.onerror = (e) => reject(new Error(e.message || 'engine failed to load'));
    });
    worker.onmessage = (e: MessageEvent<unknown>) => {
      if (typeof e.data === 'string') for (const l of [...this.listeners]) l(e.data);
    };
    const uciok = this.waitFor((l) => l === 'uciok', START_TIMEOUT);
    this.send('uci');
    await Promise.race([uciok, failed]);
    const readyok = this.waitFor((l) => l === 'readyok', START_TIMEOUT);
    this.send('isready');
    await Promise.race([readyok, failed]);
  }

  private send(command: string): void {
    this.worker?.postMessage(command);
  }

  private waitFor(match: (line: string) => boolean, timeout: number): Promise<string> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.listeners.delete(listener);
        reject(new Error('engine timeout'));
      }, timeout);
      const listener = (line: string) => {
        if (!match(line)) return;
        clearTimeout(timer);
        this.listeners.delete(listener);
        resolve(line);
      };
      this.listeners.add(listener);
    });
  }
}
