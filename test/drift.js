// Shows how a held drift behaves: angle and speed over time on a wide flat surface.
import { World } from '../src/world/world.js';
import { Car } from '../src/sim/car.js';
import { carById } from '../src/sim/cars.js';
const w = new World(), flat = w.query(2300, 360, 1e8);
w.query = () => ({ ...flat, surface: 'asphalt', y: 6, gx: 0, gz: 0, near: [] }); w.solidsAt = () => [];
for (const id of ['rx7', 'gt3']) {
  const c = new Car(w, carById(id)); c.put(0, 0, 0, 6); c.vz = 30; const out = [];
  const h0 = c.heading; let turned = 0, last = h0;
  for (let i = 0; i < 480; i++) {
    c.step(1 / 120, { throttle: 1, brake: 0, steer: i < 300 ? 1 : 0, drift: i < 300, boost: false });
    turned += Math.atan2(Math.sin(last - c.heading), Math.cos(last - c.heading)); last = c.heading;
    if (i % 60 === 59) out.push(`${((i + 1) / 120).toFixed(1)}s ${(Math.atan2(Math.abs(c.side), c.forward) * 57.3).toFixed(0)}° ${(c.speed * 3.6).toFixed(0)}km/h`);
  }
  console.log(id, 'turned', (turned * 57.3).toFixed(0) + '°', '|', out.join(', '));
}
