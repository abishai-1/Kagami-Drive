// A second player for trying online play alone: node test/bot.js CODE [server]. It follows you, and accepts every race.
import { Online } from '../src/net/online.js';
import { World } from '../src/world/world.js';
import { RACES } from '../src/world/layout.js';
import { Race, Car, Driver } from '../src/sim/race.js';
import { carById } from '../src/sim/cars.js';
import { pack, receive } from '../src/sim/remote.js';
const [code, server = 'ws://localhost:5173/play', ask] = process.argv.slice(2), world = new World(), spec = carById('gt3');
let me = new Car(world, spec), race = null, no = 0, goAt = null, target = null, last = performance.now(), said = '';
const ring = world.net.byId.ring, s = ring.nearest(-210, 1470); me.place(ring, s.i * ring.ds + 25, 5); me.driver = new Driver(0.45, 5);
const net = new Online(server, { status: () => net.code && console.log('in room', net.code, 'with', net.peer), error: (t) => { console.log(t); process.exit(1); }, peer: (n) => { if (!n) { console.log('friend left'); process.exit(0); } net.send({ k: 'me', car: spec.id, paint: 0xd8a400 }); if (ask) setTimeout(() => net.send({ k: 'ask', id: ask }), 4000); },
  message: (d) => {
    if (d.k === 'ask') net.send({ k: 'yes', id: d.id });
    else if (d.k === 'race') { race = new Race(world, RACES.find((r) => r.id === d.id), { spec, net: { host: false, friend: { id: 'rx7', name: net.peer }, ai: d.ai } }); no = d.n; goAt = null; net.send({ k: 'ready', n: no }); console.log('race', d.id, 'rivals', d.ai.length); }
    else if (d.k === 'go') goAt = d.at;
    else if (d.k === 's') { if (race && d.n === no) { receive(race.friend, d.m, d.t); d.a?.forEach((a, i) => receive(race.ai[i], a, d.t)); } else target = d.m; }
  } });
net.join(code, 'Sam');
setInterval(() => {
  const t = performance.now(), dt = Math.min(0.1, (t - last) / 1000), n = Math.max(1, Math.round(dt * 120)); last = t; const now = net.now();
  if (race) { if (goAt && now >= goAt) race.started = true; for (let i = 0; i < n; i++) race.step(dt / n, race.player.driver.control(race.player, race.cars, dt / n), now - (n - 1 - i) * dt / n * 1000); if (race.started) race.time = (now - goAt) / 1000; if (race.player.finishTime !== null && race.friend.finishTime !== null && !said) { said = race.standings.map((c) => `${c.name} ${c.finishTime?.toFixed(2)}`).join(', '); console.log('result', said); } }
  else for (let i = 0; i < n; i++) me.step(dt / n, me.driver.control(me, [], dt / n));
  const c = race?.player ?? me; net.send({ k: 's', t: now, n: race ? no : 0, m: pack(c) });
}, 33);
