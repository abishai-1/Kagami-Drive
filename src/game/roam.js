// Things to find while driving freely: race markers, speed cameras, lanterns and drift money.
import * as THREE from 'three';
import { G, U, instances } from '../render/core.js';
import { RACES, CITY } from '../world/layout.js';
import { DriftScore } from '../sim/race.js';
import { rng } from '../world/util.js';
import { toast, money } from './ui.js';

const COL = { tokyo: 0xff3b7f, pass: 0xff7a2f, arctic: 0x59d0ff, dirt: 0xe0a040, country: 0x7be05a, coast: 0x35e0c8, ridge: 0xd0e84a, airfield: 0xe8ecf2 };
export class Roam {
  constructor(world, save) {
    this.world = world; this.save = save; const { byId } = world.net;
    this.races = RACES.map((r, i) => { const road = byId[r.road], rt = r.reverse ? road.samples[road.n - 24] : road.at(road.closed ? 0 : 24); const back = r.reverse ? -1 : 1; return { def: r, x: rt.x + rt.rx * 0, z: rt.z, y: rt.y, h: rt.angle + (back < 0 ? Math.PI : 0), color: '#' + COL[r.region].toString(16).padStart(6, '0'), big: true }; });
    const ringMat = (c) => new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(c) }, uTime: U.time, uNight: U.night }, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 v; uniform vec3 c; uniform float uTime,uNight; void main(){ float a=pow(1.-v.y,2.)*(.5+.3*sin(v.y*30.-uTime*4.))*mix(1.1,.6,uNight); gl_FragColor=vec4(c*a*1.6,a); }' });
    this.group = new THREE.Group(); G.scene.add(this.group);
    for (const r of this.races) { const m = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 9, 40, 1, true), ringMat(COL[r.def.region])); m.position.set(r.x, r.y + 4.4, r.z); this.group.add(m); }
    // Speed cameras: [road, position along it, target km/h]
    this.traps = [['ring', 0.09, 230], ['ring', 0.42, 230], ['ring', 0.66, 220], ['expressway', 0.3, 250], ['expressway', 0.72, 240], ['pass', 0.12, 170], ['arctic', 0.3, 170], ['dirt', 0.05, 150], ['country', 0.03, 220], ['coast', 0.22, 230], ['coast', 0.7, 230], ['ridge', 0.45, 210], ['runway', 0.75, 280]].map(([id, f, kmh], i) => { const r = byId[id], p = r.at(Math.round(f * r.n)); return { i, x: p.x, y: p.y, z: p.z, p, half: r.half, kmh, color: '#ffffff', cool: 0 }; });
    const pole = new THREE.MeshStandardMaterial({ color: 0xffc21a, roughness: 0.5 }), poles = this.traps.flatMap((t) => [-1, 1].map((s) => ({ x: t.x + t.p.rx * (t.half + 2) * s, y: t.y - 0.4, z: t.z + t.p.rz * (t.half + 2) * s, r: t.p.angle }))); G.csm.setupMaterial(pole); instances(new THREE.BoxGeometry(0.3, 3.2, 0.3).translate(0, 1.6, 0), pole, poles); instances(new THREE.BoxGeometry(0.7, 0.6, 0.6).translate(0, 3.3, 0), pole, poles);
    // Paper lanterns hidden near roads.
    const rand = rng(77), roads = world.net.roads.filter((r) => !r.link && !r.bridge && !r.flat); this.lanterns = [];
    while (this.lanterns.length < 40) { const r = roads[Math.floor(rand() * roads.length)], p = r.at(Math.floor(rand() * r.n)), s = rand() < 0.5 ? -1 : 1, l = s * (r.half + (r.rail ? -1.5 : 4 + rand() * 9)), x = p.x + p.rx * l, z = p.z + p.rz * l, y = world.query(x, z, p.y + 1).y; if (y < 3 || world.solidsAt(x, z).some((o) => Math.hypot(o.x - x, o.z - z) < 4) || this.lanterns.some((q) => Math.hypot(q.x - x, q.z - z) < 260)) continue; this.lanterns.push({ i: this.lanterns.length, x, y, z, color: '#ff9d3c' }); }
    for (const l of this.lanterns) { l.mesh = new THREE.Mesh(new THREE.SphereGeometry(0.62, 14, 10).scale(1, 1.25, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 1.1, 0.25), toneMapped: false })); l.mesh.position.set(l.x, l.y + 1.3, l.z); l.mesh.visible = !save.lanterns.includes(l.i); this.group.add(l.mesh); }
    this.drift = new DriftScore();
  }
  get marks() { return [...this.races, ...this.lanterns.filter((l) => l.mesh.visible), ...this.traps]; }
  pay(n, why) { this.save.credits += Math.round(n); this.save.store(); toast(`${why}: +${money(n)}`); }
  update(car, dt, sound) {
    const { save } = this; this.near = this.races.find((r) => Math.hypot(r.x - car.x, r.z - car.z) < 7 && Math.abs(r.y - car.y) < 4) ?? null;
    for (const l of this.lanterns) { if (!l.mesh.visible) continue; l.mesh.position.y = l.y + 1.35 + Math.sin(U.time.value * 2 + l.i) * 0.15; if (Math.hypot(l.x - car.x, l.z - car.z) < 2.6 && Math.abs(l.y - car.y) < 3) { l.mesh.visible = false; save.lanterns.push(l.i); this.pay(1500, `Lantern ${save.lanterns.length} of ${this.lanterns.length}`); sound.tone(880, 0.3, { type: 'sine', to: 1320 }); if (save.lanterns.length === this.lanterns.length) this.pay(50000, 'All lanterns found'); } }
    for (const t of this.traps) { t.cool -= dt; if (t.cool > 0) continue; const dx = car.x - t.x, dz = car.z - t.z; if (Math.abs(dx * t.p.tx + dz * t.p.tz) < 2.5 && Math.abs(dx * t.p.rx + dz * t.p.rz) < t.half + 1.5 && Math.abs(car.y - t.y) < 3) { t.cool = 4; const v = car.speed * 3.6, best = save.traps[t.i] ?? 0; sound.tone(1600, 0.08); if (v > best + 1) { save.traps[t.i] = Math.round(v); this.pay(v >= t.kmh && best < t.kmh ? 3000 : 250, `Speed camera ${Math.round(v)} km/h${v >= t.kmh ? ', target beaten' : `, target ${t.kmh}`}`); } else toast(`Speed camera ${Math.round(v)} km/h, your best is ${best}`); } }
    const d = this.drift.update(car, dt); if (typeof d === 'number') this.pay(d / 12, `Drift ${d.toLocaleString('en-US')} points`); else if (d === 'lost') toast('Drift lost');
  }
}
export { CITY };
