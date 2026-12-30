import { Color, Group, Mesh, Object3D, Quaternion, Vector3, type BufferGeometry, type ColorRepresentation } from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Color as Side, PieceSymbol, Square } from '../core/events';
import { homeYaw, squareToWorld } from '../app/config';
import { createStone, STONE, type StoneMaterial } from './materials';

export type BoneName =
  | 'base' | 'torso' | 'head' | 'armR' | 'foreR' | 'armL' | 'foreL' | 'horse' | 'neck' | 'weapon' | 'shield';

export interface Fragment {
  geometry: BufferGeometry;
  offset: Vector3;
}

export interface StatueAsset {
  type: PieceSymbol;
  height: number;
  radius: number;
  template: Object3D;
  fragments: Fragment[];
}

export type StatueSet = Record<PieceSymbol, StatueAsset>;

export async function loadStatues(onProgress: (ratio: number) => void): Promise<StatueSet> {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const types: PieceSymbol[] = ['k', 'q', 'b', 'n', 'r', 'p'];
  let done = 0;
  const entries = await Promise.all(
    types.map(async (type) => {
      const { scene } = await loader.loadAsync(`statues/${type}.glb`);
      const template = scene.getObjectByName('statue')!;
      const debris = scene.getObjectByName('fragments')!;
      const fragments = debris.children.map((c) => ({ geometry: (c as Mesh).geometry, offset: c.position.clone() }));
      onProgress(++done / types.length);
      const { height, radius } = template.userData as { height: number; radius: number };
      return [type, { type, height, radius, template, fragments }] as const;
    }),
  );
  return Object.fromEntries(entries) as StatueSet;
}

const looks = { w: STONE.marble, b: STONE.basalt };

/**
 * One jointed statue. `root` holds place and heading, `body` holds hops and tilts,
 * and every named bone turns around its own stone joint.
 */
export class Statue {
  readonly root = new Group();
  readonly body = new Group();
  readonly bones: Partial<Record<BoneName, Object3D>> = {};
  readonly material: StoneMaterial;
  readonly type: PieceSymbol;
  square: Square | null = null;
  private rest: { node: Object3D; parent: Object3D; position: Vector3; turn: Quaternion }[] = [];

  constructor(readonly asset: StatueAsset, readonly color: Side) {
    this.type = asset.type;
    this.material = createStone(looks[color], { baked: true });
    const model = asset.template.clone(true);
    model.traverse((node) => {
      if (!(node as Mesh).isMesh) return;
      const mesh = node as Mesh;
      mesh.material = this.material;
      mesh.castShadow = mesh.receiveShadow = true;
      this.bones[mesh.name as BoneName] = mesh;
      this.rest.push({ node: mesh, parent: mesh.parent!, position: mesh.position.clone(), turn: mesh.quaternion.clone() });
    });
    this.body.add(model);
    this.root.add(this.body);
    this.root.userData.statue = this;
  }

  get height(): number {
    return this.asset.height;
  }

  /** Back to the untouched pose, standing on `square`. */
  reset(square: Square | null = this.square): void {
    this.square = square;
    for (const { node, parent, position, turn } of this.rest) {
      if (node.parent !== parent) parent.add(node);
      node.position.copy(position);
      node.quaternion.copy(turn);
      node.scale.setScalar(1);
      node.visible = true;
    }
    this.body.position.set(0, 0, 0);
    this.body.rotation.set(0, 0, 0);
    this.body.scale.setScalar(1);
    this.root.rotation.set(0, homeYaw(this.color), 0);
    if (square) {
      const { x, z } = squareToWorld(square);
      this.root.position.set(x, 0, z);
    }
    this.root.visible = square !== null;
    this.glow(null);
    this.material.userData.stone.uFade.value = 1;
    this.material.userData.stone.uCrack.value = 0;
  }

  glow(color: ColorRepresentation | null, power = 1): void {
    const u = this.material.userData.stone;
    if (color !== null) u.uGlow.value.set(new Color(color));
    u.uGlowPower.value = color === null ? 0 : power;
  }

  bone(name: BoneName): Object3D {
    return this.bones[name] ?? this.body;
  }
}
