// Turns the statue designs into GLB files: jointed parts, baked shading data and pre-broken fragments.
// Usage: node scripts/sculpt.mjs [k q b n r p]
import { Worker, isMainThread, workerData } from 'node:worker_threads';
import { mkdir } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { pack } from './pack.mjs';

const OUT = path.resolve('public/statues');
const FRAGMENTS = 20;

if (isMainThread) {
  const { STATUES } = await import('./statues.mjs');
  const asked = process.argv.slice(2);
  const queue = asked.length ? asked : Object.keys(STATUES);
  await mkdir(OUT, { recursive: true });
  const lanes = Math.min(4, queue.length, Math.max(1, availableParallelism() - 2));
  await Promise.all(
    Array.from({ length: lanes }, async () => {
      for (let id = queue.shift(); id; id = queue.shift()) {
        await new Promise((resolve, reject) => {
          const w = new Worker(fileURLToPath(import.meta.url), { workerData: id });
          w.on('error', reject);
          w.on('exit', (code) => (code ? reject(new Error(`${id} failed`)) : resolve()));
        });
      }
    }),
  );
} else {
  await sculpt(workerData);
}

async function sculpt(id) {
  const started = performance.now();
  const [{ default: init }, { Document }, { STATUES }] = await Promise.all([
    import('manifold-3d'), import('@gltf-transform/core'), import('./statues.mjs'),
  ]);
  const wasm = await init();
  wasm.setup();
  const { Manifold } = wasm;
  const design = STATUES[id]();
  const partList = Object.entries(design.parts);
  const whole = (x, y, z) => {
    let d = 1e9;
    for (const [, p] of partList) d = Math.min(d, p.sdf(x, y, z));
    return d;
  };

  const doc = new Document();
  const buffer = doc.createBuffer();
  const scene = doc.createScene();
  const material = doc.createMaterial('stone');

  const solid = (part) =>
    Manifold.levelSet((p) => -part.sdf(p[0], p[1], p[2]), part.bounds, part.edge).simplify(part.edge * 0.42);

  const normalAt = (sdf, x, y, z) => {
    const e = 0.004;
    const nx = sdf(x + e, y, z) - sdf(x - e, y, z), ny = sdf(x, y + e, z) - sdf(x, y - e, z), nz = sdf(x, y, z + e) - sdf(x, y, z - e);
    const l = Math.hypot(nx, ny, nz) || 1;
    return [nx / l, ny / l, nz / l];
  };
  // r: ambient occlusion, g: edge wear (0.5 is flat), b: 1 on freshly broken faces.
  const shade = (sdf, x, y, z, n) => {
    let occlusion = 0, weight = 1;
    for (const h of [0.03, 0.08, 0.17, 0.32]) {
      occlusion += weight * Math.max(0, h - sdf(x + n[0] * h, y + n[1] * h, z + n[2] * h)) / h;
      weight *= 0.75;
    }
    const e = 0.025;
    const around = sdf(x + e, y, z) + sdf(x - e, y, z) + sdf(x, y + e, z) + sdf(x, y - e, z) + sdf(x, y, z + e) + sdf(x, y, z - e);
    const curvature = (around - 6 * sdf(x, y, z)) / (6 * e);
    return [Math.max(0.08, 1 - occlusion * 0.42), Math.min(1, Math.max(0, 0.5 + curvature * 1.4)), 0];
  };

  const addMesh = (name, position, normal, color, index) => {
    const n8 = new Int8Array(normal.length).map((_, i) => Math.round(normal[i] * 127));
    const c8 = new Uint8Array(color.length).map((_, i) => Math.round(color[i] * 255));
    const prim = doc.createPrimitive().setMaterial(material)
      .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(position)).setBuffer(buffer))
      .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(n8).setNormalized(true).setBuffer(buffer))
      .setAttribute('COLOR_0', doc.createAccessor().setType('VEC3').setArray(c8).setNormalized(true).setBuffer(buffer));
    if (index) {
      const typed = position.length / 3 < 65536 ? new Uint16Array(index) : new Uint32Array(index);
      prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(typed).setBuffer(buffer));
    }
    return doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim));
  };

  let triangles = 0;
  const meshNode = (name, part, manifold, shadeSdf, pivot) => {
    const { numProp, vertProperties: v, triVerts } = manifold.getMesh();
    const pos = [], nor = [], col = [];
    for (let i = 0; i < v.length; i += numProp) {
      const [x, y, z] = [v[i], v[i + 1], v[i + 2]];
      const n = normalAt(part.sdf, x, y, z);
      pos.push(x - pivot[0], y - pivot[1], z - pivot[2]);
      nor.push(...n);
      col.push(...shade(shadeSdf, x, y, z, n));
    }
    triangles += triVerts.length / 3;
    return addMesh(name, pos, nor, col, triVerts);
  };

  const nodes = {}, solids = [];
  for (const [name, part] of partList) {
    const manifold = solid(part);
    if (manifold.isEmpty()) throw new Error(`${id}.${name} is empty`);
    solids.push(manifold);
    const parent = part.parent && design.parts[part.parent].pivot;
    nodes[name] = meshNode(name, part, manifold, whole, part.pivot)
      .setTranslation(parent ? part.pivot.map((c, i) => c - parent[i]) : part.pivot);
  }
  for (const [name, prop] of Object.entries(design.props)) {
    const hold = design.parts[prop.parent].pivot;
    const [x, y, z] = prop.rot.map((a) => a / 2), [cx, cy, cz, sx, sy, sz] = [Math.cos(x), Math.cos(y), Math.cos(z), Math.sin(x), Math.sin(y), Math.sin(z)];
    nodes[name] = meshNode(name, prop, solid(prop), prop.sdf, [0, 0, 0])
      .setTranslation(prop.at.map((c, i) => c - hold[i]))
      .setRotation([sx * cy * cz + cx * sy * sz, cx * sy * cz - sx * cy * sz, cx * cy * sz + sx * sy * cz, cx * cy * cz - sx * sy * sz])
      .setExtras({ prop: true });
  }
  const statue = doc.createNode('statue').setExtras({ height: design.height, radius: design.radius });
  scene.addChild(statue);
  for (const [name, part] of [...partList, ...Object.entries(design.props)]) {
    (part.parent ? nodes[part.parent] : statue).addChild(nodes[name]);
  }

  // ---------- fragments: Voronoi cells of the joined, closed statue ----------
  let seed = id.charCodeAt(0) * 7919;
  const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
  const body = Manifold.union(solids).simplify(0.012);
  const box = body.boundingBox();
  const seeds = [];
  for (let tries = 0; seeds.length < FRAGMENTS && tries < 4000; tries++) {
    const p = box.min.map((lo, i) => lo + (box.max[i] - lo) * random());
    const spacing = 0.42 * (1 - tries / 5000);
    if (whole(...p) < -0.02 && seeds.every((s) => Math.hypot(s[0] - p[0], s[1] - p[1], s[2] - p[2]) > spacing)) seeds.push(p);
  }
  const debris = doc.createNode('fragments');
  scene.addChild(debris);
  let count = 0;
  for (const a of seeds) {
    let cell = body;
    for (const b of seeds) {
      if (a === b) continue;
      const d = a.map((c, i) => c - b[i]), l = Math.hypot(...d), n = d.map((c) => c / l);
      cell = cell.trimByPlane(n, n.reduce((s, c, i) => s + (c * (a[i] + b[i])) / 2, 0));
      if (cell.isEmpty()) break;
    }
    for (const piece of cell.isEmpty() ? [] : cell.decompose()) {
      if (piece.volume() < 0.0015) continue;
      const { numProp, vertProperties: v, triVerts } = piece.getMesh();
      const at = (i) => [v[i * numProp], v[i * numProp + 1], v[i * numProp + 2]];
      const pb = piece.boundingBox(), centre = pb.min.map((c, i) => (c + pb.max[i]) / 2);
      const pos = [], nor = [], col = [];
      for (let t = 0; t < triVerts.length; t += 3) {
        const [p, q, r] = [at(triVerts[t]), at(triVerts[t + 1]), at(triVerts[t + 2])];
        const u = q.map((c, i) => c - p[i]), w = r.map((c, i) => c - p[i]);
        const flat = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
        const l = Math.hypot(...flat) || 1;
        const fn = flat.map((c) => c / l), mid = p.map((c, i) => (c + q[i] + r[i]) / 3);
        const skin = Math.abs(whole(...mid)) < 0.022;
        for (const c of [p, q, r]) {
          const n = skin ? normalAt(whole, ...c) : fn;
          pos.push(...c.map((k, i) => k - centre[i]));
          nor.push(...n);
          col.push(...(skin ? shade(whole, ...c, n) : [0.95, 0.5, 1]));
        }
      }
      debris.addChild(addMesh(`fragment${count++}`, pos, nor, col, null).setTranslation(centre));
    }
  }

  await pack(doc, path.join(OUT, `${id}.glb`));
  const { size } = await (await import('node:fs/promises')).stat(path.join(OUT, `${id}.glb`));
  console.log(`${id}: ${triangles} triangles, ${count} fragments, ${(size / 1e6).toFixed(2)} MB, ${((performance.now() - started) / 1000).toFixed(1)} s`);
}
