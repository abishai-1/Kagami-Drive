// Road surfaces with painted markings, barriers, kerbs, bridges, signs and street lights.
import * as THREE from 'three';
import { G, U, lit, swap, withWorldPos, tex, canvasTex, instances, cells } from './core.js';
import { CITY } from '../world/layout.js';

const T = '/assets/tex/';
// Strip following a road through a cross-section of [sideways, up] points.
export function strip(road, section, { from = 0, to = road.n, keep = null, color = null, y = 0 } = {}) {
  const pos = [], uv = [], ix = [], col = [], c = new THREE.Color(), m = section.length; let dist = [0];
  for (let k = 1; k < m; k++) dist.push(dist[k - 1] + Math.hypot(section[k][0] - section[k - 1][0], section[k][1] - section[k - 1][1]));
  const end = road.closed && to === road.n ? to : Math.min(to, road.n - 1); let prev = false;
  for (let i = from; i <= end; i++) {
    const p = road.at(i), ok = !keep || keep(p), b = pos.length / 3; if (color) c.set(color(i));
    for (let k = 0; k < m; k++) { const [l, h] = section[k]; pos.push(p.x + p.rx * l, p.y + h + y, p.z + p.rz * l); uv.push(section.flat ? l : dist[k], i * road.ds); if (color) col.push(c.r, c.g, c.b); }
    if (ok && prev) for (let k = 0; k < m - 1; k++) { const a = b - m + k, d = b + k; ix.push(a, a + 1, d, a + 1, d + 1, d); }
    prev = ok;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); if (color) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
const band = (a, b, n) => { const s = Array.from({ length: n + 1 }, (_, i) => [a + ((b - a) * i) / n, 0]); s.flat = true; return s; };
// Long meshes are cut up so hidden parts can be skipped.
function addStrip(road, section, mat, opt = {}, cast = false) {
  const L = 110; for (let a = 0; a < road.n - 1; a += L) { const g = strip(road, section, { ...opt, from: a, to: Math.min(road.n, a + L) }); if (!g.index.count) continue; const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.castShadow = cast; m.matrixAutoUpdate = false; G.scene.add(m); }
}

const MARK = {
  race: 'mk=line(abs(x)-(H-.45),.09);', highway: 'mk=max(line(abs(x)-(H-.7),.09),line(abs(x)-(H-.7)*.5,.07)*dash(12.,.4)); yl=line(abs(x)-.16,.06);',
  pass: 'mk=line(abs(x)-(H-.35),.075); yl=line(x,.075);', express: 'mk=max(line(abs(x)-(H-.6),.09),line(x,.07)*dash(12.,.5));', snow: '', dirt: '', apron: 'mk=line(abs(x)-(H-1.),.09);',
  coast: 'mk=line(abs(x)-(H-.6),.085); yl=line(x,.08)*dash(9.,.55);',
  runway: 'mk=max(line(abs(x)-(H-1.),.3),line(x,.3)*dash(50.,.6)); float en=min(vR.y,2150.-vR.y); mk=max(mk,step(12.,en)*step(en,48.)*step(2.,abs(x))*step(abs(x),H-3.)*step(.5,fract(abs(x)/3.4))); mk=max(mk,step(150.,en)*step(en,190.)*step(5.,abs(x))*step(abs(x),9.));',
};
export function roadMaterial(style, half, order) {
  const set = style === 'snow' ? 'asphalt_snow' : style === 'dirt' ? 'dirt_floor' : 'asphalt_02', loose = style === 'snow' || style === 'dirt';
  const m = new THREE.MeshStandardMaterial({ map: tex(`${T}${set}/diff.jpg`, true), normalMap: tex(`${T}${set}/nor.jpg`), roughnessMap: tex(`${T}${set}/arm.jpg`), roughness: 1, metalness: 0, polygonOffset: true, polygonOffsetFactor: -order, polygonOffsetUnits: -order * 2 });
  if (loose) { m.alphaTest = 0.5; m.normalScale.set(0.55, 0.55); }
  m.userData.key = style + half;
  return lit(m, 'road', (s) => {
    withWorldPos(s);
    s.vertexShader = 'varying vec2 vR;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvR = uv;');
    s.vertexShader = s.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv=uv*' + (loose ? '.16' : '.25') + '; vNormalMapUv=vMapUv; vRoughnessMapUv=vMapUv;');
    s.fragmentShader = `varying vec2 vR; float gWet; const float H=${half.toFixed(2)}; float line(float d,float w){float a=fwidth(d)+.001;return 1.-smoothstep(w,w+a,abs(d));} float dash(float p,float f){return step(fract(vR.y/p),f);}\n` + s.fragmentShader;
    swap(s, 'fragmentShader', '#include <map_fragment>', `#include <map_fragment>
      float x=vR.x, mk=0., yl=0., big=vn(vW.xz*.09), fine=vn(vW.xz*1.7);
      vec3 far2=texture2D(map,vMapUv*.23+.31).rgb; diffuseColor.rgb=mix(diffuseColor.rgb,far2,.4)*(.82+.36*big);
      ${loose ? `float rut=exp(-pow((abs(abs(x)-1.5)-.1)*1.7,2.)); diffuseColor.rgb*=1.-rut*${style === 'snow' ? '.22' : '.3'}; ${style === 'snow' ? 'diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.8,.86,.94),.45-.3*rut+.3*big);' : '{ float lu=dot(diffuseColor.rgb,vec3(.35,.5,.15)); diffuseColor.rgb=lu*mix(vec3(1.02,.76,.5),vec3(1.2,.98,.72),big)*1.05; }'}
        diffuseColor.a=smoothstep(H+.7,H-.5,abs(x)+(fine-.5)*2.);`
      : `diffuseColor.rgb*=.85; float tr=exp(-pow((abs(abs(x)-H*.45)-.75)*1.5,2.)); diffuseColor.rgb*=1.-.22*tr*(.5+big);
        float crack=smoothstep(.02,.0,abs(vn(vW.xz*.55)-.5))*smoothstep(.55,.8,big); diffuseColor.rgb*=1.-.45*crack;
        ${MARK[style]} float worn=smoothstep(.12,.5,fine+.25*big+.12); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.78),mk*worn*.9); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.85,.42,.04),yl*worn*.95);`}
      gWet=uWet*${loose ? '0.' : '1.'}; float pud=gWet*smoothstep(.5,.72,big*.75+fine*.25); diffuseColor.rgb*=1.-.45*gWet;`);
    swap(s, 'fragmentShader', '#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(max(roughnessFactor,' + (style === 'dirt' ? '.94' : '.45') + '),mix(.32,.04,pud),gWet);');
    swap(s, 'fragmentShader', '#include <normal_fragment_maps>', 'vec3 flatN=normal;\n#include <normal_fragment_maps>\nnormal=normalize(mix(normal,flatN,gWet*(.45+.55*pud)));');
  });
}

const metal = () => lit(new THREE.MeshStandardMaterial({ color: 0xb9bec4, roughness: 0.42, metalness: 0.75, side: THREE.DoubleSide }), 'std');
export function buildRoads(world) {
  const { net } = world, concrete = lit(new THREE.MeshStandardMaterial({ map: tex(T + 'concrete_layers_02/diff.jpg', true), roughness: 0.85, side: THREE.DoubleSide, color: 0xb8b8b8 }), 'std');
  concrete.map.repeat.set(0.25, 0.25);
  const painted = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide }), 'std'), steel = metal(), posts = [], lamps = [], reflect = [], signs = [], pillars = [], edgeLights = [];
  const at = (p, l, y = 0) => ({ x: p.x + p.rx * l, y: p.y + y, z: p.z + p.rz * l, r: p.angle });
  net.roads.forEach((r, order) => {
    if (r.style === 'none') return;
    const loose = r.style === 'dirt' || r.style === 'snow', w = r.half + (loose ? 0.8 : 0.35);
    addStrip(r, band(-w, w, 4), roadMaterial(r.style, r.half, r.link ? 1 : 2), { keep: (p) => !p.hidden, y: 0.01 });
    if (!r.bridge && !loose) for (const s of [-1, 1]) addStrip(r, s < 0 ? [[-w - 0.9, -0.9], [-w, 0]] : [[w, 0], [w + 0.9, -0.9]], concrete, { keep: (p) => !p.hidden });
    const L = (p) => p.railL, R = (p) => p.railR;
    if (r.style === 'pass' || r.style === 'highway') {
      if (r.rail) for (const [s, k] of [[-1, L], [1, R]]) {
        const o = (r.half + r.rail) * s, d = 0.07 * s; addStrip(r, [[o, 0.45], [o - d, 0.52], [o, 0.6], [o - d, 0.68], [o, 0.77]], steel, { keep: k }, true);
        r.samples.forEach((p, i) => { if (i % 2 === 0 && k(p)) { posts.push(at(p, o + 0.08 * s, 0.1)); if (i % 8 === 0) reflect.push({ ...at(p, o - 0.09 * s, 0.86), color: s < 0 ? 0xff8a1a : 0xffffff }); } });
      }
      r.samples.forEach((p, i) => { if (r.rail && i % 7 === 0 && Math.abs(p.curv) > (r.id === 'pass' ? 0.02 : 0.009)) signs.push({ ...at(p, -Math.sign(p.curv) * (r.half + 2), 0.3), r: p.angle + Math.PI, flip: p.curv < 0 }); });
    }
    if (r.style === 'race') for (const [s, k] of [[-1, L], [1, R]]) {
      const o = (r.half + r.rail) * s; addStrip(r, [[o, -0.4], [o, 0.75], [o + 0.35 * s, 0.75], [o + 0.35 * s, -0.4]], concrete, { keep: k }, true);
      addStrip(r, [[o - 0.012 * s, 0.4], [o - 0.012 * s, 0.76]], painted, { keep: k, color: (i) => (Math.floor(i / 4) % 2 ? 0x8a1111 : 0xc9c9c4) });
      addStrip(r, s < 0 ? [[-r.half - 0.95, 0], [-r.half - 0.1, 0.05]] : [[r.half + 0.1, 0.05], [r.half + 0.95, 0]], painted, { keep: (p) => k(p) && Math.abs(p.curv) > 0.004, color: (i) => (i % 2 ? 0x9c1513 : 0xc9c9c4) });
    }
    if (r.bridge) {
      const h = r.half + r.rail; addStrip(r, [[-h - 0.35, 0.95], [-h, 0.95], [-h, 0]], concrete, { keep: L }, true); addStrip(r, [[h, 0], [h, 0.95], [h + 0.35, 0.95]], concrete, { keep: R }, true);
      addStrip(r, [[h + 0.35, 0.95], [h + 0.35, -0.7], [r.half * 0.5, -1.5], [-r.half * 0.5, -1.5], [-h - 0.35, -0.7], [-h - 0.35, 0.95]], concrete, {}, true);
      r.samples.forEach((p, i) => { if (i % 18 !== 9) return; const g = world.inCity(p.x, p.z) ? CITY.y : Math.max(-14, world.ground(p.x, p.z)); if (p.y - g < 4) return;
        for (const s of [-1, 1]) { const q = at(p, s * (r.half + 2.4)); if (net.near(q.x, q.z, (n) => n.road !== r && n.y < p.y - 3 && Math.hypot(n.x - q.x, n.z - q.z) < n.road.half + 1.5)) return; pillars.push({ ...q, y: g, sy: p.y - 1.5 - g, sx: 1, sz: 1 }); world.addSolid({ x: q.x, z: q.z, r: 0.8, top: p.y - 2 }); }
        pillars.push({ ...at(p, 0, -2.1), sx: (r.half + 3.2) * 2 / 1.4, sy: 1.2, sz: 1 }); });
    }
    if (r.style === 'runway') r.samples.forEach((p, i) => { if (i % 25 === 0) for (const s of [-1, 1]) if (!net.near(p.x + p.rx * s * 22, p.z + p.rz * s * 22, (n) => n.road !== r && Math.hypot(n.x - p.x - p.rx * s * 22, n.z - p.z - p.rz * s * 22) < n.road.half)) edgeLights.push({ ...at(p, s * (r.half + 0.8), 0.25), color: i < 100 ? 0x33ff66 : i > r.n - 100 ? 0xff3322 : 0xfff2cc }); });
    const every = { highway: 34, express: 20, race: 44, pass: 48, snow: 64, coast: 48 }[r.style];
    if (every) r.samples.forEach((p, i) => { if (i % every || p.hidden || (r.link && i < 4)) return; const s = Math.floor(i / every) % 2 ? 1 : -1, l = s * (r.half + (r.bridge ? r.rail + 0.2 : r.rail ? r.rail + 0.8 : 2.2)), q = at(p, l, r.bridge ? 0.9 : -0.2);
      if (!r.bridge && net.near(q.x, q.z, (n) => n.road !== r && Math.hypot(n.x - q.x, n.z - q.z) < n.road.half + 1.5)) return; lamps.push({ ...q, r: p.angle + (s > 0 ? Math.PI : 0), ground: p.y, warm: r.style !== 'express' }); });
  });
  // City street lights at regular spots along each street.
  for (const x of CITY.xs) for (let z = CITY.z0 + 24; z < CITY.z1; z += 35) if (CITY.zs.every((q) => Math.abs(q - z) > 13)) for (const s of [-1, 1]) if ((Math.round(z / 35) + (s > 0)) % 2) lamps.push({ x: x + s * 10.5, y: CITY.y, z, r: s > 0 ? Math.PI : 0, ground: CITY.y, warm: false });
  for (const z of CITY.zs) for (let x = CITY.x0 + 24; x < CITY.x1; x += 35) if (CITY.xs.every((q) => Math.abs(q - x) > 13)) lamps.push({ x, y: CITY.y, z: z + 10.5, r: Math.PI / 2, ground: CITY.y, warm: false });
  const free = lamps.filter((l) => !net.near(l.x, l.z, (n) => n.road.bridge && l.ground < n.y - 4 && Math.hypot(n.x - l.x, n.z - l.z) < n.road.half + 1));
  for (const l of free) world.addSolid({ x: l.x, z: l.z, r: 0.12, top: l.y + 6 });

  const box = new THREE.BoxGeometry(1, 1, 1), dark = lit(new THREE.MeshStandardMaterial({ color: 0x5a6068, roughness: 0.5, metalness: 0.7 }), 'std');
  for (const c of cells(posts, 400)) instances(new THREE.BoxGeometry(0.1, 0.85, 0.14).translate(0, 0.25, 0), steel, c);
  for (const c of cells(pillars, 500)) instances(new THREE.BoxGeometry(1.4, 1, 1.6).translate(0, 0.5, 0), concrete, c, { cast: true });
  const glow = new THREE.MeshBasicMaterial({ toneMapped: false }); for (const c of cells(reflect, 500)) instances(new THREE.BoxGeometry(0.1, 0.1, 0.05), glow, c);
  instances(new THREE.SphereGeometry(0.22, 8, 6), glow, edgeLights, { far: 2500 });
  const chev = canvasTex(128, 128, (g) => { g.fillStyle = '#e8b200'; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#111'; g.lineWidth = 22; g.beginPath(); g.moveTo(42, 16); g.lineTo(88, 64); g.lineTo(42, 112); g.stroke(); });
  const chevM = lit(new THREE.MeshStandardMaterial({ map: chev, emissive: 0xffffff, emissiveMap: chev, emissiveIntensity: 0.12, side: THREE.DoubleSide }), 'std');
  instances(new THREE.PlaneGeometry(0.9, 0.9).translate(0, 1.5, 0), chevM, signs.map((s) => ({ ...s, sx: s.flip ? -1 : 1, sy: 1, sz: 1 })));
  instances(new THREE.CylinderGeometry(0.04, 0.04, 1.5, 6).translate(0, 0.7, -0.04), dark, signs);

  // Lamp posts: arm points along local +X.
  const pole = [new THREE.CylinderGeometry(0.07, 0.11, 7.6, 7).translate(0, 3.8, 0), new THREE.CylinderGeometry(0.045, 0.06, 2.3, 6).rotateZ(-1.4).translate(1.1, 7.75, 0)], head = new THREE.BoxGeometry(0.85, 0.09, 0.3).translate(2.3, 7.92, 0);
  const headM = new THREE.MeshBasicMaterial({ toneMapped: false }); headM.onBeforeCompile = (s) => { s.uniforms.uNight = U.night; s.fragmentShader = 'uniform float uNight;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb=mix(vec3(.35),diffuseColor.rgb*7.,uNight);'); };
  const pool = new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12 });
  pool.onBeforeCompile = (s) => { s.uniforms.uNight = U.night; s.uniforms.uWet = U.wet; s.vertexShader = 'varying vec2 vP;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvP=position.xz/9.;'); s.fragmentShader = 'varying vec2 vP; uniform float uNight,uWet;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nfloat q=max(0.,1.-length(vP)); diffuseColor.rgb*=q*q*(.16+.1*uWet)*uNight;'); };
  const halo = new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  halo.onBeforeCompile = (s) => { s.uniforms.uNight = U.night; s.vertexShader = 'varying vec2 vP;\n' + s.vertexShader.replace('#include <project_vertex>', 'vP=position.xy; vec4 mvPosition=modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.); mvPosition.xy+=position.xy*1.7; gl_Position=projectionMatrix*mvPosition;'); s.fragmentShader = 'varying vec2 vP; uniform float uNight;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nfloat q=max(0.,1.-length(vP)); diffuseColor.rgb*=q*q*q*.9*uNight;'); };
  for (const l of free) l.color = l.warm ? 0xffb066 : 0xcfe0ff;
  for (const c of cells(free, 420)) {
    for (const g of pole) instances(g, dark, c.map((l) => ({ ...l, color: undefined })), { cast: g === pole[0] });
    instances(head, headM, c, { receive: false });
    const tip = c.map((l) => ({ ...l, x: l.x + Math.cos(l.r) * 3.2, z: l.z - Math.sin(l.r) * 3.2, y: l.ground + 0.05 })); instances(new THREE.PlaneGeometry(18, 18).rotateX(-Math.PI / 2), pool, tip, { receive: false, far: 900 });
    instances(new THREE.PlaneGeometry(2, 2), halo, c.map((l) => ({ ...l, x: l.x + Math.cos(l.r) * 2.3, z: l.z - Math.sin(l.r) * 2.3, y: l.y + 7.8 })), { receive: false, far: 2200 });
  }
  world.lamps = free.map((l) => ({ x: l.x + Math.cos(l.r) * 2.3, y: l.y + 7.6, z: l.z - Math.sin(l.r) * 2.3, color: l.color }));
}
