// AI drivers, race rules, drift scoring and traffic. No rendering, so races can be simulated in Node.
import { Car, collide, turnRate, TUNING, SURFACES } from './car.js';
import { CARS, carById } from './cars.js';
import { advance, bump } from './remote.js';
import { CITY } from '../world/layout.js';
import { clamp, wrapAngle, rng } from '../world/util.js';

export const DIFFICULTY = { easy: 0.8, medium: 0.88, hard: 0.96 };
const NAMES = ['Blaze', 'Volt', 'Jade', 'Nova', 'Ghost'];

export class Driver {
  constructor(skill, lane) { this.skill = skill; this.lane = this.offset = lane; }

  control(car, cars, dt) {
    const { route } = car, v = car.speed, hold = car.hold ?? 1, room = route.half - 1.6;
    let target = Infinity;
    const slip = 0.17 * TUNING.grip * car.spec.grip * hold, brake = 0.6 * TUNING.brake * (0.35 + 0.65 * hold);
    for (let d = 0; d < 130; d += 4) {
      const k = Math.abs(route.atDistance(car.loc.s + d).curv) + 1e-5, t = 0.78 + 0.12 * this.skill;
      const vc = Math.min((1.6 * t) / (k + (0.8 / 70) * t), slip / k);
      target = Math.min(target, Math.sqrt(vc * vc + 2 * brake * d));
    }
    const bend = route.atDistance(car.loc.s + v * 0.6).curv;
    let want = clamp(this.lane + bend * 200, -room, room);
    for (const o of cars) {
      if (o === car || !o.route) continue;
      const gap = o.dist - car.dist;
      if (gap > 0 && gap < 16 && Math.abs(o.loc.lat - want) < 2.8 && o.speed < v + 2) want = clamp(o.loc.lat > 0 ? o.loc.lat - 3.4 : o.loc.lat + 3.4, -room, room);
    }
    this.offset += clamp(want - this.offset, -5 * dt, 5 * dt);
    const p = route.atDistance(car.loc.s + 6 + v * 0.3);
    const err = wrapAngle(Math.atan2(p.x + p.rx * this.offset - car.x, p.z + p.rz * this.offset - car.z) - car.heading);
    car.stuck = v < 2.5 ? car.stuck + dt : 0;
    if (car.stuck > 2.5) car.reset();
    return { steer: clamp(-err * 3.6, -1, 1), throttle: v < target ? 1 : 0, brake: v > target + 1.5 ? clamp((v - target) / 8, 0.2, 1) : 0, drift: false, boost: false };
  }
}

// Points for sliding: more angle and speed is better, chains raise the multiplier.
export class DriftScore {
  constructor() { this.total = 0; this.best = 0; this.drop(); }
  drop() { this.chain = 0; this.time = 0; this.idle = 0; }
  get multiplier() { return 1 + Math.min(4, Math.floor(this.time / 2.5)); }
  update(car, dt) {
    if (car.impact > 5) { const lost = this.chain > 200; this.drop(); return lost ? 'lost' : null; }
    const angle = Math.abs(Math.atan2(car.side, Math.max(1, car.forward)));
    if (car.air < 0.2 && car.speed > 11 && angle > 0.16) {
      this.time += dt; this.idle = 0; this.chain += Math.min(angle, 0.9) * car.speed * 9 * this.multiplier * dt;
    } else if (this.chain && (this.idle += dt) > 1.1) { const got = Math.round(this.chain); this.total += got; this.best = Math.max(this.best, got); this.drop(); return got > 150 ? got : null; }
    return null;
  }
}

export class Race {
  constructor(world, def, { difficulty = 'medium', spec = CARS[0], color = null, net = null } = {}) {
    Object.assign(this, { world, def, time: 0, started: false, events: [] });
    const road = world.net.byId[def.road];
    this.route = def.reverse ? road.reversed() : road;
    this.laps = def.laps ?? 1;
    this.open = !road.closed;
    this.startAt = this.open ? 45 : 0;
    this.goal = this.open ? this.route.length - (def.runout ?? 35) : this.route.length * this.laps;
    // net (online): { host, friend: { id, name }, rivals: count, ai: list sent by the host }. The host drives the computer cars.
    const n = net ? (net.host ? net.rivals : 0) : def.rivals ?? 5, skill = DIFFICULTY[difficulty], pace = [...CARS].sort((a, b) => Math.abs(a.price - spec.price) - Math.abs(b.price - spec.price)).filter((c) => c.id !== spec.id && (c.id !== 'rb16b' || spec.id === 'rb16b'));
    this.cars = Array.from({ length: n }, (_, i) => {
      const s = pace[(i * 2 + (def.id.length % 3)) % Math.min(pace.length, 7)];
      // Rivals look varied but match the player's pace.
      const car = new Car(world, { ...s, top: spec.top, accel: spec.accel * 0.97, grip: spec.grip, offroad: Math.max(1, spec.offroad) }, [0xb3261a, 0xd9a514, 0x1c6b4a, 0x5a34a8, 0xcfd3d6][i], NAMES[i]);
      car.driver = new Driver(skill - i * 0.012, i % 2 ? 2.2 : -2.2); return car;
    });
    if (net && !net.host) this.cars = net.ai.map((a, i) => { const car = new Car(world, { ...carById(a.id), top: spec.top, accel: spec.accel * 0.97, grip: spec.grip, offroad: Math.max(1, spec.offroad) }, a.color, a.name); car.driver = new Driver(skill - i * 0.012, i % 2 ? 2.2 : -2.2); car.remote = true; return car; });
    this.player = new Car(world, spec, color, 'You');
    this.player.driver = new Driver(0.86, 0);
    if (net) { this.net = net; const f = (this.friend = new Car(world, carById(net.friend.id), null, net.friend.name)); f.remote = true; f.driver = new Driver(0.86, 0); this.ai = [...this.cars]; this.cars.push(...(net.host ? [this.player, f] : [f, this.player])); } else this.cars.push(this.player);
    const w = Math.min(3.2, this.route.half - 2.2);
    this.cars.forEach((car, i) => car.place(this.route, this.startAt - 6 - i * (this.open ? 5 : 7), i % 2 ? w : -w));
    this.drift = new DriftScore();
  }

  get standings() {
    return [...this.cars].sort((a, b) => (a.finishTime !== null || b.finishTime !== null ? (a.finishTime ?? Infinity) - (b.finishTime ?? Infinity) : b.dist - a.dist));
  }

  // The friend left: their car is taken away and this computer drives the rest from here on.
  release() {
    if (!this.net || this.friend.gone) return; this.friend.gone = true; if (this.friend.finishTime === null) this.friend.dist = -1e6;
    for (const c of this.ai) if (c.remote) { c.remote = false; c.stuck = c.offRoute = 0; c.air = 0; }
  }

  step(dt, input, now = 0) {
    if (!this.started) return;
    this.time += dt;
    for (const car of this.cars) {
      if (car.gone) continue;
      if (car.remote) { advance(car, dt, now); continue; }
      const auto = car !== this.player || car.finishTime !== null;
      if (auto) car.power = car.driver.skill + (car === this.player ? 0 : clamp((this.player.dist - car.dist) / 1800, -0.07, 0.07));
      const before = car.dist;
      const c = auto ? car.driver.control(car, this.net ? this.cars.filter((k) => !k.gone) : this.cars, dt) : input;
      if (this.open && car.finishTime !== null) { c.throttle = 0; c.boost = false; c.brake = car.forward > 0.6 ? 0.5 : 0; if (car.speed < 1.5) c.steer = 0; car.stuck = 0; }
      car.step(dt, c);
      this.progress(car, before, dt);
    }
    if (this.net) { const here = this.cars.filter((c) => !c.gone && !c.remote), away = this.cars.filter((c) => !c.gone && c.remote); collide(here); for (const a of here) for (const b of away) bump(a, b); } else collide(this.cars);
    if (this.player.finishTime === null) { const d = this.drift.update(this.player, dt); if (d) this.events.push({ type: 'drift', points: d }); }
  }

  progress(car, before, dt) {
    if (car.finishTime !== null) return;
    const mark = this.open ? this.goal : (car.lapsDone + 1) * this.route.length;
    if (car.dist < mark) return;
    const now = this.time - dt * clamp((car.dist - mark) / Math.max(0.001, car.dist - before)), lap = now - car.lapStart;
    car.lapStart = now; car.lapsDone++; car.bestLap = Math.min(car.bestLap ?? Infinity, lap);
    const done = car.lapsDone >= this.laps;
    if (done) car.finishTime = now;
    this.events.push({ type: done ? 'finish' : 'lap', car, lap });
  }
}

// Everyday vehicles that follow the highway, links and city streets.
export class Traffic {
  constructor(world, count = 56) {
    this.world = world; const rand = rng(21), ring = world.net.byId.ring, ex = world.net.byId.expressway;
    const kinds = ['truck', 'van', 'r32', 'p930', 'rs72', 'van', 'rx7', 'v600'], paint = [0xe9ecef, 0x20242a, 0x7a8791, 0x8c1c1c, 0x27496d, 0xcbbf9f, 0x3d5a45];
    this.cars = Array.from({ length: count }, (_, i) => {
      const city = i % 5 < 2, r = i % 5 === 4 ? ex : ring, kind = kinds[Math.floor(rand() * kinds.length)];
      const c = { kind: city && kind === 'truck' ? 'van' : kind, color: paint[Math.floor(rand() * paint.length)], dir: rand() < 0.5 ? 1 : -1, mass: kind === 'truck' ? 6 : kind === 'van' ? 2.5 : 1.2, cruise: city ? 9 + rand() * 4 : 17 + rand() * 8, v: 0, vx: 0, vz: 0, impact: 0, knock: 0, steer: 0, spin: 0, seed: rand(), long: kind === 'truck' ? 5 : 1.15 };
      if (city) { c.axis = rand() < 0.5 ? 'x' : 'z'; const lines = c.axis === 'x' ? CITY.zs : CITY.xs; c.line = lines[Math.floor(rand() * lines.length)]; c.s = c.axis === 'x' ? CITY.x0 + rand() * (CITY.x1 - CITY.x0) : CITY.z0 + rand() * (CITY.z1 - CITY.z0); } else { c.road = r; if (r === ex) c.dir = 1; c.s = rand() * r.length; }
      this.pose(c); return c;
    });
  }

  pose(c) {
    if (c.road) { const p = c.road.atDistance(c.s), l = c.road.locateAt(p, p.x, p.z), off = (c.s - p.i * c.road.ds) % c.road.length, lat = -(c.road.half * (c.road.bridge ? 0.48 : 0.72)) * c.dir; c.x = p.x + p.tx * off + p.rx * lat; c.z = p.z + p.tz * off + p.rz * lat; c.y = l.y + p.slope * off; c.heading = p.angle + (c.dir < 0 ? Math.PI : 0); c.slope = p.slope * c.dir; }
    else { const lat = 3.6 * c.dir; c.y = CITY.y; c.slope = 0; if (c.axis === 'x') { c.x = c.s; c.z = c.line - lat; c.heading = c.dir > 0 ? Math.PI / 2 : -Math.PI / 2; } else { c.z = c.s; c.x = c.line + lat; c.heading = c.dir > 0 ? 0 : Math.PI; } }
  }

  // Online: the host's traffic is the real one, the guest's follows it.
  pack() { return this.cars.map((c) => (c.knock > 0 ? [Math.round(c.s * 10) / 10, 0, Math.round(c.x * 10) / 10, Math.round(c.z * 10) / 10, Math.round(c.heading * 100) / 100] : [Math.round(c.s * 10) / 10, Math.round(c.v * 10) / 10])); }
  follow(list) {
    list.forEach((a, i) => {
      const c = this.cars[i]; if (!c || !Array.isArray(a) || !a.every(Number.isFinite)) return;
      if (a.length === 5) { if (Math.hypot(a[2], a[3]) > 6000) return; c.knock = Math.max(c.knock, 0.8); c.x += (a[2] - c.x) * 0.5; c.z += (a[3] - c.z) * 0.5; c.s = a[0]; c.vx = c.vz = 0; return; }
      if (a.length !== 2) return; const d = c.road ? c.road.wrapDelta(a[0] - c.s) : a[0] - c.s; c.s += Math.abs(d) > 20 ? d : d * 0.35; c.v = a[1]; if (c.knock > 0) c.knock = Math.min(c.knock, 0.05);
    });
  }

  step(dt, cars) {
    for (const c of this.cars) {
      if (c.knock > 0) { // recently hit: slide, then find the lane again
        c.knock -= dt; c.x += c.vx * dt; c.z += c.vz * dt; c.vx *= 1 - 2 * dt; c.vz *= 1 - 2 * dt; c.heading += c.spin * dt; c.spin *= 1 - 2 * dt; c.v = 0;
        c.y = this.world.query(c.x, c.z, c.y + 0.5).y;
        if (c.knock <= 0 && cars.some((o) => Math.hypot(o.x - c.x, o.z - c.z) < 60)) c.knock = 0.5;
        continue;
      }
      let want = c.cruise; const fx = Math.sin(c.heading), fz = Math.cos(c.heading);
      for (const o of [...cars, ...this.cars]) {
        if (o === c || Math.abs(o.y - c.y) > 3) continue; const dx = o.x - c.x, dz = o.z - c.z, a = dx * fx + dz * fz;
        if (a > 0 && a < 12 + c.v * 1.4 + c.long && Math.abs(dx * fz - dz * fx) < 2.4) want = Math.min(want, Math.max(0, (a - 8 - c.long) * 0.8));
      }
      c.v += clamp(want - c.v, -14 * dt, 3 * dt);
      c.s += c.v * dt * c.dir;
      if (c.road) c.s = ((c.s % c.road.length) + c.road.length) % c.road.length;
      else { const lo = c.axis === 'x' ? CITY.x0 : CITY.z0, hi = c.axis === 'x' ? CITY.x1 : CITY.z1; if (c.s < lo) c.s = hi; if (c.s > hi) c.s = lo; }
      this.pose(c); c.vx = Math.sin(c.heading) * c.v; c.vz = Math.cos(c.heading) * c.v;
    }
    const near = this.cars.filter((c) => cars.some((o) => Math.abs(o.x - c.x) + Math.abs(o.z - c.z) < 30));
    for (const o of cars) for (const c of near) { c.impact = 0; collide([o, c]); if (c.impact > 0.5) { c.knock = 3; c.spin = (c.seed - 0.5) * Math.min(3, c.impact * 0.2) / c.mass; } }
  }
}
export { Car, SURFACES };
