import { Plane, Raycaster, Vector2, Vector3 } from 'three';
import { worldToSquare } from '../app/config';
import type { Square } from '../core/events';
import type { Pieces } from '../scene/pieces';
import type { Stage } from '../scene/stage';

const DRAG = 7;

/** Turns clicks and taps on the canvas into board squares. Drags are left to the camera. */
export class Picker {
  private ray = new Raycaster();
  private down: { x: number; y: number; id: number } | null = null;

  constructor(private stage: Stage, private pieces: Pieces, onTap: (hits: Square[]) => void) {
    const c = stage.canvas;
    c.addEventListener('pointerdown', (e) => (this.down = e.isPrimary ? { x: e.clientX, y: e.clientY, id: e.pointerId } : null));
    c.addEventListener('pointerup', (e) => {
      const d = this.down;
      this.down = null;
      if (d && d.id === e.pointerId && Math.hypot(e.clientX - d.x, e.clientY - d.y) < DRAG) onTap(this.pick(e.clientX, e.clientY));
    });
    c.addEventListener('pointercancel', () => (this.down = null));
  }

  /** Squares under the pointer, best first: the statue that was hit, then the floor behind it. */
  pick(x: number, y: number): Square[] {
    this.ray.setFromCamera(new Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), this.stage.camera);
    const { origin: o, direction: d } = this.ray.ray;
    const statues = this.pieces.standing
      .map((s) => ({ s, at: hitPillar(o, d, s.root.position, s.asset.radius * 0.78, s.height * 0.95) }))
      .filter((h) => h.at < Infinity)
      .sort((a, b) => a.at - b.at)
      .map((h) => h.s.square!);
    const floor = this.ray.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), 0), new Vector3());
    const square = floor && worldToSquare(floor.x, floor.z);
    return [...new Set([...statues, ...(square ? [square] : [])])];
  }
}

/** Distance along the ray to an upright cylinder standing on the board, or Infinity. */
function hitPillar(o: Vector3, d: Vector3, p: Vector3, r: number, h: number): number {
  const ox = o.x - p.x, oz = o.z - p.z;
  const a = d.x * d.x + d.z * d.z, b = ox * d.x + oz * d.z, c = ox * ox + oz * oz - r * r, disc = b * b - a * c;
  if (disc >= 0 && a > 1e-9) {
    const t = (-b - Math.sqrt(disc)) / a, y = o.y + d.y * t;
    if (t > 0 && y >= 0 && y <= h) return t;
  }
  const cap = (h - o.y) / d.y, cx = ox + d.x * cap, cz = oz + d.z * cap;
  return cap > 0 && cx * cx + cz * cz <= r * r ? cap : Infinity;
}
