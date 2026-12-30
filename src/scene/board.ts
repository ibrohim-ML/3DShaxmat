import {
  AddEquation, CanvasTexture, Color, CustomBlending, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry,
  ShaderMaterial, SRGBColorSpace,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { FLOOR_Y, SQUARE, squareToWorld, TINT } from '../app/config';
import type { Square } from '../core/events';
import { createStone, STONE } from './materials';
import type { Stage } from './stage';

export type MarkKind = 'move' | 'capture' | 'select' | 'last' | 'check' | 'hint';

const MARK: Record<MarkKind, { color: number; shape: number; power: number }> = {
  move: { color: TINT.move, shape: 0, power: 0.95 },
  capture: { color: TINT.capture, shape: 1, power: 2.1 },
  select: { color: TINT.select, shape: 1, power: 1.5 },
  last: { color: TINT.gold, shape: 2, power: 0.34 },
  check: { color: 0xff2a14, shape: 3, power: 2.4 },
  hint: { color: 0x86f0c0, shape: 1, power: 1.8 },
};

export class Board {
  private root = new Group();
  private marks: { mesh: Mesh<PlaneGeometry, ShaderMaterial>; kind: MarkKind }[] = [];
  private pool: Mesh<PlaneGeometry, ShaderMaterial>[] = [];
  private plane = new PlaneGeometry(SQUARE, SQUARE).rotateX(-Math.PI / 2);
  private time = { value: 0 };

  constructor(stage: Stage) {
    stage.scene.add(this.root);
    const tile = new RoundedBoxGeometry(SQUARE - 0.03, 0.3, SQUARE - 0.03, 2, 0.035);
    for (const light of [true, false]) {
      const tiles = new InstancedMesh(tile, createStone(light ? STONE.tileLight : STONE.tileDark, { world: true }), 32);
      let i = 0;
      for (let f = 0; f < 8; f++) for (let r = 0; r < 8; r++) {
        if (((f + r) % 2 === 1) !== light) continue;
        tiles.setMatrixAt(i++, new Matrix4().makeTranslation((f - 3.5) * SQUARE, -0.15, (3.5 - r) * SQUARE));
      }
      tiles.receiveShadow = true;
      tiles.renderOrder = 1;
      this.root.add(tiles);
    }
    const dark = createStone(STONE.frame, { world: true });
    const slab = (w: number, h: number, y: number, r: number) => {
      const m = new Mesh(new RoundedBoxGeometry(w, h, w, 3, r), dark);
      m.position.y = y - h / 2;
      m.receiveShadow = true;
      m.castShadow = true;
      m.renderOrder = 2;
      this.root.add(m);
    };
    slab(19.8, 0.5, -0.05, 0.08);
    slab(21.4, -FLOOR_Y - 0.5, -0.5, 0.08);
    this.root.add(this.buildLetters());
    stage.onFrame((_, t) => (this.time.value = t));
  }

  /** Gold inlaid coordinates, readable from both sides. */
  private buildLetters(): Mesh {
    const size = 2048, canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const g = canvas.getContext('2d')!;
    const extent = 19.6, px = (v: number) => (v / extent + 0.5) * size;
    g.fillStyle = g.strokeStyle = '#fff';
    g.lineWidth = 5;
    g.strokeRect(px(-8.12), px(-8.12), px(8.12) - px(-8.12), px(8.12) - px(-8.12));
    g.lineWidth = 3;
    g.strokeRect(px(-9.6), px(-9.6), px(9.6) - px(-9.6), px(9.6) - px(-9.6));
    g.font = '700 96px Cinzel, serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const put = (text: string, x: number, z: number, turn: number) => {
      g.save();
      g.translate(px(x), px(z));
      g.rotate(turn);
      g.fillText(text, 0, 6);
      g.restore();
    };
    for (let i = 0; i < 8; i++) {
      const c = (i - 3.5) * SQUARE, letter = 'ABCDEFGH'[i];
      put(letter, c, 8.86, 0);
      put(letter, c, -8.86, Math.PI);
      put(String(i + 1), -8.86, -c, 0);
      put(String(i + 1), 8.86, -c, Math.PI);
    }
    const map = new CanvasTexture(canvas);
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 8;
    const gold = new MeshStandardMaterial({ color: 0xd9a650, metalness: 1, roughness: 0.34, alphaMap: map, transparent: true, polygonOffset: true, polygonOffsetFactor: -2, emissive: 0x3a2408 });
    const mesh = new Mesh(new PlaneGeometry(extent, extent).rotateX(-Math.PI / 2), gold);
    mesh.position.y = -0.045;
    mesh.receiveShadow = true;
    return mesh;
  }

  mark(square: Square, kind: MarkKind): void {
    const mesh = this.pool.pop() ?? this.createMark();
    const { color, shape, power } = MARK[kind];
    const { x, z } = squareToWorld(square);
    mesh.position.set(x, kind === 'last' ? 0.006 : 0.012, z);
    mesh.material.uniforms.uColor.value.set(color).multiplyScalar(power);
    mesh.material.uniforms.uShape.value = shape;
    this.root.add(mesh);
    this.marks.push({ mesh, kind });
  }

  clear(...kinds: MarkKind[]): void {
    this.marks = this.marks.filter((m) => {
      if (kinds.length && !kinds.includes(m.kind)) return true;
      m.mesh.removeFromParent();
      this.pool.push(m.mesh);
      return false;
    });
  }

  private createMark(): Mesh<PlaneGeometry, ShaderMaterial> {
    return new Mesh(this.plane, new ShaderMaterial({
      uniforms: { uColor: { value: new Color() }, uShape: { value: 0 }, uTime: this.time },
      vertexShader: `varying vec2 vP; void main() { vP = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: /* glsl */ `
        varying vec2 vP; uniform vec3 uColor; uniform float uShape, uTime;
        float ring(float d, float r, float w) { return smoothstep(w, 0., abs(d - r)); }
        void main() {
          float d = length(vP), a = 0., pulse = .5 + .5 * sin(uTime * 3.2), ang = atan(vP.y, vP.x);
          if (uShape < .5) {
            a = smoothstep(.36, .0, d) * .75 + ring(d, .43 + pulse * .025, .05) + ring(d, .3, .02) * .5;
          } else if (uShape < 1.5) {
            float notch = smoothstep(.1, .2, abs(sin(ang * 4. + uTime * .5)));
            a = ring(d, .9, .035) * notch + ring(d, .8, .1) * .4 + smoothstep(1., .5, d) * .1 * pulse;
          } else if (uShape < 2.5) {
            float e = max(abs(vP.x), abs(vP.y));
            a = smoothstep(.72, .96, e) * step(e, .975);
          } else {
            a = smoothstep(1., .2, d) * (.35 + .5 * pulse) + ring(d, .92, .04);
          }
          gl_FragColor = vec4(uColor * a, min(1., a * .85));
        }`,
      transparent: true, depthWrite: false, side: DoubleSide,
      // Light that also covers a little, so it reads on pale marble as well as on black.
      blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    }));
  }
}
