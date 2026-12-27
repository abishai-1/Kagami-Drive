// Removes texture references that point at nothing (Blender writes these when a source image is missing).
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
for (const d of ['cars', 'buildings', 'nature']) for (const f of readdirSync(`public/assets/${d}`)) {
  if (!f.endsWith('.glb')) continue; const p = `public/assets/${d}/${f}`, b = readFileSync(p), n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n)); let bad = 0;
  const ok = (t) => { const x = j.textures?.[t.index]; return x && j.images?.[x.source ?? x.extensions?.EXT_texture_webp?.source]; };
  const walk = (o) => { for (const k in o) if (o[k] && typeof o[k] === 'object') { if (/Texture$/.test(k) && !ok(o[k])) { delete o[k]; bad++; } else walk(o[k]); } };
  (j.materials ?? []).forEach(walk); if (!bad) continue;
  let s = Buffer.from(JSON.stringify(j)); s = Buffer.concat([s, Buffer.alloc((4 - (s.length % 4)) % 4, 32)]); const rest = b.subarray(20 + n), h = Buffer.alloc(20); b.copy(h, 0, 0, 20); h.writeUInt32LE(20 + s.length + rest.length, 8); h.writeUInt32LE(s.length, 12); writeFileSync(p, Buffer.concat([h, s, rest])); console.log(p, 'fixed', bad);
}
