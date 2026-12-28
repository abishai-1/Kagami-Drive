import { RACES, REGIONS, CITY, SIZE } from '../world/layout.js';
import { N } from '../world/world.js';
export const $ = (s) => document.querySelector(s);
export const fmt = (t) => { if (t === null || t === undefined || !Number.isFinite(t)) return '–'; const c = Math.floor(t * 100); return `${Math.floor(c / 6000)}:${String(Math.floor(c / 100) % 60).padStart(2, '0')}.${String(c % 100).padStart(2, '0')}`; };
export const nth = (n) => ['st', 'nd', 'rd'][n - 1] ?? 'th';
export const money = (n) => Math.round(n).toLocaleString('en-US') + ' CR';
export function toast(text) { const d = document.createElement('div'); d.textContent = text; $('#toasts').append(d); setTimeout(() => d.remove(), 4200); while ($('#toasts').children.length > 4) $('#toasts').firstChild.remove(); }
let msgT; export function message(text, secs = 0, small = false) { const e = $('#message'); e.textContent = text; e.classList.toggle('small', small); clearTimeout(msgT); if (secs) msgT = setTimeout(() => (e.textContent = ''), secs * 1000); }

const ROADCOL = { country: '#fff', ring: '#ffd27a', pass: '#ff8a5c', arctic: '#bfe6ff', dirt: '#d9a566', expressway: '#8fd0ff', coast: '#7fe3c4', ridge: '#c9e36a', runway: '#c3c8d0', apron: '#c3c8d0' };
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export class Maps {
  constructor(world) {
    this.world = world; const c = (this.base = document.createElement('canvas')); c.width = c.height = 2048; const P = 2048, g = c.getContext('2d'), im = g.createImageData(P, P);
    for (let j = 0; j < P; j++) for (let i = 0; i < P; i++) { const q = j * N + i, h = world.height[q], b = world.biome, sh = Math.max(0.72, Math.min(1.25, 1 + (h - world.height[q + 1] + h - world.height[q + N]) * 0.05)), s = b[q * 4] / 255, f = b[q * 4 + 1] / 255;
      let r = 96, gr = 128, bl = 78; r += (62 - r) * f; gr += (98 - gr) * f; bl += (64 - bl) * f; r += (208 - r) * s; gr += (220 - gr) * s; bl += (232 - bl) * s; if (b[q * 4 + 3]) { r = 58; gr = 62; bl = 72; } if (h < 5.5 && s < 0.5 && !b[q * 4 + 3]) { r = 214; gr = 196; bl = 146; } if (h < 0) { const k = Math.max(0, 1 + h / 16) ** 1.5; r = 24 + 40 * k; gr = 66 + 92 * k; bl = 98 + 76 * k; } const o = (j * P + i) * 4, k = h < 0 ? 1 : sh; im.data[o] = r * k; im.data[o + 1] = gr * k; im.data[o + 2] = bl * k; im.data[o + 3] = 255; }
    g.putImageData(im, 0, 0); g.scale(P / SIZE, P / SIZE); g.translate(SIZE / 2, SIZE / 2); g.lineJoin = 'round';
    g.strokeStyle = '#8b93a3'; g.lineWidth = 12; for (const x of CITY.xs) { g.beginPath(); g.moveTo(x, CITY.z0); g.lineTo(x, CITY.z1); g.stroke(); } for (const z of CITY.zs) { g.beginPath(); g.moveTo(CITY.x0, z); g.lineTo(CITY.x1, z); g.stroke(); }
    for (const pass of [0, 1]) for (const r of world.net.roads) { if (r.flat) continue; g.strokeStyle = pass ? ROADCOL[r.id] ?? '#ddd' : '#0009'; const w = r.id === 'ring' ? 26 : r.style === 'runway' || r.style === 'apron' ? 40 : 20; g.lineWidth = pass ? w : w + 14; this.path(g, r); }
  }
  path(g, r) { g.beginPath(); r.samples.forEach((p, i) => i % 3 === 0 && g.lineTo(p.x, p.z)); if (r.closed) g.closePath(); g.stroke(); }
  mini(car, others, marks, route, night) {
    const c = $('#mini'), g = c.getContext('2d'), z = 0.62; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, 400, 400); g.save(); g.beginPath(); g.arc(200, 200, 198, 0, 7); g.clip(); g.fillStyle = '#16344a'; g.fillRect(0, 0, 400, 400);
    g.translate(200, 235); g.rotate(car.heading - Math.PI); g.scale(z, z); g.translate(-car.x, -car.z); g.drawImage(this.base, -SIZE / 2, -SIZE / 2, SIZE, SIZE);
    if (route) { g.strokeStyle = '#35c8ff'; g.lineWidth = 11; g.lineJoin = 'round'; this.path(g, route); }
    for (const m of marks) if (Math.hypot(m.x - car.x, m.z - car.z) < 420) { g.fillStyle = m.color; g.beginPath(); g.arc(m.x, m.z, m.big ? 14 : 8, 0, 7); g.fill(); }
    for (const o of others) { if (o.gone) continue; let x = o.x, z2 = o.z; if (o.friend) { const d = Math.hypot(x - car.x, z2 - car.z), m = 250; if (d > m) { x = car.x + (x - car.x) * m / d; z2 = car.z + (z2 - car.z) * m / d; } } g.fillStyle = o.friend ? '#35e0a0' : o.route ? '#ff5b3a' : '#d5dbe4'; g.beginPath(); g.arc(x, z2, o.friend ? 15 : o.route ? 11 : 6, 0, 7); g.fill(); if (o.friend) { g.strokeStyle = '#000'; g.lineWidth = 4; g.stroke(); } } g.restore();
    g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 3; g.beginPath(); g.moveTo(200, 216); g.lineTo(214, 250); g.lineTo(200, 242); g.lineTo(186, 250); g.closePath(); g.stroke(); g.fill();
  }
  big(car, marks, friend) {
    const c = $('#bigmap'), g = c.getContext('2d'), k = c.width / SIZE; g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(this.base, 0, 0, c.width, c.height); g.setTransform(k, 0, 0, k, c.width / 2, c.width / 2);
    g.textAlign = 'center'; g.lineJoin = 'round'; for (const r of REGIONS) { g.font = '700 170px "Segoe UI",sans-serif'; g.fillStyle = '#fff'; g.strokeStyle = '#0009'; g.lineWidth = 26; const y = { country: 760, tokyo: -330, coast: 3560, airfield: 2080, pass: -3180, ridge: -2260, dirt: 1500, arctic: -2350 }[r.id] ?? r.z; g.strokeText(r.name, r.x, y); g.fillText(r.name, r.x, y); }
    for (const m of marks) { g.fillStyle = m.color; g.strokeStyle = '#000'; g.lineWidth = 12; g.beginPath(); g.arc(m.x, m.z, m.big ? 58 : 24, 0, 7); g.fill(); g.stroke(); }
    const arrow = (c, fill, edge) => { g.save(); g.translate(c.x, c.z); g.rotate(Math.PI - c.heading); g.scale(2.3, 2.3); g.fillStyle = fill; g.strokeStyle = edge; g.lineWidth = 14; g.beginPath(); g.moveTo(0, -46); g.lineTo(32, 38); g.lineTo(0, 18); g.lineTo(-32, 38); g.closePath(); g.stroke(); g.fill(); g.restore(); };
    if (friend) { arrow(friend, '#35e0a0', '#06281c'); g.font = '700 130px "Segoe UI",sans-serif'; g.fillStyle = '#7ff5cb'; g.strokeStyle = '#000b'; g.lineWidth = 24; g.strokeText(friend.name, friend.x, friend.z - 130); g.fillText(friend.name, friend.x, friend.z - 130); }
    arrow(car, '#fff', '#e8472b');
  }
}
export const raceCard = (r, best) => `<b>${r.name}</b><span>${r.text}</span><span>${r.laps > 1 ? r.laps + ' laps' : r.reverse || r.drift ? 'Point to point' : '1 lap'}, wins ${money(r.reward)}</span><span>${best ? 'Best ' + fmt(best) : 'Not raced yet'}</span>`;
export { RACES };
