// Terrain, forests, city blocks and ground queries. No rendering in here.
import { SIZE, CITY, SEA, REGIONS, ISLAND, LIGHTHOUSE, regionById } from './layout.js';
import { Network } from './roads.js';
import { clamp, lerp, smooth, noise, fbm, rng } from './util.js';

export const N = 2049, CELL = 4, HALF = SIZE / 2;
const cityEdge = (x, z) => Math.max(CITY.x0 - x, x - CITY.x1, CITY.z0 - z, z - CITY.z1);

const ARCTIC = regionById('arctic'), DIRT = regionById('dirt');

// Smooth shoreline as a list of points, and distance to it (negative on land).
const SHORE = ISLAND.flatMap((p, i) => {
  const at = (k) => ISLAND[(i + k + ISLAND.length) % ISLAND.length], [a, b, c, d] = [at(-1), p, at(1), at(2)];
  return [0, 0.25, 0.5, 0.75].map((t) => [0, 1].map((q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t ** 3)));
});
export function shoreDistance(x, z) {
  let best = Infinity, inside = false;
  for (let i = 0, j = SHORE.length - 1; i < SHORE.length; j = i++) {
    const [ax, az] = SHORE[j], [bx, bz] = SHORE[i], ex = bx - ax, ez = bz - az, t = clamp(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez));
    best = Math.min(best, (ax + ex * t - x) ** 2 + (az + ez * t - z) ** 2);
    if (az > z !== bz > z && x < ax + ((z - az) / ez) * ex) inside = !inside;
  }
  return Math.sqrt(best) * (inside ? -1 : 1);
}

// Natural land shape before roads are cut into it. `shore` is the distance to the sea, negative on land.
function landform(x, z, shore) {
  let h = 16 + 26 * fbm(x * 0.0022, z * 0.0022) + 9 * fbm(x * 0.011, z * 0.011);
  h += Math.exp(-((x - 170) ** 2 + (z + 2960) ** 2) / (2 * 640 ** 2)) * (285 + 80 * fbm(x * 0.006, z * 0.006)); // Kagami mountain
  h += Math.exp(-((x - 1600) ** 2 + (z + 1700) ** 2) / (2 * 480 ** 2)) * (75 + 40 * fbm(x * 0.005, z * 0.005)); // ridge
  const cold = Math.max(Math.exp(-((x + 3150) ** 2 + (z + 1750) ** 2) / (2 * 300 ** 2)), Math.exp(-((x + 2100) ** 2 + (z + 2600) ** 2) / (2 * 330 ** 2)));
  h += cold * (150 + 150 * Math.abs(noise(x * 0.004, z * 0.004))); // snowy peaks
  // Gentle beaches in the south, cliffs in the north.
  const beach = 3 + Math.max(0, -shore - 60) * 0.065, south = smooth(z, -900, 700);
  h = lerp(Math.max(h, 7), Math.min(Math.max(h, 7), beach), south);
  return lerp(h, -16, smooth(shore, lerp(-15, -40, south), lerp(45, 130, south)));
}

export class World {
  constructor() {
    this.net = new Network();
    this.wet = 0;
    this.buildTerrain();
    this.buildCity();
    this.buildSites();
    this.plant();
  }

  buildTerrain() {
    const { roads } = this.net, H = (this.height = new Float32Array(N * N));
    // Broad trend: ground follows the general height of nearby roads.
    const M = 257, C = SIZE / (M - 1), trend = new Float32Array(M * M), far = new Float32Array(M * M), shore = (this.shore = new Float32Array(M * M));
    const pts = roads.filter((r) => !r.bridge && !r.link).flatMap((r) => r.samples.filter((_, i) => i % 9 === 0));
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
      const x = i * C - HALF, z = j * C - HALF; if ((shore[j * M + i] = shoreDistance(x, z)) > 330) continue; let s = 0, w = 0, m = 1e12;
      for (const p of pts) { const d = (p.x - x) ** 2 + (p.z - z) ** 2, k = 1 / ((d + 300) * (d + 300)); s += k * p.y; w += k; if (d < m) m = d; }
      trend[j * M + i] = s / w; far[j * M + i] = Math.sqrt(m); 
    }
    const coarse = (a, x, z) => {
      const u = clamp((x + HALF) / C, 0, M - 1.001), v = clamp((z + HALF) / C, 0, M - 1.001), i = u | 0, j = v | 0, k = j * M + i;
      return lerp(lerp(a[k], a[k + 1], u - i), lerp(a[k + M], a[k + M + 1], u - i), v - j);
    };
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = i * CELL - HALF, z = j * CELL - HALF, edge = coarse(shore, x, z) + 22 * noise(x * 0.009, z * 0.009);
      if (edge > 260) { H[j * N + i] = -16; continue; }
      const d = coarse(far, x, z), wild = lerp(330, 135, smooth(edge, -260, -90));
      const t = smooth(d, 30, wild);
      let h = t < 1 ? coarse(trend, x, z) + (6 * fbm(x * 0.012, z * 0.012) + 2.5 * noise(x * 0.05, z * 0.05)) * smooth(d, 0, 60) : 0;
      if (t > 0) h = lerp(h, landform(x, z, edge), t);
      const c = cityEdge(x, z); if (c < 70) h = lerp(CITY.y - 0.15, h, smooth(c, 0, 70));
      H[j * N + i] = h;
    }
    // Cut the roads in.
    const sum = new Float32Array(N * N), wt = new Float32Array(N * N), D = (this.roadDist = new Float32Array(N * N).fill(99));
    for (const r of roads) {
      if (r.bridge || r.flat) continue;
      const R = r.half + 40, k = Math.ceil(R / CELL);
      for (const p of r.samples) {
        const ci = Math.round((p.x + HALF) / CELL), cj = Math.round((p.z + HALF) / CELL);
        for (let j = Math.max(0, cj - k); j <= Math.min(N - 1, cj + k); j++) for (let i = Math.max(0, ci - k); i <= Math.min(N - 1, ci + k); i++) {
          const dx = i * CELL - HALF - p.x, dz = j * CELL - HALF - p.z, d2 = dx * dx + dz * dz; if (d2 > R * R) continue;
          const q = j * N + i, w = 1 / (d2 + 2) ** 4 * 1e6, e = Math.sqrt(d2) - r.half;
          sum[q] += w * (p.y + p.slope * (dx * p.tx + dz * p.tz)); wt[q] += w; if (e < D[q]) D[q] = e;
        }
      }
    }
    for (let q = 0; q < N * N; q++) if (wt[q]) H[q] = lerp(sum[q] / wt[q] - 0.15, H[q], smooth(D[q], 5, 36));
    // Make sure ground never pokes through a road or bridge deck.
    for (const r of roads) for (const p of r.samples) for (let l = -r.half - 1; l <= r.half + 1; l += 1.5) {
      const u = (p.x + p.rx * l + HALF) / CELL, v = (p.z + p.rz * l + HALF) / CELL, q = (v | 0) * N + (u | 0), top = p.y - (r.bridge ? 0.6 : 0.14);
      for (const k of [q, q + 1, q + N, q + N + 1]) if (H[k] > top) H[k] = top;
    }
    // Ground cover: grass, forest floor, snow, dirt.
    const B = (this.biome = new Uint8Array(N * N * 4));
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const q = j * N + i, x = i * CELL - HALF, z = j * CELL - HALF, n = fbm(x * 0.006, z * 0.006);
      if (H[q] < -8) { B[q * 4 + 2] = 255; continue; }
      const snow = Math.max(smooth(1330 - Math.hypot(x - ARCTIC.x + 150, z - ARCTIC.z + 150) + n * 520, 0, 240), smooth(H[q] + n * 30, 260, 310));
      const forest = clamp(Math.max(smooth(960 - Math.hypot(x - 180, z + 2650) + n * 700, 0, 260), smooth(980 - Math.hypot(x - DIRT.x, z - DIRT.z) + n * 500, 0, 260), 0.8 * smooth(720 - Math.hypot(x - 1600, z + 1600) + n * 600, 0, 260), smooth(n, 0.12, 0.3)) * (1 - snow));
      const beach = smooth(5.5 - H[q], 0, 2.5);
      B[q * 4] = snow * 255; B[q * 4 + 1] = forest * 255; B[q * 4 + 2] = Math.max(beach, smooth(980 - Math.hypot(x - DIRT.x, z - DIRT.z), 0, 200) * smooth(4 - D[q], 0, 4)) * 255;
      B[q * 4 + 3] = cityEdge(x, z) < 0 ? 255 : 0;
    }
  }

  ground(x, z) {
    const u = clamp((x + HALF) / CELL, 0, N - 1.001), v = clamp((z + HALF) / CELL, 0, N - 1.001), i = u | 0, j = v | 0, k = j * N + i, H = this.height;
    return lerp(lerp(H[k], H[k + 1], u - i), lerp(H[k + N], H[k + N + 1], u - i), v - j);
  }
  biomeAt(x, z) { const q = clamp(Math.round((z + HALF) / CELL), 0, N - 1) * N + clamp(Math.round((x + HALF) / CELL), 0, N - 1); return this.biome.subarray(q * 4, q * 4 + 4); }
  inCity(x, z) { return cityEdge(x, z) < 0; }
  region(x, z) { return REGIONS.find((r) => Math.hypot(x - r.x, z - r.z) < r.r && (!r.road || this.net.near(x, z, (p) => p.road.id === r.road))); }

  // What is under a car at height y: ground level, surface, slope and nearest road.
  query(x, z, y = 1e9) {
    const g = this.ground(x, z), e = 1.5;
    const out = { y: g, gx: (this.ground(x + e, z) - this.ground(x - e, z)) / (2 * e), gz: (this.ground(x, z + e) - this.ground(x, z - e)) / (2 * e), surface: null, road: null, p: null, lat: 0, near: [] };
    if (this.inCity(x, z)) { out.y = CITY.y; out.gx = out.gz = 0; out.surface = 'asphalt'; }
    let best = Infinity;
    for (const [road, { p }] of this.net.around(x, z)) {
      const l = road.locateAt(p, x, z);
      if (road.bridge && l.y > y + 1.5) continue;
      if (!road.bridge && !road.flat && y < 1e8 && l.y > y + 12) continue;
      if (road.rail) out.near.push({ road, p, lat: l.lat, y: l.y });
      const over = Math.abs(l.lat) - road.half;
      if (road.bridge ? over > (road.rail || 0) + 0.3 : over > 0.6) continue;
      if (road.bridge && l.y < out.y - 0.3) continue;
      const rank = (road.bridge ? -100 : 0) + (road.link ? 10 : 0) + Math.abs(l.lat);
      if (rank < best && !road.flat) { best = rank; Object.assign(out, { y: l.y, gx: p.slope * p.tx, gz: p.slope * p.tz, surface: road.surface, road, p, lat: l.lat }); }
    }
    if (!out.surface) { const b = this.biomeAt(x, z); out.surface = b[0] > 128 ? 'snow' : b[2] > 128 ? 'sand' : 'grass'; }
    return out;
  }

  buildCity() {
    const { xs, zs, street, y } = CITY, rand = rng(11), out = (this.buildings = []);
    const free = (x, z, w, d) => {
      const r = Math.hypot(w, d) / 2 + 2;
      for (const id of ['expressway', 'l-express', 'l-city1', 'l-city2', 'ridge']) for (const p of this.net.byId[id].samples) if (Math.hypot(p.x - x, p.z - z) < r + p.road.half) return false;
      return true;
    };
    const ex = [CITY.x0 - street, ...xs, CITY.x1 + street], ez = [CITY.z0 - street, ...zs, CITY.z1 + street];
    for (let i = 0; i + 1 < ex.length; i++) for (let j = 0; j + 1 < ez.length; j++) {
      const x0 = ex[i] + street + 5, x1 = ex[i + 1] - street - 5, z0 = ez[j] + street + 5, z1 = ez[j + 1] - street - 5;
      const nx = Math.max(1, Math.round((x1 - x0) / 28)), nz = Math.max(1, Math.round((z1 - z0) / 28)), sx = (x1 - x0) / nx, sz = (z1 - z0) / nz;
      if (i === 3 && j === 3) { this.park = { x0, x1, z0, z1 }; continue; }
      for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) {
        const inner = a > 0 && a < nx - 1 && b > 0 && b < nz - 1, x = x0 + (a + 0.5) * sx, z = z0 + (b + 0.5) * sz;
        const w = sx - 1.5 - rand() * 4, d = sz - 1.5 - rand() * 4, core = 1 - clamp(Math.hypot(x - (CITY.x0 + CITY.x1) / 2, z - (CITY.z0 + CITY.z1) / 2 + 50) / 600);
        const h = (inner ? 24 : 12) + rand() * 26 + core * core * rand() * 95;
        if (!free(x, z, w, d)) continue;
        // Which side faces a street: used for shop fronts and signs.
        const face = b === 0 ? 2 : b === nz - 1 ? 0 : a === 0 ? 3 : a === nx - 1 ? 1 : -1;
        out.push({ x, z, w, d, h, y, face, hero: face >= 0 && w > 21 && d > 21 && rand() < 0.2, seed: rand() });
      }
    }
    this.solids = new Map();
    for (const b of out) this.addSolid({ x: b.x, z: b.z, hx: b.w / 2, hz: b.d / 2, top: b.y + b.h });
  }

  // Airfield, lighthouse and windmills: positions only, drawn in render/places.js.
  buildSites() {
    const flat = (x, z) => this.ground(x, z), { ridge } = this.net.byId;
    this.hangars = [810, 880, 950, 1020].map((x) => ({ x, y: flat(x, 2166) - 0.2, z: 2166 }));
    for (const h of this.hangars) this.addSolid({ x: h.x, z: h.z, hx: 25, hz: 17, top: h.y + 14 });
    this.tower = { x: 1100, y: flat(1100, 2166) - 0.2, z: 2166 }; this.addSolid({ x: 1100, z: 2166, hx: 6, hz: 6, top: 60 });
    this.lighthouse = { ...LIGHTHOUSE, y: flat(LIGHTHOUSE.x, LIGHTHOUSE.z) - 0.5 }; this.addSolid({ x: LIGHTHOUSE.x, z: LIGHTHOUSE.z, r: 5, top: 90 });
    this.windmills = [];
    for (let i = 330; i < ridge.n - 250; i += 120) for (const s of [1, -1]) {
      const p = ridge.at(i), x = p.x + p.rx * s * 62, z = p.z + p.rz * s * 62, q = Math.round((z + HALF) / CELL) * N + Math.round((x + HALF) / CELL);
      if (this.roadDist[q] < 30) continue;
      this.windmills.push({ x, y: this.ground(x, z) - 1, z }); this.addSolid({ x, z, r: 2.2, top: 400 }); break;
    }
  }
  // Places kept clear of trees.
  open(x, z) { return (x > -160 && x < 2110 && z > 2125 && z < 2335) || Math.hypot(x - LIGHTHOUSE.x, z - LIGHTHOUSE.z) < 26 || this.windmills.some((w) => Math.hypot(x - w.x, z - w.z) < 14); }

  addSolid(s) {
    const r = s.r ?? 0, x = s.hx ?? r, z = s.hz ?? r;
    for (let i = Math.floor((s.x - x - 3) / 32); i <= Math.floor((s.x + x + 3) / 32); i++) for (let j = Math.floor((s.z - z - 3) / 32); j <= Math.floor((s.z + z + 3) / 32); j++) {
      const k = i * 4096 + j; if (!this.solids.has(k)) this.solids.set(k, []); this.solids.get(k).push(s);
    }
  }
  solidsAt(x, z) { return this.solids.get(Math.floor(x / 32) * 4096 + Math.floor(z / 32)) ?? []; }

  // Trees, bushes and rocks: { type, x, y, z, s (scale), r (rotation) }
  plant() {
    const rand = rng(5), out = (this.plants = []), step = 11;
    for (let gx = -HALF + 40; gx < HALF - 40; gx += step) for (let gz = -HALF + 40; gz < HALF - 40; gz += step) {
      const x = gx + rand() * step, z = gz + rand() * step, k = rand(), s = rand(), r = rand() * 6.28;
      if (cityEdge(x, z) < 12) continue;
      const q = Math.round((z + HALF) / CELL) * N + Math.round((x + HALF) / CELL), road = this.roadDist[q], y = this.ground(x, z);
      if (road < 6 || y < 5.6 || this.open(x, z)) continue;
      const slope = Math.hypot(this.ground(x + 3, z) - y, this.ground(x, z + 3) - y) / 3;
      const b = this.biomeAt(x, z), snow = b[0] / 255, forest = b[1] / 255, edge = road < 45 ? 1.2 : 1;
      if (slope > 0.75 ? k < 0.12 : k < 0.012) { if (road > 6) out.push({ type: 'rock', x, y, z, s: 0.6 + s * s * 2.4, r }); continue; }
      if (slope > 0.95) continue;
      let type = null;
      if (snow > 0.5) { if (k < 0.14 * edge) type = 'snowpine'; }
      else if (forest > 0.3) { if (k < 0.66 * forest) type = y > 60 || x < -400 ? (s < 0.75 ? 'pine' : 'aspen') : s < 0.4 ? 'pine' : 'oak'; else if (k < 0.74) type = 'bush'; }
      else if (k < 0.035 * edge) type = s < 0.5 ? 'oak' : 'aspen'; else if (k < 0.075) type = 'bush';
      if (!type || (road < 9 && type !== 'bush')) continue;
      if (this.net.near(x, z, (p) => p.road.bridge && Math.hypot(p.x - x, p.z - z) < p.road.half + 7)) continue;
      out.push({ type, x, y, z, s: 0.75 + rand() * 0.55, r });
      if (type !== 'bush' && road < 60) this.addSolid({ x, z, r: 0.45, top: y + 9 });
    }
    // Palms along the coast road.
    this.palms = [];
    for (const p of this.net.byId.coast.samples) if (p.i % 13 === 0) for (const s of [-1, 1]) {
      const l = s * (p.road.half + 5 + rand() * 7), x = p.x + p.rx * l, z = p.z + p.rz * l, k = rand();
      if (k > 0.72 || this.ground(x, z) < 2 || this.open(x, z) || this.net.near(x, z, (q) => q.road !== p.road && Math.hypot(q.x - x, q.z - z) < q.road.half + 4)) continue;
      this.palms.push({ x, y: this.ground(x, z) - 0.1, z, s: 0.8 + rand() * 0.45, r: rand() * 6.28 }); this.addSolid({ x, z, r: 0.3, top: 60 });
    }
    // Street trees, vending machines and power poles in the city.
    const { xs, zs, street } = CITY; this.vending = []; this.poles = [];
    const curb = street + 1.6, clear = (v, list) => list.every((q) => Math.abs(q - v) > street + 6), over = (x, z) => this.net.near(x, z, (p) => p.road.bridge && Math.hypot(p.x - x, p.z - z) < p.road.half + 3.5);
    for (const [lines, cross, a, b, flip] of [[xs, zs, CITY.z0, CITY.z1, false], [zs, xs, CITY.x0, CITY.x1, true]]) for (const l of lines) for (let t = a + 12, n = 0; t < b - 8; t += 17.5, n++) for (const s of [-1, 1]) {
      if (!clear(t, cross)) continue; const off = l + s * curb, x = flip ? t : off, z = flip ? off : t; if (over(x, z)) continue; const k = rand();
      if (n % 2 === 0 && k < 0.6) { out.push({ type: k < 0.3 ? 'aspen' : 'oak', x, y: CITY.y, z, s: 0.42 + rand() * 0.16, r: rand() * 6 }); this.addSolid({ x, z, r: 0.2, top: CITY.y + 5 }); }
      else if (n % 2 && s > 0) { this.poles.push({ x, y: CITY.y, z, r: flip ? Math.PI / 2 : 0, line: l + (flip ? 'z' : 'x') }); this.addSolid({ x, z, r: 0.2, top: CITY.y + 9 }); }
      if (rand() < 0.22) { const w = l + s * (street + 4.3); this.vending.push({ x: flip ? t + 4 : w, y: CITY.y, z: flip ? w : t + 4, r: flip ? (s > 0 ? Math.PI : 0) : (s > 0 ? -Math.PI / 2 : Math.PI / 2), k: rand() }); }
    }
    for (const p of out) if (p.type === 'rock' && p.s > 1) this.addSolid({ x: p.x, z: p.z, r: p.s * 0.7, top: p.y + p.s });
  }
}
export { SEA };
