// Forests: detailed swaying trees nearby, pictures of the same trees further away.
import * as THREE from 'three';
import { Tree } from '@dgreenheck/ez-tree';
import { G, U, lit, swap, instances, cells, loadGLB, withWorldPos } from './core.js';

const KINDS = {
  pine: { preset: 'Pine Medium', h: 13, seeds: 2, cut: { child: 46, leaf: 13, size: 2.5, sec: 6 }, tint: 0x9fb58c }, snowpine: { preset: 'Pine Medium', h: 12, seeds: 1, cut: { child: 44, leaf: 12, size: 2.6, sec: 6 }, tint: 0xcfdbe6, snow: true },
  oak: { preset: 'Oak Medium', h: 11, seeds: 2, cut: { leaf: 12, size: 4.2, sec: 5 }, tint: 0xb4c08a }, aspen: { preset: 'Aspen Medium', h: 12, seeds: 2, cut: { leaf: 13, size: 3.6, sec: 6 }, tint: 0xf0b04a },
};
const sway = (s) => {
  s.uniforms.uTime = U.time; s.vertexShader = 'uniform float uTime;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  #ifdef USE_INSTANCING
  { vec3 o=instanceMatrix[3].xyz; float b=transformed.y*transformed.y*.0016; float t=uTime*1.3+o.x*.13+o.z*.11; transformed.x+=(sin(t)+.5*sin(t*2.7+transformed.y))*b*.35; transformed.z+=cos(t*.8)*b*.25; }
  #endif`);
};
function makeTree(kind, seed) {
  const t = new Tree(); t.loadPreset(kind.preset); const o = t.options, c = kind.cut; o.seed = 1000 + seed * 777;
  if (c.child) o.branch.children[0] = c.child; o.leaves.count = c.leaf; o.leaves.size = c.size;
  for (const k of [0, 1, 2, 3]) { o.branch.sections[k] = Math.min(o.branch.sections[k], k ? 3 : c.sec); o.branch.segments[k] = Math.min(o.branch.segments[k], k ? 3 : 6); }
  t.generate();
  const bark = t.branchesMesh.geometry, leaf = t.leavesMesh.geometry; bark.computeBoundingBox(); const s = kind.h / Math.max(1, new THREE.Box3().setFromBufferAttribute(leaf.attributes.position).max.y);
  bark.scale(s, s, s); leaf.scale(s, s, s);
  // Leaves lit as one soft crown instead of thousands of flat cards.
  const p = leaf.attributes.position, n = leaf.attributes.normal, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.set(p.getX(i), (p.getY(i) - kind.h * 0.5) * 0.7 + 1.5, p.getZ(i)).normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  return { bark, leaf, barkMap: t.branchesMesh.material.map, barkNormal: t.branchesMesh.material.normalMap, leafMap: t.leavesMesh.material.map };
}
const loaded = (t) => new Promise((ok) => { if (!t || t.image?.width || t.image?.complete) return ok(); let n = 0; const id = setInterval(() => { if (t.image?.width || n++ > 100) { clearInterval(id); ok(); } }, 50); });

export async function buildPlants(world) {
  const { renderer, q } = G, near = [], by = {}; for (const p of world.plants) (by[p.type] ??= []).push(p);
  const SNOW = (amount) => (s) => { sway(s); withWorldPos(s); s.vertexShader = 'varying float vUp;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvUp=normal.y;'); s.fragmentShader = 'varying float vUp;\n' + s.fragmentShader; swap(s, 'fragmentShader', '#include <map_fragment>', `#include <map_fragment>\n#ifdef USE_ALPHATEST\n${amount ? 'diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.85,.9,.96),smoothstep(-.1,.7,vUp+(vn(vW.xz*3.+vW.y)-.5)*.8)*.85);' : ''} diffuseColor.rgb*=.75+.5*vn(vW.xz*.05);\n#endif`); swap(s, 'fragmentShader', '#include <opaque_fragment>', `float back=pow(max(0.,dot(normalize(-vViewPosition),directionalLights[0].direction)),3.); outgoingLight+=diffuseColor.rgb*directionalLights[0].color*back*.12;\n#include <opaque_fragment>`); };
  for (const [name, kind] of Object.entries(KINDS)) for (let v = 0; v < kind.seeds; v++) {
    const t = makeTree(kind, v + 1); await Promise.all([loaded(t.barkMap), loaded(t.leafMap), loaded(t.barkNormal)]);
    t.barkMap && (t.barkMap.colorSpace = THREE.SRGBColorSpace); t.leafMap.colorSpace = THREE.SRGBColorSpace;
    const bark = lit(new THREE.MeshStandardMaterial({ map: t.barkMap, normalMap: t.barkNormal, roughness: 0.95 }), 'bark', sway);
    const leaf = lit(new THREE.MeshStandardMaterial({ map: t.leafMap, color: kind.tint, roughness: 0.75, alphaTest: 0.42, side: THREE.DoubleSide }), 'leaf' + !!kind.snow, SNOW(kind.snow));
    const leafDepth = new THREE.MeshDepthMaterial({ map: t.leafMap, alphaTest: 0.42, depthPacking: THREE.RGBADepthPacking }); leafDepth.onBeforeCompile = sway;
    const list = by[name].filter((_, i) => i % kind.seeds === v), cap = 420;
    const meshes = [[t.bark, bark], [t.leaf, leaf]].map(([g, m]) => { const im = new THREE.InstancedMesh(g, m, cap); im.count = 0; im.frustumCulled = false; im.castShadow = im.receiveShadow = true; if (m === leaf) im.customDepthMaterial = leafDepth; G.scene.add(im); return im; });
    near.push({ list, meshes, cap, grid: grid(list) });

    // Photograph the tree for its distant version.
    const H = kind.h * 1.08, W = H * 0.9, rt = new THREE.WebGLRenderTarget(256, 284, { samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, type: THREE.UnsignedByteType }), sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(-W / 2, W / 2, H, 0, 0, 100); cam.position.z = 50; cam.updateMatrixWorld();
    sc.add(new THREE.Mesh(t.bark, new THREE.MeshBasicMaterial({ map: t.barkMap, color: 0xaaaaaa })), new THREE.Mesh(t.leaf, new THREE.MeshBasicMaterial({ map: t.leafMap, color: kind.tint, alphaTest: 0.35, side: THREE.DoubleSide })));
    const shade = (m) => { m.onBeforeCompile = (s) => { s.vertexShader = 'attribute vec3 nrm; varying float vU; varying float vY;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvU=nrm.y; vY=position.y;'); s.fragmentShader = 'varying float vU; varying float vY;\n' + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>\n${kind.snow ? 'diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.85,.9,.96),smoothstep(-.1,.7,vU)*.7);' : ''} diffuseColor.rgb*=.62+.38*smoothstep(-.5,.9,vU);`); }; };
    t.leaf.setAttribute('nrm', t.leaf.attributes.normal); shade(sc.children[1].material);
    const old = renderer.getClearColor(new THREE.Color()), oa = renderer.getClearAlpha(); renderer.setClearColor(kind.snow ? 0x8a97a0 : 0x2a3318, 0); renderer.setRenderTarget(rt); renderer.clear(); renderer.render(sc, cam); renderer.setRenderTarget(null); renderer.setClearColor(old, oa);
    const card = lit(new THREE.MeshStandardMaterial({ map: rt.texture, alphaTest: 0.4, roughness: 0.9 }), 'card', (s) => {
      s.vertexShader = 'uniform vec3 uCam;\n' + s.vertexShader; s.uniforms.uNear = { value: q.trees };
      swap(s, 'vertexShader', '#include <beginnormal_vertex>', 'vec3 cd=uCam-instanceMatrix[3].xyz; float cl=length(cd.xz); vec2 cf=cd.xz/max(cl,.01); vec3 objectNormal=normalize(vec3(cf.x+cf.y*position.x*.12,.75,cf.y-cf.x*position.x*.12));');
      swap(s, 'vertexShader', '#include <defaultnormal_vertex>', 'vec3 transformedNormal=normalMatrix*objectNormal;');
      swap(s, 'vertexShader', '#include <project_vertex>', `float cs=length(instanceMatrix[1].xyz)*step(${(q.trees - 6).toFixed(1)},cl); vec3 cp=instanceMatrix[3].xyz+vec3(cf.y*position.x,position.y,-cf.x*position.x)*cs; vec4 mvPosition=viewMatrix*vec4(cp,1.); gl_Position=projectionMatrix*mvPosition;`);
      swap(s, 'vertexShader', '#include <worldpos_vertex>', '#if defined(USE_ENVMAP)||defined(DISTANCE)||defined(USE_SHADOWMAP)\nvec4 worldPosition=vec4(cp,1.);\n#endif');
    });
    const quad = new THREE.PlaneGeometry(W, H).translate(0, H / 2, 0); for (const c of cells(list, 1024)) instances(quad, card, c, { far: 9000 });
  }

  // Rocks, shrubs and ferns from Poly Haven.
  const models = await Promise.all(['rock_07', 'rock_09', 'shrub_02', 'fern_02'].map((n) => loadGLB(`/assets/nature/${n}.glb`)));
  models.forEach((g, i) => {
    let mesh; g.scene.traverse((o) => { if (o.isMesh) mesh = o; }); const geo = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld); geo.computeBoundingBox(); const sz = geo.boundingBox.getSize(new THREE.Vector3()), f = (i < 2 ? 2.1 : i === 2 ? 1.5 : 1) / Math.max(sz.x, sz.z); geo.scale(f, f, f);
    const m = mesh.material; m.side = i < 2 ? THREE.FrontSide : THREE.DoubleSide; if (i >= 2) { m.transparent = false; m.alphaTest = 0.4; m.depthWrite = true; } lit(m, 'std');
    const src = i < 2 ? by.rock.filter((_, k) => k % 2 === i) : by.bush.filter((_, k) => k % 2 === i - 2);
    if (i < 2) { for (const c of cells(src.map((p) => ({ ...p, y: p.y - 0.15 * p.s, sy: p.s * 1.3, sx: p.s, sz: p.s })), 400)) instances(geo, m, c, { cast: true }); } else { const im = new THREE.InstancedMesh(geo, m, 500); im.count = 0; im.frustumCulled = false; im.receiveShadow = true; G.scene.add(im); near.push({ list: src, meshes: [im], cap: 500, grid: grid(src) }); }
  });

  const d = new THREE.Object3D(), last = new THREE.Vector3(1e9, 0, 0);
  return { update(cam) {
    if (Math.hypot(cam.x - last.x, cam.z - last.z) < 5) return; last.copy(cam); const R = q.trees;
    for (const n of near) { let k = 0; const r = Math.ceil(R / 64), ci = Math.floor(cam.x / 64), cj = Math.floor(cam.z / 64);
      for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) for (const p of n.grid.get((ci + i) * 4096 + cj + j) ?? []) { if (k >= n.cap || Math.hypot(p.x - cam.x, p.z - cam.z) > R) continue; d.position.set(p.x, p.y - 0.12, p.z); d.rotation.y = p.r; d.scale.setScalar(p.s); d.updateMatrix(); for (const m of n.meshes) m.setMatrixAt(k, d.matrix); k++; }
      for (const m of n.meshes) { m.count = k; m.instanceMatrix.needsUpdate = true; } }
  } };
}
const grid = (list) => { const m = new Map(); for (const p of list) { const k = Math.floor(p.x / 64) * 4096 + Math.floor(p.z / 64); if (!m.has(k)) m.set(k, []); m.get(k).push(p); } return m; };
