// Writes a statue file: shared corners, cache-friendly order and meshopt compression.
// Positions are rounded, not quantized, because bones and collision shapes need plain metres.
// Run on its own it packs files that already exist: node scripts/pack.mjs public/statues/*.glb
import { pathToFileURL } from 'node:url';
import { stat } from 'node:fs/promises';
import { NodeIO, VertexLayout } from '@gltf-transform/core';
import { EXTMeshoptCompression } from '@gltf-transform/extensions';
import { reorder, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const GRID = 4096;

async function createIO() {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  return new NodeIO().setVertexLayout(VertexLayout.SEPARATE).registerExtensions([EXTMeshoptCompression]).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
}

export async function pack(doc, file) {
  const io = await createIO();
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const p = prim.getAttribute('POSITION');
      p.setArray(p.getArray().map((v) => Math.round(v * GRID) / GRID));
    }
  }
  await doc.transform(weld(), reorder({ encoder: MeshoptEncoder }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  await io.write(file, doc);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const io = await createIO();
  await Promise.all(process.argv.slice(2).map(async (file) => {
    const before = (await stat(file)).size;
    await pack(await io.read(file), file);
    console.log(`${file}: ${(before / 1e6).toFixed(2)} -> ${((await stat(file)).size / 1e6).toFixed(2)} MB`);
  }));
}
