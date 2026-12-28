// Online play: rooms and codes over a real connection, then races between two simulated computers with delay and lost packets.
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { attachRooms } from '../server/rooms.mjs';
import { Online } from '../src/net/online.js';
import { World } from '../src/world/world.js';
import { RACES } from '../src/world/layout.js';
import { Race } from '../src/sim/race.js';
import { carById } from '../src/sim/cars.js';
import { pack, valid, receive } from '../src/sim/remote.js';

const wait = async (test, what) => { for (let i = 0; i < 300; i++) { if (test()) return; await new Promise((r) => setTimeout(r, 10)); } assert.fail('timed out: ' + what); };
{
  const server = http.createServer((q, s) => s.end()), hub = attachRooms(server); await new Promise((r) => server.listen(0, '127.0.0.1', r)); const port = server.address().port, url = `ws://127.0.0.1:${port}/play`;
  const player = () => { const log = { got: [], errors: [], peers: [] }; return Object.assign(new Online(url, { status() {}, message: (d) => log.got.push(d), error: (t) => log.errors.push(t), peer: (n) => log.peers.push(n) }), { log }); };
  const a = player(), b = player(), c = player(), d = player();
  a.create('Ash<b>'); await wait(() => a.code, 'create'); assert(a.host && a.code.length === 5);
  b.join(a.code.toLowerCase(), 'Sam'); await wait(() => a.peer && b.peer, 'join'); assert.equal(b.peer, 'Ashb'); assert.equal(a.peer, 'Sam'); assert(!b.host);
  c.join(a.code, 'Third'); await wait(() => c.log.errors.length, 'full room'); d.join('ZZZZZ', 'Lost'); await wait(() => d.log.errors.length, 'wrong code');
  const long = { k: 'x', text: 'é'.repeat(3000) }; a.send(long); b.send({ k: 'y' }); await wait(() => a.log.got.length && b.log.got.length, 'messages'); assert.deepEqual(b.log.got[0], long);
  await wait(() => a.offset && b.offset, 'clock'); assert(Math.abs(a.now() - b.now()) < 15 && Math.abs(a.now() - Date.now()) < 15);
  const code = a.code; a.ws.close(); await wait(() => b.host && !b.peer, 'host handover'); await wait(() => a.code === code && b.peer, 'reconnect'); assert(!a.host && b.host);
  const raw = (text) => new Promise((ok) => { const s = net.connect(port, '127.0.0.1', () => s.write(text)); let out = ''; s.on('data', (x) => { out += x.toString('latin1'); }); s.on('close', () => ok(out)); s.on('error', () => ok(out)); setTimeout(() => s.destroy(), 1500); });
  const hello = (extra) => `GET /play HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n${extra}\r\n`;
  assert.match(await raw(hello('Origin: http://evil.example\r\n')), /403/); assert.match(await raw(hello('')), /s3pPLMBiTxaQ9kYGzzhZRbK\+xOo=/); assert.match(await raw(hello('') + '\x81\x7f'), /101/);
  a.leave(); await wait(() => !b.peer, 'leave'); b.leave(); for (const x of [a, b, c, d]) x.leave(); hub.close(); server.close(); console.log('rooms ok');
}

const only = process.argv.slice(2), world = new World(), dt = 1 / 120;
for (const id of only.length ? only : ['downhill', 'coast', 'drag']) {
  const def = RACES.find((r) => r.id === id), pace = carById('rx7');
  let t = 1000, seed = 7; const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647, wire = [];
  const A = new Race(world, def, { spec: pace, net: { host: true, friend: { id: 'r32', name: 'Sam' }, rivals: id === 'downhill' ? 0 : 3 } });
  const B = new Race(world, def, { spec: carById('r32'), net: { host: false, friend: { id: 'rx7', name: 'Ash' }, ai: A.ai.map((c) => ({ id: c.spec.id, color: c.color, name: c.name })) } });
  A.started = B.started = true; let worst = 0, sum = 0, n = 0, jump = 0, last = null, top = 0;
  for (let i = 0; i < 120 * 400 && [...A.cars, ...B.cars].some((c) => c.finishTime === null); i++) {
    t += dt * 1000;
    if (i % 6 === 0) for (const [from, to] of [[A, B], [B, A]]) if (rand() > 0.03) wire.push({ at: t + 45 + rand() * 45, to, d: JSON.stringify({ t, m: pack(from.player), a: from === A ? A.ai.map(pack) : [] }) });
    for (let k = wire.length - 1; k >= 0; k--) if (wire[k].at <= t) { const { to, d } = wire.splice(k, 1)[0], p = JSON.parse(d); assert([p.m, ...p.a].every(valid)); receive(to.friend, p.m, p.t); if (to === B) p.a.forEach((s, j) => receive(B.ai[j], s, p.t)); }
    for (const r of [A, B]) { r.player.power = 0.95; r.step(dt, r.player.driver.control(r.player, r.cars, dt), t); }
    for (const c of [A.player, B.player, ...A.ai]) top = Math.max(top, c.speed * 3.6 / c.spec.top);
    const e = Math.hypot(A.player.x - B.friend.x, A.player.z - B.friend.z); if (i > 120 && A.player.finishTime === null) { worst = Math.max(worst, e); sum += e; n++; if (last) jump = Math.max(jump, Math.hypot(B.friend.x - last[0], B.friend.z - last[1]) - A.player.speed * dt); } last = [B.friend.x, B.friend.z];
  }
  const order = (r) => r.standings.map((c) => c.finishTime?.toFixed(2)).join(' ');
  console.log(`${id}: friend's car is off by ${(sum / n).toFixed(2)} m on average, ${worst.toFixed(1)} m at worst, biggest jump ${jump.toFixed(2)} m top speed ${(top * 100).toFixed(0)}% | A ${order(A)} | B ${order(B)}`);
  A.standings.forEach((c, i) => { const o = B.standings[i], name = (r, k) => (k === r.player ? (r === A ? 'Ash' : 'Sam') : k.name); assert.equal(name(A, c), name(B, o)); assert(Math.abs(c.finishTime - o.finishTime) < 0.002); }); assert(top < 1.15, 'cars pushed each other too fast'); assert(sum / n < 0.6 && worst < 6 && !order(A).includes('undefined'));
}
{ // Two overlapping cars must not shove each other down the road, whichever computer thinks it is ahead.
  const def = RACES.find((r) => r.id === 'drag'); let top = 0, far = 0;
  for (const ahead of [0, 0.4, 1.2, 2, 3]) for (const side of [0, 0.3, 1]) {
    const A = new Race(world, def, { net: { host: true, friend: { id: 'gt3', name: 'Sam' }, rivals: 1 } }), B = new Race(world, def, { spec: carById('gt3'), net: { host: false, friend: { id: 'rx7', name: 'Ash' }, ai: A.ai.map((c) => ({ id: c.spec.id, color: c.color, name: c.name })) } });
    A.started = B.started = true; let t = 0; const wire = [], nova = A.ai[0], sam = B.player;
    for (let i = 0; i < 1800; i++) {
      t += dt * 1000; if (i === 480) { Object.assign(sam, { x: nova.x + ahead, z: nova.z + side, vx: nova.vx, vz: nova.vz, heading: nova.heading }); sam.loc = sam.route.locateAt(sam.route.nearest(sam.x, sam.z), sam.x, sam.z); sam.dist = sam.loc.s; }
      if (i % 6 === 0) { wire.push([t + 70, B.friend, pack(A.player), t], [t + 70, B.ai[0], pack(nova), t], [t + 70, A.friend, pack(sam), t]); }
      while (wire.length && wire[0][0] <= t) { const [, c, s, at] = wire.shift(); receive(c, s, at); }
      for (const r of [A, B]) r.step(dt, r.player.driver.control(r.player, r.cars, dt), t);
      if (i > 480) { top = Math.max(top, nova.speed * 3.6 / nova.spec.top, sam.speed * 3.6 / sam.spec.top); far = Math.max(far, nova.dist - 1800, sam.dist - 1800); }
    }
  }
  console.log(`overlapping cars reach at most ${(top * 100).toFixed(0)}% of their top speed`); assert(top < 1.1);
}
{ // The host leaves half way: the guest finishes with the computer cars still racing.
  const def = RACES.find((r) => r.id === 'coast'), A = new Race(world, def, { net: { host: true, friend: { id: 'r32', name: 'Sam' }, rivals: 3 } }), B = new Race(world, def, { net: { host: false, friend: { id: 'rx7', name: 'Ash' }, ai: A.ai.map((c) => ({ id: c.spec.id, color: c.color, name: c.name })) } });
  A.started = B.started = true; let t = 0; for (let i = 0; i < 120 * 300 && [...B.ai, B.player].some((c) => c.finishTime === null); i++) { t += dt * 1000; if (i < 3600) { A.step(dt, A.player.driver.control(A.player, A.cars, dt), t); if (i % 6 === 0) { receive(B.friend, pack(A.player), t); A.ai.forEach((c, j) => receive(B.ai[j], pack(c), t)); } } if (i === 3600) B.release(); B.step(dt, B.player.driver.control(B.player, B.cars, dt), t); }
  assert([...B.ai, B.player].every((c) => c.finishTime !== null)); assert.equal(B.standings.at(-1), B.friend); console.log('friend leaving ok');
}
