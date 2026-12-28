// Cars driven on the other player's computer. Each packet says where a car was; between packets we carry it forward.
import { collide } from './car.js';
import { clamp, wrapAngle } from '../world/util.js';

const r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000;
export const pack = (c) => [r2(c.x), r2(c.y), r2(c.z), r3(c.heading), r2(c.vx), r2(c.vz), r2(c.vy), r2(c.steer), (c.boosting ? 1 : 0) | (c.drifting ? 2 : 0) | (c.braking ? 4 : 0) | (c.air > 0.1 ? 8 : 0), r2(c.dist ?? 0), c.lapsDone, c.finishTime === null ? -1 : r3(c.finishTime), c.bestLap === null ? -1 : r3(c.bestLap)];
export const valid = (a) => Array.isArray(a) && a.length === 13 && a.every((v) => typeof v === 'number' && Number.isFinite(v)) && Math.abs(a[0]) < 5000 && Math.abs(a[2]) < 5000 && Math.abs(a[1]) < 2000 && Math.hypot(a[4], a[5]) < 200;

// time: when the packet was sent, in shared-clock milliseconds.
export function receive(car, a, time) {
  const n = car.net; if (n && time <= n.time) return; // late packet
  const gap = n ? (time - n.time) / 1000 : 0, yaw = gap > 0.01 && gap < 0.4 ? clamp(wrapAngle(a[3] - n.a[3]) / gap, -3, 3) : 0;
  const speedUp = (i) => (gap > 0.01 && gap < 0.4 ? clamp((a[i] - n.a[i]) / gap, -40, 40) * 0.8 : 0);
  car.net = { a, time, yaw, ax: speedUp(4), az: speedUp(5) };
  if (!n || !Number.isFinite(car.x + car.z)) { car.x = a[0]; car.y = a[1]; car.z = a[2]; car.heading = a[3]; car.g = car.world.query(a[0], a[2], a[1] + 0.8); }
  car.steer = a[7]; car.boosting = !!(a[8] & 1); car.drifting = !!(a[8] & 2); car.braking = !!(a[8] & 4);
  car.lapsDone = a[10]; car.finishTime = a[11] < 0 ? null : a[11]; car.bestLap = a[12] < 0 ? null : a[12];
}

export function advance(car, dt, now) {
  const n = car.net; if (!n) return;
  const { a, yaw, ax, az } = n, late = (now - n.time) / 1000, age = clamp(late, 0, 0.35), stale = late > 0.6, h = a[3] + yaw * age * 0.8;
  const x = a[0] + (a[4] + ax * age * 0.5) * age, z = a[2] + (a[5] + az * age * 0.5) * age, flying = !!(a[8] & 8);
  car.vx = stale ? 0 : a[4] + ax * age; car.vz = stale ? 0 : a[5] + az * age; car.vy = a[6];
  // Move at the reported speed and ease out whatever error is left, so corrections are not seen as jumps.
  car.x += car.vx * dt; car.z += car.vz * dt; const ex = x - car.x, ez = z - car.z, k = Math.hypot(ex, ez) > 14 ? 1 : 1 - Math.exp(-9 * dt);
  car.x += ex * k; car.z += ez * k; car.heading = wrapAngle(car.heading + wrapAngle(h - car.heading) * (k === 1 ? 1 : 1 - Math.exp(-14 * dt)));
  const y = a[1] + (flying ? a[6] * age : 0); car.g = car.world.query(car.x, car.z, Math.max(y, k === 1 ? y : car.y) + 0.8);
  if (flying) { car.y = k === 1 ? y : car.y + (y - car.y) * k; car.air = 0.2; } else { car.y = Math.abs(car.g.y - y) < 2.5 ? car.g.y : y; car.air = 0; }
  const fx = Math.sin(car.heading), fz = Math.cos(car.heading); car.forward = car.vx * fx + car.vz * fz; car.side = -car.vx * fz + car.vz * fx;
  if (car.route) { car.dist = a[9] + (stale ? 0 : Math.max(0, car.forward) * age); car.loc = car.route.locate(car.x, car.z, car.loc.idx, 20); if (Math.abs(car.loc.lat) > 60) car.loc = car.route.locateAt(car.route.nearest(car.x, car.z), car.x, car.z); }
}

// Contact between a car driven here and one driven elsewhere. Only ours reacts, and it is never shoved forwards:
// each computer may think its own car is in front, and two such shoves would launch both cars down the road.
export function bump(car, other) {
  const { x, z, vx, vz } = car, o = { x: other.x, z: other.z, vx: other.vx, vz: other.vz }; collide([car, other]); Object.assign(other, o);
  if (car.x === x && car.z === z) return;
  const fx = Math.sin(car.heading), fz = Math.cos(car.heading), split = (dx, dz, cap) => { const f = Math.min(0, dx * fx + dz * fz), r = clamp(-dx * fz + dz * fx, -cap, cap); return [fx * f - fz * r, fz * f + fx * r]; };
  const [px, pz] = split(car.x - x, car.z - z, 0.06), [qx, qz] = split(car.vx - vx, car.vz - vz, 4);
  car.x = x + px; car.z = z + pz; car.vx = vx + qx; car.vz = vz + qz;
  // Sliding sideways turns into forward speed in the car physics, so a touch may turn the car's motion but not add to it.
  const was = Math.hypot(vx, vz), is = Math.hypot(car.vx, car.vz), most = Math.max(was, 2.5); if (is > most) { car.vx *= most / is; car.vz *= most / is; }
}
