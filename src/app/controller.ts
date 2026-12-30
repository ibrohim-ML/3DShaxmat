import { Engine, type EngineMove } from '../ai/engine';
import type { CameraRig } from '../camera/rig';
import type { Color, MoveEvent, Square } from '../core/events';
import { Game, other } from '../core/game';
import { storage, type Mode, type Settings } from '../core/storage';
import type { Choreographer } from '../fx/choreographer';
import type { Effects } from '../fx/effects';
import type { Board } from '../scene/board';
import type { Pieces } from '../scene/pieces';
import { Symbols } from '../scene/symbols';
import type { HudState, Ui } from '../ui/ui';
import { TINT } from './config';

export type Phase = 'menu' | 'idle' | 'selected' | 'promoting' | 'thinking' | 'animating' | 'gameOver';

export interface World {
  board: Board;
  pieces: Pieces;
  rig: CameraRig;
  fx: Effects;
  scenes: Choreographer;
}

/** Owns the game flow. Everything the player sees follows from `game`. */
export class Controller {
  phase: Phase = 'menu';
  game = new Game();
  mode: Mode = { kind: 'two' };
  ui!: Ui;
  private engine = new Engine();
  private symbols = new Symbols();
  private selected: Square | null = null;
  private hud: HudState | null = null;
  private last: { from: Square; to: Square } | null = null;
  /** Grows with every new game, undo or exit. Late answers from the engine are dropped. */
  private session = 0;

  constructor(private world: World, private settings: Settings) {}

  // ---------- menu ----------

  toMenu(): void {
    this.leaveScene();
    this.phase = 'menu';
    this.select(null);
    this.world.board.clear();
    if (this.game.result()) this.game = new Game();
    this.world.pieces.sync(this.game.pieces());
    this.symbols.apply(this.world.pieces, false);
    this.world.rig.set('menu', 'w', 1.6);
    this.ui.records = storage.records();
    this.ui.showMenu(storage.game()?.mode ?? null);
  }

  resume(): void {
    const saved = storage.game();
    if (!saved) return;
    try {
      this.begin(Game.fromPgn(saved.pgn), saved.mode);
    } catch {
      storage.saveGame(null);
      this.toMenu();
    }
  }

  start(mode: Mode): void {
    this.begin(new Game(), mode);
  }

  again(): void {
    this.begin(new Game(), this.mode.kind === 'ai' ? { ...this.mode, human: other(this.mode.human) } : this.mode);
  }

  private begin(game: Game, mode: Mode): void {
    this.leaveScene();
    this.game = game;
    this.mode = mode;
    this.last = null;
    this.hud = null;
    if (mode.kind === 'ai') this.engine.start().catch(() => {});
    this.rebuild();
    this.world.rig.set(this.settings.view, this.bottom, 1.7);
    this.nextTurn();
  }

  // ---------- turns ----------

  /** The side shown at the bottom of the screen. */
  private get bottom(): Color {
    if (this.mode.kind === 'ai') return this.mode.human;
    return this.settings.turnCamera ? this.game.turn : 'w';
  }

  private get humanTurn(): boolean {
    return this.mode.kind === 'two' || this.mode.human === this.game.turn;
  }

  private nextTurn(): void {
    if (this.game.result()) {
      this.phase = 'gameOver';
      this.updateHud();
      return;
    }
    if (this.humanTurn) {
      this.phase = 'idle';
      this.updateHud();
    } else void this.engineTurn();
  }

  private async engineTurn(ready?: Promise<EngineMove | null>): Promise<void> {
    if (this.mode.kind !== 'ai') return;
    const session = this.session;
    this.phase = 'thinking';
    this.updateHud();
    try {
      const move = await (ready ?? this.engine.bestMove(this.game.fen, this.mode.level));
      if (session !== this.session) return;
      if (!move) throw new Error('engine returned no move');
      await this.play(move);
    } catch (error) {
      if (session !== this.session) return;
      console.error(error);
      this.engine.dispose();
      this.ui.engineFailed();
    }
  }

  retryEngine(): void {
    if (this.phase === 'thinking') void this.engineTurn();
  }

  /** Plays one legal move with its scene. */
  private async play({ from, to, promotion }: EngineMove): Promise<void> {
    const event = this.game.move(from, to, promotion);
    if (!event) throw new Error(`illegal move ${from}${to}`);
    const session = this.session, { board, scenes } = this.world;
    this.select(null);
    this.phase = 'animating';
    this.last = { from, to };
    board.clear();
    board.mark(from, 'last');
    this.save();
    this.updateHud();
    this.ui.announce(this.ui.t.announce(event));
    this.ui.setSkip(!!event.captured && !this.settings.fastBattles);

    // The computer thinks while the scene plays, so the player never waits twice.
    const reply = this.mode.kind === 'ai' && !this.humanTurn && !event.result ? this.engine.bestMove(this.game.fen, this.mode.level) : undefined;
    reply?.catch(() => {});

    await scenes.play(event, { fast: this.settings.fastBattles });
    if (session !== this.session) return;
    this.rebuild();
    this.ui.setSkip(false);
    if (event.result) return this.finish(event);
    if (event.check) {
      this.ui.announce(this.ui.t.check, true);
      this.world.fx.audio.gong();
    }
    if (this.mode.kind === 'two' && this.settings.turnCamera) this.world.rig.set(this.settings.view, this.bottom, 1.35);
    if (reply) await this.engineTurn(reply);
    else this.nextTurn();
  }

  private async finish(event: MoveEvent): Promise<void> {
    const result = event.result!, session = this.session;
    this.phase = 'gameOver';
    this.updateHud();
    this.recordResult();
    if (result.reason === 'checkmate') {
      this.ui.announce(this.ui.t.mate, true);
      const king = this.world.pieces.king(other(event.color));
      if (king) {
        king.glow(TINT.capture, 0.45);
        this.ui.setSkip(true);
        await this.world.scenes.surrender(king);
        if (session !== this.session) return;
        this.ui.setSkip(false);
      }
    }
    this.ui.showResult(result, this.mode);
  }

  private recordResult(): void {
    const result = this.game.result();
    storage.saveGame(null);
    if (this.mode.kind !== 'ai' || !result) return;
    const records = storage.records(), r = records[this.mode.level];
    if (!result.winner) r.drawn++;
    else if (result.winner === this.mode.human) r.won++;
    else r.lost++;
    storage.saveRecords(records);
  }

  // ---------- player input ----------

  tap(hits: Square[]): void {
    if (this.world.scenes.playing) return this.skip();
    if ((this.phase !== 'idle' && this.phase !== 'selected') || this.ui.modalOpen) return;
    const targets = this.selected ? this.game.legalTargets(this.selected) : [];
    // A legal target under the finger wins over a tall statue standing in front of it.
    const target = targets.find((t) => hits[0] === t.to) ?? targets.find((t) => hits.includes(t.to));
    // The king often stands in front of his pawns, so a statue that can move wins over one that cannot.
    const mine = hits.filter((s) => this.game.pieceAt(s)?.color === this.game.turn);
    const own = mine.find((s) => this.game.legalTargets(s).length) ?? mine[0];
    if (target && !(own === hits[0] && own !== this.selected)) void this.humanMove(this.selected!, target.to, target.promotion);
    else this.select(own && own !== this.selected ? own : null);
  }

  private async humanMove(from: Square, to: Square, promotes: boolean): Promise<void> {
    if (!promotes) return this.play({ from, to });
    this.phase = 'promoting';
    const session = this.session, promotion = await this.ui.choosePromotion(this.game.turn);
    if (session !== this.session) return;
    if (promotion) return this.play({ from, to, promotion });
    this.phase = 'selected';
  }

  private select(square: Square | null): void {
    const { board, pieces, fx } = this.world;
    board.clear('move', 'capture', 'select', 'hint');
    for (const s of pieces.standing) s.glow(null);
    this.selected = square;
    if (this.phase === 'idle' || this.phase === 'selected') this.phase = square ? 'selected' : 'idle';
    const piece = square && this.game.pieceAt(square);
    if (!square || !piece) return this.ui?.select(null);
    const targets = this.game.legalTargets(square);
    board.mark(square, 'select');
    pieces.at(square)?.glow(TINT.select, 0.55);
    for (const t of targets) {
      board.mark(t.to, t.capture ? 'capture' : 'move');
      if (t.capture) pieces.at(t.to)?.glow(TINT.capture, 0.8);
    }
    fx.audio.click();
    this.ui.select({ ...piece, square, moves: targets.length });
  }

  skip(): void {
    this.world.scenes.skip();
    this.world.rig.release(0.4);
  }

  undo(): void {
    if (!this.canUndo) return;
    // Against the computer, go back to the player's own turn.
    const plies = this.mode.kind === 'ai' && this.humanTurn ? 2 : 1;
    this.leaveScene();
    this.game.undo(plies);
    this.last = null;
    this.rebuild();
    this.save();
    this.world.rig.set(this.settings.view, this.bottom, 0.9);
    this.nextTurn();
  }

  async hint(): Promise<void> {
    if (!this.canHint) return;
    const session = this.session, fen = this.game.fen;
    try {
      const move = await this.engine.bestMove(fen, 'master');
      if (!move || session !== this.session || this.game.fen !== fen) return;
      this.select(null);
      this.world.board.mark(move.from, 'hint');
      this.world.board.mark(move.to, 'hint');
      this.world.pieces.at(move.from)?.glow(0x86f0c0, 0.7);
    } catch {
      this.engine.dispose();
      this.ui.engineFailed();
    }
  }

  pause(): void {
    if (this.phase === 'menu' || this.phase === 'promoting') return;
    if (this.world.scenes.playing) this.skip();
    this.ui.showPause(!this.game.result() && this.humanTurn);
  }

  resign(): void {
    if (this.game.result()) return;
    this.leaveScene();
    this.game.resign(this.mode.kind === 'ai' ? this.mode.human : this.game.turn);
    this.rebuild();
    this.phase = 'gameOver';
    this.recordResult();
    this.updateHud();
    this.ui.showResult(this.game.result()!, this.mode);
  }

  applySettings(settings: Settings): void {
    storage.saveSettings(settings);
    this.world.fx.audio.setEnabled(settings.sound);
    if (this.phase !== 'menu') this.symbols.apply(this.world.pieces, settings.symbols);
  }

  setView(): void {
    storage.saveSettings(this.settings);
    if (!this.world.scenes.playing) this.world.rig.set(this.settings.view, this.bottom, 1);
  }

  // ---------- helpers ----------

  private get canUndo(): boolean {
    if (this.world.scenes.playing || !this.game.plies || this.phase === 'gameOver') return false;
    return this.mode.kind === 'two' || (this.humanTurn && this.game.plies >= 2);
  }

  private get canHint(): boolean {
    return this.humanTurn && (this.phase === 'idle' || this.phase === 'selected');
  }

  private leaveScene(): void {
    this.session++;
    this.world.scenes.skip();
    this.world.fx.clear();
    this.ui.setSkip(false);
    this.ui.hideModal();
  }

  /** Makes the board show exactly what the game says. */
  private rebuild(): void {
    const { board, pieces } = this.world;
    this.selected = null;
    pieces.sync(this.game.pieces());
    board.clear();
    this.ui.select(null);
    if (this.last) {
      board.mark(this.last.from, 'last');
      board.mark(this.last.to, 'last');
    }
    if (this.game.inCheck) board.mark(this.game.kingSquare(this.game.turn), 'check');
    this.symbols.apply(pieces, this.settings.symbols);
  }

  private save(): void {
    storage.saveGame(this.game.plies && !this.game.result() ? { pgn: this.game.pgn, mode: this.mode } : null);
  }

  private updateHud(): void {
    // While a scene plays, the panels keep the old state so they do not give the result away.
    if (this.phase === 'animating' && this.hud) return this.ui.showHud({ ...this.hud, thinking: false, canUndo: false, canHint: false });
    this.hud = {
      mode: this.mode,
      turn: this.game.turn,
      bottom: this.bottom,
      thinking: this.phase === 'thinking',
      check: this.game.inCheck,
      over: this.phase === 'gameOver',
      taken: { w: this.game.capturedBy('w'), b: this.game.capturedBy('b') },
      lead: this.game.lead('w'),
      history: this.game.history(),
      canUndo: this.canUndo,
      canHint: this.canHint,
    };
    this.ui.showHud(this.hud);
  }
}
