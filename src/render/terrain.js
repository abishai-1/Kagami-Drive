// Terrain in chunks with four detail levels, blending five PBR ground materials. Also the sea and moving grass.
import * as THREE from 'three';
import { G, U, lit, swap, withWorldPos, textureArray, COMMON } from './core.js';
import { N, CELL, HALF } from '../world/world.js';
import { SEA, SIZE } from '../world/layout.js';

const T = '/assets/tex/', LAYERS = ['leafy_grass', 'brown_mud_leaves_01', 'snow_02', 'dirt_floor', 'cliff_side'];
export async function buildTerrain(world) {
  const [alb, nor, arm] = await Promise.all([textureArray(LAYERS.map((l) => `${T}${l}/diff.jpg`), true), textureArray(LAYERS.map((l) => `${T}${l}/nor.jpg`), false), textureArray(LAYERS.map((l) => `${T}${l}/arm.jpg`), false)]);
  const mat = lit(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), 'terrain', (s) => {
    Object.assign(s.uniforms, { tA: { value: alb }, tN: { value: nor }, tR: { value: arm } });
    withWorldPos(s);
    s.vertexShader = 'attribute vec4 biome; varying vec4 vB; varying vec3 vWN;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvB = biome; vWN = normal;');
    s.fragmentShader = `precision highp sampler2DArray; uniform sampler2DArray tA,tN,tR; varying vec4 vB; varying vec3 vWN; vec3 gN; vec3 gR;\n` + s.fragmentShader;
    swap(s, 'fragmentShader', '#include <map_fragment>', `
      vec3 wn=normalize(vWN); float big=vn(vW.xz*.021)*.6+vn(vW.xz*.11)*.4, steep=1.-wn.y, dc=length(vW-uCam);
      float w[5]; float rock=smoothstep(.2,.42,steep+(big-.5)*.16);
      w[4]=rock; w[2]=vB.r*(1.-rock*.75); w[3]=max(vB.b,smoothstep(.62,.8,big)*.35*(1.-vB.r)*(1.-vB.g))*(1.-rock)*(1.-vB.r); w[1]=vB.g*(1.-rock)*(1.-vB.b)*smoothstep(.15,.5,big+vB.g*.4); w[0]=max(0.,1.-w[1]-w[2]-w[3]-w[4]);
      vec3 col=vec3(0.),nn=vec3(0.),rr=vec3(0.); float tot=0.;
      vec2 uv=vW.xz; vec2 dx=dFdx(uv),dy=dFdy(uv); vec2 sv=abs(wn.x)>abs(wn.z)?vW.zy:vW.xy; vec2 sx=dFdx(sv),sy=dFdy(sv);
      for(int i=0;i<5;i++){ if(w[i]<.015)continue; float k=i==4?.12:i==2?.22:.3; vec2 p=uv; vec2 px=dx,py=dy; if(i==4&&steep>.35){p=sv;px=sx;py=sy;}
        vec3 a=textureGrad(tA,vec3(p*k,i),px*k,py*k).rgb; vec3 b=textureGrad(tA,vec3(p.yx*k*.137+.37,i),px.yx*k*.137,py.yx*k*.137).rgb; a=mix(a,b,clamp(.3+dc*.004,.3,.7));
        if(i==0){float lu=dot(a,vec3(.35,.5,.15)); a=mix(a,lu*mix(vec3(.62,1.12,.26),vec3(1.15,1.2,.45),big)*1.35,.82);} if(i==1)a*=1.35; if(i==2)a=mix(a,vec3(.86,.9,.96),.55); if(i==3){float bs=smoothstep(.1,.8,vB.b)*smoothstep(9.,5.5,vW.y); a=mix(a,(.12+dot(a,vec3(.35,.5,.15)))*vec3(1.5,1.32,1.02),bs);}
        float ww=w[i]*(.35+dot(a,vec3(.5))); col+=a*ww; tot+=ww; if(dc<160.){nn+=(textureGrad(tN,vec3(p*k,i),px*k,py*k).xyz*2.-1.)*ww; rr+=textureGrad(tR,vec3(p*k,i),px*k,py*k).rgb*ww;} else {nn+=vec3(0,0,1)*ww; rr+=vec3(1.,.92,0.)*ww;} }
      col/=tot; nn/=tot; rr/=tot; col*=.78+.44*big; gR=rr; gR.g=mix(gR.g,gR.g*.55,uWet*(1.-w[2])); col*=1.-.35*uWet*(1.-w[2]);
      gN=normalize(wn+vec3(nn.x,0.,nn.y)*1.1); diffuseColor.rgb=col;`);
    swap(s, 'fragmentShader', '#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(gR.g,.12,1.);');
    swap(s, 'fragmentShader', '#include <normal_fragment_maps>', 'normal=normalize((viewMatrix*vec4(gN,0.)).xyz);');
    swap(s, 'fragmentShader', '#include <aomap_fragment>', 'reflectedLight.indirectDiffuse*=mix(1.,gR.r,.8); reflectedLight.indirectSpecular*=gR.r*.6;');
  });

  const S = 32, V = S + 1, H = world.height, idx = [1, 2, 4, 8].map((st) => {
    const out = [], at = (i, j) => j * V + i, side = [];
    for (let j = 0; j < S; j += st) for (let i = 0; i < S; i += st) out.push(at(i, j), at(i, j + st), at(i + st, j), at(i + st, j), at(i, j + st), at(i + st, j + st));
    // Skirts hide cracks between detail levels.
    const base = V * V, ring = (k, i) => (k === 0 ? [at(i, 0), base + i] : k === 1 ? [at(i, S), base + V + i] : k === 2 ? [at(0, i), base + 2 * V + i] : [at(S, i), base + 3 * V + i]);
    for (let k = 0; k < 4; k++) for (let i = 0; i < S; i += st) { const [a, b] = ring(k, i), [c, d] = ring(k, i + st); side.push(a, b, c, c, b, d, a, c, b, c, d, b); }
    return new THREE.BufferAttribute(new Uint16Array(out.concat(side)), 1);
  });
  const chunks = [], count = V * V + 4 * V;
  const across = (N - 1) / S;
  for (let cj = 0; cj < across; cj++) for (let ci = 0; ci < across; ci++) {
    const pos = new Float32Array(count * 3), nor3 = new Int16Array(count * 4), bio = new Uint8Array(count * 4); let lo = 1e9, hi = -1e9;
    const put = (k, i, j, drop) => {
      const gi = ci * S + i, gj = cj * S + j, q = gj * N + gi, h = H[q], l = H[gj * N + Math.max(0, gi - 1)], r = H[gj * N + Math.min(N - 1, gi + 1)], u = H[Math.max(0, gj - 1) * N + gi], d = H[Math.min(N - 1, gj + 1) * N + gi];
      pos.set([gi * CELL - HALF, h - drop, gj * CELL - HALF], k * 3); const nx = l - r, nz = u - d, m = 1 / Math.hypot(nx, 2 * CELL, nz); nor3.set([nx * m * 32767, 2 * CELL * m * 32767, nz * m * 32767], k * 4); bio.set(world.biome.subarray(q * 4, q * 4 + 4), k * 4); lo = Math.min(lo, h); hi = Math.max(hi, h);
    };
    for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) put(j * V + i, i, j, 0);
    for (let i = 0; i < V; i++) { put(V * V + i, i, 0, 7); put(V * V + V + i, i, S, 7); put(V * V + 2 * V + i, 0, i, 7); put(V * V + 3 * V + i, S, i, 7); }
    if (hi < SEA - 6) continue;
    const at = { position: new THREE.BufferAttribute(pos, 3), normal: new THREE.BufferAttribute(nor3, 4, true), biome: new THREE.BufferAttribute(bio, 4, true) };
    const x = (ci + 0.5) * S * CELL - HALF, z = (cj + 0.5) * S * CELL - HALF, sphere = new THREE.Sphere(new THREE.Vector3(x, (lo + hi) / 2, z), Math.hypot(S * CELL * 0.71, (hi - lo) / 2 + 8));
    const geos = idx.map((ix) => { const g = new THREE.BufferGeometry(); for (const k in at) g.setAttribute(k, at[k]); g.setIndex(ix); g.boundingSphere = sphere; return g; });
    const m = new THREE.Mesh(geos[3], mat); m.receiveShadow = true; m.castShadow = true; m.matrixAutoUpdate = false; G.scene.add(m); chunks.push({ m, geos, x, z, block: (cj >> 2) * 64 + (ci >> 2) });
  }
  // Distant ground: 4x4 tiles joined into one mesh, shown while every tile in it is at its lowest detail.
  const used = [...new Set(idx[3].array)], remap = new Map(used.map((v, i) => [v, i])), blocks = new Map();
  for (const c of chunks) { if (!blocks.has(c.block)) blocks.set(c.block, { list: [] }); blocks.get(c.block).list.push(c); }
  for (const b of blocks.values()) {
    const n = used.length, k = b.list.length, g = new THREE.BufferGeometry(), index = [];
    for (const [name, Type, size, norm] of [['position', Float32Array, 3, false], ['normal', Int16Array, 4, true], ['biome', Uint8Array, 4, true]]) {
      const out = new Type(n * k * size);
      b.list.forEach((c, ci) => { const src = c.geos[3].attributes[name].array; used.forEach((v, i) => { for (let q = 0; q < size; q++) out[(ci * n + i) * size + q] = src[v * size + q]; }); });
      g.setAttribute(name, new THREE.BufferAttribute(out, size, norm));
    }
    b.list.forEach((_, ci) => { for (const v of idx[3].array) index.push(ci * n + remap.get(v)); });
    g.setIndex(index); g.computeBoundingSphere(); b.m = new THREE.Mesh(g, mat); b.m.receiveShadow = true; b.m.matrixAutoUpdate = false; G.scene.add(b.m);
  }

  // Depth of the water, for clear shallows and foam along the beach.
  const P = (N - 1) / 2, depth = new Uint8Array(P * P); for (let j = 0; j < P; j++) for (let i = 0; i < P; i++) depth[j * P + i] = Math.max(0, Math.min(255, (H[j * 2 * N + i * 2] + 16) * 12.75));
  const dT = new THREE.DataTexture(depth, P, P, THREE.RedFormat); dT.minFilter = dT.magFilter = THREE.LinearFilter; dT.needsUpdate = true;
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(24000, 24000, 1, 1).rotateX(-Math.PI / 2), lit(new THREE.MeshStandardMaterial({ color: 0x0b2a38, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.93 }), 'sea', (s) => {
    withWorldPos(s); s.uniforms.tD = { value: dT }; s.fragmentShader = 'uniform sampler2D tD;\n' + s.fragmentShader;
    swap(s, 'fragmentShader', '#include <map_fragment>', `{ vec2 u=(vW.xz+${HALF}.)/${SIZE}.; float v=u.x<0.||u.y<0.||u.x>1.||u.y>1.?0.:texture2D(tD,u).r, sh=smoothstep(.25,.78,v), wob=vn(vW.xz*.25+uTime*.25)*.05+.03*sin(uTime*.7+vn(vW.xz*.03)*9.);
      float foam=smoothstep(.745,.79,v+wob)*(.45+.55*vn(vW.xz*1.6-uTime*.3)); diffuseColor.rgb=mix(mix(diffuseColor.rgb,vec3(.03,.3,.32),sh),vec3(.85),foam*.8); diffuseColor.a=mix(mix(.95,.6,sh),.9,foam); }`);
    swap(s, 'fragmentShader', '#include <normal_fragment_maps>', `{ vec2 p=vW.xz; float t=uTime, f=1./(1.+length(vW-uCam)*.006); vec2 g=vec2(0.); float a=.11,k=.16; for(int i=0;i<5;i++){ vec2 q=p*k+vec2(t*.5,t*.33)*(i%2==0?1.:-.8); float e=.12; float n0=vn(q); g+=a*vec2(vn(q+vec2(e,0))-n0,vn(q+vec2(0,e))-n0)/e; k*=2.1; a*=.62; p=mat2(.8,.6,-.6,.8)*p; } normal=normalize((viewMatrix*vec4(-g.x*f*1.4,1.,-g.y*f*1.4,0.)).xyz); }`);
  }));
  sea.position.y = SEA; sea.receiveShadow = true; G.scene.add(sea);
  const grass = G.q.grass ? buildGrass(world) : null;
  return {
    update(cam) {
      for (const c of chunks) { const d = Math.max(Math.abs(c.x - cam.x), Math.abs(c.z - cam.z)); c.far = d >= 640; c.m.geometry = c.geos[d < 170 ? 0 : d < 380 ? 1 : c.far ? 3 : 2]; c.m.castShadow = d < 420; }
      for (const b of blocks.values()) { b.m.visible = b.list.every((c) => c.far); for (const c of b.list) c.m.visible = !b.m.visible; }
      sea.position.x = cam.x; sea.position.z = cam.z;
      if (grass) grass.visible = cam.y < 330;
    },
  };
}

// Blades live on a grid that follows the camera; the vertex shader puts them on the ground.
function buildGrass(world) {
  const hT = new THREE.DataTexture(world.height, N, N, THREE.RedFormat, THREE.FloatType); hT.needsUpdate = true;
  const mask = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) { const b = world.biome, g = b[i * 4 + 3] || world.height[i] < 5 ? 0 : 255 - Math.max(b[i * 4], b[i * 4 + 2]); mask[i * 4] = world.roadDist[i] < 1.2 ? 0 : g; mask[i * 4 + 1] = b[i * 4 + 1]; mask[i * 4 + 3] = 255; }
  const mT = new THREE.DataTexture(mask, N, N); mT.minFilter = mT.magFilter = THREE.LinearFilter; mT.needsUpdate = true;
  const pos = [], ix = []; const blades = 5;
  for (let b = 0; b < blades; b++) { const a = b * 2.4, r = 0.05 + b * 0.035, x = Math.cos(a) * r, z = Math.sin(a) * r, lx = Math.cos(a) * 0.13, lz = Math.sin(a) * 0.13, wx = -Math.sin(a) * 0.022, wz = Math.cos(a) * 0.022, k = pos.length / 3, h = 0.75 + 0.25 * Math.sin(b * 5);
    pos.push(x - wx, 0, z - wz, x + wx, 0, z + wz, x + lx * 0.4 - wx * 0.7, h * 0.6, z + lz * 0.4 - wz * 0.7, x + lx * 0.4 + wx * 0.7, h * 0.6, z + lz * 0.4 + wz * 0.7, x + lx, h, z + lz); ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2, k + 2, k + 3, k + 4); }
  const geo = new THREE.InstancedBufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); geo.setIndex(ix);
  const n = G.q.grass, off = new Float32Array(n * 3); for (let i = 0; i < n; i++) { off[i * 3] = Math.random(); off[i * 3 + 1] = Math.random(); off[i * 3 + 2] = Math.random(); }
  geo.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 3)); geo.instanceCount = n;
  const mat = lit(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, side: THREE.DoubleSide }), 'grass', (s) => {
    Object.assign(s.uniforms, { tH: { value: hT }, tM: { value: mT } });
    s.vertexShader = `uniform highp sampler2D tH; uniform sampler2D tM; uniform vec3 uCam; uniform float uTime; attribute vec3 aOff; varying vec3 vC;
      float hAt(vec2 p){ vec2 g=clamp((p+${HALF}.)/${CELL}.,0.,${N - 2}.); ivec2 i=ivec2(g); vec2 f=fract(g); float a=texelFetch(tH,i,0).r,b=texelFetch(tH,i+ivec2(1,0),0).r,c=texelFetch(tH,i+ivec2(0,1),0).r,d=texelFetch(tH,i+ivec2(1,1),0).r; return f.x+f.y<1.?a+(b-a)*f.x+(c-a)*f.y:d+(c-d)*(1.-f.x)+(b-d)*(1.-f.y); }\n` + s.vertexShader;
    swap(s, 'vertexShader', '#include <begin_vertex>', `float R=62.; vec2 o=aOff.xy*R*2.; vec2 w=o+floor((uCam.xz-o)/(R*2.)+.5)*R*2.; float dist=length(w-uCam.xz);
      vec4 m=texture(tM,(w+${HALF}.+${CELL / 2}.)/${N * CELL}.); float k=smoothstep(.35,.75,m.r)*smoothstep(R,R*.65,dist)*step(aOff.z*.8,m.r); float sc=k*mix(.26,.62,fract(aOff.z*7.3))*mix(1.,.6,m.g);
      float an=aOff.z*40.; mat2 rot=mat2(cos(an),sin(an),-sin(an),cos(an)); vec3 transformed=position*vec3(1.6,1.,1.6)*sc; transformed.xz=rot*transformed.xz; float sw=(sin(uTime*1.9+w.x*.22+w.y*.17)+.5*sin(uTime*4.3+w.x))*.09*position.y*position.y; transformed.xz+=sw*sc*vec2(1.,.6);
      transformed+=vec3(w.x,hAt(w)-.02,w.y); vC=mix(vec3(.03,.06,.012),mix(vec3(.13,.24,.035),vec3(.29,.31,.08),fract(aOff.z*13.)),position.y); vC=mix(vC,vC*vec3(.9,.75,.6),m.g);`);
    s.fragmentShader = 'varying vec3 vC;\n' + s.fragmentShader; swap(s, 'fragmentShader', '#include <map_fragment>', 'diffuseColor.rgb=vC;');
    swap(s, 'fragmentShader', '#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz);');
  });
  const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.receiveShadow = true; G.scene.add(m); return m;
}
