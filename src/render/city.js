// Tokyo: streets, tower blocks with lit windows, neon signs, and detailed hero buildings.
import * as THREE from 'three';
import { G, U, lit, swap, withWorldPos, tex, canvasTex, instances, cells, loadGLB } from './core.js';
import { CITY } from '../world/layout.js';
import { rng } from '../world/util.js';

const WORDS = ['ラーメン', '居酒屋', 'カラオケ', '寿司', '薬局', 'ホテル', '喫茶店', 'ゲーム', '焼肉', '電気街', '酒場', '本屋', 'ネオン', '夜市', 'うどん', '東京'];
const HUES = ['#ff2f6d', '#22d3ff', '#ffb300', '#7dff5a', '#ff5a1f', '#c46bff', '#ffffff', '#ff3b3b'];
function signAtlas() {
  // 8 x 2 tall signs, one word each.
  return canvasTex(2048, 1024, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.textAlign = 'center'; g.textBaseline = 'middle';
    WORDS.forEach((t, i) => { const x = (i % 8) * 256, y = Math.floor(i / 8) * 512, c = HUES[i % 8], solid = i % 3 === 0; g.fillStyle = solid ? c : '#0a0a12'; g.fillRect(x + 6, y + 6, 244, 500); g.strokeStyle = c; g.lineWidth = 12; g.strokeRect(x + 14, y + 14, 228, 484);
      const n = t.length, s = Math.min(190, 450 / n); g.font = `900 ${s}px "Yu Gothic","Meiryo","MS Gothic",sans-serif`; g.fillStyle = solid ? '#fff' : c; [...t].forEach((ch, k) => g.fillText(ch === 'ー' ? '｜' : ch, x + 128, y + 256 + (k - (n - 1) / 2) * s)); }); });
}

export async function buildCity(world) {
  const { x0, x1, z0, z1, y, xs, zs, street } = CITY, T = '/assets/tex/', W = x1 - x0, D = z1 - z0;
  const lines = (a) => `float g=1e3,id=0.; ${a.map((v, i) => `{float d=p-(${v}.);if(abs(d)<abs(g)){g=d;id=${i}.;}}`).join('')} return vec2(g,id);`;
  const ground = lit(new THREE.MeshStandardMaterial({ map: tex(T + 'asphalt_02/diff.jpg', true), normalMap: tex(T + 'asphalt_02/nor.jpg'), roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), 'cityground', (s) => {
    s.uniforms.tPave = { value: tex(T + 'pavement_02/diff.jpg', true) }; withWorldPos(s);
    s.vertexShader = s.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv=position.xz*.25; vNormalMapUv=position.xz*.25;');
    s.fragmentShader = `uniform sampler2D tPave; float walk; float gWet;\nvec2 nX(float p){${lines(xs)}}\nvec2 nZ(float p){${lines(zs)}}\nfloat ln(float d,float w){float a=fwidth(d)+.001;return 1.-smoothstep(w,w+a,abs(d));}\n` + s.fragmentShader;
    swap(s, 'fragmentShader', '#include <map_fragment>', `#include <map_fragment>
      vec2 a=nX(vW.x), b=nZ(vW.z); float S=${street}.; float dx=abs(a.x), dz=abs(b.x); walk=step(S,dx)*step(S,dz); float big=vn(vW.xz*.08), fine=vn(vW.xz*1.9);
      vec3 far2=texture2D(map,vMapUv*.21+.4).rgb; diffuseColor.rgb=mix(diffuseColor.rgb,far2,.4)*.8*(.8+.4*big);
      float mk=0.; bool onX=dx<S&&dz>=S, onZ=dz<S&&dx>=S;
      float l=onX?a.x:b.x, t=onX?dz-S:dx-S, along=onX?vW.z:vW.x;
      if(onX||onZ){ mk=max(ln(l,.08)*step(12.,t),ln(abs(l)-(S-.5),.07)); mk=max(mk,ln(abs(l)-4.4,.06)*step(fract(along/8.),.45)*step(12.,t)); mk=max(mk,step(1.5,t)*step(t,5.)*step(fract((l+.45)/1.0),.5)*step(abs(l),S-1.)); mk=max(mk,step(6.6,t)*step(t,7.1)*step(abs(l),S-.8)); }
      float worn=smoothstep(.1,.45,fine+.1); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.72),mk*worn*.88);
      vec3 pv=texture2D(tPave,vW.xz*.33).rgb*.72; pv=mix(vec3(dot(pv,vec3(.4,.45,.15))),pv,.3); float kerb=smoothstep(.35,.3,min(dx,dz)-S)*walk; pv=mix(pv,vec3(.42),kerb); diffuseColor.rgb=mix(diffuseColor.rgb,pv,walk);
      gWet=uWet; diffuseColor.rgb*=1.-.42*gWet;`);
    swap(s, 'fragmentShader', '#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nfloat pud=gWet*smoothstep(.48,.7,big*.75+fine*.25)*(1.-walk*.6); roughnessFactor=mix(roughnessFactor,mix(.3,.035,pud),gWet);');
    swap(s, 'fragmentShader', '#include <normal_fragment_maps>', 'vec3 flatN=normal;\n#include <normal_fragment_maps>\nnormal=normalize(mix(normal,flatN,max(walk,gWet*(.5+.5*pud))));');
    // Neon spilling onto the pavement and, when wet, streaking across the road.
    swap(s, 'fragmentShader', '#include <emissivemap_fragment>', `{ float e=min(dx,dz)-S; vec2 c=floor(vW.xz/13.); float r=h21(c); vec3 hue=.5+.5*cos(6.283*(r+vec3(0.,.33,.67))); vec2 f=fract(vW.xz/13.)-.5; float sp=smoothstep(.75,.1,length(f)); float refl=exp(-max(0.,-e)*.23)*step(e,9.); totalEmissiveRadiance+=hue*sp*refl*uNight*step(.35,r)*(.012+.11*gWet*(.35+.65*pud)*(.5+vn(vec2(vW.x*3.,vW.z*3.)))); }`);
  });
  const plane = new THREE.PlaneGeometry(W, D, 1, 1).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, y, (z0 + z1) / 2), gm = new THREE.Mesh(plane, ground); gm.receiveShadow = true; G.scene.add(gm);

  // Ordinary towers: one box each, with everything on the walls drawn by the shader.
  const facade = lit(new THREE.MeshStandardMaterial({ map: tex(T + 'concrete_layers_02/diff.jpg', true), roughness: 0.8 }), 'facade', (s) => {
    withWorldPos(s); s.vertexShader = 'attribute vec4 aB; varying vec4 vB; varying vec3 vL; varying vec3 vN2;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvB=aB; vN2=normal; vL=position*vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));');
    s.fragmentShader = 'varying vec4 vB; varying vec3 vL; varying vec3 vN2; float glass; vec3 glow;\n' + s.fragmentShader;
    swap(s, 'fragmentShader', '#include <map_fragment>', `
      float sd=vB.x, wallX=step(.5,abs(vN2.x)), roof=step(.5,vN2.y); float u=mix(vL.x,vL.z,wallX), v=vL.y; float side=wallX*2.+step(0.,vN2.x+vN2.z);
      float fl=3.3+sd*.7, bay=2.1+fract(sd*7.)*2.2; vec2 cell=floor(vec2(u/bay+50.,(v-4.5)/fl)), f=fract(vec2(u/bay+50.,(v-4.5)/fl)); float px=fwidth(u)/bay+fwidth(v)/fl;
      float kind=floor(fract(sd*13.)*4.); vec2 lo=kind<1.?vec2(.06,.1):kind<2.?vec2(.2,.28):kind<3.?vec2(-.1,.35):vec2(.12,.2), hi=kind<1.?vec2(.94,.95):kind<2.?vec2(.8,.82):kind<3.?vec2(1.1,.9):vec2(.88,.86);
      vec2 aa=vec2(px+.01); vec2 in1=smoothstep(lo-aa,lo+aa,f)*(1.-smoothstep(hi-aa,hi+aa,f)); float win=in1.x*in1.y*step(4.5,v)*(1.-roof); float shop=step(v,4.2)*step(.5,v)*(1.-roof)*smoothstep(.04,.06,fract(u/5.))*step(.5,vB.y);
      vec3 wall=mix(vec3(.42,.4,.38),mix(vec3(.62,.6,.56),vec3(.3,.22,.18),step(.75,fract(sd*5.))),fract(sd*3.)); vec3 tx=texture2D(map,vec2(u,v)*.12).rgb; wall*=tx*1.7; float grime=vn(vec2(u*.8,v*.12)); wall*=.7+.4*grime; if(kind==3.)wall*=.75+.25*step(.08,fract(v/fl*1.));
      vec3 rf=tx*.42; float r=h21(cell+sd*91.+side*17.), r2=h21(cell*1.7+sd*37.+side*5.);
      glass=max(win,shop); diffuseColor.rgb=mix(mix(wall,rf,roof),vec3(.03,.045,.055),glass);
      float on=step(.52,r)*step(.08,uNight)*smoothstep(r2*.6,r2*.6+.15,uNight); vec3 wc=mix(vec3(1.,.68,.36),vec3(.75,.88,1.),step(.62,r2)); vec2 wf=(f-lo)/(hi-lo); float inner=(.35+.65*vn(vec2(u*2.3,v*2.1)+sd*50.))*(.45+.55*smoothstep(0.,1.,wf.y)); float mull=smoothstep(.0,.035,abs(wf.x-.5))*smoothstep(0.,.05,abs(wf.y-.68)); float blind=r>.8?mix(.35+.65*step(.45,fract(wf.y*11.)),.7,smoothstep(.15,.5,fwidth(wf.y*11.))):1.; if(r2>.45&&r2<.6)blind*=smoothstep(.0,.05,abs(wf.x-.5)-.18)*.8+.2; glow=win*on*wc*inner*mull*blind*(.12+.5*r2); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.12),win*(1.-mull));
      float su=fract(u/5.), sid=h21(vec2(floor(u/5.),sd*77.+side)); vec3 sc=mix(vec3(1.,.82,.6),.5+.5*cos(6.283*(sid+vec3(0.,.33,.67))),.4); float shelf=(.35+.65*step(.18,fract(v*1.7)))*(.3+.7*vn(vec2(u*5.,floor(v*1.7)*7.+sid*40.)))*smoothstep(0.,.02,abs(su-.5))*smoothstep(0.,.015,abs(su-.27)); float board=step(3.35,v); shelf=mix(shelf*step(.55,v),.75+.25*step(.45,h21(floor(vec2(u*2.2,v*3.)))),board); float shut=step(sid,.22); vec3 sg=mix(sc*shelf*mix(.32,.8,board),vec3(.0),shut*(1.-board)); glow+=shop*sg*(.05+uNight); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.32)*(.75+.25*step(.3,fract(v*6.))),shop*shut*(1.-board));`);
    swap(s, 'fragmentShader', '#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.85,.08,glass); roughnessFactor=mix(roughnessFactor,roughnessFactor*.5,uWet*.6);');
    swap(s, 'fragmentShader', '#include <metalnessmap_fragment>', 'float metalnessFactor=glass*.35;');
    swap(s, 'fragmentShader', '#include <emissivemap_fragment>', 'totalEmissiveRadiance+=glow;');
  });
  const plain = world.buildings.filter((b) => !b.hero), heroes = world.buildings.filter((b) => b.hero), unit = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), rand = rng(3);
  for (const c of cells(plain, 300)) { const g = unit.clone(), a = new Float32Array(c.length * 4); c.forEach((b, i) => a.set([b.seed, b.face >= 0 ? 1 : 0, 0, 0], i * 4)); g.setAttribute('aB', new THREE.InstancedBufferAttribute(a, 4)); instances(g, facade, c.map((b) => ({ x: b.x, y: b.y, z: b.z, sx: b.w, sy: b.h, sz: b.d })), { cast: true }); }
  // Roof plant and setbacks.
  const grey = lit(new THREE.MeshStandardMaterial({ map: facade.map, color: 0x9a9a9a, roughness: 0.8 }), 'std'), roofs = [];
  for (const b of plain) { const n = 1 + Math.floor(rand() * 4); for (let i = 0; i < n; i++) roofs.push({ x: b.x + (rand() - 0.5) * b.w * 0.6, y: b.y + b.h, z: b.z + (rand() - 0.5) * b.d * 0.6, sx: 2 + rand() * 5, sy: 1 + rand() * 3.5, sz: 2 + rand() * 5 }); }
  for (const c of cells(roofs, 400)) instances(unit, grey, c);

  // Neon signs down the street-facing corners, and big screens on taller towers.
  const atlas = signAtlas(), neon = new THREE.MeshBasicMaterial({ map: atlas, toneMapped: false, side: THREE.DoubleSide });
  neon.onBeforeCompile = (s) => { Object.assign(s.uniforms, { uNight: U.night, uTime: U.time }); s.vertexShader = 'attribute vec2 aS; varying vec2 vS;\n' + s.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv=(uv+vec2(mod(aS.x,8.),floor(aS.x/8.)))*vec2(.125,.5); vS=aS;'); s.fragmentShader = 'uniform float uNight,uTime; varying vec2 vS;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nfloat fl=vS.y>.93?step(.25,fract(sin(floor(uTime*11.))*43.7+vS.y*9.)):1.; diffuseColor.rgb*=mix(.55,1.55*fl,uNight);'); };
  const signs = [], screens = [];
  for (const b of world.buildings) { if (b.face < 0) continue;
    const n = [[0, 1], [1, 0], [0, -1], [-1, 0]][b.face], hw = (n[0] ? b.d : b.w) / 2, off = (n[0] ? b.w : b.d) / 2, tx = -n[1], tz = n[0], count = b.hero ? 2 : Math.floor(rand() * 4);
    for (let i = 0; i < count; i++) { const e = (i % 2 ? 1 : -1) * (hw - 1.2 - rand() * hw * 0.5), h = 5 + rand() * 6, yb = b.y + 5 + rand() * Math.max(1, Math.min(b.h - h - 6, 22)); if (yb + h > b.y + b.h) continue; signs.push({ x: b.x + n[0] * (off + 1.15) + tx * e, z: b.z + n[1] * (off + 1.15) + tz * e, y: yb + h / 2, r: Math.atan2(tx, tz), sx: 1.9, sy: h, sz: 1, w: Math.floor(rand() * 16), k: rand() }); }
    if (b.h > 45 && rand() < 0.3) screens.push({ x: b.x + n[0] * (off + 0.35), z: b.z + n[1] * (off + 0.35), y: b.y + 26 + rand() * 8, r: Math.atan2(n[0], n[1]), sx: hw * 1.5, sy: 11, sz: 1 }); }
  for (const c of cells(signs, 400)) { const g = new THREE.PlaneGeometry(1, 1), a = new Float32Array(c.length * 2); c.forEach((b, i) => a.set([b.w, b.k], i * 2)); g.setAttribute('aS', new THREE.InstancedBufferAttribute(a, 2)); instances(g, neon, c, { receive: false }); }
  const screen = new THREE.MeshBasicMaterial({ toneMapped: false }); screen.onBeforeCompile = (s) => { Object.assign(s.uniforms, { uNight: U.night, uTime: U.time }); s.vertexShader = 'varying vec2 vQ; varying float vI;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvQ=uv; vI=instanceMatrix[3].x*.37;'); s.fragmentShader = 'uniform float uNight,uTime; varying vec2 vQ; varying float vI;\n' + s.fragmentShader.replace('#include <color_fragment>', `float t=uTime*.25+vI; float sc=mod(floor(t),4.); vec2 q=vQ-.5; q.x*=1.9; float a=atan(q.y,q.x), r=length(q); vec3 h=.5+.5*cos(6.283*(floor(t)*.27+vI+vec3(0.,.33,.67))); vec3 c=sc<1.?h*step(.5,fract(a*1.6+t*2.))+.12:sc<2.?mix(h,vec3(1.),step(.32,abs(r-.25+.05*sin(t*9.)))*0.)*smoothstep(.02,.0,abs(fract(r*5.-t*3.)-.5)-.2):sc<3.?mix(h.brg,h,vQ.y+.2*sin(vQ.x*9.+t*8.)):h*step(fract(vQ.x*6.+vQ.y*3.-t*4.),.5)+h.gbr*.3; vec2 g=smoothstep(.1,.3,abs(fract(vQ*vec2(190.,80.))-.5)); diffuseColor.rgb=c*mix(.5,2.1,uNight);`); };
  if (screens.length) instances(new THREE.PlaneGeometry(1, 1), screen, screens, { receive: false });

  // Vending machines, power poles and their cables.
  const vt = canvasTex(256, 512, (g) => { ['#c8102e', '#e9edf2'].forEach((c, k) => { const X = k * 128; g.fillStyle = c; g.fillRect(X, 0, 128, 512); g.fillStyle = '#f4f8ff'; g.fillRect(X + 10, 40, 108, 260); for (let r = 0; r < 4; r++) for (let i = 0; i < 7; i++) { g.fillStyle = `hsl(${(i * 53 + r * 97 + k * 40) % 360} 70% 48%)`; g.fillRect(X + 15 + i * 14.5, 52 + r * 62, 10, 34); } g.fillStyle = '#111'; g.fillRect(X + 22, 420, 84, 40); }); });
  const vm = new THREE.MeshStandardMaterial({ map: vt, emissiveMap: vt, emissive: 0xffffff, roughness: 0.4 }); vm.userData.key = 'v'; lit(vm, 'vending', (s) => swap(s, 'fragmentShader', '#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance*=.12+.85*uNight;')); { const f = vm.onBeforeCompile; vm.onBeforeCompile = (s, r) => { f(s, r); s.fragmentShader = 'uniform float uNight;\n' + s.fragmentShader; }; }
  [0, 1].forEach((k) => { const g = new THREE.BoxGeometry(1.05, 1.85, 0.75).translate(0, 0.93, 0), u = g.attributes.uv; for (let i = 0; i < u.count; i++) { const front = i >= 16 && i < 20; u.setXY(i, front ? (u.getX(i) + k) / 2 : (k + 0.03) / 2, front ? u.getY(i) : 0.02); } instances(g, vm, world.vending.filter((v) => v.k < 0.5 === !k), { cast: true }); });
  const poleM = lit(new THREE.MeshStandardMaterial({ color: 0x77736c, roughness: 0.9 }), 'std'), darkM = lit(new THREE.MeshStandardMaterial({ color: 0x23262b, roughness: 0.7 }), 'std'), wire = [];
  for (const c of cells(world.poles, 400)) { instances(new THREE.CylinderGeometry(0.13, 0.18, 9.4, 8).translate(0, 4.7, 0), poleM, c, { cast: true }); instances(new THREE.BoxGeometry(2.2, 0.12, 0.12).translate(0, 8.8, 0), darkM, c); instances(new THREE.CylinderGeometry(0.28, 0.28, 0.8, 10).translate(0.45, 7.6, 0), poleM, c); }
  for (let i = 1; i < world.poles.length; i++) { const a = world.poles[i - 1], b = world.poles[i], D = Math.hypot(a.x - b.x, a.z - b.z); if (a.line !== b.line || D > 80) continue; const cx = Math.cos(a.r), cz = -Math.sin(a.r); for (const [o, h] of [[-1, 8.9], [0, 8.9], [1, 8.9], [0.2, 7]]) for (let k = 0; k < 8; k++) for (const t of [k / 8, (k + 1) / 8]) wire.push(a.x + (b.x - a.x) * t + cx * o, y + h - Math.sin(t * Math.PI) * D * 0.018, a.z + (b.z - a.z) * t + cz * o); }
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3)); G.scene.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x0b0c0e })));

  // Detailed buildings from the Max Hay pack.
  const boxShadow = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); // detailed towers cast a simple box shadow
  const kinds = ['hk_building_2', 'hk_building_3', 'hk_building_4', 'regular_tall_building', 'office_building_short'], swaps = [];
  const load = async (n) => { const g = await loadGLB(`/assets/buildings/${n}.glb`), out = []; g.scene.updateMatrixWorld(true); g.scene.traverse((o) => { if (o.isMesh) out.push([o.geometry.clone().applyMatrix4(o.matrixWorld), o.material]); }); return out; };
  const models = await Promise.all(kinds.map(load)), shared = {};
  models.forEach((hi, k) => {
    const box = new THREE.Box3(); hi.forEach(([g]) => { g.computeBoundingBox(); box.union(g.boundingBox); }); const sz = box.getSize(new THREE.Vector3());
    const list = heroes.filter((_, i) => i % kinds.length === k).map((b) => { const turn = b.face === 1 || b.face === 3, s = Math.min((turn ? b.d : b.w) / sz.x, (turn ? b.w : b.d) / sz.z) * 1.04; return { b, x: b.x, y: b.y, z: b.z, s, h: sz.y * s, w: (turn ? sz.z : sz.x) * s, d: (turn ? sz.x : sz.z) * s, r: [0, Math.PI / 2, Math.PI, -Math.PI / 2][b.face] }; });
    const fix = (m) => (shared[m.name] ??= lit(Object.assign(m, { side: THREE.DoubleSide }), 'hero' + /window/i.test(m.name), (s) => { if (!/window/i.test(m.name)) return; withWorldPos(s); swap(s, 'fragmentShader', '#include <emissivemap_fragment>', '{ vec3 c=floor(vW/vec3(3.1,3.3,3.1)); float r=h21(c.xz+c.y*7.3); totalEmissiveRadiance+=step(.5,r)*uNight*mix(vec3(1.,.66,.34),vec3(.7,.85,1.),step(.8,r))*(.3+.6*r)*(.5+.5*vn(vW.xy*1.7+vW.z)); }'); }));
    const make = (parts, cast) => parts.map(([g, m]) => instances(g, fix(m), list, { cast })); const g = unit.clone(), a = new Float32Array(list.length * 4); g.setAttribute('aB', new THREE.InstancedBufferAttribute(a, 4)); swaps.push({ list, a, attr: g.attributes.aB, hi: make(hi, false), lo: [instances(g, facade, list, { cast: false })] }); instances(unit.clone(), boxShadow, list.map((p) => ({ x: p.x, y: p.y, z: p.z, sx: p.w * 0.97, sy: p.h * 0.98, sz: p.d * 0.97 })), { cast: true, receive: false });
  });
  const d = new THREE.Object3D(), last = new THREE.Vector3(1e9, 0, 0);
  return { update(cam) { if (last.distanceTo(cam) < 15) return; last.copy(cam); for (const s of swaps) { let a = 0, b = 0; for (const p of s.list) { const near = Math.hypot(p.x - cam.x, p.z - cam.z) < 130; d.position.set(p.x, p.y, p.z); if (near) { d.rotation.y = p.r; d.scale.setScalar(p.s); } else { d.rotation.y = 0; d.scale.set(p.w, p.h, p.d); s.a.set([p.b.seed, 1, 0, 0], b * 4); } d.updateMatrix(); for (const m of near ? s.hi : s.lo) m.setMatrixAt(near ? a : b, d.matrix); near ? a++ : b++; } s.attr.needsUpdate = true; for (const [ms, n] of [[s.hi, a], [s.lo, b]]) for (const m of ms) { m.count = n; m.visible = n > 0; m.instanceMatrix.needsUpdate = true; m.frustumCulled = false; } } } };
}
