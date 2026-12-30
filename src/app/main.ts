import '@fontsource/cinzel/latin-700.css';
import '@fontsource/cinzel/latin-900.css';
import '@fontsource/cormorant-garamond/latin-500.css';
import '@fontsource/cormorant-garamond/latin-600.css';
import '@fontsource/cormorant-garamond/latin-500-italic.css';
import '../ui/style.css';
import { CameraRig } from '../camera/rig';
import { storage } from '../core/storage';
import { Choreographer } from '../fx/choreographer';
import { Effects } from '../fx/effects';
import { Picker } from '../input/picker';
import { Voice } from '../input/voice';
import { Board } from '../scene/board';
import { Crowd } from '../scene/crowd';
import { Hall } from '../scene/hall';
import { Pieces } from '../scene/pieces';
import { Ruins } from '../scene/ruins';
import { paintPortraits } from '../scene/portraits';
import { Stage } from '../scene/stage';
import { loadStatues } from '../scene/statue';
import { Ui } from '../ui/ui';
import { Controller } from './controller';

const ARROWS: Record<string, [right: number, up: number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };

async function boot(): Promise<void> {
  const settings = storage.settings();
  let controller: Controller;
  const ui = new Ui({
    resume: () => controller.resume(),
    start: (mode) => controller.start(mode),
    pause: () => controller.pause(),
    unpause: () => {},
    resign: () => controller.resign(),
    toMenu: () => controller.toMenu(),
    again: () => controller.again(),
    undo: () => controller.undo(),
    hint: () => void controller.hint(),
    retryEngine: () => controller.retryEngine(),
    setView: () => controller.setView(),
    voice: () => void controller.listen(),
    change: (s) => controller.applySettings(s),
    sound: () => fx?.audio.click(),
  }, settings);
  let fx: Effects | undefined;
  ui.voiceSupported = Voice.supported;
  ui.showLoading(0.05);

  let stage: Stage;
  try {
    stage = new Stage(document.querySelector('canvas')!);
  } catch (error) {
    console.error(error);
    return ui.showFatal(ui.t.noWebgl);
  }
  try {
    const rig = new CameraRig(stage);
    const [assets] = await Promise.all([
      loadStatues((r) => ui.showLoading(0.1 + r * 0.8)),
      document.fonts.load('700 96px Cinzel'),
      Effects.create(stage, rig).then((made) => (fx = made)),
    ]);
    const hall = new Hall(stage);
    fx!.flare = (power) => hall.flare(power);
    const board = new Board(stage);
    const pieces = new Pieces(assets);
    stage.scene.add(pieces.root);
    ui.setPortraits(paintPortraits(stage.renderer, assets, stage.scene.environment));
    fx!.audio.enabled = settings.sound;
    rig.kingAt = (side) => pieces.king(side)?.root.position;
    const crowd = new Crowd(stage, pieces), ruins = new Ruins(stage.scene, assets), scenes = new Choreographer(pieces, fx!, crowd);
    ruins.onLand = (at) => {
      fx!.kick(at, 5);
      fx!.audio.pebble(0.7);
    };
    controller = new Controller({ board, pieces, rig, fx: fx!, scenes, crowd, ruins }, settings);
    controller.ui = ui;
    new Picker(stage, pieces, (hits) => {
      controller.hideCursor();
      controller.tap(hits);
    });

    addEventListener('pointerdown', () => fx!.audio.unlock(), { capture: true });
    addEventListener('keydown', (e) => {
      fx!.audio.unlock();
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Escape') {
        if (!ui.escape()) controller.pause();
      } else if (controller.phase === 'menu' || ui.modalOpen) return;
      else if (e.key === 'u') controller.undo();
      else if (e.key === 'h') void controller.hint();
      else if (e.key === 'v') void controller.listen();
      else if (e.key in ARROWS) {
        e.preventDefault();
        controller.moveCursor(...ARROWS[e.key]);
      } else if ((e.key === ' ' || e.key === 'Enter') && !(e.target instanceof HTMLButtonElement)) controller.pressCursor();
    });

    rig.set('menu', 'w', 0);
    controller.toMenu();
    stage.start();
    if (import.meta.env.DEV) Object.assign(window, { __game: { controller, pieces, stage, fx, rig, ruins, scenes } });
    document.documentElement.dataset.ready = 'true';
  } catch (error) {
    console.error(error);
    ui.showFatal(ui.t.loadFailed);
  }
}

void boot();
