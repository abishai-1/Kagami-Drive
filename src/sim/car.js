// Arcade car physics. Tweak TUNING to change how every car feels.
import { SEA, SIZE } from '../world/layout.js';
import { clamp, wrapAngle } from '../world/util.js';

export const TUNING = {
  engine: 17, boostEngine: 32, boostTop: 1.25, brake: 36, coast: 4,
  grip: 8, driftGrip: 2.1, driftTurn: 1.45, slideKeep: 0.87,
  driftCharge: 0.4, boostDrain: 0.36, gravity: 16, hill: 0.55,
};
// grip: sideways hold; top: speed limit in m/s (Infinity = none); drag: extra slowing; rough: shake
export const SURFACES = {
  asphalt: { grip: 1, top: Infinity, drag: 0, rough: 0 },
  snowroad: { grip: 0.42, top: Infinity, drag: 0.4, rough: 0.15 },
  dirt: { grip: 0.48, top: 60, drag: 0.8, rough: 0.6 },
  sand: { grip: 0.45, top: 34, drag: 3, rough: 0.6 },
  grass: { grip: 0.55, top: 38, drag: 2, rough: 0.8 },
  snow: { grip: 0.35, top: 34, drag: 3, rough: 0.5 },
};
export const turnRate = (v) => 1.6 - 0.8 * clamp(v / 70);

export class Car {
  constructor(world, spec, color = null, name = spec.name) {
    Object.assign(this, { world, spec, color, name });
    this.power = 1; this.boost = 0.3; this.steer = 0; this.mass = 1;
    this.vx = this.vz = this.vy = 0; this.impact = 0; this.stuck = 0; this.offRoute = 0;
    this.route = null; this.finishTime = null; this.lapStart = 0; this.bestLap = null; this.lapsDone = 0;
  }

  get speed() { return Math.hypot(this.vx, this.vz); }

  put(x, z, heading, y) {
    this.g = this.world.query(x, z, y === undefined ? 1e8 : y + 1);
    Object.assign(this, { x, z, heading, y: this.g.y, vx: 0, vz: 0, vy: 0, forward: 0, side: 0, air: 0, steer: 0, drifting: false, boosting: false, onRail: false });
    this.safe = { x, z, heading, y: this.y };
  }

  // Put the car on its race route at a distance from the start line.
  place(route, dist, lat) {
    const p = route.atDistance(dist);
    this.route = route;
    this.put(p.x + p.rx * lat, p.z + p.rz * lat, p.angle, p.y);
    this.dist = dist; this.loc = route.locate(this.x, this.z, p.i); this.offRoute = this.stuck = 0;
  }

  reset() {
    if (this.route) this.place(this.route, this.dist, clamp(this.loc.lat, -3, 3));
    else {
      let best = null, bd = Infinity;
      for (const r of this.world.net.roads) { const p = r.nearest(this.x, this.z), d = Math.hypot(p.x - this.x, p.z - this.z); if (d < bd) { bd = d; best = p; } }
      const back = Math.cos(best.angle - this.heading) < 0;
      this.put(best.x, best.z, best.angle + (back ? Math.PI : 0), best.y);
    }
  }

  step(dt, c) {
    const T = TUNING, { spec } = this, g = this.g, S = SURFACES[g.surface];
    const loose = S.grip < 0.99, rate = clamp(this.steer * c.steer < 0 ? 16 : 10, 0, 1 / dt);
    this.steer += (c.steer - this.steer) * rate * dt;
    const grounded = this.air < 0.12;
    let hold = S.grip * (loose ? 0.7 + 0.3 * spec.offroad : 1);
    if (g.surface === 'asphalt') hold *= 1 - 0.22 * this.world.wet;
    this.hold = hold;

    this.drifting = grounded && c.drift && this.forward > 10 && (Math.abs(this.steer) > 0.15 || (this.drifting && Math.abs(this.side) > 1.5));
    this.boosting = c.boost && this.boost > 0;
    if (this.boosting) this.boost = Math.max(0, this.boost - T.boostDrain * dt);

    const turn = this.steer * turnRate(this.forward) * clamp(this.forward / 8, -1, 1) * (this.drifting ? T.driftTurn * (0.6 + 0.4 * spec.drift) : 1) * (grounded ? 1 : 0.15);
    this.heading = wrapAngle(this.heading - turn * dt);
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading), rx = -fz, rz = fx;
    let f = this.vx * fx + this.vz * fz, r = this.vx * rx + this.vz * rz;

    if (grounded) {
      const before = Math.hypot(f, r), k = (this.drifting ? T.driftGrip / spec.drift * (0.45 + 0.55 * hold) : T.grip * spec.grip * hold);
      r *= Math.exp(-k * dt);
      const after = Math.hypot(f, r), kept = after + (before - after) * T.slideKeep;
      f = Math.sign(f) * Math.sqrt(Math.max(0, kept * kept - r * r));

      let top = (spec.top / 3.6) * this.power * (this.boosting ? T.boostTop : 1);
      top = Math.min(top, S.top * (loose ? spec.offroad : 1) * (this.boosting ? 1.3 : 1));
      const pull = (this.boosting ? T.boostEngine : T.engine) * spec.accel * (0.5 + 0.5 * hold) * (this.drifting && !this.boosting ? 1 - 0.75 * clamp(Math.abs(r) / 14) : 1);
      const brake = T.brake * (0.35 + 0.65 * hold);
      if (c.brake > 0) f = f > 0.5 ? Math.max(0, f - brake * c.brake * dt) : Math.max(-11, f - 11 * c.brake * dt);
      else if (c.throttle > 0 || this.boosting) f += pull * Math.max(c.throttle, this.boosting ? 1 : 0) * clamp(1 - (f / top) ** 2, -1, 1) * dt;
      else f -= Math.sign(f) * Math.min(Math.abs(f), T.coast * dt);
      f -= clamp(S.drag * 0.02 * f, -8, 8) * dt;
      if (Math.abs(f) > 0.6 || c.throttle || Math.hypot(g.gx, g.gz) > 0.5) f -= 9.8 * T.hill * (g.gx * fx + g.gz * fz) * dt;
      if (this.drifting && Math.abs(r) > 3.5) this.boost = Math.min(1, this.boost + T.driftCharge * dt);
    }

    this.vx = fx * f + rx * r; this.vz = fz * f + rz * r; this.forward = f; this.side = r;
    const px = this.x, pz = this.z;
    this.x += this.vx * dt; this.z += this.vz * dt;
    this.obstacles(px, pz);
    this.follow(dt);

    if (this.route) {
      const prev = this.loc.s;
      this.loc = this.route.locate(this.x, this.z, this.loc.idx);
      this.dist += this.route.wrapDelta(this.loc.s - prev);
      this.offRoute = Math.abs(this.loc.lat) > this.route.half + 26 || Math.abs(this.loc.y - this.y) > 9 ? this.offRoute + dt : 0;
      if (this.offRoute > 2.5) this.reset();
    }
    if (this.y < SEA - 1.2 || Math.abs(this.x) > SIZE / 2 - 20 || Math.abs(this.z) > SIZE / 2 - 20) { this.reset(); this.splash = true; }
  }

  // Height: stick to the ground, fly off crests, land again.
  follow(dt) {
    const g = (this.g = this.world.query(this.x, this.z, this.y));
    const fall = this.vy - TUNING.gravity * dt, y = this.y + fall * dt;
    if (y <= g.y + (this.air > 0 ? 0 : 0.05)) {
      const v = g.gx * this.vx + g.gz * this.vz;
      if (this.air > 0.25) { this.landed = Math.min(12, v - fall); this.impact = Math.max(this.impact, this.landed * 0.4); }
      this.vy = clamp(v, -30, 14); this.y = g.y; this.air = 0;
    } else { this.y = y; this.vy = fall; this.air += dt; }
  }

  hit(nx, nz, push, bounce = 1.25, scrubBy = 0.012) {
    this.x += nx * push; this.z += nz * push;
    const into = -(this.vx * nx + this.vz * nz);
    if (into <= 0) return;
    this.vx += nx * into * bounce; this.vz += nz * into * bounce;
    const s = 1 - Math.min(0.35, into * scrubBy); this.vx *= s; this.vz *= s;
    this.impact = Math.max(this.impact, into);
  }

  obstacles(px, pz) {
    this.onRail = false;
    for (const n of this.g.near) {
      const { road, p } = n;
      if (Math.abs(n.y - this.y) > 2.5) continue;
      const lat = (this.x - p.x) * p.rx + (this.z - p.z) * p.rz, was = (px - p.x) * p.rx + (pz - p.z) * p.rz;
      const s = Math.sign(lat) || 1;
      if (!(s < 0 ? p.railL : p.railR) || Math.abs((this.x - p.x) * p.tx + (this.z - p.z) * p.tz) > 4) continue;
      const rail = road.half + road.rail, inside = Math.abs(was) < rail, depth = inside ? Math.abs(lat) - (rail - 1) : rail + 1 - Math.abs(lat);
      if (depth <= 0 || Math.abs(Math.abs(lat) - rail) > 3) continue;
      const d = inside ? -s : s;
      this.hit(p.rx * d, p.rz * d, depth);
      this.onRail = true;
      const along = Math.cos(p.angle - this.heading) >= 0 ? p.angle : p.angle + Math.PI, diff = wrapAngle(along - this.heading);
      if (Math.abs(diff) < 1.2) this.heading += diff * 0.035;
    }
    const R = 1.05;
    for (const s of this.world.solidsAt(this.x, this.z)) {
      if (this.y > s.top) continue;
      let dx, dz, min;
      if (s.r) { dx = this.x - s.x; dz = this.z - s.z; min = s.r + R; } else {
        dx = this.x - clamp(this.x, s.x - s.hx, s.x + s.hx); dz = this.z - clamp(this.z, s.z - s.hz, s.z + s.hz); min = R;
        if (!dx && !dz) { // centre is inside the box: push out the way we came
          dx = px - clamp(px, s.x - s.hx, s.x + s.hx); dz = pz - clamp(pz, s.z - s.hz, s.z + s.hz); this.x = px; this.z = pz;
          if (!dx && !dz) { this.reset(); return; }
        }
      }
      const d = Math.hypot(dx, dz);
      if (d < min && d > 1e-4) this.hit(dx / d, dz / d, min - d, s.r ? 1.5 : 1.2, s.r ? 0.02 : 0.012);
    }
  }
}

// Each vehicle is two circles; long ones use more.
export function collide(cars) {
  const R = 2.05;
  for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) {
    const a = cars[i], b = cars[j], reach = (a.long ?? 1.15) + (b.long ?? 1.15) + R;
    if (Math.abs(a.y - b.y) > 2.5 || (a.x - b.x) ** 2 + (a.z - b.z) ** 2 > reach * reach) continue;
    const spots = (c) => (c.long > 2 ? [-c.long, -c.long / 3, c.long / 3, c.long] : [-1.15, 1.15]);
    for (const sa of spots(a)) for (const sb of spots(b)) {
      const dx = b.x + Math.sin(b.heading) * sb - a.x - Math.sin(a.heading) * sa, dz = b.z + Math.cos(b.heading) * sb - a.z - Math.cos(a.heading) * sa, d = Math.hypot(dx, dz);
      if (d >= R || d < 1e-4) continue;
      const nx = dx / d, nz = dz / d, tot = a.mass + b.mass, ka = b.mass / tot, kb = a.mass / tot, push = R - d;
      a.x -= nx * push * ka; a.z -= nz * push * ka; b.x += nx * push * kb; b.z += nz * push * kb;
      const rel = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
      if (rel > 0) {
        const imp = rel * 1.3; a.vx -= nx * imp * ka; a.vz -= nz * imp * ka; b.vx += nx * imp * kb; b.vz += nz * imp * kb;
        a.impact = Math.max(a.impact, rel); b.impact = Math.max(b.impact, rel);
      }
    }
  }
}
