import {
  AddEquation, CanvasTexture, Color, CustomBlending, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry,
  ShaderMaterial, SRGBColorSpace,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { FLOOR_Y, SQUARE, squareToWorld, TINT } from '../app/config';
import type { Square } from '../core/events';
import { createStone, STONE } from './materials';
import type { Stage } from './stage';

export type MarkKind = 'move' | 'capture' | 'select' | 'last' | 'check' | 'hint' | 'cursor';

const MARK: Record<MarkKind, { color: number; shape: number; power: number }> = {
  move: { color: TINT.move, shape: 0, power: 0.95 },
  capture: { color: TINT.capture, shape: 1, power: 2.1 },
  select: { color: TINT.select, shape: 1, power: 1.5 },
  last: { color: TINT.gold, shape: 2, power: 0.34 },
  check: { color: 0xff2a14, shape: 3, power: 2.4 },
  hint: { color: 0x86f0c0, shape: 1, power: 1.8 },
  cursor: { color: 0xff7b34, shape: 2, power: 2.6 },
};

export class Board {
  private root = new Group();
  private marks: { mesh: Mesh<PlaneGeometry, ShaderMaterial>; kind: MarkKind }[] = [];
  private pool: Mesh<PlaneGeometry, ShaderMaterial>[] = [];
  private plane = new PlaneGeometry(SQUARE, SQUARE).rotateX(-Math.PI / 2);
  private time = { value: 0 };
  private scars = new Map<Square, Mesh>();
  private crack = new Map<string, ShaderMaterial>();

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

  /** Tiles where a statue broke stay cracked. */
  setScars(squares: Square[]): void {
    const wanted = new Set(squares);
    for (const [square, mesh] of this.scars) {
      if (wanted.has(square)) continue;
      mesh.removeFromParent();
      this.scars.delete(square);
    }
    for (const square of wanted) {
      if (this.scars.has(square)) continue;
      const mesh = new Mesh(this.plane, this.crackFor(square)), { x, z } = squareToWorld(square);
      mesh.position.set(x, 0.004, z);
      this.root.add(mesh);
      this.scars.set(square, mesh);
    }
  }

  private crackFor(square: Square): ShaderMaterial {
    const pale = (square.charCodeAt(0) + Number(square[1])) % 2 === 1;
    let material = this.crack.get(square);
    if (material) return material;
    material = new ShaderMaterial({
      uniforms: { uSeed: { value: square.charCodeAt(0) * 3.7 + Number(square[1]) * 11.3 }, uTone: { value: new Color(pale ? 0x1c150c : 0x3a3f4a) }, uDust: { value: new Color(pale ? 0x6b5a42 : 0x23262d) } },
      vertexShader: 'varying vec2 vP; void main() { vP = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: /* glsl */ `
        varying vec2 vP; uniform float uSeed; uniform vec3 uTone, uDust;
        float h(float n) { return fract(sin(n * 12.9898 + uSeed) * 43758.5453); }
        void main() {
          vec2 p = vP - (vec2(h(91.), h(92.)) - .5) * .5;
          float d = length(p), line = 0.;
          for (int i = 0; i < 8; i++) {
            float k = float(i), reach = .5 + .65 * h(k + 20.);
            float a = (k + h(k) * .8) * .7854 + (sin(d * (7. + 5. * h(k + 40.)) + k) * .16 + sin(d * 23. + k * 3.) * .05);
            float off = abs(p.x * cos(a) - p.y * sin(a)), ahead = step(0., p.x * sin(a) + p.y * cos(a));
            line = max(line, ahead * smoothstep(.02 * (1.25 - d / reach), .004, off) * smoothstep(reach, reach * .55, d));
          }
          float edge = smoothstep(.985, .95, max(abs(vP.x), abs(vP.y)));
          float dust = smoothstep(.75, .0, d) * .34;
          float a = max(line * .92, dust) * edge;
          gl_FragColor = vec4(mix(uDust, uTone, line), a);
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false,
    });
    this.crack.set(square, material);
    return material;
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
          float d = length(vP), a = 0., cover = -1., pulse = .5 + .5 * sin(uTime * 3.2), ang = atan(vP.y, vP.x);
          if (uShape < .5) {
            // A dark disc first, so the blue stays blue on white marble.
            cover = smoothstep(.56, .5, d) * .86;
            a = smoothstep(.46, .0, d) * .7 + ring(d, .49 + pulse * .025, .075) * 1.15;
          } else if (uShape < 1.5) {
            float notch = smoothstep(.1, .2, abs(sin(ang * 4. + uTime * .5)));
            a = ring(d, .9, .035) * notch + ring(d, .8, .1) * .4 + smoothstep(1., .5, d) * .1 * pulse;
          } else if (uShape < 2.5) {
            float e = max(abs(vP.x), abs(vP.y));
            a = smoothstep(.72, .96, e) * step(e, .975);
          } else {
            a = smoothstep(1., .2, d) * (.35 + .5 * pulse) + ring(d, .92, .04);
          }
          gl_FragColor = vec4(uColor * a, cover < 0. ? min(1., a * .85) : cover);
        }`,
      transparent: true, depthWrite: false, side: DoubleSide,
      // Light that also covers a little, so it reads on pale marble as well as on black.
      blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    }));
  }
}
