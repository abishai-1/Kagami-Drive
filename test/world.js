// Checks the map: bends, junctions, road/terrain fit, planting.
import assert from 'node:assert/strict';
import { World } from '../src/world/world.js';
const t = Date.now(), w = new World(); console.log(`world built in ${Date.now() - t} ms`);
const bad = [];
for (const r of w.net.roads) {
  const R = 1 / Math.max(...r.samples.map((p) => Math.abs(p.curv))), slope = Math.max(...r.samples.map((p) => Math.abs(p.slope)));
  let poke = -99, gap = Infinity, float = 0;
  for (const p of r.samples) for (const l of [-r.half, -r.half / 2, 0, r.half / 2, r.half]) {
    if (r.flat) continue; const g = w.ground(p.x + p.rx * l, p.z + p.rz * l) - p.y; poke = Math.max(poke, g); if (!r.bridge) float = Math.max(float, -g);
  }
  for (let i = 0; i < r.n; i += 3) for (let j = i + 45; j < r.n && (!r.closed || r.n - j + i > 45); j += 3) { const a = r.samples[i], b = r.samples[j]; gap = Math.min(gap, Math.hypot(a.x - b.x, a.z - b.z)); }
  const rails = r.rail ? r.samples.filter((p) => !p.railL || !p.railR).length : '-';
  console.log(`${r.id.padEnd(11)} ${r.length.toFixed(0).padStart(5)} m  tightest ${R.toFixed(0).padStart(3)} m  steepest ${(slope * 100).toFixed(0).padStart(2)}%  terrain max ${poke.toFixed(2)}  below ${float.toFixed(1)}  self-gap ${gap.toFixed(0)}  rail gaps ${rails}`);
  if (R < r.half + 5) bad.push(r.id + ' bend too tight'); if (!r.flat && poke > -0.02) bad.push(r.id + ' terrain pokes through'); if (gap < r.half * 2 + 6) bad.push(r.id + ' overlaps itself');
  if (slope > (r.jumps ? 0.45 : 0.2)) bad.push(r.id + ' too steep');
}
const c = {}; for (const p of w.plants) c[p.type] = (c[p.type] ?? 0) + 1;
console.log('plants', w.plants.length, c, '| buildings', w.buildings.length, 'hero', w.buildings.filter((b) => b.hero).length);
for (const r of w.net.roads) for (const p of r.samples) for (const s of w.solidsAt(p.x, p.z)) if (s.hx && Math.abs(p.x - s.x) < s.hx + r.half && Math.abs(p.z - s.z) < s.hz + r.half) { bad.push(`${r.id} building in road`); break; }
assert.deepEqual([...new Set(bad)], []); console.log('map ok');
