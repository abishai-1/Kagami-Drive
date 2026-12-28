// Runs races without graphics. `npm test -- downhill` runs one; ids are in src/world/layout.js.
import assert from 'node:assert/strict';
import { World } from '../src/world/world.js';
import { RACES } from '../src/world/layout.js';
import { Race, Traffic, Car } from '../src/sim/race.js';
import { CARS } from '../src/sim/cars.js';
const world = new World(), dt = 1 / 120, only = process.argv.slice(2);
if (!only.length || only.includes('free')) { // free roam: traffic, jumps, off-road, sea, walls
  const t = new Traffic(world), car = new Car(world, CARS[0]); car.put(1720, 250, 0);
  let air = 0, top = 0, resets = 0; const r = car.reset.bind(car); car.reset = () => { resets++; r(); };
  for (let i = 0; i < 120 * 240; i++) { car.step(dt, { steer: Math.sin(i * dt * 0.4) * 0.6, throttle: 1, brake: 0, drift: i % 900 < 200, boost: i % 1000 < 100 }); t.step(dt, [car]); air = Math.max(air, car.air); top = Math.max(top, car.speed); assert(Number.isFinite(car.x + car.y + car.z + car.heading)); if (car.speed < 1 && i % 240 === 0) car.reset(); }
  assert(t.cars.every((c) => Number.isFinite(c.x + c.y + c.z))); console.log(`free    4 min blind driving: top ${(top * 3.6).toFixed(0)} km/h, longest air ${air.toFixed(1)}s, resets ${resets}`);
}
for (const def of RACES.filter((r) => !only.length || only.includes(r.id))) {
  world.wet = def.weather === 'rain' ? 1 : 0;
  const race = new Race(world, def, { difficulty: 'medium' }); race.started = true;
  let resets = 0, bumps = 0, off = 0, air = 0;
  for (const c of race.cars) { const r = c.reset.bind(c); c.reset = () => { resets++; r(); }; }
  while (race.cars.some((c) => c.finishTime === null) && race.time < 420) {
    const input = race.player.driver.control(race.player, race.cars, dt); race.player.power = 0.95; race.step(dt, input);
    for (const c of race.cars) { assert(Number.isFinite(c.x + c.y + c.z + c.heading + c.vx)); if (c.impact > 4) bumps++; c.impact = 0; if (Math.abs(c.loc.lat) > c.route.half + 1) off += dt; air = Math.max(air, c.air); }
  }
  console.log(def.id.padEnd(9), race.standings.map((c) => `${c.name} ${c.finishTime?.toFixed(1) ?? 'DNF'}`).join(', '), `| off-road ${off.toFixed(1)}s bumps ${bumps} resets ${resets} air ${air.toFixed(2)}s`);
  assert(race.cars.every((c) => c.finishTime !== null), def.id + ': someone never finished'); assert(resets < 4, def.id + ': too many resets');
}
