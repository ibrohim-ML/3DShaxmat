import { MathUtils, Vector3 } from 'three';
import type { Pieces } from './pieces';
import type { Statue } from './statue';
import type { Stage } from './stage';

const LIMIT = 1.05;

/** Statues that are not in the scene turn their heads to follow what happens on the board. */
export class Crowd {
  private focus: Vector3 | null = null;
  private busy = new Set<Statue>();
  private gaze = new WeakMap<Statue, { yaw: number; pitch: number }>();

  constructor(stage: Stage, private pieces: Pieces) {
    stage.onFrame((dt, time) => this.update(dt, time));
  }

  /** `null` lets the statues look around on their own. The vector may move while they watch it. */
  watch(point: Vector3 | null): void {
    this.focus = point;
    if (!point) this.busy.clear();
  }

  /** Hands these statues to the choreographer. */
  release(statues: Statue[]): void {
    this.busy = new Set(statues);
  }

  private update(dt: number, time: number): void {
    this.pieces.standing.forEach((s, i) => {
      const head = s.bones.head;
      if (!head || s.type === 'r') return;
      let look = this.gaze.get(s);
      if (!look) this.gaze.set(s, (look = { yaw: 0, pitch: 0 }));
      if (this.busy.has(s)) {
        // Remember where the scene leaves the head, so it carries on from there.
        look.yaw = head.rotation.y;
        look.pitch = head.rotation.x;
        return;
      }
      // Idle glances: long stillness, then a slow turn, different for every statue.
      let yaw = Math.sin(time * 0.23 + i * 2.4) ** 9 * 0.4, pitch = 0;
      if (this.focus) {
        const dx = this.focus.x - s.root.position.x, dz = this.focus.z - s.root.position.z;
        const turn = MathUtils.euclideanModulo(Math.atan2(dx, dz) - s.root.rotation.y + Math.PI, Math.PI * 2) - Math.PI;
        const near = Math.hypot(dx, dz) > 0.6 && Math.abs(turn) < 1.9;
        yaw = near ? MathUtils.clamp(turn, -LIMIT, LIMIT) : 0;
        pitch = near ? 0.12 : 0;
      }
      const ease = 1 - Math.exp(-dt * 3.2);
      look.yaw += (yaw - look.yaw) * ease;
      look.pitch += (pitch - look.pitch) * ease;
      head.rotation.set(look.pitch, look.yaw, 0);
    });
  }
}
