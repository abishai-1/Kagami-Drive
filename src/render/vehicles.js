// Loads the converted cars, applies paint, glass and lights, and animates them.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { G, U, lit, loadGLB } from './core.js';
import { CARS } from '../sim/cars.js';

const cache = new Map(), flare = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.2, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
const shadowOnly = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
const load = (file) => { if (!cache.has(file)) cache.set(file, loadGLB(`/assets/cars/${file}.glb`).then((g) => { g.scene.updateMatrixWorld(true); return g.scene; })); return cache.get(file); };

function prepare(m, id) {
  const n = m.name.toLowerCase(); m = m.clone(); m.envMapIntensity = 1.15; if (m.transmission) { m.transmission = 0; m.thickness = 0; m.transparent = true; m.opacity = Math.min(m.opacity, 0.4); } // real transmission draws the whole scene again
  if (/glass|window|widnow|windscreen/.test(n) && !/chrome|trim/.test(n)) { const dark = /black/.test(n); return Object.assign(new THREE.MeshPhysicalMaterial({ name: m.name, color: 0x0a0f12, roughness: 0.03, metalness: 0, transparent: true, opacity: dark ? 0.95 : 0.62, envMapIntensity: 1.6 }), { side: THREE.DoubleSide }); }
  if (m.transparent && m.opacity < 0.05) m.opacity = 0.3;
  if (id === 'r32') { const look = { paint: [0x23272e, 0.3, 0.4], 'black plastic': [0x0d0e10, 0.6, 0], dummy: [0x14161a, 0.6, 0.2], exhaust: [0x9a9a9a, 0.25, 1], headlights: [0xdfe6ee, 0.05, 0.3] }; const l = look[n] ?? (/rim|wheel/.test(n) ? [0xb8bcc2, 0.25, 0.9] : /tire|tyre|rubber/.test(n) ? [0x111111, 0.9, 0] : /red|tail|brake/.test(n) ? [0x7a0a0a, 0.2, 0] : null); if (l) { m.color.set(l[0]); m.roughness = l[1]; m.metalness = l[2]; } }
  return m;
}
const isPaint = (n) => /paint|coat|carpaint|base_|_base|body_|exterior_mm_ext|material_00[12]|aston_martin|bodycolou?r|head_paint/i.test(n) && !/chassis|interior|trim|decal/i.test(n);

export async function makeVehicle(id, color = null, detail = 'lo') {
  const lo = await load(id + '_lo'), src = detail === 'hi' ? await load(id) : lo, spec = CARS.find((c) => c.id === id), mats = new Map(), root = new THREE.Group(), body = new THREE.Group(), wheels = [], proxy = [];
  root.rotation.order = 'YXZ'; root.add(body);
  const mat = (m) => { if (!mats.has(m)) { let k = prepare(m, id); if (isPaint(k.name)) { const p = new THREE.MeshPhysicalMaterial(); THREE.MeshStandardMaterial.prototype.copy.call(p, k); p.defines = { STANDARD: '', PHYSICAL: '' }; p.clearcoat = 1; p.clearcoatRoughness = 0.04; if (!p.map && !p.metalnessMap) { p.metalness = Math.min(0.55, p.metalness); p.roughness = Math.min(0.4, p.roughness); } p.userData.paint = true; k = p; } mats.set(m, lit(k, 'std')); } return mats.get(m); };
  for (const node of src.children) {
    const wheel = /^wheel(\d)/.exec(node.name), o = new THREE.Group();
    node.traverse((c) => { if (c.isMesh && !(id === 'p930' && /^coat/.test(c.material.name))) { const m = new THREE.Mesh(c.geometry, mat(c.material)); m.receiveShadow = true; o.add(m); } });
    if (wheel) { const pivot = new THREE.Group(); pivot.position.copy(node.position); o.position.set(0, 0, 0); pivot.add(o); root.add(pivot); wheels[+wheel[1]] = { pivot, spin: o, y: node.position.y, front: wheel[1] < 2, r: Math.max(0.2, node.position.y) }; } else { o.position.copy(node.position); o.quaternion.copy(node.quaternion); o.scale.copy(node.scale); body.add(o); }
  }
  if (spec?.paint && color !== null) recolor(color);
  function recolor(c) { if (!spec?.paint) return; const re = new RegExp(spec.paint, 'i'); for (const m of mats.values()) if (re.test(m.name) && !/chassis|interior|trim|glass/i.test(m.name)) m.color.set(c); }
  // One simple combined mesh casts the shadow instead of dozens of parts.
  const box = new THREE.Box3(); for (const node of lo.children) node.traverse((c) => { if (!c.isMesh) return; const g = new THREE.BufferGeometry(); g.setAttribute('position', c.geometry.attributes.position.clone()); g.setIndex(c.geometry.index ?? [...Array(c.geometry.attributes.position.count).keys()]); g.applyMatrix4(c.matrixWorld); if (g.attributes.position.array instanceof Float32Array) proxy.push(g); });
  const merged = mergeGeometries(proxy); merged.computeBoundingBox(); box.copy(merged.boundingBox); const sh = new THREE.Mesh(merged, shadowOnly); sh.castShadow = true; body.add(sh);
  const w = box.max.x * 0.68, zf = box.max.z, zb = box.min.z, big = id === 'truck' || id === 'van', hy = big ? 0.95 : box.max.y * 0.5;
  const mk = (x, y, z, c, s) => { const p = new THREE.Sprite(new THREE.SpriteMaterial({ map: flare, color: c, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false })); p.position.set(x, y, z); p.scale.setScalar(s); body.add(p); return p; };
  const heads = [-w, w].map((x) => mk(x, hy, zf - 0.02, 0xfff0d0, 1)), tails = [-w, w].map((x) => mk(x, hy * 1.12, zb - 0.06, 0xff1a10, 0.7));
  const flames = [-0.35, 0.35].map((x) => { const m = new THREE.Mesh(new THREE.ConeGeometry(0.09, 1.1, 8).rotateX(-Math.PI / 2).translate(0, 0, -0.5), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 1.6, 4), transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); m.position.set(x, 0.32, zb + 0.05); m.visible = false; body.add(m); return m; });
  G.scene.add(root);
  let pitch = 0, roll = 0, lastF = 0, drop = 0, vd = 0, tiltX = 0, tiltZ = 0;
  return { id, root, body, box, recolor, heads,
    update(car, dt, { brake = false, world = null } = {}) {
      root.position.set(car.x, car.y, car.z); sh.visible = root.position.distanceToSquared(U.cam.value) < 14400;
      const fx = Math.sin(car.heading), fz = Math.cos(car.heading), f = car.forward ?? car.v ?? 0, g = car.g;
      const sx = car.air > 0.1 ? tiltX * (1 - dt) - Math.max(-0.2, Math.min(0.25, car.vy * 0.006)) * dt * 3 : g ? -Math.atan(g.gx * fx + g.gz * fz) : -Math.atan(car.slope ?? 0), sz = car.air > 0.1 ? tiltZ : g ? Math.atan(g.gx * fz - g.gz * fx) : 0;
      tiltX = THREE.MathUtils.damp(tiltX, sx, 14, dt); tiltZ = THREE.MathUtils.damp(tiltZ, sz, 14, dt); root.rotation.set(tiltX, car.heading, tiltZ);
      const acc = dt > 0 ? (f - lastF) / dt : 0; lastF = f; const steer = car.steer ?? 0, sp = Math.abs(f);
      pitch = THREE.MathUtils.damp(pitch, THREE.MathUtils.clamp(-acc * 0.0016, -0.035, 0.045), 7, dt); roll = THREE.MathUtils.damp(roll, steer * Math.min(1, sp / 25) * -0.045, 7, dt);
      if (car.landed) { vd -= car.landed * 0.16; car.landed = 0; } vd += (-drop * 160 - vd * 13) * Math.min(dt, 0.02); drop = THREE.MathUtils.clamp(drop + vd * dt, -0.13, 0.08);
      const rough = g ? ({ grass: 1, dirt: 0.7, sand: 0.7, snow: 0.5, snowroad: 0.2 }[g.surface] ?? 0) * Math.min(1, sp / 18) : 0, t = U.time.value;
      body.rotation.set(pitch + Math.sin(t * 31) * 0.004 * rough, 0, -roll + Math.sin(t * 27) * 0.006 * rough); body.position.y = drop + Math.sin(t * 41) * 0.012 * rough;
      for (const k of wheels) { if (!k) continue; k.spin.rotation.x += (f * dt) / k.r; if (k.front) k.pivot.rotation.y = -steer * 0.42; k.pivot.position.y = k.y + Math.sin(t * 37 + k.pivot.position.x * 9 + k.pivot.position.z) * 0.02 * rough; }
      const n = U.night.value, cam = U.cam.value, cx = cam.x - car.x, cz = cam.z - car.z, front = (cx * fx + cz * fz) / (Math.hypot(cx, cz) + 0.01), fo = THREE.MathUtils.smoothstep(front, 0, 0.5), bo = THREE.MathUtils.smoothstep(-front, 0, 0.5); heads.forEach((s) => { s.visible = fo > 0; s.material.opacity = Math.max(n, 0.1) * fo; s.scale.setScalar(0.5 + n * 0.9); }); tails.forEach((s) => { s.visible = bo > 0; s.material.opacity = (brake ? 0.9 : n * 0.4) * bo; s.scale.setScalar(brake ? 0.8 : 0.45); });
      for (const m of flames) { m.visible = !!car.boosting; if (m.visible) m.scale.set(1, 1, 0.7 + Math.random() * 0.6); }
    },
    materials: [...mats.values()],
    dispose() { G.scene.remove(root); merged.dispose(); },
  };
}
