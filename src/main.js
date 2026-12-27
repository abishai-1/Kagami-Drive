import * as THREE from 'three';
import { World } from './world/world.js';
import { REGIONS } from './world/layout.js';
import { clamp, lerp } from './world/util.js';
import { Car, Race, Traffic } from './sim/race.js';
import { collide } from './sim/car.js';
import { CARS, carById } from './sim/cars.js';
import { initCore, G, U, QUALITY, joinStatic } from './render/core.js';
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
import { $, fmt, nth, money, toast, message, Maps, raceCard, RACES } from './game/ui.js';
import { Roam } from './game/roam.js';

const KEY = 'kagami.save', PAINTS = [0xc9ccd1, 0x15171b, 0xe9eaec, 0xa8120f, 0x12449c, 0xd8a400, 0x0f6b45, 0x5b2a9a, 0xd3541a, 0x2f8fa8];
const save = Object.assign({ credits: 15000, owned: ['rx7', 'r32', 'ironhowl'], car: 'rx7', paint: {}, best: {}, lanterns: [], traps: {}, quality: 'high', difficulty: 'medium', blur: true, sound: true, weather: 'auto' }, (() => { try { return JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { return {}; } })());
save.store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* storage blocked */ } };

const step = async (text, pct) => { $('#loadtext').textContent = text; $('#loading .bar i').style.width = pct + '%'; await new Promise((r) => setTimeout(r, 20)); };
const NONE = { throttle: 0, brake: 0, steer: 0, drift: false, boost: false };
let world, sky, terrain, plants, city, effects, post, maps, roam, traffic, trafficModels = [], poolLights = [], headlight;
let state = 'loading', back = 'menu', race = null, me, model, rivals = [], input, sound = new Sound(), camMode = 0, camH = 0, camY = 0, shake = 0, hour = 16.8, clockRate = 24 / 720, weather = 'clear', nextWeather = 150, countdown = 0, endIn = 0, tableIn = 0, regionNow = '', gen = 0, garageIndex = 0, shown = null, photo = null, orbit = 0, lampIn = 0;
sound.muted = !save.sound;

const SCREENS = ['menu', 'events', 'garage', 'settings', 'map', 'pause', 'results'];
const DRIVING = ['roam', 'countdown', 'racing'];
function setState(s) {
  state = s; for (const k of SCREENS) $('#' + k).hidden = k !== s; $('#hud').hidden = !DRIVING.includes(s); $('#photo').hidden = s !== 'photo'; $('#message').hidden = !DRIVING.includes(s);
  if (DRIVING.includes(s)) { document.body.dataset.drive = '1'; document.activeElement?.blur(); } else { delete document.body.dataset.drive; $('#' + s + ' button')?.focus(); }
  document.querySelectorAll('.wallet').forEach((e) => (e.textContent = `${money(save.credits)}, ${save.owned.length} of ${CARS.length} cars`));
}

async function setCar(id) { const mine = ++gen, m = await makeVehicle(id, save.paint[id] ?? (carById(id).paint ? PAINTS[id === 'rx7' ? 3 : 0] : null), 'hi'); if (mine !== gen) { m.dispose(); return false; } model?.dispose(); model = m; shown = id; return true; }
function clearRace() { rivals.forEach((r) => r.dispose()); rivals = []; race = null; }

async function goRoam(at) {
  sound.start(); clearRace(); if (shown !== save.car) await setCar(save.car);
  const old = me; me = new Car(world, carById(save.car)); const p = at ?? (old && !old.route ? old : null);
  if (p) me.put(p.x, p.z, p.h ?? p.heading, p.y); else { const s = world.net.byId.ring.nearest(-160, 645); me.put(s.x + s.rx * -3, s.z + s.rz * -3, s.angle, s.y); }
  roam.drift.drop(); roam.group.visible = true; effects.clear(); resetCam(); $('#place').hidden = $('#times').hidden = true; $('#roaminfo').hidden = false; $('#prompt').hidden = true; setState('roam');
}
async function goRace(def) {
  sound.start(); clearRace(); await step('Getting the cars ready', 60); $('#loading').hidden = false;
  if (shown !== save.car) await setCar(save.car);
  race = new Race(world, def, { difficulty: save.difficulty, spec: carById(save.car) }); me = race.player;
  rivals = await Promise.all(race.cars.filter((c) => c !== me).map((c) => makeVehicle(c.spec.id, c.color)));
  hour = def.hour; weather = def.weather; sky.update(hour, WEATHER[weather], aurora(), 100); U.wet.value = world.wet = WEATHER[weather].rain; sky.refreshEnv();
  roam.group.visible = false; effects.clear(); resetCam(); countdown = 3.9; message(def.name, 0, true); $('#place').hidden = race.cars.length < 2; $('#times').hidden = false; $('#roaminfo').hidden = true; $('#prompt').hidden = true; setState('countdown'); $('#loading').hidden = true;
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
  if (s === 'map') { maps.big(me, roam.marks); $('#travel').innerHTML = REGIONS.map((r) => `<button data-t="${r.id}">${r.name}</button>`).join('') + roam.races.map((r, i) => `<button data-t="${i}">${r.def.name}</button>`).join(''); }
  setState(s); if (s === 'garage') showGarage(CARS.findIndex((c) => c.id === save.car));
}
function travel(t) { const r = REGIONS.find((x) => x.id === t); if (r) t = roam.races.findIndex((x) => x.def.region === r.id && x.def.id !== 'tour'); const m = roam.races[+t], bx = Math.sin(m.h) * -14, bz = Math.cos(m.h) * -14; goRoam({ x: m.x + bx, z: m.z + bz, h: m.h, y: m.y + 0.5 }); }
async function go(a) {
  if (a === 'roam') goRoam(); else if (a === 'back') { if (state === 'garage' && shown !== save.car) await setCar(save.car); if (back === 'menu') setState('menu'); else setState(back); }
  else if (a === 'resume') setState(back); else if (a === 'restart') goRace(race.def); else if (a === 'toroam') { const p = me; goRoam({ x: p.x, z: p.z, h: p.heading, y: p.y }); }
  else if (a === 'quit') { clearRace(); if (me.route) { const p = me; me = new Car(world, carById(save.car)); me.put(p.x, p.z, p.heading, p.y); } setState('menu'); } else { if (state === 'menu') back = 'menu'; open(a); if (a === 'settings' && $('#pause').dataset.on) back = 'pause'; }
}
function pause() { if (DRIVING.includes(state)) { back = state; $('#restart').hidden = !race; $('#pause').dataset.on = '1'; setState('pause'); } else if (state === 'pause') { delete $('#pause').dataset.on; setState(back === 'pause' ? resumeTo() : back); } else if (state === 'map') setState('roam'); else if (state === 'photo') leavePhoto(); }
const resumeTo = () => (race ? (race.started ? 'racing' : 'countdown') : 'roam');
function leavePhoto() { setState(photo.from); photo = null; }

function wire() {
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; sound.start(); const d = b.dataset;
    if (d.go) { if (d.go === 'resume') { delete $('#pause').dataset.on; setState(resumeTo()); } else go(d.go); } else if (d.race) goRace(RACES.find((r) => r.id === d.race)); else if (d.t) travel(d.t);
    else if (d.p) { const c = CARS[garageIndex]; save.paint[c.id] = +d.p; save.store(); if (shown === c.id) model.recolor(+d.p); $('#paints').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); }
    else if (b.id === 'prev') showGarage(garageIndex - 1); else if (b.id === 'next') showGarage(garageIndex + 1);
    else if (b.id === 'pick') { const c = CARS[garageIndex]; if (!save.owned.includes(c.id)) { if (save.credits < c.price) return; save.credits -= c.price; save.owned.push(c.id); toast(`${c.name} added to your garage`); } save.car = c.id; save.store(); showGarage(garageIndex); setState('garage'); }
  });
  for (const k of ['quality', 'difficulty', 'weather']) $('#' + k).addEventListener('change', (e) => { save[k] = e.target.value; save.store(); if (k === 'quality') location.reload(); if (k === 'weather' && !race) weather = save.weather === 'auto' ? 'clear' : save.weather; });
  $('#hour').addEventListener('input', (e) => { if (!race) hour = +e.target.value; }); $('#blur').addEventListener('change', (e) => { save.blur = e.target.checked; post.motion = save.blur ? 1 : 0; save.store(); }); $('#sound').addEventListener('change', (e) => { if (e.target.checked === sound.muted) sound.toggleMute(); save.sound = !sound.muted; save.store(); });
  $('#bigmap').addEventListener('click', (e) => { const r = e.target.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width - 0.5) * 4096, z = ((e.clientY - r.top) / r.height - 0.5) * 4096; let b = 0, bd = 1e9; roam.races.forEach((m, i) => { const d = Math.hypot(m.x - x, m.z - z); if (d < bd) { bd = d; b = i; } }); if (bd < 320) travel(b); });
  input = new Input((code) => {
    if (code === 'KeyP' || code === 'Escape') pause(); if (code === 'KeyM') { sound.toggleMute(); save.sound = !sound.muted; toast(sound.muted ? 'Sound off' : 'Sound on'); }
    if (code === 'KeyC' && DRIVING.includes(state)) { camMode = (camMode + 1) % 4; resetCam(); } if (code === 'KeyR' && (state === 'roam' || (state === 'racing' && me.finishTime === null))) { me.reset(); resetCam(); }
    if (code === 'Tab') { if (state === 'roam') { back = 'roam'; open('map'); } else if (state === 'map') setState('roam'); } if (code === 'KeyT' && !race) hour = (hour + 2) % 24;
    if (code === 'KeyF') { if (state === 'photo') leavePhoto(); else if (DRIVING.includes(state)) { photo = { from: state, a: me.heading + 2.5, b: 0.18, d: 6.5 }; setState('photo'); } }
    if (code === 'Enter') { if (state === 'roam' && roam.near && me.speed < 12) goRace(roam.near.def); if (state === 'photo') { frame(0); $('#view').toBlob((b) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'kagami-drive.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }); } }
  });
  addEventListener('blur', () => { if (state === 'racing' || state === 'countdown') pause(); });
  const v = $('#view'); v.addEventListener('pointermove', (e) => { if (photo && e.buttons) { photo.a -= e.movementX * 0.006; photo.b = clamp(photo.b + e.movementY * 0.004, -0.05, 1.3); } else if (state === 'garage' && e.buttons) orbit += e.movementX * 0.008; }); v.addEventListener('wheel', (e) => { if (photo) photo.d = clamp(photo.d * (1 + Math.sign(e.deltaY) * 0.1), 2.6, 40); });
}

const aurora = () => (me ? clamp((1100 - Math.hypot(me.x + 1250, me.z + 850)) / 350) * (weather === 'clear' ? 1 : 0.3) : 0);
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
  const side = !DRIVING.includes(state) && ['menu', 'garage', 'events', 'settings', 'results'].includes(state) && innerWidth > 900; if (side) cam.setViewOffset(innerWidth, innerHeight, -innerWidth * 0.17, 0, innerWidth, innerHeight); else if (cam.view) cam.clearViewOffset();
  cam.updateProjectionMatrix(); cam.updateMatrixWorld();
}

function simulate(dt) {
  const c = state === 'racing' || state === 'roam' ? input.read() : { ...NONE, brake: state === 'countdown' ? 0 : 0 }, n = Math.max(1, Math.ceil(dt * 120)), h = dt / n;
  if (state === 'countdown') { const a = Math.ceil(countdown); countdown -= dt; const b = Math.ceil(countdown); if (b !== a && b > 0 && b < 4) { message(String(b)); sound.tone(440, 0.2); } if (countdown <= 0) { race.started = true; message('Go!', 0.9); sound.tone(880, 0.5); setState('racing'); } }
  for (let i = 0; i < n; i++) if (race) race.step(h, c); else if (state === 'roam') { me.step(h, c); traffic.step(h, [me]); } else traffic.step(h, [me]);
  if (race) { for (const e of race.events.splice(0)) { if (e.type === 'drift') { if (e.points !== 'lost') toast(`Drift ${e.points.toLocaleString('en-US')} points`); } else if (e.car === me) { if (e.type === 'lap') { message(`${me.lapsDone === race.laps - 1 ? 'Final lap' : 'Lap ' + (me.lapsDone + 1)}: ${fmt(e.lap)}`, 2.5, true); sound.tone(880, 0.25); } else finish(); } } if (state === 'racing' && me.finishTime !== null && (endIn -= dt) <= 0) { tableIn = 0; setState('results'); } }
  else if (state === 'roam') { roam.update(me, dt, sound); const m = roam.near, p = $('#prompt'); p.hidden = !m; if (m) p.textContent = me.speed < 12 ? `${m.def.name}: press Enter to race` : `${m.def.name}: slow down to enter`; const r = world.region(me.x, me.z); if (r.name !== regionNow) { regionNow = r.name; message(r.name, 2.6, true); } }
  if (me.splash) { me.splash = false; resetCam(); }
  if (state === 'results' && race && (tableIn -= dt) <= 0) { tableIn = 0.5; $('#results tbody').innerHTML = race.standings.map((k, i) => `<tr class="${k === me ? 'me' : ''}"><td>${i + 1}</td><td>${k.name}</td><td>${k.finishTime === null ? 'Racing' : fmt(k.finishTime)}</td><td>${fmt(k.bestLap)}</td></tr>`).join(''); }
  return c;
}
function finish() {
  const pos = race.standings.indexOf(me) + 1, prize = race.def.reward * ([1, 0.6, 0.4, 0.25, 0.15, 0.1][pos - 1] ?? 0.1) * { easy: 0.8, medium: 1, hard: 1.3 }[save.difficulty], drift = race.drift.total / 10; save.credits += Math.round(prize + drift); const old = save.best[race.def.id]; if (!old || me.finishTime < old) save.best[race.def.id] = me.finishTime; save.store();
  $('#headline').textContent = pos === 1 ? 'You won!' : `You finished ${pos}${nth(pos)}`; $('#earned').textContent = `Prize ${money(prize)}${drift > 1 ? `, drifting ${money(drift)}` : ''}${!old || me.finishTime < old ? '. New best time!' : ''}`; message('Finish!', 3); [523, 659, 784, 1047].forEach((f, i) => sound.tone(f, 0.3, { delay: i * 0.13 })); endIn = 2.8;
}

function lights(dt) {
  const n = U.night.value, on = n > 0.05; headlight.intensity = on ? 360 * n : 0; const fx = Math.sin(me.heading), fz = Math.cos(me.heading); headlight.position.set(me.x + fx * 1.6, me.y + 0.85, me.z + fz * 1.6); headlight.target.position.set(me.x + fx * 26, me.y - 0.4 + (me.g.gx * fx + me.g.gz * fz) * 24, me.z + fz * 26); headlight.target.updateMatrixWorld();
  if ((lampIn -= dt) <= 0) { lampIn = 0.12; const c = G.camera.position, ax = me.x + fx * 6, az = me.z + fz * 6, near = world.lamps.filter((l) => Math.abs(l.x - ax) < 50 && Math.abs(l.z - az) < 50 && Math.abs(l.y - me.y) < 14).sort((a, b) => Math.hypot(a.x - ax, a.z - az) - Math.hypot(b.x - ax, b.z - az)); poolLights.forEach((p, i) => { const l = near[i]; if (l) { p.position.set(l.x, l.y - 0.3, l.z); p.color.set(l.color); p.userData.f = clamp((48 - Math.hypot(l.x - ax, l.z - az)) / 14); } else p.userData.f = 0; }); } for (const p of poolLights) p.intensity = 95 * n * (p.userData.f ?? 0);
}

let hudIn = 0;
function hud(dt) {
  const d = race ? race.drift : roam.drift, box = $('#drift'); box.hidden = d.chain < 60; if (!box.hidden) { box.children[0].textContent = Math.round(d.chain).toLocaleString('en-US'); box.children[1].textContent = 'x' + d.multiplier; }
  $('#speed').textContent = Math.round(me.speed * 3.6); $('#gear').textContent = me.forward < -0.5 ? 'R' : sound.gear ?? 1; $('#rev i').style.transform = `scaleX(${clamp(sound.rpm ?? 0)})`; $('#meter i').style.transform = `scaleX(${me.boost})`; $('#meter').classList.toggle('on', me.boosting);
  if ((hudIn -= dt) > 0) return; hudIn = 0.05; maps.mini(me, race ? race.cars.filter((c) => c !== me) : traffic.cars, race ? [] : roam.marks, race?.route);
  if (race) { $('#laplabel').textContent = race.open ? 'Progress' : 'Lap'; const p = race.standings.indexOf(me) + 1; $('#place b').textContent = p; $('#place span').textContent = nth(p); $('#lap').textContent = race.open ? Math.round(clamp((me.dist - race.startAt) / (race.goal - race.startAt)) * 100) + '%' : `${Math.min(race.laps, me.lapsDone + 1)}/${race.laps}`; $('#time').textContent = fmt(me.finishTime ?? race.time); $('#best').textContent = fmt(save.best[race.def.id]); }
  else { $('#clock').textContent = `${String(Math.floor(hour)).padStart(2, '0')}:${String(Math.floor((hour % 1) * 60)).padStart(2, '0')}`; $('#credits').textContent = money(save.credits); }
}

function frame(dt) {
  const frozen = ['pause', 'map', 'photo'].includes(state) || (state === 'settings' && back === 'pause'), sdt = frozen ? 0 : dt; U.time.value += sdt; let c = NONE;
  if (!frozen) c = simulate(dt); else if (state === 'photo') { /* time can still be changed */ }
  if (!race || race.started) hour = (hour + sdt * clockRate * (race ? 0.4 : 1)) % 24;
  if (!race && save.weather === 'auto' && (nextWeather -= sdt) < 0) { nextWeather = 120 + Math.random() * 160; weather = ['clear', 'clear', 'clear', 'cloudy', 'rain', 'fog'][Math.floor(Math.random() * 6)]; }
  const wx = { ...WEATHER[weather] }; if (wx.rain && world.biomeAt(me.x, me.z)[0] > 110) { wx.snow = 1; wx.rain = 0; } else if (world.region(me.x, me.z).id === 'arctic' && !race) wx.snow = Math.max(wx.snow, 0.35);
  U.wet.value += (wx.rain - U.wet.value) * Math.min(1, sdt * (wx.rain ? 0.12 : 0.03)); world.wet = U.wet.value; sky.city = clamp((700 - Math.hypot(me.x - 1300, me.z - 110)) / 150); sky.update(hour, { cloud: wx.cloud, mist: wx.mist, dim: wx.dim }, aurora(), frozen ? dt : dt);
  if (wx.rain && weather === 'rain' && Math.random() < dt * 0.05) sky.u.uFlash.value = 1.2;
  if (me.impact > 3) { sound.thud(me.impact); shake = Math.min(1, shake + me.impact * 0.05); if (me.onRail || me.impact > 6) effects.sparks(me, Math.min(26, 4 + me.impact)); } me.impact = 0;
  model.update(me, dt, { brake: c.brake > 0 && me.forward > 1 }); model.root.visible = camMode !== 2 || !DRIVING.includes(state); if (!frozen) effects.emit(me, dt);
  if (race) race.cars.filter((k) => k !== me).forEach((k, i) => { rivals[i]?.update(k, dt); k.impact = 0; if (!frozen) effects.emit(k, dt); });
  roam.group.visible = !race && !['menu', 'garage', 'events', 'settings', 'results'].includes(state); const cam = G.camera; placeCamera(dt); U.cam.value.copy(cam.position);
  trafficModels.forEach((m, i) => { const k = traffic.cars[i]; m.root.visible = !race && Math.hypot(k.x - cam.position.x, k.z - cam.position.z) < 420; if (m.root.visible) m.update(k, dt); });
  terrain.update(cam.position); plants.update(cam.position); city.update(cam.position); lights(dt); effects.update(sdt, sky, wx, me); G.csm.updateFrustums(); G.csm.update(); post.base = Math.min(me.y, 60) - 4; post.render(sky, frozen ? 0 : dt, clamp((me.speed - 25) / 60) * (DRIVING.includes(state) ? 1 : 0)); if (DRIVING.includes(state)) hud(dt);
  sound.update(me, c.throttle, DRIVING.includes(state), wx.rain * (state === 'pause' ? 0 : 1));
}

function resize() { const w = innerWidth, h = innerHeight, r = G.renderer; r.setSize(w, h, false); G.camera.aspect = w / h; G.camera.updateProjectionMatrix(); post.resize(r.domElement.width, r.domElement.height); G.csm.updateFrustums(); }
async function boot() {
  initCore($('#view'), QUALITY[save.quality] ? save.quality : 'high'); await step('Shaping the land', 8); world = new World(); sky = new Sky();
  poolLights = Array.from({ length: save.quality === 'low' ? 1 : 3 }, () => { const l = new THREE.PointLight(0xffffff, 0, 34, 1.8); G.scene.add(l); return l; }); headlight = new THREE.SpotLight(0xfff1d6, 0, 130, 0.8, 0.9, 1.25); G.scene.add(headlight, headlight.target);
  await step('Laying ground', 22); terrain = await buildTerrain(world); await step('Paving roads', 38); const built = G.scene.children.length; buildRoads(world); joinStatic(built); await step('Growing forests', 50); plants = await buildPlants(world); await step('Building Tokyo', 66); city = await buildCity(world);
  await step('Fuelling cars', 80); effects = new Effects(); post = new Post(); post.motion = save.blur ? 1 : 0; maps = new Maps(world); roam = new Roam(world, save); traffic = new Traffic(world, save.quality === 'low' ? 16 : 34); wire(); await setCar(save.car); trafficModels = await Promise.all(traffic.cars.map((c) => makeVehicle(c.kind, c.color)));
  me = new Car(world, carById(save.car)); const s = world.net.byId.ring.nearest(-160, 645); me.put(s.x + s.rx * -3, s.z + s.rz * -3, s.angle, s.y); if (save.weather !== 'auto') weather = save.weather; resetCam(); resize(); addEventListener('resize', resize);
  await step('Warming up', 95); sky.update(hour, WEATHER[weather], 0, 100); placeCamera(0.016); frame(0.016); setState('menu'); $('#loading').hidden = true; let last = performance.now(); if (!window.__hold) G.renderer.setAnimationLoop((t) => { const dt = clamp((t - last) / 1000, 0, 0.05); last = t; frame(dt); });
}
boot().catch((e) => { console.error(e); $('#loadtext').textContent = 'The game could not start: ' + e.message; });
if (import.meta.env.DEV) window.game = { G, U, save, frame, goRace, goRoam, travel, RACES, get me() { return me; }, get race() { return race; }, get state() { return state; }, get world() { return world; }, get post() { return post; }, set hour(h) { hour = h; }, set weather(w) { weather = w; nextWeather = 1e9; }, get model() { return model; }, get input() { return input; } };
// Development only: jump somewhere and settle, e.g. game.view('pass', 0.5, 17)
if (import.meta.env.DEV) window.game.view = async (road, f, h, w = 'clear', cam = 0) => { const r = world.net.byId[road], p = r.at(Math.round(f * r.n)); await goRoam({ x: p.x - p.rx * 2, z: p.z - p.rz * 2, h: p.angle, y: p.y + 0.5 }); camMode = cam; hour = h; weather = w; nextWeather = 1e9; me.vx = Math.sin(me.heading) * 25; me.vz = Math.cos(me.heading) * 25; sky.update(h, WEATHER[w], aurora(), 100); U.wet.value = WEATHER[w].rain; sky.refreshEnv(); post.exposure = 1.1; for (let i = 0; i < 6; i++) frame(0.016); post.exposure = 1.02 + U.night.value * 0.75 + Math.max(0, 1 - Math.abs(sky.elevation - 4) / 16) * 0.55; for (let i = 0; i < 6; i++) frame(0.016); return JSON.stringify({ ...post.stats, y: me.y, el: sky.elevation }); };
