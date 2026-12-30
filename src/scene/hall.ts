import {
  AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, ConeGeometry, CylinderGeometry, DoubleSide,
  Group, HemisphereLight, LatheGeometry, Mesh, MeshStandardMaterial, PlaneGeometry, PointLight, Points, RepeatWrapping,
  ShaderMaterial, SpotLight, SRGBColorSpace, TextureLoader, TubeGeometry, Vector2, Vector3, type Texture,
} from 'three';
import { FLOOR_Y } from '../app/config';
import { createStone, STONE } from './materials';
import type { Stage } from './stage';

const COLUMNS = 10;
const COLUMN_RING = 21;
const WALL_RING = 29;

const flameShader = {
  vertexShader: /* glsl */ `
    varying vec2 vUv; uniform float uSize, uSurge;
    void main() {
      vUv = uv;
      vec4 mv = modelViewMatrix * vec4(0., 0., 0., 1.);
      vec3 up = normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz);
      vec3 right = normalize(cross(up, vec3(0., 0., 1.)));
      mv.xyz += right * position.x * uSize + up * (position.y + .5) * uSize * 1.7 * uSurge;
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */ `
    varying vec2 vUv; uniform float uTime, uSeed;
    float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
      return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
    void main() {
      vec2 p = vec2(vUv.x - .5, vUv.y);
      float t = uTime * 1.7 + uSeed * 13.;
      float sway = (n(vec2(p.y * 2.4 - t, uSeed)) - .5) * .34 * p.y;
      float lick = n(vec2(p.x * 7., p.y * 4.5 - t * 2.1)) * .6 + n(vec2(p.x * 14., p.y * 9. - t * 3.4)) * .3;
      float width = .24 * pow(max(0., 1. - p.y), .75) * smoothstep(0., .14, p.y) + .012;
      float body = smoothstep(width, width * .15, abs(p.x + sway));
      float fire = body * smoothstep(1., .25, p.y + lick * .55);
      vec3 col = mix(vec3(1., .22, .03), vec3(1., .78, .34), smoothstep(.2, .85, fire));
      gl_FragColor = vec4(col * fire * 3.2, fire);
    }`,
};

export class Hall {
  private flames: ShaderMaterial[] = [];
  private lights: { light: PointLight; base: number; seed: number }[] = [];
  /** Columns and arches, with the direction they stand in from the centre. */
  private outer: { node: Mesh; toward: Vector3 }[] = [];
  private motes: Points;
  private shaft: ShaderMaterial;
  readonly key: SpotLight;
  private surge = 0;

  constructor(private stage: Stage) {
    const root = new Group();
    stage.scene.add(root);
    const loader = new TextureLoader();
    const load = (name: string, map: string, repeat: [number, number]): Texture => {
      const t = loader.load(`textures/${name}_${map}.jpg`);
      t.wrapS = t.wrapT = RepeatWrapping;
      t.repeat.set(...repeat);
      t.anisotropy = 8;
      if (map === 'color') t.colorSpace = SRGBColorSpace;
      return t;
    };
    const masonry = (name: string, repeat: [number, number], color: number, extra = {}) => {
      const arm = load(name, 'arm', repeat);
      return new MeshStandardMaterial({
        map: load(name, 'color', repeat), normalMap: load(name, 'normal', repeat), roughnessMap: arm, metalness: 0,
        color, normalScale: new Vector2(1.3, 1.3), ...extra,
      });
    };

    const floor = new Mesh(new PlaneGeometry(80, 80), createStone(STONE.floor, { world: true, slabs: true }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = FLOOR_Y;
    floor.receiveShadow = true;
    // Statues, then board, then hall: whatever is already covered is never shaded.
    floor.renderOrder = 3;
    root.add(floor);

    const wall = new Mesh(new CylinderGeometry(WALL_RING, WALL_RING, 26, 48, 1, true), masonry('castle_brick_01', [16, 3], 0xb3a48f, { side: BackSide }));
    wall.position.y = 12;
    wall.renderOrder = 4;
    root.add(wall);

    this.buildColumns(root);
    for (const [x, z, seed] of [[-13.4, -8.6, 1], [13.4, -8.6, 2], [-13.4, 8.6, 3], [13.4, 8.6, 4]] as const) this.buildBrazier(root, x, z, seed);

    this.key = new SpotLight(0xffdfb0, 2300, 60, 0.52, 0.75, 2);
    this.key.position.set(-7, 25, 5);
    this.key.target.position.set(0, 0, 0);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    this.key.shadow.camera.near = 12;
    this.key.shadow.camera.far = 40;
    this.key.shadow.bias = -0.0004;
    this.key.shadow.normalBias = 0.07;
    this.key.shadow.radius = 3;
    root.add(this.key, this.key.target);

    const rim = new SpotLight(0x9dbcf0, 1500, 60, 0.6, 1, 2);
    rim.position.set(12, 17, -16);
    root.add(rim, rim.target);
    root.add(new HemisphereLight(0x56657f, 0x33261a, 0.8));

    this.shaft = this.buildShaft(root);
    this.motes = this.buildMotes(root);
    stage.onFrame((dt, time) => this.update(dt, time));
  }

  /** All flames leap up and calm down again. */
  flare(power: number): void {
    this.surge = Math.max(this.surge, power);
  }

  private buildColumns(root: Group): void {
    const stone = createStone(STONE.column, { world: true });
    const profile = [
      [0, 0], [1.75, 0], [1.75, 0.5], [1.55, 0.62], [1.55, 0.95], [1.28, 1.2], [1.15, 1.35], [1.08, 1.6], [1.05, 9.6],
      [1.12, 9.8], [1.3, 9.95], [1.3, 10.15], [1.15, 10.3], [1.6, 11.1], [1.75, 11.2], [1.75, 11.7], [0, 11.7],
    ].map(([x, y]) => new Vector2(x, y));
    const column = new LatheGeometry(profile, 28);
    const at = (i: number) => {
      const a = ((i + 0.5) / COLUMNS) * Math.PI * 2;
      return new Vector3(Math.sin(a) * COLUMN_RING, FLOOR_Y, Math.cos(a) * COLUMN_RING);
    };
    for (let i = 0; i < COLUMNS; i++) {
      const p = at(i), q = at(i + 1);
      const m = new Mesh(column, stone);
      m.position.copy(p);
      m.renderOrder = 2;
      root.add(m);
      this.outer.push({ node: m, toward: p.clone().setY(0).normalize() });
      // Pointed arch to the next column.
      const spring = 11.4, rise = 6.4;
      const point = (t: number) => {
        const v = p.clone().lerp(q, t);
        const u = Math.abs(t - 0.5) * 2;
        v.y = FLOOR_Y + spring + rise * Math.sqrt(Math.max(0, 1 - u ** 1.55));
        return v;
      };
      const curve = new CatmullRomCurve3(Array.from({ length: 23 }, (_, k) => point(k / 22)));
      const arch = new Mesh(new TubeGeometry(curve, 44, 0.55, 8), stone);
      root.add(arch);
      this.outer.push({ node: arch, toward: p.clone().add(q).setY(0).normalize() });
      this.addFlame(root, new Vector3(p.x * 0.935, FLOOR_Y + 5.1, p.z * 0.935), 0.75, i * 0.37);
      const bracket = new Mesh(new ConeGeometry(0.2, 0.9, 8, 1), new MeshStandardMaterial({ color: 0x14110e, roughness: 0.6, metalness: 0.7 }));
      bracket.position.set(p.x * 0.935, FLOOR_Y + 4.75, p.z * 0.935);
      bracket.rotation.x = Math.PI;
      root.add(bracket);
    }
  }

  private buildBrazier(root: Group, x: number, z: number, seed: number): void {
    const iron = new MeshStandardMaterial({ color: 0x1b1714, roughness: 0.5, metalness: 0.85 });
    const profile = [[0, 0], [0.75, 0], [0.7, 0.12], [0.25, 0.3], [0.13, 0.7], [0.12, 1.5], [0.24, 1.65], [0.13, 1.8], [0.2, 2.2], [0.75, 2.45], [0.95, 2.8], [0.88, 2.82], [0.7, 2.6], [0, 2.5]]
      .map(([a, b]) => new Vector2(a, b));
    const bowl = new Mesh(new LatheGeometry(profile, 24), iron);
    bowl.position.set(x, FLOOR_Y, z);
    bowl.castShadow = true;
    root.add(bowl);
    const embers = new Mesh(new CylinderGeometry(0.68, 0.6, 0.1, 16), new MeshStandardMaterial({ color: 0x0a0503, emissive: 0xff4a10, emissiveIntensity: 2.4 }));
    embers.position.set(x, FLOOR_Y + 2.62, z);
    root.add(embers);
    this.addFlame(root, new Vector3(x, FLOOR_Y + 2.55, z), 1.7, seed);
    const light = new PointLight(0xffa45c, 120, 40, 2);
    light.position.set(x, FLOOR_Y + 4.0, z);
    root.add(light);
    this.lights.push({ light, base: 120, seed });
  }

  private addFlame(root: Group, p: Vector3, size: number, seed: number): void {
    const material = new ShaderMaterial({
      ...flameShader, uniforms: { uTime: { value: 0 }, uSeed: { value: seed }, uSize: { value: size }, uSurge: { value: 1 } },
      transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
    });
    const flame = new Mesh(new PlaneGeometry(1, 1), material);
    flame.position.copy(p);
    flame.frustumCulled = false;
    root.add(flame);
    this.flames.push(material);
  }

  /** Soft cone of light falling on the board. */
  private buildShaft(root: Group): ShaderMaterial {
    const material = new ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uColor: { value: new Color(0xffd9a0) } },
      vertexShader: `varying vec3 vN, vV; varying float vH; void main() { vec4 mv = modelViewMatrix * vec4(position, 1.); vN = normalMatrix * normal; vV = -mv.xyz; vH = uv.y; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec3 vN, vV; varying float vH; uniform vec3 uColor; uniform float uTime;
        void main() { float f = pow(abs(dot(normalize(vN), normalize(vV))), 2.6);
          float a = f * smoothstep(0., .3, vH) * mix(.35, 1., vH) * .05 * (.92 + .08 * sin(uTime * .7));
          gl_FragColor = vec4(uColor * a, a); }`,
      transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
    });
    const cone = new Mesh(new CylinderGeometry(2.2, 12, 24, 48, 1, true), material);
    cone.position.set(-3.2, 11.4, 2.3);
    cone.rotation.set(0.2, 0, 0.27);
    root.add(cone);
    return material;
  }

  private buildMotes(root: Group): Points {
    const count = 260, position = new Float32Array(count * 3), seed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      position.set([(Math.random() - 0.5) * 26, Math.random() * 12, (Math.random() - 0.5) * 26], i * 3);
      seed[i] = Math.random() * 100;
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(position, 3));
    geometry.setAttribute('seed', new BufferAttribute(seed, 1));
    const points = new Points(geometry, new ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: `attribute float seed; uniform float uTime; varying float vA;
        void main() { vec3 p = position; float t = uTime * .12 + seed;
          p += vec3(sin(t * 1.3 + seed), sin(t + seed * 2.), cos(t * 1.1)) * .9;
          vec4 mv = modelViewMatrix * vec4(p, 1.); vA = .35 + .65 * abs(sin(t * 2.7));
          gl_PointSize = min(5., 34. / -mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying float vA; void main() { float d = length(gl_PointCoord - .5); gl_FragColor = vec4(vec3(1., .82, .55) * smoothstep(.5, 0., d) * vA * .3, 1.); }`,
      transparent: true, depthWrite: false, blending: AdditiveBlending,
    }));
    points.frustumCulled = false;
    root.add(points);
    return points;
  }

  private update(dt: number, time: number): void {
    this.surge *= Math.exp(-dt * 1.9);
    // On tall screens the camera stands behind the columns, so the near ones step out of the way.
    for (const { node, toward } of this.outer) node.visible = this.stage.camera.position.dot(toward) < COLUMN_RING - 3;
    for (const f of this.flames) {
      f.uniforms.uTime.value = time;
      f.uniforms.uSurge.value = 1 + this.surge * 0.45;
    }
    for (const { light, base, seed } of this.lights) {
      light.intensity = base * (1 + this.surge * 1.5) * (0.86 + 0.1 * Math.sin(time * 9.1 + seed * 5) + 0.07 * Math.sin(time * 17.3 + seed * 9) + 0.05 * Math.sin(time * 31 + seed));
    }
    this.shaft.uniforms.uTime.value = time;
    (this.motes.material as ShaderMaterial).uniforms.uTime.value = time;
  }
}
