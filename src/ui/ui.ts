import { APP, ENGINE_SOURCE } from '../app/config';
import type { Color, GameResult, PieceSymbol } from '../core/events';
import type { Level, Mode, Records, Settings, ViewName } from '../core/storage';
import type { Portraits } from '../scene/portraits';
import { h, icon, type IconName } from './dom';
import { en } from './i18n/en';
import { uz, type Dictionary } from './i18n/uz';

export interface UiActions {
  resume(): void;
  start(mode: Mode): void;
  pause(): void;
  unpause(): void;
  resign(): void;
  toMenu(): void;
  again(): void;
  undo(): void;
  hint(): void;
  retryEngine(): void;
  setView(view: ViewName): void;
  voice(): void;
  change(settings: Settings): void;
  sound(): void;
}

export interface HudState {
  mode: Mode;
  turn: Color;
  bottom: Color;
  thinking: boolean;
  check: boolean;
  over: boolean;
  taken: Record<Color, PieceSymbol[]>;
  lead: number;
  history: string[];
  canUndo: boolean;
  canHint: boolean;
}

const VIEWS: ViewName[] = ['king', 'battle', 'classic', 'top'];

const LEVELS: { level: Level; art: string }[] = [
  { level: 'apprentice', art: 'bp' },
  { level: 'knight', art: 'bn' },
  { level: 'master', art: 'bk' },
];

export class Ui {
  private root: HTMLElement;
  private screen = h('div', { class: 'screen' });
  private hud = h('div', { class: 'hud', hidden: true });
  private modal = h('div', { class: 'modal', hidden: true });
  private live = h('div', { class: 'banner', role: 'status', 'aria-live': 'polite' });
  private toastBox = h('div', { class: 'toast', role: 'alert', hidden: true });
  private reader = h('div', { class: 'reader', 'aria-live': 'polite' });
  /** Set to false when the browser has no speech recognition. */
  voiceSupported = true;
  private listening = false;
  private skipNote = h('div', { class: 'skip', hidden: true });
  private selected = h('div', { class: 'panel selected', hidden: true });
  private state: HudState | null = null;
  private historyOpen = false;
  private bannerTimer = 0;
  private portraits: Portraits = {};
  private refresh: () => void = () => {};
  private closeModal: () => void = () => {};

  constructor(private actions: UiActions, public settings: Settings) {
    this.root = document.querySelector('#ui')!;
    this.root.append(this.screen, this.hud, this.live, this.reader, this.skipNote, this.toastBox, this.modal);
    this.modal.addEventListener('keydown', (e) => this.trapFocus(e));
    this.applyLanguage();
  }

  get t(): Dictionary {
    return this.settings.lang === 'uz' ? uz : en;
  }

  get modalOpen(): boolean {
    return !this.modal.hidden;
  }

  // ---------- screens ----------

  showLoading(ratio: number): void {
    if (!this.screen.querySelector('.load')) {
      this.screen.replaceChildren(h('div', { class: 'load' }, this.title(), h('p', { class: 'tagline' }, this.t.loading), h('div', { class: 'bar' }, h('i'))));
    }
    this.screen.querySelector<HTMLElement>('.bar i')!.style.transform = `scaleX(${ratio})`;
  }

  showFatal(message: string): void {
    this.screen.replaceChildren(h('div', { class: 'load' }, this.title(), h('p', { class: 'tagline' }, message)));
  }

  setPortraits(p: Portraits): void {
    this.portraits = p;
  }

  showMenu(saved: Mode | null): void {
    this.hideHud();
    this.hideModal();
    this.refresh = () => this.showMenu(saved);
    const b = (label: string, action: () => void, primary = false) => this.button(label, action, primary ? 'primary' : '');
    this.screen.replaceChildren(
      h('header', { class: 'hero' }, this.title(), h('p', { class: 'tagline' }, this.t.tagline)),
      h('nav', { class: 'menu' },
        saved && b(this.t.resume, () => this.actions.resume(), true),
        b(this.t.versus, () => this.showRivals(), !saved),
        b(this.t.two, () => this.actions.start({ kind: 'two' })),
        b(this.t.settings, () => this.showSettings()),
      ),
    );
    this.screen.hidden = false;
  }

  records: Records | null = null;

  showRivals(): void {
    const t = this.t;
    let level: Level = 'apprentice', side: Color | 'random' = 'w';
    const choice = <T extends string>(options: { id: T; body: (HTMLElement | string)[]; class: string }[], name: string, pick: (id: T) => void, first: T) => {
      const group = h('div', { class: `choice ${name}`, role: 'radiogroup' });
      const select = (id: T) => {
        pick(id);
        [...group.children].forEach((c, i) => {
          const on = options[i].id === id;
          c.setAttribute('aria-checked', String(on));
          (c as HTMLElement).tabIndex = on ? 0 : -1;
        });
      };
      options.forEach((o, i) => group.append(h('button', {
        class: o.class, role: 'radio', type: 'button',
        onclick: () => { this.actions.sound(); select(o.id); },
        onkeydown: (e: KeyboardEvent) => {
          const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
          if (!step) return;
          e.preventDefault();
          const next = (i + step + options.length) % options.length;
          select(options[next].id);
          (group.children[next] as HTMLElement).focus();
        },
      }, ...o.body)));
      select(first);
      return group;
    };
    this.openModal(t.chooseRival, [
      choice(LEVELS.map(({ level: id, art }) => {
        const r = this.records?.[id];
        return {
          id, class: 'rival panel',
          body: [this.portrait(art), h('strong', {}, t.level[id]), h('span', {}, t.levelNote[id]), h('small', {}, r ? t.record(r.won, r.lost, r.drawn) : '')],
        };
      }), 'rivals', (id) => (level = id), level),
      h('h3', {}, t.playAs),
      choice([
        { id: 'w' as const, class: 'btn', body: [t.white] },
        { id: 'b' as const, class: 'btn', body: [t.black] },
        { id: 'random' as const, class: 'btn', body: [t.random] },
      ], 'sides', (id) => (side = id), 'w'),
    ], [
      this.button(t.back, () => this.hideModal()),
      this.button(t.begin, () => {
        this.hideModal();
        this.actions.start({ kind: 'ai', level, human: side === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : side });
      }, 'primary'),
    ], () => this.hideModal(), 'wide');
  }

  showSettings(after?: () => void): void {
    const t = this.t, s = this.settings;
    const change = (patch: Partial<Settings>) => {
      Object.assign(this.settings, patch);
      this.actions.change(this.settings);
      this.applyLanguage();
      this.refresh();
      this.showSettings(after);
      if (patch.lang) this.modal.querySelector<HTMLElement>(`[data-lang=${patch.lang}]`)?.focus();
      else this.modal.querySelector<HTMLElement>(`[data-key=${Object.keys(patch)[0]}]`)?.focus();
    };
    const row = (key: 'sound' | 'fastBattles' | 'turnCamera' | 'symbols') => {
      const note = key in t.settingNote ? t.settingNote[key as keyof typeof t.settingNote] : '';
      return h('div', { class: 'row' },
        h('span', { id: `set-${key}` }, t.setting[key], note && h('small', {}, note)),
        h('button', { class: 'switch', role: 'switch', type: 'button', 'data-key': key, 'aria-checked': String(s[key]), 'aria-labelledby': `set-${key}`, onclick: () => change({ [key]: !s[key] }) }, h('i'), h('b', {}, s[key] ? t.on : t.off)),
      );
    };
    const close = () => (after ? after() : this.hideModal());
    this.openModal(t.settings, [
      h('div', { class: 'row' }, h('span', {}, t.setting.lang), h('div', { class: 'choice langs' },
        ...(['uz', 'en'] as const).map((l) => h('button', { class: 'btn', type: 'button', 'data-lang': l, 'aria-pressed': String(s.lang === l), onclick: () => change({ lang: l }) }, l === 'uz' ? 'O‘zbekcha' : 'English')))),
      row('sound'), row('fastBattles'), row('turnCamera'), row('symbols'),
      h('button', { class: 'link', type: 'button', onclick: () => this.showCredits(() => this.showSettings(after)) }, t.credits),
    ], [this.button(t.close, close, 'primary')], close);
  }

  private showCredits(back: () => void): void {
    const t = this.t, c = t.creditLines;
    const link = (label: string, href: string) => h('a', { class: 'link', href, target: '_blank', rel: 'noopener noreferrer' }, label);
    this.openModal(t.credits, [
      h('ul', { class: 'credits' },
        h('li', {}, c.made),
        h('li', {}, c.engine, ' ', link(t.source, ENGINE_SOURCE), ' · ', link(t.licence, 'engine/Copying.txt')),
        h('li', {}, c.wall), h('li', {}, c.fonts), h('li', {}, c.code, ' ', import.meta.env.PROD && link(t.licence, 'licences.txt'))),
    ], [this.button(t.back, back, 'primary')], back);
  }

  /** Explains voice moves once, before the microphone is first used. */
  explainVoice(): Promise<boolean> {
    const t = this.t;
    return new Promise((resolve) => {
      const done = (yes: boolean) => { this.hideModal(); resolve(yes); };
      this.openModal(t.voiceTitle, [
        h('p', { class: 'reason' }, t.voiceHow),
        h('p', { class: 'examples' }, ...t.voiceExamples.map((e) => h('span', {}, e))),
        h('p', { class: 'fine' }, t.voiceNote),
      ], [this.button(t.back, () => done(false)), this.button(t.voiceStart, () => done(true), 'primary')], () => done(false));
    });
  }

  showPause(canResign: boolean): void {
    const t = this.t;
    const close = () => { this.hideModal(); this.actions.unpause(); };
    this.openModal(t.pause, [
      h('div', { class: 'stack' },
        this.button(t.continue, close, 'primary'),
        this.button(t.settings, () => this.showSettings(() => this.showPause(canResign))),
        canResign && this.button(t.resign, () => { this.hideModal(); this.actions.resign(); }),
        this.button(t.toMenu, () => this.actions.toMenu()),
      ),
    ], [], close);
  }

  showResult(result: GameResult, mode: Mode): void {
    const t = this.t;
    // The camera may still be on the winning army.
    const review = () => { this.hideModal(); this.actions.setView(this.settings.view); };
    const mine = mode.kind === 'ai' ? result.winner === mode.human : null;
    const title = !result.winner ? t.draw : mine === null ? t.won[result.winner] : mine ? t.youWon : t.youLost;
    const reason = result.reason === 'resign' && (mine === false) ? t.youResigned : result.reason === 'resign' && mode.kind === 'two' ? '' : t.reason[result.reason];
    this.openModal(title, [
      result.winner && h('div', { class: 'victor' }, this.portrait(result.winner + 'k')),
      reason && h('p', { class: 'reason' }, reason),
    ], [
      this.button(t.review, review),
      this.button(t.toMenu, () => this.actions.toMenu()),
      this.button(t.again, () => { this.hideModal(); this.actions.again(); }, 'primary'),
    ], review, 'mid');
  }

  choosePromotion(color: Color): Promise<PieceSymbol | null> {
    return new Promise((resolve) => {
      const done = (p: PieceSymbol | null) => { this.hideModal(); resolve(p); };
      this.openModal(this.t.promote, [
        h('div', { class: 'choice promotions' }, ...(['q', 'r', 'b', 'n'] as PieceSymbol[]).map((p) =>
          h('button', { class: 'rival panel', type: 'button', 'data-piece': p, onclick: () => done(p) }, this.portrait(color + p), h('strong', {}, this.t.piece[p])))),
      ], [this.button(this.t.back, () => done(null))], () => done(null));
    });
  }

  hideModal(): void {
    this.modal.hidden = true;
    this.modal.replaceChildren();
    this.closeModal = () => {};
  }

  /** Escape key: closes the top layer, or returns false when there is none. */
  escape(): boolean {
    if (!this.modalOpen) return false;
    this.closeModal();
    return true;
  }

  // ---------- in game ----------

  showHud(state: HudState): void {
    this.state = state;
    this.screen.hidden = true;
    this.hud.hidden = false;
    this.refresh = () => this.state && this.showHud(this.state);
    const t = this.t, top: Color = state.bottom === 'w' ? 'b' : 'w';
    const tool = (name: IconName, label: string, action: () => void, extra: Record<string, unknown> = {}) =>
      h('button', { class: 'tool', type: 'button', title: label, 'aria-label': label, 'data-tool': name, onclick: () => { this.actions.sound(); action(); }, ...extra }, icon(name));
    this.hud.replaceChildren(
      h('div', { class: 'left' },
        h('div', { class: 'upper' }, tool('pause', t.pause, () => this.actions.pause()), this.player(state, top)),
        this.player(state, state.bottom),
      ),
      h('div', { class: 'right' },
        this.selected,
        h('div', { class: 'tools' },
          tool('history', t.history, () => { this.historyOpen = !this.historyOpen; this.refresh(); }, { 'aria-pressed': String(this.historyOpen) }),
          tool('symbols', t.symbols, () => { this.settings.symbols = !this.settings.symbols; this.actions.change(this.settings); this.refresh(); }, { 'aria-pressed': String(this.settings.symbols) }),
          this.voiceSupported && tool('mic', t.voice, () => this.actions.voice(), { 'aria-pressed': String(this.listening), disabled: !state.canHint && !this.listening }),
          tool('hint', t.hint, () => this.actions.hint(), { disabled: !state.canHint }),
          tool('undo', t.undo, () => this.actions.undo(), { disabled: !state.canUndo }),
        ),
        h('div', { class: 'views' },
          h('div', {}, ...VIEWS.map((v) => tool(v, t.view[v], () => this.pickView(v), { 'aria-pressed': String(this.settings.view === v) }))),
          h('span', {}, t.view[this.settings.view]),
        ),
        tool('camera', t.nextView, () => this.pickView(VIEWS[(VIEWS.indexOf(this.settings.view) + 1) % VIEWS.length]), { class: 'tool cycle' }),
      ),
      this.historyOpen ? this.history(state) : '',
    );
    this.skipNote.textContent = t.skip;
    const list = this.hud.querySelector('.history ol');
    if (list) list.scrollTop = list.scrollHeight;
  }

  private pickView(view: ViewName): void {
    this.settings.view = view;
    this.actions.setView(view);
    this.refresh();
  }

  setListening(on: boolean): void {
    this.listening = on;
    this.refresh();
    if (on) this.announce(this.t.listening);
  }

  /** For screen readers only. */
  say(text: string): void {
    this.reader.textContent = text;
  }

  hideHud(): void {
    this.hud.hidden = true;
    this.state = null;
    this.select(null);
    this.setSkip(false);
    this.live.classList.remove('show');
  }

  select(info: { color: Color; type: PieceSymbol; square: string; moves: number } | null): void {
    this.selected.hidden = !info;
    if (!info) return;
    const t = this.t;
    this.selected.replaceChildren(this.portrait(info.color + info.type), h('div', {}, h('strong', {}, t.piece[info.type]), h('span', {}, `${info.color === 'w' ? t.whiteSide : t.blackSide} · ${info.square.toUpperCase()}`), h('small', {}, t.moves(info.moves))));
  }

  announce(text: string, loud = false): void {
    clearTimeout(this.bannerTimer);
    this.live.replaceChildren(h('span', {}, text));
    this.live.classList.toggle('loud', loud);
    this.live.classList.add('show');
    this.bannerTimer = window.setTimeout(() => this.live.classList.remove('show'), loud ? 3200 : 2600);
  }

  setSkip(on: boolean): void {
    this.skipNote.hidden = !on;
  }

  engineFailed(): void {
    this.toastBox.replaceChildren(h('span', {}, this.t.engineFailed), this.button(this.t.retry, () => { this.toastBox.hidden = true; this.actions.retryEngine(); }));
    this.toastBox.hidden = false;
  }

  // ---------- parts ----------

  private player(state: HudState, color: Color): HTMLElement {
    const t = this.t, active = state.turn === color && !state.over, ai = state.mode.kind === 'ai' && state.mode.human !== color;
    const name = state.mode.kind === 'two' ? (color === 'w' ? t.whiteSide : t.blackSide) : ai ? t.level[state.mode.level] : t.you;
    const status = active ? (state.check ? t.inCheck : ai && state.thinking ? t.thinking : t.toMove) : t.waiting;
    const lead = color === 'w' ? state.lead : -state.lead, victim = color === 'w' ? 'b' : 'w';
    return h('section', { class: `panel player${active ? ' active' : ''}${active && state.check ? ' danger' : ''}`, 'data-side': color },
      this.portrait(color + 'k'),
      h('div', { class: 'who' },
        h('strong', {}, name),
        state.mode.kind === 'ai' && h('span', {}, color === 'w' ? t.whiteSide : t.blackSide),
        h('div', { class: 'taken' }, ...state.taken[color].map((p) => this.portrait(victim + p)), lead > 0 && h('b', {}, `+${lead}`)),
        h('small', { class: ai && state.thinking && active ? 'dots' : '' }, state.over ? '' : status),
      ),
    );
  }

  private history(state: HudState): HTMLElement {
    const rows: HTMLElement[] = [];
    for (let i = 0; i < state.history.length; i += 2) rows.push(h('li', {}, h('span', {}, state.history[i]), h('span', {}, state.history[i + 1] ?? '')));
    return h('aside', { class: 'panel history' }, h('h3', {}, this.t.history), rows.length ? h('ol', { tabindex: 0 }, ...rows) : h('p', {}, this.t.noMoves));
  }

  private title(): HTMLElement {
    const name = APP.name[this.settings.lang];
    return h('h1', { class: 'title', 'data-text': name }, name);
  }

  private portrait(key: string): HTMLElement {
    return h('img', { class: 'portrait', src: this.portraits[key] ?? 'data:,', alt: '', draggable: 'false' });
  }

  private button(label: string, action: () => void, kind = ''): HTMLButtonElement {
    return h('button', { class: `btn ${kind}`, type: 'button', onclick: () => { this.actions.sound(); action(); } }, label);
  }

  private openModal(title: string, body: (HTMLElement | null | false | '')[], buttons: HTMLElement[], close: () => void, size = ''): void {
    this.closeModal = close;
    this.modal.replaceChildren(h('div', { class: `panel dialog ${size}`, role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'dialog-title' },
      h('h2', { id: 'dialog-title' }, title), ...body.filter((b): b is HTMLElement => !!b), buttons.length > 0 && h('div', { class: 'actions' }, ...buttons)));
    this.modal.hidden = false;
    (this.modal.querySelector<HTMLElement>('.primary') ?? this.modal.querySelector<HTMLElement>('button'))?.focus({ preventScroll: true });
  }

  private trapFocus(e: KeyboardEvent): void {
    if (e.key !== 'Tab') return;
    const all = [...this.modal.querySelectorAll<HTMLElement>('button:not([disabled]):not([tabindex="-1"])')];
    const first = all[0], last = all.at(-1);
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
  }

  private applyLanguage(): void {
    document.documentElement.lang = this.settings.lang;
    document.title = APP.name[this.settings.lang];
  }
}
