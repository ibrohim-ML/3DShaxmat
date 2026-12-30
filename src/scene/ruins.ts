import { gsap } from 'gsap';
import { Euler, Group, Mesh, Vector3, type BufferGeometry, type Scene } from 'three';
import { FLOOR_Y } from '../app/config';
import type { Capture, Color } from '../core/events';
import { createStone, STONE, type StoneMaterial } from './materials';
import type { StatueSet } from './statue';

const CHUNKS = 4;

/** Broken statues lie beside the board until the game ends, white ones on one side and black ones on the other. */
export class Ruins {
  onLand: (at: Vector3) => void = () => {};
  private root = new Group();
  private heaps: { key: string; group: Group }[] = [];
  private stone: Record<Color, StoneMaterial> = { w: createStone(STONE.marble, { baked: true }), b: createStone(STONE.basalt, { baked: true }) };

  constructor(scene: Scene, private assets: StatueSet) {
    scene.add(this.root);
  }

  /** Shows exactly these losses. When one was just added, its pieces are thrown onto the heap. */
  sync(captures: Capture[]): void {
    const keys = captures.map((c, i) => `${i}${c.color}${c.type}`);
    let kept = 0;
    while (kept < this.heaps.length && this.heaps[kept].key === keys[kept]) kept++;
    for (const { group } of this.heaps.splice(kept)) {
      group.traverse((n) => gsap.killTweensOf(n.position));
      group.removeFromParent();
    }
    const fresh = keys.length - kept === 1;
    for (let i = kept; i < keys.length; i++) {
      const order = captures.slice(0, i).filter((c) => c.color === captures[i].color).length;
      const group = this.build(captures[i], order, fresh);
      this.root.add(group);
      this.heaps.push({ key: keys[i], group });
    }
  }

  private build({ type, color }: Capture, order: number, thrown: boolean): Group {
    let seed = (type.charCodeAt(0) * 31 + order * 977 + (color === 'w' ? 7 : 3)) * 48271;
    const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
    const group = new Group(), side = color === 'w' ? -1 : 1;
    const x = side * (12.1 + (order % 2) * 2 + random() * 0.4), z = -6.6 + (order >> 1) * 1.9 + random() * 0.5;
    const largest = [...this.assets[type].fragments].sort((a, b) => size(b.geometry) - size(a.geometry)).slice(0, CHUNKS);
    largest.forEach(({ geometry }, i) => {
      const chunk = new Mesh(geometry, this.stone[color]), angle = (i / CHUNKS) * Math.PI * 2 + random(), out = i ? 0.62 : 0;
      chunk.castShadow = chunk.receiveShadow = true;
      chunk.setRotationFromEuler(new Euler(random() * 6, random() * 6, random() * 6));
      chunk.position.set(x + Math.sin(angle) * out, FLOOR_Y - lowest(geometry, chunk) - 0.02, z + Math.cos(angle) * out);
      group.add(chunk);
      if (!thrown) return;
      const { y } = chunk.position, rest = chunk.position.clone();
      gsap.from(chunk.position, { x: rest.x - side * 1.6, duration: 0.55, delay: i * 0.09, ease: 'power1.out' });
      gsap.from(chunk.position, { y: y + 3.4 + random(), duration: 0.7, delay: i * 0.09, ease: 'bounce.out' });
      gsap.delayedCall(0.26 + i * 0.09, () => this.onLand(rest));
    });
    return group;
  }
}

function size(g: BufferGeometry): number {
  if (!g.boundingSphere) g.computeBoundingSphere();
  return g.boundingSphere!.radius;
}

/** Height of the lowest corner after turning, so every chunk rests on the floor. */
function lowest(g: BufferGeometry, mesh: Mesh): number {
  const p = g.attributes.position, v = new Vector3();
  let min = Infinity;
  for (let i = 0; i < p.count; i++) min = Math.min(min, v.fromBufferAttribute(p, i).applyQuaternion(mesh.quaternion).y);
  return min;
}
