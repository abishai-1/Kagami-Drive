import { CatmullRomCurve3, Vector3 } from 'three';
import { ROADS } from './layout.js';
import { wrapAngle, smooth, clamp, lerp } from './util.js';

// A road sampled every ~2 m. Also used as the route for a race.
export class Road {
  constructor(def, samples) {
    Object.assign(this, { rail: 0, bridge: false, closed: false }, def);
    if (samples) { this.samples = samples; this.n = samples.length; this.ds = def.ds; this.length = def.length; return; }
    const curve = new CatmullRomCurve3(def.points.map((p) => new Vector3(...p)), this.closed, 'centripetal');
    curve.arcLengthDivisions = def.points.length * 60;
    this.length = curve.getLength();
    const seg = Math.round(this.length / 2);
    this.n = this.closed ? seg : seg + 1;
    this.ds = this.length / seg;
    this.samples = Array.from({ length: this.n }, (_, i) => {
      const p = curve.getPointAt(i / seg), t = curve.getTangentAt(i / seg), f = Math.hypot(t.x, t.z);
      return { x: p.x, y: p.y, z: p.z, tx: t.x / f, tz: t.z / f };
    });
    for (const f of def.jumps ?? []) {
      // A ramp that rises gently and drops away sharply.
      const c = Math.round(f * this.n);
      for (let k = -14; k <= 4; k++) this.at(c + k).y += 1.7 * (k <= 0 ? smooth(k, -14, 0) : 1 - smooth(k, 0, 4));
    }
    this.finish();
  }

  finish() {
    this.samples.forEach((p, i) => {
      p.i = i; p.rx = -p.tz; p.rz = p.tx; p.angle = Math.atan2(p.tx, p.tz);
      const a = this.at(i - 1), b = this.at(i + 1), d = Math.hypot(b.x - a.x, b.z - a.z);
      p.slope = d ? (b.y - a.y) / d : 0;
    });
    this.samples.forEach((p, i) => { p.curv = -wrapAngle(this.at(i + 3).angle - this.at(i - 3).angle) / (6 * this.ds); });
    return this;
  }

  reversed() {
    const s = [...this.samples].reverse().map((p) => ({ ...p, tx: -p.tx, tz: -p.tz, railL: p.railR, railR: p.railL }));
    return new Road({ ...this }, s).finish();
  }

  at(i) { return this.samples[this.closed ? ((i % this.n) + this.n) % this.n : clamp(i, 0, this.n - 1)]; }
  atDistance(s) { return this.at(Math.round(s / this.ds)); }
  wrapDelta(d) { return this.closed ? d - this.length * Math.round(d / this.length) : d; }

  // Position along the road. Only searches near `hint`, so racers can't skip sections.
  locate(x, z, hint, range = 8) {
    let best = hint, bd = Infinity;
    for (let i = hint - range; i <= hint + range; i++) {
      const p = this.at(i), d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
    return this.locateAt(this.at(best), x, z);
  }

  locateAt(p, x, z) {
    const dx = x - p.x, dz = z - p.z, along = dx * p.tx + dz * p.tz;
    return { idx: p.i, s: p.i * this.ds + along, lat: dx * p.rx + dz * p.rz, y: p.y + p.slope * along, p };
  }

  nearest(x, z) {
    let b = this.samples[0], bd = Infinity;
    for (const p of this.samples) { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; b = p; } }
    return b;
  }
}

const CELL = 24;
const key = (x, z) => (Math.floor(x / CELL) + 512) * 1024 + Math.floor(z / CELL) + 512;

export class Network {
  constructor() {
    this.roads = []; this.byId = {};
    for (const def of ROADS) {
      if (def.link) {
        const [a, pa, b, pb] = def.link, A = this.byId[a], B = this.byId[b];
        const s = A.nearest(...pa), e = B ? B.nearest(...pb) : { x: pb[0], y: 6, z: pb[1] };
        const pts = [[s.x, s.y, s.z], ...def.points, [e.x, e.y, e.z]];
        if (pts.length < 3) pts.splice(1, 0, [(s.x + e.x) / 2, (s.y + e.y) / 2, (s.z + e.z) / 2]);
        const road = new Road({ ...def, points: pts });
        // Match the height of the road being joined across its full width.
        for (const p of road.samples) for (const P of [A, B]) {
          if (!P) continue;
          const q = P.nearest(p.x, p.z), d = Math.hypot(q.x - p.x, q.z - p.z);
          const l = P.locateAt(q, p.x, p.z);
          p.y = lerp(l.y, p.y, smooth(d, P.half + 2, P.half + 34));
        }
        this.add(road.finish());
      } else this.add(new Road(def));
    }
    this.hash = new Map();
    this.roads.forEach((r) => r.samples.forEach((p) => {
      p.road = r;
      const k = key(p.x, p.z); if (!this.hash.has(k)) this.hash.set(k, []); this.hash.get(k).push(p);
    }));
    // Leave gaps in barriers where roads meet, and hide link surfaces lying on another road.
    for (const r of this.roads) {
      if (r.rail) for (const p of r.samples) for (const s of [-1, 1]) {
        const o = r.half + r.rail, x = p.x + p.rx * o * s, z = p.z + p.rz * o * s;
        p[s < 0 ? 'railL' : 'railR'] = !this.near(x, z, (q) => q.road !== r && Math.abs(q.y - p.y) < 3 && Math.hypot(q.x - x, q.z - z) < q.road.half + 3);
      }
      if (r.link) for (const p of r.samples) p.hidden = this.near(p.x, p.z, (q) => !q.road.link && Math.abs(q.y - p.y) < 1 && Math.hypot(q.x - p.x, q.z - p.z) < q.road.half - 1.5);
    }
  }

  add(r) { this.roads.push(r); this.byId[r.id] = r; }

  near(x, z, test) {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const p of this.hash.get(key(x + i * CELL, z + j * CELL)) ?? []) if (test(p)) return true;
    return false;
  }

  // Closest sample of each road around a point (within about 24 m).
  around(x, z) {
    const best = new Map();
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const p of this.hash.get(key(x + i * CELL, z + j * CELL)) ?? []) {
      const d = (p.x - x) ** 2 + (p.z - z) ** 2, b = best.get(p.road);
      if (!b || d < b.d) best.set(p.road, { p, d });
    }
    return best;
  }
}
