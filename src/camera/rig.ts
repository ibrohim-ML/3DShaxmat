import { gsap } from 'gsap';
import { FogExp2, MathUtils, Spherical, Vector3, type PerspectiveCamera } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Color } from '../core/events';
import type { ViewName } from '../core/storage';
import type { Stage } from '../scene/stage';
import type { Statue } from '../scene/statue';

const FOV = 38;
const VIEWS: Record<ViewName | 'menu', { phi: number; radius: number; target: [number, number, number]; width: number }> = {
  classic: { phi: 0.79, radius: 26, target: [0, 0.2, 1.0], width: 21 },
  battle: { phi: 1.2, radius: 21, target: [0, 1.0, 1.2], width: 17 },
  top: { phi: 0.03, radius: 28, target: [0, 0, 0], width: 20.5 },
  menu: { phi: 1.16, radius: 21, target: [0, 1.4, 0], width: 14 },
};

/** Player camera: preset views, free orbit, and film shots that take over during battles. */
export class CameraRig {
  private camera: PerspectiveCamera;
  private controls: OrbitControls;
  private pose = { theta: 0, phi: 0.8, radius: 26, x: 0, y: 0, z: 0, fov: FOV };
  private shake = 0;
  private drifting = false;
  private film = false;
  private view: ViewName | 'menu' = 'menu';
  private side: Color = 'w';

  constructor(private stage: Stage) {
    this.camera = stage.camera;
    this.controls = new OrbitControls(this.camera, stage.canvas);
    Object.assign(this.controls, {
      enablePan: false, enableDamping: true, dampingFactor: 0.08, rotateSpeed: 0.55, zoomSpeed: 0.7,
      minPolarAngle: 0.02, maxPolarAngle: 1.42, minDistance: 9,
    });
    this.controls.addEventListener('start', () => {
      if (!this.film) gsap.killTweensOf(this.pose);
    });
    stage.onFrame((dt, time) => this.update(dt, time));
    stage.onResize(() => {
      if (!this.film) this.set(this.view, this.side, 0);
    });
  }

  get isFilming(): boolean {
    return this.film;
  }

  set(view: ViewName | 'menu', side: Color, duration = 1.2): void {
    this.view = view;
    this.side = side;
    this.film = false;
    this.drifting = view === 'menu';
    const v = VIEWS[view], flip = side === 'w' ? 1 : -1;
    const fov = this.lens(FOV, 58), width = this.stage.aspect < 1 ? v.width * 0.9 : v.width;
    const fit = width / (2 * Math.tan(MathUtils.degToRad(fov / 2)) * this.stage.aspect);
    const radius = Math.max(v.radius, fit);
    this.controls.maxDistance = radius * 1.35;
    this.fly({ theta: view === 'menu' ? 0.62 : side === 'w' ? 0 : Math.PI, phi: v.phi, radius, x: v.target[0], y: v.target[1], z: v.target[2] * flip, fov }, duration);
  }

  /** Tall screens get a wider lens, so the camera can stay close to the board. */
  private lens(wide: number, tall: number): number {
    return MathUtils.mapLinear(MathUtils.clamp(this.stage.aspect, 0.5, 1.3), 1.3, 0.5, wide, tall);
  }

  /**
   * Low three-quarter shot of a duel. `gap` is the distance between the fighters and `tall` the higher one.
   * Returns statues that would block the view.
   */
  duel(attacker: Vector3, victim: Vector3, others: Statue[], { gap = 1.9, tall = 2.6, duration = 0.8 } = {}): Statue[] {
    const along = victim.clone().sub(attacker).setY(0).normalize();
    const across = new Vector3(along.z, 0, -along.x);
    const fov = this.lens(36, 54), zoom = Math.tan(MathUtils.degToRad(18)) / Math.tan(MathUtils.degToRad(fov / 2));
    const wide = Math.max(1, (1.2 / this.stage.aspect) * zoom) * (1 + Math.max(0, tall - 2.6) * 0.16 + Math.max(0, gap - 1.9) * 0.12);
    const target = victim.clone().addScaledVector(along, -gap * 0.42).setY(0.75 + tall * 0.33);
    let best = { cost: Infinity, eye: new Vector3(), blocking: [] as Statue[] };
    for (const flip of [1, -1]) {
      for (const [side, back, height] of [[7.4, 0.9, 2.7], [6.9, -2.2, 2.5], [6.6, 3.4, 3.2], [6.3, 1.2, 5.4]]) {
        const eye = target.clone().addScaledVector(across, side * flip * wide).addScaledVector(along, -back * wide).setY(height * wide);
        const blocking = others.filter((s) => {
          const p = s.root.position, a = eye, b = target;
          const dx = b.x - a.x, dz = b.z - a.z, t = MathUtils.clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz), 0, 0.93);
          const miss = Math.hypot(a.x + dx * t - p.x, a.z + dz * t - p.z);
          return miss < 1.25 && a.y + (b.y - a.y) * t < s.height + 0.4;
        });
        // Staying on the player's side of the board keeps the cut easy to follow.
        const ownSide = Math.sign(eye.z) === (this.side === 'w' ? 1 : -1) ? 0 : 1.2;
        const cost = blocking.length + ownSide + (height > 5 ? 0.8 : back > 3 ? 0.4 : 0);
        if (cost < best.cost) best = { cost, eye, blocking };
      }
    }
    this.film = true;
    this.controls.enabled = false;
    const s = new Spherical().setFromVector3(best.eye.clone().sub(target));
    this.fly({ theta: s.theta, phi: s.phi, radius: s.radius, x: target.x, y: target.y, z: target.z, fov }, duration, 'power2.inOut');
    return best.blocking;
  }

  pushIn(amount: number, duration: number): void {
    gsap.to(this.pose, { radius: this.pose.radius * (1 - amount), fov: this.pose.fov * 0.96, duration, ease: 'power2.out', overwrite: 'auto' });
  }

  release(duration = 0.9): void {
    this.set(this.view === 'menu' ? 'classic' : this.view, this.side, duration);
  }

  jolt(power: number): void {
    this.shake = Math.max(this.shake, power);
  }

  private fly(to: typeof this.pose, duration: number, ease = 'power3.inOut'): void {
    this.capture();
    gsap.killTweensOf(this.pose);
    const theta = this.pose.theta + MathUtils.euclideanModulo(to.theta - this.pose.theta + Math.PI, Math.PI * 2) - Math.PI;
    if (duration <= 0) {
      Object.assign(this.pose, to, { theta });
      this.apply();
      this.controls.enabled = !this.film && !this.drifting;
      return;
    }
    this.controls.enabled = false;
    gsap.to(this.pose, {
      ...to, theta, duration, ease,
      onUpdate: () => this.apply(),
      onComplete: () => (this.controls.enabled = !this.film && !this.drifting),
    });
  }

  private capture(): void {
    const t = this.controls.target, s = new Spherical().setFromVector3(this.camera.position.clone().sub(t));
    if (s.radius > 0.01) Object.assign(this.pose, { theta: s.theta, phi: s.phi, radius: s.radius, x: t.x, y: t.y, z: t.z, fov: this.camera.fov });
  }

  private apply(): void {
    const { theta, phi, radius, x, y, z, fov } = this.pose;
    this.controls.target.set(x, y, z);
    this.camera.position.setFromSphericalCoords(radius, Math.max(0.001, phi), theta).add(this.controls.target);
    this.camera.lookAt(this.controls.target);
    if (this.camera.fov !== fov) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }

  private update(dt: number, time: number): void {
    (this.stage.scene.fog as FogExp2).density = 0.021 * Math.min(1, 24 / this.camera.position.length());
    const flying = gsap.isTweening(this.pose);
    if (this.drifting && !flying) {
      this.pose.theta = 0.62 + Math.sin(time * 0.07) * 0.35;
      this.apply();
    } else if (this.film || flying) this.apply();
    else this.controls.update();
    if (this.shake > 0.001) {
      const s = this.shake;
      this.camera.position.x += Math.sin(time * 71) * s * 0.2;
      this.camera.position.y += Math.sin(time * 89 + 2) * s * 0.2;
      this.camera.rotation.z += Math.sin(time * 63) * s * 0.012;
      this.shake *= Math.exp(-dt * 7);
    }
  }
}
