// Landmarks: the airfield, lighthouse, ridge windmills and coast palms. Positions come from world.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { G, U, lit, tex, canvasTex, instances, cells } from './core.js';

const std = (o) => lit(new THREE.MeshStandardMaterial(o), 'std');
const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const glow = (color, k) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), toneMapped: false });

function palmParts() {
  // Trunk leans and thins; fronds arch out and droop.
  const trunk = new THREE.CylinderGeometry(0.13, 0.24, 8, 7, 8).translate(0, 4, 0), p = trunk.attributes.position;
  for (let i = 0; i < p.count; i++) { const t = p.getY(i) / 8; p.setX(i, p.getX(i) + t * t * 1.1); }
  trunk.computeVertexNormals();
  const fronds = Array.from({ length: 15 }, (_, k) => {
    const g = new THREE.PlaneGeometry(3.9, 1.35, 8, 2).rotateX(-Math.PI / 2).translate(1.95, 0, 0), q = g.attributes.position, up = 0.95 - (k % 3) * 0.55;
    for (let i = 0; i < q.count; i++) { const x = q.getX(i), t = x / 3.9; q.setY(i, up * x * 0.55 - t * t * 2.7 - Math.abs(q.getZ(i)) * 0.35); q.setX(i, x * (1 - 0.18 * t)); }
    g.computeVertexNormals(); const n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, n.getX(i) * 0.4, 0.9, n.getZ(i) * 0.4);
    return g.rotateY((k * 2.399) % 6.283).translate(1.1, 7.95, 0);
  });
  return [trunk, mergeGeometries(fronds)];
}
const frondTex = () => canvasTex(512, 160, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  for (let i = 0; i < 62; i++) for (const s of [-1, 1]) { const x = 14 + i * 7.6, l = Math.sin(Math.min(1, (i + 6) / 34) * 1.57) * (1 - Math.max(0, i - 40) / 30) * 74, c = 95 + ((i * 37) % 40); g.strokeStyle = `rgb(${c * 0.62},${c},${c * 0.3})`; g.lineWidth = 4.6; g.beginPath(); g.moveTo(x, h / 2); g.quadraticCurveTo(x + 14, h / 2 + s * l * 0.6, x + 32, h / 2 + s * l); g.stroke(); }
  g.strokeStyle = '#8d8a45'; g.lineWidth = 5; g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w - 8, h / 2); g.stroke();
});

export function buildPlaces(world) {
  const T = '/assets/tex/', white = std({ color: 0xe4e6e8, roughness: 0.55 }), steel = std({ color: 0x8d99a3, roughness: 0.45, metalness: 0.6, side: THREE.DoubleSide }), dark = std({ color: 0x23282e, roughness: 0.7 }), glass = std({ color: 0x0c1a22, roughness: 0.06, metalness: 0.4 }), red = std({ color: 0xb3221b, roughness: 0.5 });
  const wall = std({ map: tex(T + 'concrete_layers_02/diff.jpg', true), roughness: 0.9 }), lampM = glow(0xffe3b0, 3), night = [];
  const add = (g, m, x, y, z, cast = true) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = cast; o.receiveShadow = true; G.scene.add(o); return o; };

  // Hangars with ribbed curved roofs, open towards the apron (+z).
  const ribs = 40, roof = new THREE.CylinderGeometry(24, 24, 32, ribs, 1, true, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2).scale(1, 0.55, 1), rn = roof.attributes.position;
  for (let i = 0; i < rn.count; i++) if (i % 2) rn.setY(i, rn.getY(i) * 0.985);
  roof.computeVertexNormals();
  const back = new THREE.CircleGeometry(23.8, 32, 0, Math.PI).scale(1, 0.55, 1).translate(0, 0, -15.6), sill = mergeGeometries([box(4, 9, 0.5, -20, 4.5, 15.7), box(4, 9, 0.5, 20, 4.5, 15.7), box(40, 1, 0.6, 0, 9.2, 15.7)]);
  instances(roof, steel, world.hangars, { cast: true }); instances(back, steel, world.hangars); instances(sill, white, world.hangars, { cast: true });
  instances(box(44, 0.1, 31, 0, 0.12, 0), wall, world.hangars); const strips = instances(mergeGeometries([-12, 0, 12].map((x) => box(0.3, 0.12, 24, x, 10, 0))), lampM, world.hangars, { receive: false }); night.push(strips);
  // Control tower.
  const t = world.tower; add(new THREE.CylinderGeometry(2.6, 3.4, 22, 12).translate(0, 11, 0), white, t.x, t.y, t.z); add(new THREE.CylinderGeometry(5.4, 4.2, 4, 10).translate(0, 24, 0), glass, t.x, t.y, t.z); add(new THREE.CylinderGeometry(5.9, 5.9, 0.6, 10).translate(0, 26.3, 0), white, t.x, t.y, t.z); add(new THREE.CylinderGeometry(0.08, 0.12, 9, 6).translate(0, 31, 0), dark, t.x, t.y, t.z); night.push(add(new THREE.SphereGeometry(0.35, 10, 8).translate(0, 35.6, 0), glow(0xff2a1a, 6), t.x, t.y, t.z, false));

  // Lighthouse with a turning beam.
  const l = world.lighthouse, at = (g, m, cast) => add(g, m, l.x, l.y, l.z, cast), ring = (y0, y1, m) => { const r = (y) => 4.4 - y * 0.07; at(new THREE.CylinderGeometry(r(y1), r(y0), y1 - y0, 28).translate(0, (y0 + y1) / 2, 0), m); };
  at(new THREE.CylinderGeometry(7, 8, 1.6, 28).translate(0, 0.4, 0), wall); ring(1, 8, white); ring(8, 14, red); ring(14, 20, white); ring(20, 26, red); at(new THREE.CylinderGeometry(3.7, 3.2, 0.7, 28).translate(0, 26.3, 0), dark); at(new THREE.CylinderGeometry(1.9, 1.9, 3.4, 12).translate(0, 28.4, 0), glass); at(new THREE.ConeGeometry(2.7, 2.2, 20).translate(0, 31.2, 0), red); at(box(11, 4.4, 7, 13, 2, 0), white); at(new THREE.ConeGeometry(7.4, 2.8, 4, 1).rotateY(Math.PI / 4).scale(1.1, 1, 0.75).translate(13, 5.6, 0), red); world.addSolid({ x: l.x + 13, z: l.z, hx: 5.5, hz: 3.5, top: l.y + 7 });
  const beamM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uNight: U.night }, vertexShader: 'varying float v; varying vec3 n,e; void main(){ v=uv.y; vec4 m=modelViewMatrix*vec4(position,1.); n=normalMatrix*normal; e=-m.xyz; gl_Position=projectionMatrix*m; }', fragmentShader: 'varying float v; varying vec3 n,e; uniform float uNight; void main(){ float f=abs(dot(normalize(n),normalize(e))); gl_FragColor=vec4(vec3(1.,.9,.7)*f*f*v*v*.5*uNight,1.); }' });
  const beam = new THREE.Group(); for (const a of [0, Math.PI]) beam.add(new THREE.Mesh(new THREE.CylinderGeometry(0.6, 17, 330, 20, 1, true).translate(0, -165, 0).rotateZ(Math.PI / 2 + 0.02).rotateY(a), beamM)); beam.position.set(l.x, l.y + 28.4, l.z); G.scene.add(beam); night.push(beam, at(new THREE.SphereGeometry(0.9, 12, 10).translate(0, 28.4, 0), glow(0xffe2a8, 14), false));

  // Windmills.
  const H = 62, blade = Array.from({ length: 3 }, (_, i) => { const g = new THREE.CylinderGeometry(0.16, 1.15, 29, 6, 6).scale(1, 1, 0.22).translate(0, 15.5, 0); return g.rotateZ((i * Math.PI * 2) / 3); }), rotorG = mergeGeometries([...blade, new THREE.SphereGeometry(1.5, 14, 10)]);
  instances(new THREE.CylinderGeometry(1.1, 2, H, 14).translate(0, H / 2, 0), white, world.windmills, { cast: true, far: 5500 }); instances(box(3, 3, 8, 0, H + 1, -1.5), white, world.windmills, { far: 5500 });
  const rotors = world.windmills.map((w, i) => { const m = add(rotorG, white, w.x, w.y + H + 1, w.z + 3.4); m.rotation.z = i * 1.3; return m; });
  night.push(instances(new THREE.SphereGeometry(0.45, 8, 6).translate(0, H + 3, -2), glow(0xff2211, 6), world.windmills, { receive: false, far: 4900 }));

  // Palms.
  const [trunk, crown] = palmParts(), bark = std({ map: tex(T + 'brown_mud_leaves_01/diff.jpg', true), color: 0xc0a88c, roughness: 0.95 }), leaf = std({ map: frondTex(), alphaTest: 0.4, roughness: 0.6, side: THREE.DoubleSide });
  for (const c of cells(world.palms, 500)) { instances(trunk, bark, c, { cast: true }); const m = instances(crown, leaf, c, { cast: true }); m.customDepthMaterial = new THREE.MeshDepthMaterial({ map: leaf.map, alphaTest: 0.4, depthPacking: THREE.RGBADepthPacking }); }
  return { update(dt) { for (const r of rotors) r.rotation.z -= dt * 0.9; beam.rotation.y += dt * 0.5; const on = U.night.value > 0.08; for (const m of night) if (m.isInstancedMesh) m.count = on ? m.instanceMatrix.count : 0; else m.visible = on; } };
}
