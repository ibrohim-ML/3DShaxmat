import RAPIER from '@dimforge/rapier3d-compat';
import { Euler, Matrix4, Mesh, Object3D, Quaternion, Vector3, type BufferGeometry, type Scene } from 'three';
import { FLOOR_Y } from '../app/config';
import type { Statue } from '../scene/statue';
import type { StoneMaterial } from '../scene/materials';

interface Chunk {
  mesh: Object3D;
  body: RAPIER.RigidBody;
  age: number;
  life: number;
  sink: number;
  impact: number;
}

export interface Blast {
  /** Horizontal push direction, away from the attacker. */
  direction: Vector3;
  power: number;
  /** Height where the blow lands. Pieces near it fly fastest. */
  height: number;
  lift?: number;
}

const STEP = 1 / 60;

/** Breaks a statue into its pre-cut fragments and lets them fall and roll. */
export class Shatter {
  onImpact: (at: Vector3, force: number) => void = () => {};
  private world: RAPIER.World;
  private chunks: Chunk[] = [];
  private posts: RAPIER.RigidBody[] = [];
  private spare = 0;
  private hulls = new WeakMap<object, RAPIER.ColliderDesc | null>();

  static async create(scene: Scene): Promise<Shatter> {
    await RAPIER.init();
    return new Shatter(scene);
  }

  private constructor(private scene: Scene) {
    this.world = new RAPIER.World({ x: 0, y: -14, z: 0 });
    this.world.timestep = STEP;
    const slab = (hx: number, hy: number, y: number) =>
      this.world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hx).setTranslation(0, y, 0).setFriction(0.9).setRestitution(0.12));
    slab(9.9, 0.5, -0.5);
    slab(60, 0.5, FLOOR_Y - 0.5);
  }

  /** Statues that stay standing, so debris bounces off them. */
  setPosts(statues: Statue[]): void {
    for (const b of this.posts) this.world.removeRigidBody(b);
    this.posts = statues.map((s) => {
      const p = s.root.position, body = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(p.x, s.height / 2, p.z));
      this.world.createCollider(RAPIER.ColliderDesc.cylinder(s.height / 2, s.asset.radius * 0.85).setFriction(0.6), body);
      return body;
    });
  }

  burst(statue: Statue, blast: Blast): void {
    statue.body.updateWorldMatrix(true, false);
    const base = statue.body.matrixWorld, m = new Matrix4(), p = new Vector3(), q = new Quaternion(), s = new Vector3();
    for (const { geometry, offset } of statue.asset.fragments) {
      m.makeTranslation(offset).premultiply(base).decompose(p, q, s);
      const mesh = new Mesh(geometry, statue.material);
      mesh.castShadow = mesh.receiveShadow = true;
      let hull = this.hulls.get(geometry);
      if (hull === undefined) {
        hull = RAPIER.ColliderDesc.convexHull(corners(geometry));
        this.hulls.set(geometry, hull);
      }
      this.add(mesh, p, q, hull, blast);
    }
    for (const name of ['weapon', 'shield'] as const) {
      const prop = statue.bones[name];
      if (!prop) continue;
      prop.updateWorldMatrix(true, false);
      prop.matrixWorld.decompose(p, q, s);
      const copy = new Mesh((prop as Mesh).geometry, statue.material);
      copy.castShadow = true;
      const half = name === 'shield' ? new Vector3(0.3, 0.45, 0.06) : new Vector3(0.09, 0.6, 0.05);
      this.add(copy, p, q, RAPIER.ColliderDesc.cuboid(half.x, half.y, half.z).setTranslation(0, name === 'shield' ? -0.1 : 0.4, 0), blast);
    }
    statue.root.visible = false;
  }

  /** Lets one object fall, such as the sword of a beaten king. */
  drop(prop: Mesh, material: StoneMaterial, push: Vector3): void {
    prop.updateWorldMatrix(true, false);
    const p = new Vector3(), q = new Quaternion(), s = new Vector3();
    prop.matrixWorld.decompose(p, q, s);
    const copy = new Mesh(prop.geometry, material);
    copy.castShadow = copy.receiveShadow = true;
    prop.visible = false;
    const body = this.add(copy, p, q, RAPIER.ColliderDesc.cuboid(0.12, 0.8, 0.04).setTranslation(0, 0.5, 0), null, 1e9);
    body.setLinvel(push, true);
    body.setAngvel({ x: -push.z * 1.6, y: 0.5, z: push.x * 1.6 }, true);
  }

  update(dt: number): void {
    if (!this.chunks.length) return;
    this.spare = Math.min(this.spare + dt, STEP * 4);
    while (this.spare >= STEP) {
      this.spare -= STEP;
      const before = this.chunks.map((c) => c.body.linvel().y);
      this.world.step();
      this.chunks.forEach((c, i) => {
        const stop = c.body.linvel().y - before[i];
        if (stop > 2.2 && c.impact <= 0) {
          const t = c.body.translation();
          this.onImpact(new Vector3(t.x, t.y, t.z), Math.min(1, stop / 9) * Math.min(1, c.body.mass() * 6));
          c.impact = 0.25;
        }
      });
    }
    this.chunks = this.chunks.filter((c) => {
      c.age += dt;
      c.impact -= dt;
      const t = c.body.translation(), r = c.body.rotation();
      if (c.age > c.life) c.sink += dt * 0.9;
      c.mesh.position.set(t.x, t.y - c.sink, t.z);
      c.mesh.quaternion.set(r.x, r.y, r.z, r.w);
      if (c.sink < 1.1) return true;
      this.remove(c);
      return false;
    });
  }

  clear(): void {
    for (const c of this.chunks) this.remove(c);
    this.chunks = [];
  }

  private add(mesh: Mesh, p: Vector3, q: Quaternion, hull: RAPIER.ColliderDesc | null, blast: Blast | null, life = 2.1 + Math.random() * 0.9) {
    mesh.position.copy(p);
    mesh.quaternion.copy(q);
    this.scene.add(mesh);
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z).setRotation(q).setLinearDamping(0.12).setAngularDamping(0.5),
    );
    if (hull) this.world.createCollider(hull.setDensity(2).setFriction(0.8).setRestitution(0.16), body);
    if (blast) {
      const near = Math.exp(-((p.y - blast.height) ** 2) / 0.9), r = () => Math.random() * 2 - 1;
      const speed = blast.power * (0.25 + near) * (0.75 + Math.random() * 0.5);
      body.setLinvel({
        x: blast.direction.x * speed + r() * blast.power * 0.22,
        y: (blast.lift ?? 0.28) * speed + Math.random() * 1.4,
        z: blast.direction.z * speed + r() * blast.power * 0.22,
      }, true);
      const spin = new Vector3().setFromEuler(new Euler(r(), r(), r())).multiplyScalar(blast.power * 1.1);
      body.setAngvel(spin, true);
    }
    this.chunks.push({ mesh, body, age: 0, life, sink: 0, impact: 0 });
    return body;
  }

  private remove(c: Chunk): void {
    c.mesh.removeFromParent();
    this.world.removeRigidBody(c.body);
  }
}

/** Plain list of corner positions, however the file stored them. */
function corners(geometry: BufferGeometry): Float32Array {
  const p = geometry.attributes.position, out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) out.set([p.getX(i), p.getY(i), p.getZ(i)], i * 3);
  return out;
}
