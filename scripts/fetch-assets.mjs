// Downloads the third-party runtime files into public/.
// Stone textures: Poly Haven (CC0). Chess engine: Stockfish.js lite (GPL-3.0).
// Files that already exist with the expected size are skipped.
import { mkdir, stat, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';

const OUT = path.resolve('public');
const UA = { 'User-Agent': 'generic-client' };
const STOCKFISH = '19.0.2';
const ENGINE_FILES = ['bin/stockfish-19-lite-single.js', 'bin/stockfish-19-lite-single.wasm', 'Copying.txt'];
const TEXTURES = ['castle_brick_01'];
const MAPS = { Diffuse: 'color', nor_gl: 'normal', arm: 'arm' };

const json = async (url) => {
  const res = await fetch(url, { headers: UA });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json();
};

const [engineMeta, ...textureMeta] = await Promise.all([
  json(`https://unpkg.com/stockfish@${STOCKFISH}/?meta`),
  ...TEXTURES.map((id) => json(`https://api.polyhaven.com/files/${id}`)),
]);

const jobs = ENGINE_FILES.map((file) => {
  const meta = engineMeta.files.find((f) => f.path === `/${file}`);
  if (!meta) throw new Error(`engine file missing: ${file}`);
  const [algo, digest] = meta.integrity.split(/-(.+)/);
  return {
    url: `https://unpkg.com/stockfish@${STOCKFISH}/${file}`,
    size: meta.size,
    check: { algo, digest, encoding: 'base64' },
    to: `engine/${path.basename(file)}`,
  };
});
TEXTURES.forEach((id, i) => {
  for (const [map, name] of Object.entries(MAPS)) {
    const f = textureMeta[i][map]['1k'].jpg;
    jobs.push({ url: f.url, size: f.size, check: { algo: 'md5', digest: f.md5, encoding: 'hex' }, to: `textures/${id}_${name}.jpg` });
  }
});

console.log(`${jobs.length} files, ${(jobs.reduce((s, j) => s + j.size, 0) / 1e6).toFixed(1)} MB`);
await Promise.all(
  jobs.map(async (job) => {
    const target = path.join(OUT, job.to);
    if ((await stat(target).catch(() => null))?.size === job.size) return;
    const res = await fetch(job.url, { headers: UA });
    if (!res.ok) throw new Error(`${job.url}: HTTP ${res.status}`);
    const data = Buffer.from(await res.arrayBuffer());
    const { algo, digest, encoding } = job.check;
    if (createHash(algo).update(data).digest(encoding) !== digest) throw new Error(`${job.to}: checksum mismatch`);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, data);
  }),
);
console.log('assets ready');
