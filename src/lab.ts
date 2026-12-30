// Development page for judging statues: lab.html?view=row|board&color=w|b&focus=k&turn=0.4
import '@fontsource/cinzel/latin-700.css';
import { Vector3 } from 'three';
import { Board } from './scene/board';
import { Hall } from './scene/hall';
import { loadStatues, Statue } from './scene/statue';
import { Pieces } from './scene/pieces';
import { Stage } from './scene/stage';
import { Game } from './core/game';
import type { PieceSymbol } from './core/events';

const q = new URLSearchParams(location.search);
const stage = new Stage(document.querySelector('canvas')!);
await document.fonts.load('700 96px Cinzel');
new Hall(stage);
new Board(stage);
const assets = await loadStatues(() => {});
const color = q.get('color') === 'b' ? 'b' : 'w';
const focus = q.get('focus') as PieceSymbol | null;
const cam = stage.camera;

if (q.get('view') === 'board') {
  const pieces = new Pieces(assets);
  stage.scene.add(pieces.root);
  pieces.sync(new Game().pieces());
  cam.position.set(0, 18.5, 19.5);
  cam.lookAt(0, 0, 1);
} else {
  const types: PieceSymbol[] = focus ? [focus] : ['r', 'n', 'b', 'q', 'k', 'p'];
  types.forEach((type, i) => {
    const s = new Statue(assets[type], color);
    s.reset('e4');
    s.root.position.set((i - (types.length - 1) / 2) * 2, 0, 0);
    s.root.rotation.y = Number(q.get('turn') ?? 0);
    stage.scene.add(s.root);
  });
  const target = new Vector3(0, focus ? assets[focus].height * 0.52 : 1.7, 0);
  cam.position.set(0, target.y + 0.9, focus ? 7.2 : 15);
  cam.lookAt(target);
}
stage.start();
requestAnimationFrame(() => requestAnimationFrame(() => (document.title = 'ready')));
