import * as THREE from 'three';
import { World } from './world/world.js';
import { REGIONS, SIZE, CITY, regionById } from './world/layout.js';
import { Online } from './net/online.js';
import { pack, valid, receive, advance, bump } from './sim/remote.js';
import { buildPlaces } from './render/places.js';
import { clamp, lerp } from './world/util.js';
import { Car, Race, Traffic } from './sim/race.js';
import { CARS, carById } from './sim/cars.js';
import { initCore, G, U, QUALITY, joinStatic, hideFar } from './render/core.js';
import { Sky, WEATHER } from './render/sky.js';
import { buildTerrain } from './render/terrain.js';
import { buildRoads } from './render/roads.js';
import { buildPlants } from './render/plants.js';
import { buildCity } from './render/city.js';
import { makeVehicle } from './render/vehicles.js';
import { Effects } from './render/effects.js';
import { Post } from './render/post.js';
import { Input } from './input.js';
import { Sound } from './audio.js';
import { $, fmt, nth, money, toast, message, Maps, raceCard, RACES, esc } from './game/ui.js';
import { Roam } from './game/roam.js';

const KEY = 'kagami.save', PAINTS = [0xc9ccd1, 0x15171b, 0xe9eaec, 0xa8120f, 0x12449c, 0xd8a400, 0x0f6b45, 0x5b2a9a, 0xd3541a, 0x2f8fa8];
const save = Object.assign({ credits: 15000, owned: ['rx7', 'r32', 'ironhowl'], car: 'rx7', paint: {}, best: {}, lanterns: [], traps: {}, quality: 'high', difficulty: 'medium', blur: true, sound: true, weather: 'auto', name: '', ai: true, map: 1 }, (() => { try { return JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { return {}; } })());
if (save.map !== 2) Object.assign(save, { map: 2, best: {}, traps: {}, lanterns: [] }); // records from the first, smaller map
save.store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* storage blocked */ } };

const step = async (text, pct) => { $('#loadtext').textContent = text; $('#loading .bar i').style.width = pct + '%'; await new Promise((r) => setTimeout(r, 20)); };
const NONE = { throttle: 0, brake: 0, steer: 0, drift: false, boost: false };
let world, sky, terrain, plants, places, city, effects, post, maps, roam, traffic, trafficModels = [], poolLights = [], headlight;
let state = 'loading', back = 'menu', race = null, me, model, rivals = [], input, sound = new Sound(), camMode = 0, camH = 0, camY = 0, shake = 0, hour = 16.8, clockRate = 24 / 720, weather = 'clear', nextWeather = 150, countdown = 0, endIn = 0, tableIn = 0, regionNow = '', gen = 0, garageIndex = 0, shown = null, photo = null, orbit = 0, lampIn = 0;
sound.muted = !save.sound;

const SCREENS = ['menu', 'online', 'events', 'garage', 'settings', 'map', 'pause', 'results'];
const DRIVING = ['roam', 'countdown', 'racing'];
function setState(s) {
  state = s; for (const k of SCREENS) $('#' + k).hidden = k !== s; $('#hud').hidden = !DRIVING.includes(s); $('#photo').hidden = s !== 'photo'; $('#message').hidden = !DRIVING.includes(s);
  if (DRIVING.includes(s)) { document.body.dataset.drive = '1'; document.activeElement?.blur(); } else { delete document.body.dataset.drive; $('#' + s + ' button')?.focus(); }
  document.querySelectorAll('.wallet').forEach((e) => (e.textContent = `${money(save.credits)}, ${save.owned.length} of ${CARS.length} cars`));
}

const paintOf = (id) => save.paint[id] ?? (carById(id).paint ? PAINTS[id === 'rx7' ? 3 : 0] : null);
async function setCar(id) { const mine = ++gen, m = await makeVehicle(id, paintOf(id), 'hi'); if (mine !== gen) { m.dispose(); return false; } model?.dispose(); model = m; shown = id; return true; }
function clearRace() { goAt = null; rivals.forEach((r) => r.dispose()); rivals = []; race = null; }

async function goRoam(at) {
  sound.start(); clearRace(); if (shown !== save.car) await setCar(save.car);
  const old = me; me = new Car(world, carById(save.car)); const p = at ?? (old && !old.route ? old : null);
  if (p) me.put(p.x, p.z, p.h ?? p.heading, p.y); else startSpot();
  roam.drift.drop(); roam.group.visible = true; effects.clear(); resetCam(); $('#place').hidden = $('#times').hidden = true; $('#roaminfo').hidden = false; $('#prompt').hidden = true; setState('roam');
}
async function goRace(def, online = null) {
  sound.start(); clearRace(); hideInvite(); meReady = false; const mine = ++raceTry; raceNo = online?.n ?? 0; await step('Getting the cars ready', 60); $('#loading').hidden = false;
  if (shown !== save.car) await setCar(save.car);
  const r = new Race(world, def, { difficulty: save.difficulty, spec: carById(save.car), net: online && { ...online, friend: { id: friend.car, name: friend.name } } });
  if (online?.host) net.send({ k: 'race', id: def.id, n: raceNo, ai: r.ai.map((c) => ({ id: c.spec.id, color: c.color, name: c.name })) });
  const models = await Promise.all(r.cars.filter((c) => c !== r.player).map((c) => makeVehicle(c.spec.id, c === r.friend ? friend.paint : c.color, c === r.friend ? 'hi' : 'lo')));
  if (mine !== raceTry) { models.forEach((m) => m.dispose()); return; }
  race = r; me = r.player; rivals = models; tableIn = awarded = 0; if (r.friend) { r.friend.friend = true; addTag(models[r.cars.filter((c) => c !== me).indexOf(r.friend)], friend.name); }
  hour = def.hour; weather = def.weather; sky.update(hour, WEATHER[weather], aurora(), 100); U.wet.value = world.wet = WEATHER[weather].rain; sky.refreshEnv();
  roam.group.visible = false; effects.clear(); resetCam(); countdown = 3.9; message(online ? `${def.name}. Waiting for ${friend.name}` : def.name, 0, true); $('#place').hidden = race.cars.length < 2; $('#times').hidden = false; $('#roaminfo').hidden = true; $('#prompt').hidden = true; setState('countdown'); $('#loading').hidden = true;
  if (online) { net.send({ k: 'ready', n: raceNo }); meReady = true; startTogether(); }
}
function resetCam() { camH = me.heading; camY = me.y; shake = 0; post.pv.identity(); }

function showGarage(i) {
  garageIndex = (i + CARS.length) % CARS.length; const c = CARS[garageIndex], own = save.owned.includes(c.id); $('#carname').textContent = c.name;
  $('#stats').innerHTML = [['Top speed', c.top / 350], ['Acceleration', c.accel / 1.45], ['Grip', c.grip / 1.4], ['Drift', c.drift / 1.2], ['Off-road', c.offroad / 1.35]].map(([n, v]) => `<span>${n}</span><div><i style="width:${Math.round(v * 100)}%"></i></div>`).join('');
  $('#pick').textContent = own ? (save.car === c.id ? 'Selected' : 'Select') : `Buy for ${money(c.price)}`; $('#pick').disabled = own ? save.car === c.id : save.credits < c.price;
  $('#paints').innerHTML = c.paint ? PAINTS.map((p) => `<button style="--c:#${p.toString(16).padStart(6, '0')}" data-p="${p}" aria-label="Paint ${p.toString(16)}" aria-pressed="${save.paint[c.id] === p}"></button>`).join('') : '<p class="fine">This car keeps its original paint.</p>';
  $('#credit').textContent = CREDITS[c.id] ?? ''; if (shown !== c.id) setCar(c.id);
}
const CREDITS = { rx7: 'Model by Ddiaz Design, CC BY-NC-SA 4.0', p964: 'Model by Ddiaz Design, CC BY-NC-SA 4.0', st: 'Model by Ddiaz Design, CC BY 4.0', rs72: 'Model by OUTPISTON, CC BY-NC-SA 4.0', m1: 'Model by OUTPISTON, CC BY-NC-SA 4.0', gt3: 'Model by Outlaw Games, CC BY-NC 4.0', p930: 'Model by Lionsharp Studios, CC BY 4.0', v600: 'Model by ChoochooLi, CC BY 4.0', m8: 'Model by vecarz, CC BY 4.0', caliburn: 'Model by vecarz, CC BY-NC-SA 4.0', rb16b: 'Model by MattsActuallyUsefulModels, CC BY-NC-SA 4.0', ironhowl: 'Model by dark_igorek, CC BY 4.0', r32: 'Model author unknown' };

function open(s) {
  if (s === 'events') $('#racelist').innerHTML = RACES.map((r) => `<button data-race="${r.id}">${raceCard(r, save.best[r.id])}</button>`).join('');
  if (s === 'settings') { for (const k of ['quality', 'difficulty', 'weather']) $('#' + k).value = save[k]; $('#hour').value = hour; $('#blur').checked = save.blur; $('#sound').checked = !sound.muted; }
  if (s === 'online') { showRoom(); if (!$('#myname').value) $('#myname').value = save.name; }
  if (s === 'map') { maps.big(me, roam.marks, together() ? pal : null); $('#travel').innerHTML = (together() ? `<button data-t="friend" class="primary">Go to ${esc(friend.name)}</button>` : '') + REGIONS.map((r) => `<button data-t="${r.id}">${r.name}</button>`).join('') + roam.races.map((r, i) => `<button data-t="${i}">${r.def.name}</button>`).join(''); }
  setState(s); if (s === 'garage') showGarage(CARS.findIndex((c) => c.id === save.car));
}
function travel(t) { if (t === 'friend') { if (together() && pal.net) { const bx = Math.sin(pal.heading) * -11, bz = Math.cos(pal.heading) * -11; goRoam({ x: pal.x + bx, z: pal.z + bz, h: pal.heading, y: pal.y + 0.5 }); } return; } const r = REGIONS.find((x) => x.id === t); if (r) t = roam.races.findIndex((x) => x.def.region === r.id && x.def.id !== 'tour'); const m = roam.races[+t], bx = Math.sin(m.h) * -14, bz = Math.cos(m.h) * -14; goRoam({ x: m.x + bx, z: m.z + bz, h: m.h, y: m.y + 0.5 }); }
async function go(a) {
  if (a === 'back' && state === 'events' && from) { from = null; return open('online'); } if (a !== 'events' && a !== 'back') from = null;
  if (a === 'roam') { delete $('#pause').dataset.on; if (race) { const p = me; goRoam({ x: p.x, z: p.z, h: p.heading, y: p.y }); } else goRoam(); } else if (a === 'back') { if (state === 'garage' && shown !== save.car) await setCar(save.car); if (back === 'menu') setState('menu'); else setState(back); }
  else if (a === 'resume') setState(back); else if (a === 'restart') pickRace(race.def); else if (a === 'toroam') { const p = me; goRoam({ x: p.x, z: p.z, h: p.heading, y: p.y }); }
  else if (a === 'quit') { raceTry++; clearRace(); if (me.route) { const p = me; me = new Car(world, carById(save.car)); me.put(p.x, p.z, p.heading, p.y); } setState('menu'); } else { if (state === 'menu') back = 'menu'; if (state === 'online' && a === 'events') from = 'online'; open(a); if (a !== 'events' && $('#pause').dataset.on) back = 'pause'; }
}
function pause() { if (DRIVING.includes(state)) { back = state; $('#restart').hidden = !race || !!race.net; $('#pause').dataset.on = '1'; setState('pause'); } else if (state === 'pause') { delete $('#pause').dataset.on; setState(back === 'pause' ? resumeTo() : back); } else if (state === 'map') setState('roam'); else if (state === 'photo') leavePhoto(); }
const resumeTo = () => (race ? (race.started ? 'racing' : 'countdown') : 'roam');
function leavePhoto() { setState(photo.from); photo = null; }

function wire() {
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; sound.start(); const d = b.dataset;
    if (d.go) { if (d.go === 'resume') { delete $('#pause').dataset.on; setState(resumeTo()); } else go(d.go); } else if (d.race) pickRace(RACES.find((r) => r.id === d.race)); else if (d.inv) answer(d.inv === 'yes'); else if (d.t) travel(d.t);
    else if (d.p) { const c = CARS[garageIndex]; save.paint[c.id] = +d.p; save.store(); if (shown === c.id) model.recolor(+d.p); sendMe(); $('#paints').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); }
    else if (b.id === 'prev') showGarage(garageIndex - 1); else if (b.id === 'next') showGarage(garageIndex + 1);
    else if (b.id === 'pick') { const c = CARS[garageIndex]; if (!save.owned.includes(c.id)) { if (save.credits < c.price) return; save.credits -= c.price; save.owned.push(c.id); toast(`${c.name} added to your garage`); } save.car = c.id; save.store(); sendMe(); showGarage(garageIndex); setState('garage'); }
  });
  for (const k of ['quality', 'difficulty', 'weather']) $('#' + k).addEventListener('change', (e) => { save[k] = e.target.value; save.store(); if (k === 'quality') location.reload(); if (k === 'weather' && !race) weather = save.weather === 'auto' ? 'clear' : save.weather; });
  $('#hour').addEventListener('input', (e) => { if (!race) hour = +e.target.value; }); $('#blur').addEventListener('change', (e) => { save.blur = e.target.checked; post.motion = save.blur ? 1 : 0; save.store(); }); $('#sound').addEventListener('change', (e) => { if (e.target.checked === sound.muted) sound.toggleMute(); save.sound = !sound.muted; save.store(); });
  $('#bigmap').addEventListener('click', (e) => { const r = e.target.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width - 0.5) * SIZE, z = ((e.clientY - r.top) / r.height - 0.5) * SIZE; let b = 0, bd = 1e9; roam.races.forEach((m, i) => { const d = Math.hypot(m.x - x, m.z - z); if (d < bd) { bd = d; b = i; } }); if (together() && Math.hypot(pal.x - x, pal.z - z) < bd) return travel('friend'); if (bd < 500) travel(b); });
  wireOnline();
  input = new Input((code) => {
    if (document.activeElement?.matches('input:not([type])')) return; if (code === 'KeyP' || code === 'Escape') pause(); if (invite && code === 'KeyY') answer(true); if (invite && code === 'KeyN') answer(false); if (code === 'KeyV') { sound.toggleMute(); save.sound = !sound.muted; toast(sound.muted ? 'Sound off' : 'Sound on'); }
    if (code === 'KeyC' && DRIVING.includes(state)) { camMode = (camMode + 1) % 4; resetCam(); } if (code === 'KeyR' && (state === 'roam' || (state === 'racing' && me.finishTime === null))) { me.reset(); resetCam(); }
    if (code === 'KeyM' || code === 'Tab') { if (state === 'roam') { back = 'roam'; open('map'); } else if (state === 'map') setState('roam'); } if (code === 'KeyT' && !race) { if (together() && !net.host) net.send({ k: 'skip' }); else hour = (hour + 2) % 24; }
    if (code === 'KeyF') { if (state === 'photo') leavePhoto(); else if (DRIVING.includes(state)) { photo = { from: state, a: me.heading + 2.5, b: 0.18, d: 6.5 }; setState('photo'); } }
    if (code === 'Enter') { if (state === 'roam' && roam.near && me.speed < 12) pickRace(roam.near.def); if (state === 'photo') { frame(0); $('#view').toBlob((b) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'kagami-drive.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }); } }
  });
  addEventListener('blur', () => { if (!together() && (state === 'racing' || state === 'countdown')) pause(); });
  const v = $('#view'); v.addEventListener('pointermove', (e) => { if (photo && e.buttons) { photo.a -= e.movementX * 0.006; photo.b = clamp(photo.b + e.movementY * 0.004, -0.05, 1.3); } else if (state === 'garage' && e.buttons) orbit += e.movementX * 0.008; }); v.addEventListener('wheel', (e) => { if (photo) photo.d = clamp(photo.d * (1 + Math.sign(e.deltaY) * 0.1), 2.6, 40); });
}

const POLE = regionById('arctic'), aurora = () => (me ? clamp((1500 - Math.hypot(me.x - POLE.x, me.z - POLE.z)) / 450) * (weather === 'clear' ? 1 : 0.3) : 0);
function placeCamera(dt) {
  const cam = G.camera, D = THREE.MathUtils.damp; let y;
  if (state === 'photo') { y = me.y + 0.8 + Math.sin(photo.b) * photo.d; const c = Math.cos(photo.b) * photo.d; cam.position.set(me.x + Math.sin(photo.a) * c, y, me.z + Math.cos(photo.a) * c); cam.position.y = Math.max(cam.position.y, world.query(cam.position.x, cam.position.z, me.y + 3).y + 0.3); cam.lookAt(me.x, me.y + 0.7, me.z); cam.fov = 45; }
  else if (!DRIVING.includes(state) && state !== 'pause') { if (state !== 'garage') orbit += dt * 0.09; const a = me.heading + 0.75 + orbit, r = model.box.max.z * 2.9; cam.position.set(me.x + Math.sin(a) * r, me.y + 1.35, me.z + Math.cos(a) * r); cam.position.y = Math.max(cam.position.y, world.query(cam.position.x, cam.position.z, me.y + 3).y + 0.5); cam.lookAt(me.x, me.y + 0.65, me.z); cam.fov = 40; }
  else {
    const face = me.forward < -2 ? me.heading + Math.PI : me.speed > 8 ? me.heading + clamp(Math.atan2(me.side, Math.max(4, me.forward)), -0.7, 0.7) * -0.45 : me.heading, d = Math.atan2(Math.sin(face - camH), Math.cos(face - camH)); camH += d * (1 - Math.exp(-(camMode ? 30 : 6.5) * dt)); camY = D(camY, me.y, me.air > 0.1 ? 6 : 14, dt);
    const fx = Math.sin(camH), fz = Math.cos(camH), sp = me.speed, j = () => (Math.random() - 0.5) * (shake * 0.4 + Math.max(0, sp - 45) * 0.0005); shake = Math.max(0, shake - dt * 2.4); const slope = me.g.gx * fx + me.g.gz * fz, len = model.box.max.z;
    if (camMode === 2) { const hx = Math.sin(me.heading), hz = Math.cos(me.heading); cam.position.set(me.x + hx * len * 0.25, me.y + model.box.max.y * 0.92 + j(), me.z + hz * len * 0.25); cam.lookAt(me.x + hx * 30, me.y + model.box.max.y * 0.8 + slope * 30, me.z + hz * 30); cam.fov = D(cam.fov, 68 + sp * 0.12, 5, dt); }
    else { const far = camMode === 1 ? 9.5 : camMode === 3 ? 4.6 : 6.1, r = far + sp * 0.018, up = camMode === 1 ? 3 : camMode === 3 ? 1.15 : 1.95; cam.position.set(me.x - fx * r + j(), camY + up - slope * r * 0.75 + j(), me.z - fz * r + j()); y = world.query(cam.position.x, cam.position.z, me.y + 2).y; cam.position.y = Math.max(cam.position.y, y + 0.55); cam.lookAt(me.x + fx * 5, camY + 0.95 + slope * 4, me.z + fz * 5); cam.fov = D(cam.fov, 56 + Math.min(20, sp * 0.24) + (me.boosting ? 8 : 0), 4, dt); }
  }
  const side = !DRIVING.includes(state) && ['menu', 'online', 'garage', 'events', 'settings', 'results'].includes(state) && innerWidth > 900; if (side) cam.setViewOffset(innerWidth, innerHeight, -innerWidth * 0.17, 0, innerWidth, innerHeight); else if (cam.view) cam.clearViewOffset();
  cam.updateProjectionMatrix(); cam.updateMatrixWorld();
}

function simulate(dt) {
  const c = state === 'racing' || state === 'roam' ? input.read() : { ...NONE }, driving = state === 'roam' || (together() && !race && OVER.includes(state) && !!roaming), now = net.now(), n = Math.max(1, Math.ceil(dt * 120)), h = dt / n;
  if (race && !race.started && (state === 'countdown' || race.net) && (!race.net || goAt)) { const a = Math.ceil(countdown); countdown = race.net ? (goAt - now) / 1000 : countdown - dt; const b = Math.ceil(countdown); if (b !== a && b > 0 && b < 4) { message(String(b)); sound.tone(440, 0.2); } if (countdown <= 0) { race.started = true; message('Go!', 0.9); sound.tone(880, 0.5); if (state === 'countdown') setState('racing'); } }
  if (race?.net && race.started) race.time = Math.max(race.time, (now - goAt) / 1000 - dt);
  for (let i = 0; i < n; i++) { const t = now - (n - 1 - i) * h * 1000; if (race) race.step(h, c, t); else { if (driving) me.step(h, c); if (together() && pal.net) { advance(pal, h, t); if (driving && !palRacing) bump(me, pal); traffic.step(h, [me, pal]); } else traffic.step(h, [me]); } }
  if (race) { for (const e of race.events.splice(0)) { if (e.type === 'drift') { if (e.points !== 'lost') toast(`Drift ${e.points.toLocaleString('en-US')} points`); } else if (e.car === me) { if (e.type === 'lap') { message(`${me.lapsDone === race.laps - 1 ? 'Final lap' : 'Lap ' + (me.lapsDone + 1)}: ${fmt(e.lap)}`, 2.5, true); sound.tone(880, 0.25); } else if (e.type === 'finish') finish(); } } if (state === 'racing' && me.finishTime !== null && (endIn -= dt) <= 0) { tableIn = 0; award(); setState('results'); } }
  else if (state === 'roam') { roam.update(me, dt, sound); const m = roam.near, p = $('#prompt'); p.hidden = !m; if (m) p.textContent = me.speed < 12 ? `${m.def.name}: press Enter to race` : `${m.def.name}: slow down to enter`; const r = world.region(me.x, me.z); if (r.name !== regionNow) { regionNow = r.name; message(r.name, 2.6, true); } }
  if (me.splash) { me.splash = false; resetCam(); }
  if (state === 'results' && race && (tableIn -= dt) <= 0) { tableIn = 0.5; $('#results tbody').innerHTML = race.standings.map((k, i) => `<tr class="${k === me ? 'me' : ''}"><td>${i + 1}</td><td>${esc(k.name)}</td><td>${k.finishTime === null ? (k.gone ? 'Left' : 'Racing') : fmt(k.finishTime)}</td><td>${fmt(k.bestLap)}</td></tr>`).join(''); }
  return c;
}
function finish() { message('Finish!', 3); [523, 659, 784, 1047].forEach((f, i) => sound.tone(f, 0.3, { delay: i * 0.13 })); endIn = 2.8; }
// Paid a moment after the finish, so a friend's result has arrived by then.
function award() {
  if (awarded) return; awarded = 1;
  const pos = race.standings.indexOf(me) + 1, prize = race.def.reward * ([1, 0.6, 0.4, 0.25, 0.15, 0.1][pos - 1] ?? 0.1) * { easy: 0.8, medium: 1, hard: 1.3 }[save.difficulty], drift = race.drift.total / 10; save.credits += Math.round(prize + drift); const old = save.best[race.def.id]; if (!old || me.finishTime < old) save.best[race.def.id] = me.finishTime; save.store();
  $('#headline').textContent = pos === 1 ? 'You won!' : `You finished ${pos}${nth(pos)}`; $('#earned').textContent = `Prize ${money(prize)}${drift > 1 ? `, drifting ${money(drift)}` : ''}${!old || me.finishTime < old ? '. New best time!' : ''}`;
}

// ---- Online play: two players share one island. The host's computer runs traffic, weather, time and computer rivals. ----
const OVER = ['pause', 'map', 'photo', 'settings', 'online', 'garage', 'events'], num = (v, lo, hi, or) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : or);
let pal = null, palModel = null, palRacing = false, palTry = 0, friend = { name: 'Friend', car: 'rx7', paint: null }, raceNo = 0, raceTry = 0, goAt = null, meReady = false, palReady = 0, invite = null, sendIn = 0, worldIn = 0, mapIn = 0, awarded = 0, roaming = false, from = null, elsewhere = 0;
const net = new Online(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/play`, { status: () => showRoom(), message: onMessage, error: (t) => { note(t); toast(t); }, peer: onPeer });
const together = () => net.together, note = (t) => { $('#netnote').textContent = t; };
function startSpot() { const s = world.net.byId.ring.nearest(-210, 1470), side = net.connected && !net.host ? 3 : -3; me.put(s.x + s.rx * side, s.z + s.rz * side, s.angle, s.y); }
function addTag(m, name) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 96; const g = c.getContext('2d'); g.font = '700 58px "Segoe UI",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 12; g.lineJoin = 'round'; g.strokeStyle = '#000a'; g.strokeText(name, 256, 48); g.fillStyle = '#7ff5cb'; g.fillText(name, 256, 48);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, sizeAttenuation: false, depthTest: false, depthWrite: false, transparent: true, toneMapped: false })); s.scale.set(0.2, 0.0375, 1); s.position.y = m.box.max.y + 0.8; s.renderOrder = 7; m.root.add(s);
}
function sendMe() { net.send({ k: 'me', car: save.car, paint: paintOf(save.car) }); }
async function dressPal() { const mine = ++palTry, m = await makeVehicle(friend.car, friend.paint, 'hi'); if (mine !== palTry || !net.peer) { m.dispose(); return; } palModel?.dispose(); palModel = m; m.root.visible = false; addTag(m, friend.name); }
function onPeer(name, had) {
  if (name) { friend = { name, car: 'rx7', paint: null }; pal.name = name; pal.net = null; toast(`${name} joined`); sound.tone(660, 0.2); sendMe(); dressPal(); }
  else { palTry++; palModel?.dispose(); palModel = null; pal.net = null; palRacing = false; hideInvite(); if (had) toast(`${had} left`); if (race?.net) { race.release(); if (!race.started && !goAt) goAt = net.now() + 3900; } }
}
function hideInvite() { invite = null; $('#invite').hidden = true; }
function pickRace(def) { if (!together()) { if (net.connected) toast('Nobody else is in the room, racing alone'); return goRace(def); } net.send({ k: 'ask', id: def.id }); toast(`Asked ${friend.name} to race ${def.name}`); if (state === 'events' || state === 'results') { if (race) go('toroam'); else goRoam(); } }
function answer(yes) { if (!invite) return; const def = invite; hideInvite(); net.send({ k: yes ? 'yes' : 'no', id: def.id }); if (yes && net.host) hostRace(def); }
function hostRace(def) { palReady = 0; goRace(def, { host: true, n: ++net.races, rivals: save.ai ? (def.rivals ? 0 : 4) : 0 }); }
net.races = Math.floor(Math.random() * 1e6);
function startTogether() { if (net.host && meReady && palReady === raceNo && !goAt) { goAt = net.now() + 4400; net.send({ k: 'go', n: raceNo, at: goAt }); } }
function onMessage(d) {
  if (!d || typeof d !== 'object' || !world || !pal) return; const def = RACES.find((r) => r.id === d.id);
  if (d.k === 's') {
    if (!valid(d.m) || !Number.isFinite(d.t)) return; const same = !!race?.net && !race.friend.gone && d.n === raceNo && d.n !== 0; palRacing = d.n !== 0;
    if (!same) { receive(pal, d.m, d.t); pal.route = null; if (race?.net && race.started && !race.friend.gone && ++elsewhere > 12) { race.release(); toast(`${friend.name} left the race`); } return; }
    elsewhere = 0; receive(race.friend, d.m, d.t); pal.x = race.friend.x; pal.z = race.friend.z; if (!net.host && Array.isArray(d.a)) d.a.forEach((s, i) => { if (race.ai[i]?.remote && valid(s)) receive(race.ai[i], s, d.t); });
  } else if (d.k === 'w') { if (net.host) return; const h = num(d.h, 0, 24, hour); if (!race) { if (Math.abs(h - hour) > 0.03) hour = h % 24; if (Object.hasOwn(WEATHER, d.w)) weather = d.w; if (Array.isArray(d.c)) traffic.follow(d.c); } }
  else if (d.k === 'me') { friend.car = carById(d.car).id; friend.paint = d.paint === null ? null : num(d.paint, 0, 0xffffff, null); dressPal(); }
  else if (d.k === 'ask' && def) { invite = def; $('#invitetext').textContent = `${friend.name} wants to race ${def.name}`; $('#invite').hidden = false; sound.tone(740, 0.2); }
  else if (d.k === 'yes' && def) { if (net.host) hostRace(def); }
  else if (d.k === 'no') toast(`${friend.name} can't race right now`);
  else if (d.k === 'race' && def && !net.host && Array.isArray(d.ai) && d.ai.length < 6) goRace(def, { host: false, n: num(d.n, 1, 1e9, 1), ai: d.ai.map((a) => ({ id: carById(a?.id).id, color: num(a?.color, 0, 0xffffff, 0), name: String(a?.name ?? '').slice(0, 16) })) });
  else if (d.k === 'ready' && net.host) { palReady = d.n; startTogether(); }
  else if (d.k === 'go' && race?.net && d.n === raceNo && Number.isFinite(d.at)) goAt = clamp(d.at, net.now() - 3000, net.now() + 10000);
  else if (d.k === 'skip' && net.host && !race) hour = (hour + 2) % 24;
}
function netFrame(dt) {
  if (!together()) return; if (state === 'map' && (mapIn -= dt) <= 0) { mapIn = 0.2; maps.big(me, roam.marks, pal); }
  if ((sendIn -= dt) <= 0) { sendIn = Math.max(0, sendIn + 0.05); net.send({ k: 's', t: Math.round(net.now() * 10) / 10, n: race?.net ? raceNo : race ? -1 : 0, m: pack(me), a: race?.net && net.host ? race.ai.map(pack) : undefined }); }
  if (net.host && !race && (worldIn -= dt) <= 0) { worldIn = 0.3; net.send({ k: 'w', h: hour, w: weather, c: traffic.pack() }); }
}
function showRoom() {
  const inside = net.connected; $('#lobby').hidden = inside; $('#room').hidden = !inside; for (const b of ['#makeroom', '#joinroom']) $(b).disabled = net.busy; if (net.busy) return note(net.again ? 'Connection lost, trying again' : 'Connecting'); if (/^(Conn|Enter)/.test($('#netnote').textContent)) note('');
  if (!inside) return; $('#codetext').textContent = net.code; $('#who').textContent = net.peer ? `${net.peer} is here. Pick a race or just drive.` : 'Waiting for your friend. Send them the link or the code.'; $('#airow').hidden = !net.host; $('#ai').checked = save.ai; note('');
}
function wireOnline() {
  const name = () => { save.name = $('#myname').value.trim().slice(0, 16) || 'Driver'; $('#myname').value = save.name; save.store(); return save.name; };
  $('#makeroom').addEventListener('click', () => net.create(name())); $('#leaveroom').addEventListener('click', () => net.leave()); $('#ai').addEventListener('change', (e) => { save.ai = e.target.checked; save.store(); });
  $('#joinform').addEventListener('submit', (e) => { e.preventDefault(); const code = $('#roomcode').value.trim(); if (code.length !== 5) return note('The code has five letters or numbers.'); net.join(code, name()); });
  $('#copylink').addEventListener('click', async () => { const link = `${location.origin}/?room=${net.code}`; try { await navigator.clipboard.writeText(link); note('Link copied.'); } catch { note(link); } });
}

function lights(dt) {
  const n = U.night.value, on = n > 0.05; headlight.intensity = on ? (DRIVING.includes(state) || race ? 360 : 40) * n : 0; const fx = Math.sin(me.heading), fz = Math.cos(me.heading); headlight.position.set(me.x + fx * 1.6, me.y + 0.85, me.z + fz * 1.6); headlight.target.position.set(me.x + fx * 26, me.y - 0.4 + (me.g.gx * fx + me.g.gz * fz) * 24, me.z + fz * 26); headlight.target.updateMatrixWorld();
  if ((lampIn -= dt) <= 0) { lampIn = 0.12; const c = G.camera.position, ax = me.x + fx * 6, az = me.z + fz * 6, near = world.lamps.filter((l) => Math.abs(l.x - ax) < 50 && Math.abs(l.z - az) < 50 && Math.abs(l.y - me.y) < 14).sort((a, b) => Math.hypot(a.x - ax, a.z - az) - Math.hypot(b.x - ax, b.z - az)); poolLights.forEach((p, i) => { const l = near[i]; if (l) { p.position.set(l.x, l.y - 0.3, l.z); p.color.set(l.color); p.userData.f = clamp((48 - Math.hypot(l.x - ax, l.z - az)) / 14); } else p.userData.f = 0; }); } for (const p of poolLights) p.intensity = 95 * n * (p.userData.f ?? 0);
}

let hudIn = 0;
function hud(dt) {
  const d = race ? race.drift : roam.drift, box = $('#drift'); box.hidden = d.chain < 60; if (!box.hidden) { box.children[0].textContent = Math.round(d.chain).toLocaleString('en-US'); box.children[1].textContent = 'x' + d.multiplier; }
  $('#speed').textContent = Math.round(me.speed * 3.6); $('#gear').textContent = me.forward < -0.5 ? 'R' : sound.gear ?? 1; $('#rev i').style.transform = `scaleX(${clamp(sound.rpm ?? 0)})`; $('#meter i').style.transform = `scaleX(${me.boost})`; $('#meter').classList.toggle('on', me.boosting);
  if ((hudIn -= dt) > 0) return; hudIn = 0.05; maps.mini(me, race ? race.cars.filter((c) => c !== me) : together() ? [...traffic.cars, pal] : traffic.cars, race ? [] : roam.marks, race?.route);
  $('#friend').hidden = !together() || !!race; if (together() && !race) { const d = Math.hypot(pal.x - me.x, pal.z - me.z); $('#friend').textContent = `${friend.name}: ${palRacing ? 'in a race' : d < 1000 ? Math.round(d / 10) * 10 + ' m' : (d / 1000).toFixed(1) + ' km'}`; }
  if (race) { $('#laplabel').textContent = race.open ? 'Progress' : 'Lap'; const p = race.standings.indexOf(me) + 1; $('#place b').textContent = p; $('#place span').textContent = nth(p); $('#lap').textContent = race.open ? Math.round(clamp((me.dist - race.startAt) / (race.goal - race.startAt)) * 100) + '%' : `${Math.min(race.laps, me.lapsDone + 1)}/${race.laps}`; $('#time').textContent = fmt(me.finishTime ?? race.time); $('#best').textContent = fmt(save.best[race.def.id]); }
  else { $('#clock').textContent = `${String(Math.floor(hour)).padStart(2, '0')}:${String(Math.floor((hour % 1) * 60)).padStart(2, '0')}`; $('#credits').textContent = money(save.credits); }
}

function frame(dt) {
  if (DRIVING.includes(state)) roaming = !race; else if (state === 'menu') roaming = false;
  const frozen = !together() && (['pause', 'map', 'photo'].includes(state) || (['settings', 'online'].includes(state) && back === 'pause')), sdt = frozen ? 0 : dt; U.time.value += sdt; let c = NONE;
  if (!frozen) c = simulate(dt); else if (state === 'photo') { /* time can still be changed */ }
  if (!race || race.started) hour = (hour + sdt * clockRate * (race ? 0.4 : 1)) % 24;
  if (!race && !(together() && !net.host) && save.weather === 'auto' && (nextWeather -= sdt) < 0) { nextWeather = 120 + Math.random() * 160; weather = ['clear', 'clear', 'clear', 'cloudy', 'rain', 'fog'][Math.floor(Math.random() * 6)]; }
  const wx = { ...WEATHER[weather] }; if (wx.rain && world.biomeAt(me.x, me.z)[0] > 110) { wx.snow = 1; wx.rain = 0; } else if (world.region(me.x, me.z).id === 'arctic' && !race) wx.snow = Math.max(wx.snow, 0.35);
  U.wet.value += (wx.rain - U.wet.value) * Math.min(1, sdt * (wx.rain ? 0.12 : 0.03)); world.wet = U.wet.value; sky.city = clamp((700 - Math.hypot(me.x - (CITY.x0 + CITY.x1) / 2, me.z - (CITY.z0 + CITY.z1) / 2)) / 150); sky.update(hour, { cloud: wx.cloud, mist: wx.mist, dim: wx.dim }, aurora(), frozen ? dt : dt);
  if (wx.rain && weather === 'rain' && Math.random() < dt * 0.05) sky.u.uFlash.value = 1.2;
  if (me.impact > 3) { sound.thud(me.impact); shake = Math.min(1, shake + me.impact * 0.05); if (me.onRail || me.impact > 6) effects.sparks(me, Math.min(26, 4 + me.impact)); } me.impact = 0;
  model.update(me, dt, { brake: c.brake > 0 && me.forward > 1 }); model.root.visible = camMode !== 2 || !DRIVING.includes(state); if (!frozen) effects.emit(me, dt);
  if (race) race.cars.filter((k) => k !== me).forEach((k, i) => { const v = rivals[i]; if (!v) return; v.root.visible = !k.gone; if (k.gone) return; v.update(k, dt, { brake: k.braking }); k.impact = 0; if (!frozen) effects.emit(k, dt); });
  if (palModel) { palModel.root.visible = together() && !!pal.net && !race; if (palModel.root.visible) { palModel.update(pal, dt, { brake: pal.braking }); pal.impact = 0; if (Math.hypot(pal.x - me.x, pal.z - me.z) < 200) effects.emit(pal, dt); } }
  me.braking = c.brake > 0 && me.forward > 1; netFrame(dt);
  roam.group.visible = !race && !['menu', 'online', 'garage', 'events', 'settings', 'results'].includes(state); const cam = G.camera; placeCamera(dt); U.cam.value.copy(cam.position);
  trafficModels.forEach((m, i) => { const k = traffic.cars[i]; m.root.visible = !race && Math.hypot(k.x - cam.position.x, k.z - cam.position.z) < 420; if (m.root.visible) m.update(k, dt); });
  hideFar(cam.position); places.update(sdt); terrain.update(cam.position); plants.update(cam.position); city.update(cam.position); lights(dt); effects.update(sdt, sky, wx, me); G.csm.updateFrustums(); G.csm.update(); post.base = Math.min(me.y, 60) - 4; post.render(sky, frozen ? 0 : dt, clamp((me.speed - 25) / 60) * (DRIVING.includes(state) ? 1 : 0)); if (DRIVING.includes(state)) hud(dt);
  sound.update(me, c.throttle, DRIVING.includes(state), wx.rain * (state === 'pause' ? 0 : 1));
}

function resize() { const w = innerWidth, h = innerHeight, r = G.renderer; r.setSize(w, h, false); G.camera.aspect = w / h; G.camera.updateProjectionMatrix(); post.resize(r.domElement.width, r.domElement.height); G.csm.updateFrustums(); }
async function boot() {
  initCore($('#view'), QUALITY[save.quality] ? save.quality : 'high'); await step('Shaping the land', 8); world = new World(); sky = new Sky();
  poolLights = Array.from({ length: save.quality === 'low' ? 1 : 3 }, () => { const l = new THREE.PointLight(0xffffff, 0, 34, 1.8); G.scene.add(l); return l; }); headlight = new THREE.SpotLight(0xfff1d6, 0, 130, 0.8, 0.9, 1.25); G.scene.add(headlight, headlight.target);
  await step('Laying ground', 22); terrain = await buildTerrain(world); await step('Paving roads', 38); const built = G.scene.children.length; buildRoads(world); joinStatic(built); await step('Growing forests', 50); plants = await buildPlants(world); places = buildPlaces(world); await step('Building Tokyo', 66); city = await buildCity(world);
  await step('Fuelling cars', 80); effects = new Effects(); post = new Post(); post.motion = save.blur ? 1 : 0; maps = new Maps(world); roam = new Roam(world, save); traffic = new Traffic(world, save.quality === 'low' ? 26 : 56); wire(); await setCar(save.car); trafficModels = await Promise.all(traffic.cars.map((c) => makeVehicle(c.kind, c.color)));
  me = new Car(world, carById(save.car)); pal = new Car(world, CARS[0]); pal.friend = true; startSpot(); if (save.weather !== 'auto') weather = save.weather; resetCam(); resize(); addEventListener('resize', resize);
  await step('Warming up', 95); sky.update(hour, WEATHER[weather], 0, 100); placeCamera(0.016); frame(0.016); setState('menu'); $('#loading').hidden = true; const code = new URLSearchParams(location.search).get('room'); if (code) { open('online'); $('#roomcode').value = code.slice(0, 5).toUpperCase(); note('Enter your name, then press Join.'); $('#myname').focus(); } let last = performance.now(); if (!window.__hold) G.renderer.setAnimationLoop((t) => { const dt = clamp((t - last) / 1000, 0, 0.05); last = t; frame(dt); });
}
boot().catch((e) => { console.error(e); $('#loadtext').textContent = 'The game could not start: ' + e.message; });
if (import.meta.env.DEV) window.game = { net, get pal() { return pal; }, get friend() { return friend; }, open, answer, pickRace, G, U, save, frame, goRace, goRoam, travel, RACES, get me() { return me; }, get race() { return race; }, get state() { return state; }, get world() { return world; }, get post() { return post; }, set hour(h) { hour = h; }, set weather(w) { weather = w; nextWeather = 1e9; }, get model() { return model; }, get input() { return input; } };
// Development only: jump somewhere and settle, e.g. game.view('pass', 0.5, 17)
if (import.meta.env.DEV) window.game.view = async (road, f, h, w = 'clear', cam = 0) => { const r = world.net.byId[road], p = r.at(Math.round(f * r.n)); await goRoam({ x: p.x - p.rx * 2, z: p.z - p.rz * 2, h: p.angle, y: p.y + 0.5 }); camMode = cam; hour = h; weather = w; nextWeather = 1e9; me.vx = Math.sin(me.heading) * 25; me.vz = Math.cos(me.heading) * 25; sky.update(h, WEATHER[w], aurora(), 100); U.wet.value = WEATHER[w].rain; sky.refreshEnv(); post.exposure = 1.1; for (let i = 0; i < 6; i++) frame(0.016); post.exposure = 1.02 + U.night.value * 0.75 + Math.max(0, 1 - Math.abs(sky.elevation - 4) / 16) * 0.55; for (let i = 0; i < 6; i++) frame(0.016); return JSON.stringify({ ...post.stats, y: me.y, el: sky.elevation }); };
