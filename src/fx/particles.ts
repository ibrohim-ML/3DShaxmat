import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, NormalBlending, Points, ShaderMaterial, Vector3, type Scene } from 'three';

export interface Puff {
  at: Vector3;
  count: number;
  /** Random offset around `at`. */
  spread?: number;
  /** Mean velocity, and random velocity on top of it. */
  push?: Vector3;
  scatter?: number;
  /** Velocity away from `at` along the floor. */
  outward?: number;
  size?: number;
  grow?: number;
  life?: number;
  color?: number;
  alpha?: number;
  gravity?: number;
  drag?: number;
}

/** A fixed pool of soft sprites. The oldest sprite is reused when the pool is full. */
export class Particles {
  private points: Points;
  private p: Float32Array;
  private c: Float32Array;
  private s: Float32Array;
  private v: Float32Array;
  private meta: Float32Array; // age, life, grow, alpha, gravity, drag, startSize
  private next = 0;
  private live = 0;
  private tint = new Color();

  constructor(scene: Scene, private capacity: number, glow: boolean) {
    this.p = new Float32Array(capacity * 3);
    this.v = new Float32Array(capacity * 3);
    this.c = new Float32Array(capacity * 4);
    this.s = new Float32Array(capacity);
    this.meta = new Float32Array(capacity * 7);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.p, 3).setUsage(DynamicDrawUsage));
    g.setAttribute('tint', new BufferAttribute(this.c, 4).setUsage(DynamicDrawUsage));
    g.setAttribute('size', new BufferAttribute(this.s, 1).setUsage(DynamicDrawUsage));
    this.points = new Points(g, new ShaderMaterial({
      vertexShader: `attribute vec4 tint; attribute float size; varying vec4 vC; varying float vSeed;
        void main() { vC = tint; vSeed = float(gl_VertexID) * 2.399; vec4 mv = modelViewMatrix * vec4(position, 1.); gl_PointSize = size * projectionMatrix[1][1] * ${glow ? '420.' : '460.'} / -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec4 vC; varying float vSeed;
        void main() { vec2 q = gl_PointCoord - .5; float d = length(q) * 2.; float a = ${glow ? 'pow(max(0., 1. - d), 2.2)' : 'smoothstep(1., .05, d + .38 * sin(q.x * 11. + vSeed) * sin(q.y * 12. + vSeed * 1.7) + .16 * sin(q.x * 27. - vSeed) * sin(q.y * 25. + vSeed))'} * vC.a; if (a < .003) discard; gl_FragColor = vec4(vC.rgb${glow ? ' * a * 3.' : ''}, a); }`,
      transparent: true, depthWrite: false, blending: glow ? AdditiveBlending : NormalBlending,
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = glow ? 6 : 5;
    scene.add(this.points);
  }

  emit(o: Puff): void {
    const { spread = 0.2, scatter = 0.6, outward = 0, size = 0.5, grow = 1.2, life = 1.2, alpha = 0.3, gravity = 0, drag = 1.8 } = o;
    this.tint.set(o.color ?? 0x74695a);
    const r = () => Math.random() * 2 - 1;
    for (let n = 0; n < o.count; n++) {
      const i = this.next;
      this.next = (this.next + 1) % this.capacity;
      const a = Math.random() * Math.PI * 2, k = 0.55 + Math.random() * 0.7;
      const ox = Math.sin(a), oz = Math.cos(a);
      this.p.set([o.at.x + r() * spread + ox * spread, o.at.y + Math.abs(r()) * spread * 0.4, o.at.z + r() * spread + oz * spread], i * 3);
      this.v.set([
        (o.push?.x ?? 0) * k + r() * scatter + ox * outward * k,
        (o.push?.y ?? 0) * k + r() * scatter * 0.6,
        (o.push?.z ?? 0) * k + r() * scatter + oz * outward * k,
      ], i * 3);
      this.c.set([this.tint.r, this.tint.g, this.tint.b, 0], i * 4);
      this.meta.set([0, life * (0.7 + Math.random() * 0.6), grow, alpha, gravity, drag, size * k], i * 7);
    }
    this.live = Math.max(this.live, 6);
  }

  update(dt: number): void {
    if (this.live <= 0) return;
    this.live -= dt;
    for (let i = 0; i < this.capacity; i++) {
      const m = i * 7, life = this.meta[m + 1];
      if (life <= 0) continue;
      const age = (this.meta[m] += dt), t = age / life;
      if (t >= 1) {
        this.meta[m + 1] = 0;
        this.c[i * 4 + 3] = 0;
        this.s[i] = 0;
        continue;
      }
      const slow = Math.exp(-this.meta[m + 5] * dt), j = i * 3;
      this.v[j] *= slow;
      this.v[j + 1] = this.v[j + 1] * slow - this.meta[m + 4] * dt;
      this.v[j + 2] *= slow;
      for (let k = 0; k < 3; k++) this.p[j + k] += this.v[j + k] * dt;
      if (this.p[j + 1] < 0.03 && this.meta[m + 4] > 0) {
        this.p[j + 1] = 0.03;
        this.v[j + 1] *= -0.35;
      }
      this.s[i] = this.meta[m + 6] * (1 + this.meta[m + 2] * t);
      this.c[i * 4 + 3] = this.meta[m + 3] * Math.min(1, t * 9) * (1 - t) ** 1.4;
    }
    for (const a of Object.values(this.points.geometry.attributes)) (a as BufferAttribute).needsUpdate = true;
  }

  clear(): void {
    this.meta.fill(0);
    this.s.fill(0);
    this.live = 0.1;
    for (const a of Object.values(this.points.geometry.attributes)) (a as BufferAttribute).needsUpdate = true;
  }
}
