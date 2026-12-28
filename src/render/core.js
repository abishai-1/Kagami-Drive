// Shared renderer state, texture loading, and materials that receive the cascaded shadows.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CSM } from 'three/addons/csm/CSM.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const U = { time: { value: 0 }, night: { value: 0 }, wet: { value: 0 }, cam: { value: new THREE.Vector3() } };
export const QUALITY = {
  low: { ratio: 0.7, msaa: 0, cascades: 2, shadow: 1024, grass: 0, trees: 55, volumetric: 10, ao: false },
  medium: { ratio: 0.85, msaa: 2, cascades: 3, shadow: 1536, grass: 14000, trees: 75, volumetric: 16, ao: true },
  high: { ratio: 1, msaa: 4, cascades: 3, shadow: 2048, grass: 30000, trees: 105, volumetric: 24, ao: true },
};
export const G = { far: [] };

export function initCore(canvas, quality) {
  const q = QUALITY[quality], renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.25) * q.ratio);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.info.autoReset = false;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(65, 1, 0.25, 6000);
  const csm = new CSM({ parent: scene, camera, cascades: q.cascades, maxFar: 260, mode: 'custom', shadowMapSize: q.shadow, shadowBias: -0.00025, lightMargin: 160, lightNear: 1, lightFar: 900,
    customSplitsCallback: (n, near, far, out) => { (n === 2 ? [0.12, 1] : [0.06, 0.25, 1]).forEach((v) => out.push(v)); } });
  csm.lights.forEach((l, i) => { l.shadow.normalBias = [0.03, 0.09, 0.3][i]; });
  Object.assign(G, { renderer, scene, camera, csm, q, quality });
  return G;
}

// Register a material for shadows and optionally patch its shader.
export function lit(material, name = '', patch = null) {
  if (material.userData.lit) return material;
  G.csm.setupMaterial(material);
  const base = material.onBeforeCompile;
  material.onBeforeCompile = (s, r) => { base(s, r); Object.assign(s.uniforms, { uTime: U.time, uNight: U.night, uWet: U.wet, uCam: U.cam }); patch?.(s); };
  material.customProgramCacheKey = () => name + '|' + (material.userData.key ?? '');
  material.userData.lit = true;
  return material;
}
export const COMMON = 'uniform float uTime,uNight,uWet; uniform vec3 uCam;\nfloat h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}\nfloat vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+1.),f.x),f.y);}\n';
// Adds a world-position varying called vW.
export function withWorldPos(s) {
  s.vertexShader = 'varying vec3 vW;\n' + s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
  { vec4 w = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  w = instanceMatrix * w;
  #endif
  vW = (modelMatrix * w).xyz; }`);
  s.fragmentShader = COMMON + 'varying vec3 vW;\n' + s.fragmentShader;
}
export const swap = (s, stage, a, b) => { if (!s[stage].includes(a)) throw new Error('shader hook missing: ' + a); s[stage] = s[stage].replace(a, b); };

const texLoader = new THREE.TextureLoader(), gltf = new GLTFLoader();
export function tex(url, srgb = false) {
  const t = texLoader.load(url); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}
export const loadGLB = (url) => gltf.loadAsync(url);

// Several textures of one size stacked into a single texture array.
export async function textureArray(urls, srgb, size = 1024) {
  const data = new Uint8Array(size * size * 4 * urls.length), c = new OffscreenCanvas(size, size), g = c.getContext('2d', { willReadFrequently: true });
  const imgs = await Promise.all(urls.map(async (u) => createImageBitmap(await (await fetch(u)).blob(), { colorSpaceConversion: 'none' })));
  imgs.forEach((im, i) => { g.drawImage(im, 0, 0, size, size); data.set(g.getImageData(0, 0, size, size).data, size * size * 4 * i); im.close(); });
  const t = new THREE.DataArrayTexture(data, size, size, urls.length);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 6; t.needsUpdate = true;
  return t;
}
export function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}
// Many copies of a geometry from a list of { x, y, z, r, s | sx,sy,sz, color }.
export function instances(geo, mat, list, { cast = false, receive = true, tilt = false, far = 0 } = {}) {
  const m = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length)), d = new THREE.Object3D(), c = new THREE.Color(); d.rotation.order = 'YXZ';
  let big = 0;
  list.forEach((p, i) => {
    big = Math.max(big, p.sx ?? p.s ?? 1, p.sy ?? p.s ?? 1, p.sz ?? p.s ?? 1);
    d.position.set(p.x, p.y, p.z); d.rotation.set(tilt ? p.tilt ?? 0 : 0, p.r ?? 0, 0); d.scale.set(p.sx ?? p.s ?? 1, p.sy ?? p.s ?? 1, p.sz ?? p.s ?? 1); d.updateMatrix(); m.setMatrixAt(i, d.matrix);
    if (p.color !== undefined) m.setColorAt(i, c.set(p.color));
  });
  m.count = list.length; m.castShadow = cast; m.receiveShadow = receive; m.computeBoundingSphere(); G.scene.add(m);
  // Small things disappear once they would be about a pixel or two tall.
  if (!far) { geo.computeBoundingSphere(); far = Math.max(350, geo.boundingSphere.radius * big * 240); }
  if (far < 5000) G.far.push({ m, far });
  return m;
}
export function hideFar(cam) { for (const { m, far } of G.far) { const s = m.boundingSphere; m.visible = cam.distanceTo(s.center) - s.radius < far; } }
// Split a list into square map cells so off-screen parts can be skipped.
export function cells(list, size) { const m = new Map(); for (const p of list) { const k = Math.floor(p.x / size) + ',' + Math.floor(p.z / size); if (!m.has(k)) m.set(k, []); m.get(k).push(p); } return [...m.values()]; }

// Join static meshes that share a material into map cells, so a street takes a few draws instead of hundreds.
export function joinStatic(from, size = 260) {
  const groups = new Map();
  for (const m of G.scene.children.slice(from)) {
    if (!m.isMesh || m.isInstancedMesh || Array.isArray(m.material) || !m.frustumCulled || m.material.transparent) continue;
    m.updateMatrixWorld(); m.geometry.computeBoundingSphere(); const c = m.geometry.boundingSphere.center.clone().applyMatrix4(m.matrixWorld), a = m.geometry.attributes;
    const k = [m.material.uuid, m.castShadow, m.receiveShadow, m.renderOrder, !!m.geometry.index, Object.keys(a).sort().map((n) => n + a[n].itemSize + a[n].array.constructor.name + a[n].normalized), Math.floor(c.x / size), Math.floor(c.z / size)].join();
    if (!groups.has(k)) groups.set(k, []); groups.get(k).push(m);
  }
  for (const l of groups.values()) {
    if (l.length < 2) continue;
    const g = mergeGeometries(l.map((m) => m.geometry.clone().applyMatrix4(m.matrixWorld))); if (!g) continue;
    const m = new THREE.Mesh(g, l[0].material); m.castShadow = l[0].castShadow; m.receiveShadow = l[0].receiveShadow; m.renderOrder = l[0].renderOrder; m.matrixAutoUpdate = false;
    for (const o of l) { G.scene.remove(o); o.geometry.dispose(); } G.scene.add(m);
  }
}
