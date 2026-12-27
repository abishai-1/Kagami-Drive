// Downloads the CC0 Poly Haven textures and models used by the game (skips files already present).
import { mkdir, writeFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
const TEX = 'asphalt_02 asphalt_snow snow_02 snow_field_aerial leafy_grass dirt_floor brown_mud_leaves_01 cliff_side'.split(' ');
const MODELS = 'rock_07 rock_09 fern_02 shrub_02 shrub_04 street_lamp_01'.split(' ');
const get = async (u) => { const r = await fetch(u, { headers: { 'User-Agent': 'asset-fetch/1.0' }, signal: AbortSignal.timeout(60000) }); if (!r.ok) throw new Error(`${r.status} ${u}`); return r; };
let total = 0;
async function save(f, dest) {
  if (new URL(f.url).hostname !== 'dl.polyhaven.org') throw new Error('unexpected host ' + f.url);
  if ((await stat(dest).catch(() => null))?.size === f.size) return;
  const b = Buffer.from(await (await get(f.url)).arrayBuffer());
  if (f.md5 && createHash('md5').update(b).digest('hex') !== f.md5) throw new Error('bad checksum ' + dest);
  await mkdir(path.dirname(dest), { recursive: true });
  await writeFile(dest, b); total += b.length;
}
const files = async (id) => (await get('https://api.polyhaven.com/files/' + id)).json();
const res = await Promise.allSettled([
  ...TEX.map(async (id) => { const d = await files(id); await Promise.all([['Diffuse', 'diff'], ['nor_gl', 'nor'], ['arm', 'arm']].map(([k, n]) => save(d[k]['1k'].jpg, `public/assets/tex/${id}/${n}.jpg`))); }),
  ...MODELS.map(async (id) => { const g = (await files(id)).gltf['1k'].gltf; const dir = path.resolve('assets-src/models', id);
    await save(g, path.join(dir, id + '.gltf'));
    await Promise.all(Object.entries(g.include).map(([p, f]) => { const d = path.resolve(dir, p); if (!d.startsWith(dir + path.sep)) throw new Error('bad path ' + p); return save(f, d); })); }),
]);
for (const r of res) if (r.status === 'rejected') console.log('FAILED', r.reason.message);
console.log(`downloaded ${(total / 1e6).toFixed(1)} MB`);
