import { RACES, REGIONS, CITY, SIZE } from '../world/layout.js';
import { N } from '../world/world.js';
export const $ = (s) => document.querySelector(s);
export const fmt = (t) => { if (t === null || t === undefined || !Number.isFinite(t)) return '–'; const c = Math.floor(t * 100); return `${Math.floor(c / 6000)}:${String(Math.floor(c / 100) % 60).padStart(2, '0')}.${String(c % 100).padStart(2, '0')}`; };
export const nth = (n) => ['st', 'nd', 'rd'][n - 1] ?? 'th';
export const money = (n) => Math.round(n).toLocaleString('en-US') + ' CR';
export function toast(text) { const d = document.createElement('div'); d.textContent = text; $('#toasts').append(d); setTimeout(() => d.remove(), 4200); while ($('#toasts').children.length > 4) $('#toasts').firstChild.remove(); }
let msgT; export function message(text, secs = 0, small = false) { const e = $('#message'); e.textContent = text; e.classList.toggle('small', small); clearTimeout(msgT); if (secs) msgT = setTimeout(() => (e.textContent = ''), secs * 1000); }

const ROADCOL = { country: '#fff', ring: '#ffd27a', pass: '#ff8a5c', arctic: '#bfe6ff', dirt: '#d9a566', expressway: '#8fd0ff' };
export class Maps {
  constructor(world) {
    this.world = world; const c = (this.base = document.createElement('canvas')); c.width = c.height = 1024; const g = c.getContext('2d'), im = g.createImageData(1024, 1024);
    for (let j = 0; j < 1024; j++) for (let i = 0; i < 1024; i++) { const q = j * N + i, h = world.height[q], b = world.biome, sh = Math.max(0.55, Math.min(1.4, 1 + (h - world.height[q + 1] + h - world.height[q + N]) * 0.09)), s = b[q * 4] / 255, f = b[q * 4 + 1] / 255;
      let r = 74, gr = 98, bl = 58; r += (40 - r) * f; gr += (66 - gr) * f; bl += (42 - bl) * f; r += (208 - r) * s; gr += (220 - gr) * s; bl += (232 - bl) * s; if (b[q * 4 + 3]) { r = 58; gr = 62; bl = 72; } if (h < 0) { r = 22; gr = 52; bl = 74; } const o = (j * 1024 + i) * 4; im.data[o] = r * sh; im.data[o + 1] = gr * sh; im.data[o + 2] = bl * sh; im.data[o + 3] = 255; }
    g.putImageData(im, 0, 0); g.scale(1024 / SIZE, 1024 / SIZE); g.translate(SIZE / 2, SIZE / 2); g.lineJoin = 'round';
    g.strokeStyle = '#8b93a3'; g.lineWidth = 12; for (const x of CITY.xs) { g.beginPath(); g.moveTo(x, CITY.z0); g.lineTo(x, CITY.z1); g.stroke(); } for (const z of CITY.zs) { g.beginPath(); g.moveTo(CITY.x0, z); g.lineTo(CITY.x1, z); g.stroke(); }
    for (const pass of [0, 1]) for (const r of world.net.roads) { if (r.flat) continue; g.strokeStyle = pass ? ROADCOL[r.id] ?? '#ddd' : '#0009'; g.lineWidth = pass ? 14 : 26; this.path(g, r); }
  }
  path(g, r) { g.beginPath(); r.samples.forEach((p, i) => i % 3 === 0 && g.lineTo(p.x, p.z)); if (r.closed) g.closePath(); g.stroke(); }
  mini(car, others, marks, route, night) {
    const c = $('#mini'), g = c.getContext('2d'), z = 0.62; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, 400, 400); g.save(); g.beginPath(); g.arc(200, 200, 198, 0, 7); g.clip(); g.fillStyle = '#16344a'; g.fillRect(0, 0, 400, 400);
    g.translate(200, 235); g.rotate(car.heading - Math.PI); g.scale(z, z); g.translate(-car.x, -car.z); g.drawImage(this.base, -SIZE / 2, -SIZE / 2, SIZE, SIZE);
    if (route) { g.strokeStyle = '#35c8ff'; g.lineWidth = 11; g.lineJoin = 'round'; this.path(g, route); }
    for (const m of marks) if (Math.hypot(m.x - car.x, m.z - car.z) < 420) { g.fillStyle = m.color; g.beginPath(); g.arc(m.x, m.z, m.big ? 14 : 8, 0, 7); g.fill(); }
    for (const o of others) { g.fillStyle = o.route ? '#ff5b3a' : '#d5dbe4'; g.beginPath(); g.arc(o.x, o.z, o.route ? 11 : 6, 0, 7); g.fill(); } g.restore();
    g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 3; g.beginPath(); g.moveTo(200, 216); g.lineTo(214, 250); g.lineTo(200, 242); g.lineTo(186, 250); g.closePath(); g.stroke(); g.fill();
  }
  big(car, marks) {
    const c = $('#bigmap'), g = c.getContext('2d'), k = c.width / SIZE; g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(this.base, 0, 0, c.width, c.height); g.setTransform(k, 0, 0, k, c.width / 2, c.width / 2);
    g.textAlign = 'center'; g.lineJoin = 'round'; for (const r of REGIONS) { g.font = '800 92px "Segoe UI",sans-serif'; g.fillStyle = '#fff'; g.strokeStyle = '#000b'; g.lineWidth = 16; const y = r.id === 'country' ? 40 : r.id === 'tokyo' ? -540 : r.z; g.strokeText(r.name, r.x, y); g.fillText(r.name, r.x, y); }
    for (const m of marks) { g.fillStyle = m.color; g.strokeStyle = '#000'; g.lineWidth = 5; g.beginPath(); g.arc(m.x, m.z, m.big ? 26 : 13, 0, 7); g.fill(); g.stroke(); }
    g.save(); g.translate(car.x, car.z); g.rotate(Math.PI - car.heading); g.fillStyle = '#fff'; g.strokeStyle = '#e8472b'; g.lineWidth = 12; g.beginPath(); g.moveTo(0, -46); g.lineTo(32, 38); g.lineTo(0, 18); g.lineTo(-32, 38); g.closePath(); g.stroke(); g.fill(); g.restore();
  }
}
export const raceCard = (r, best) => `<b>${r.name}</b><span>${r.text}</span><span>${r.laps > 1 ? r.laps + ' laps' : r.reverse || r.drift ? 'Point to point' : '1 lap'}, wins ${money(r.reward)}</span><span>${best ? 'Best ' + fmt(best) : 'Not raced yet'}</span>`;
export { RACES };
