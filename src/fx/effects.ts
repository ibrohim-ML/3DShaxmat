import { Vector3 } from 'three';
import type { CameraRig } from '../camera/rig';
import type { Stage } from '../scene/stage';
import { Audio } from './audio';
import { Particles } from './particles';
import { Shatter } from './shatter';
import { Trail } from './trail';
import { Wave } from './wave';

/** Everything a battle can use: dust, light, sound, debris, camera. */
export class Effects {
  readonly audio = new Audio();
  readonly dust: Particles;
  readonly glow: Particles;
  readonly trail: Trail;
  readonly wave: Wave;
  /** Makes every fire in the hall leap up. Connected to the hall at start. */
  flare: (power: number) => void = () => {};

  static async create(stage: Stage, rig: CameraRig): Promise<Effects> {
    return new Effects(stage, rig, await Shatter.create(stage.scene));
  }

  private constructor(readonly stage: Stage, readonly rig: CameraRig, readonly shatter: Shatter) {
    this.dust = new Particles(stage.scene, 700, false);
    this.glow = new Particles(stage.scene, 700, true);
    this.trail = new Trail(stage.scene);
    this.wave = new Wave(stage.scene);
    shatter.onImpact = (at, force) => {
      this.audio.pebble(force);
      if (force > 0.12) this.dust.emit({ at, count: 2 + Math.round(force * 4), spread: 0.12, outward: 0.7, scatter: 0.3, size: 0.4, life: 0.8, alpha: 0.2 });
    };
    stage.onFrame((dt) => {
      shatter.update(dt);
      this.dust.update(dt);
      this.glow.update(dt);
      this.trail.update(dt);
      this.wave.update(dt);
    });
  }

  /** Dust pushed out from under a heavy base. */
  kick(at: Vector3, count: number): void {
    this.dust.emit({ at: at.clone().setY(0.06), count, spread: 0.6, outward: 1.9, scatter: 0.4, size: 0.62, grow: 1.6, life: 1.3, alpha: 0.24 });
  }

  /** A little dust and a few sparks behind a sliding statue. */
  scrape(at: Vector3): void {
    if (Math.random() < 0.5) this.dust.emit({ at: at.clone().setY(0.05), count: 1, spread: 0.55, outward: 0.5, scatter: 0.25, size: 0.5, life: 1.1, alpha: 0.2 });
    if (Math.random() < 0.3) this.glow.emit({ at: at.clone().setY(0.04), count: 1, spread: 0.6, outward: 1.4, push: new Vector3(0, 1.2, 0), scatter: 0.8, size: 0.11, grow: -0.6, life: 0.45, color: 0xffa04a, alpha: 1, gravity: 7, drag: 0.4 });
  }

  clear(): void {
    this.shatter.clear();
    this.dust.clear();
    this.glow.clear();
    this.trail.clear();
  }
}
