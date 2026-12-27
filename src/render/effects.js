// Tyre smoke, dust, sparks, skid marks, rain and snow.
import * as THREE from 'three';
import { G, U } from './core.js';

export class Effects {
  constructor() {
    const n = (this.n = 700), g = new THREE.BufferGeometry(); this.p = new Float32Array(n * 3); this.c = new Float32Array(n * 4); this.s = new Float32Array(n); this.v = Array.from({ length: n }, () => ({ life: 0, max: 1, vx: 0, vy: 0, vz: 0, grow: 1, base: 1, a: 1, spark: false })); this.next = 0;
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setAttribute('aC', new THREE.BufferAttribute(this.c, 4)); g.setAttribute('aS', new THREE.BufferAttribute(this.s, 1));
    this.uL = { value: new THREE.Color(1, 1, 1) };
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uL: this.uL, uH: { value: 800 } },
      vertexShader: 'attribute vec4 aC; attribute float aS; varying vec4 vC; varying float vR; uniform float uH; void main(){ vC=aC; vR=position.x*7.+position.z*3.; vec4 m=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*m; gl_PointSize=min(aS*uH/max(.5,-m.z),900.); }',
      fragmentShader: 'varying vec4 vC; varying float vR; uniform vec3 uL; float h(vec2 p){return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);} void main(){ vec2 q=gl_PointCoord*2.-1.; float r=dot(q,q); if(r>1.)discard; if(vC.a>1.){ gl_FragColor=vec4(vC.rgb*exp(-r*6.),0.); return; } float a=(1.-r)*(1.-r)*(.35+n(q*2.2+vR)*.95)*vC.a; gl_FragColor=vec4(vC.rgb*uL*a,a); }' }));
    this.points.frustumCulled = false; this.points.renderOrder = 5; G.scene.add(this.points);
    this.max = 1600; this.mark = 0; this.mp = new Float32Array(this.max * 12); const mg = new THREE.BufferGeometry(), ix = []; this.ma = new THREE.BufferAttribute(this.mp, 3).setUsage(THREE.DynamicDrawUsage); mg.setAttribute('position', this.ma); for (let i = 0; i < this.max; i++) ix.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2); mg.setIndex(ix);
    const mm = new THREE.Mesh(mg, new THREE.MeshBasicMaterial({ color: 0x050506, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -16 })); mm.frustumCulled = false; mm.renderOrder = 1; G.scene.add(mm); this.trail = new Map();

    const rn = 5200, rp = new Float32Array(rn * 6), ra = new Float32Array(rn * 2); for (let i = 0; i < rn; i++) { const a = [Math.random(), Math.random(), Math.random()]; rp.set(a, i * 6); rp.set(a, i * 6 + 3); ra[i * 2 + 1] = 1; }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(rp, 3)); rg.setAttribute('aE', new THREE.BufferAttribute(ra, 1)); this.uV = { value: new THREE.Vector3() }; this.uR = { value: 0 }; this.uS = { value: 0 };
    const wrap = 'vec3 B=vec3(44.,26.,44.); vec3 o=position*B; vec3 w=mod(o-uCam+vel*uTime,B)-B*.5; vec3 P=uCam+w;';
    this.rain = new THREE.LineSegments(rg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uCam: U.cam, uTime: U.time, uV: this.uV, uR: this.uR, uL: this.uL }, vertexShader: `uniform vec3 uCam,uV; uniform float uTime; attribute float aE; varying float vA; void main(){ vec3 vel=vec3(-2.,-19.,1.); ${wrap} P+=(vel-uV*.55)*.028*aE; vA=1.-aE*.7; gl_Position=projectionMatrix*viewMatrix*vec4(P,1.); }`, fragmentShader: 'varying float vA; uniform float uR; uniform vec3 uL; void main(){ gl_FragColor=vec4((uL*.5+.08)*vA*.32*uR,1.); }' })); this.rain.frustumCulled = false; this.rain.renderOrder = 6; G.scene.add(this.rain);
    const sn = 6500, sp = new Float32Array(sn * 3); for (let i = 0; i < sn * 3; i++) sp[i] = Math.random(); const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    this.snow = new THREE.Points(sg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uCam: U.cam, uTime: U.time, uS: this.uS, uL: this.uL, uH: { value: 800 } }, vertexShader: `uniform vec3 uCam; uniform float uTime,uH; varying float vF; void main(){ vec3 vel=vec3(1.6,-2.6,.9); ${wrap} P.x+=sin(uTime*1.3+position.z*40.)*.4; vec4 m=viewMatrix*vec4(P,1.); vF=smoothstep(22.,12.,length(w))*smoothstep(.6,2.,-m.z); gl_Position=projectionMatrix*m; gl_PointSize=clamp(.05*uH/max(.4,-m.z),1.,22.); }`, fragmentShader: 'varying float vF; uniform float uS; uniform vec3 uL; void main(){ float r=length(gl_PointCoord-.5); gl_FragColor=vec4(uL*1.1+.04,smoothstep(.5,.1,r)*vF*uS*.85); }' })); this.snow.frustumCulled = false; this.snow.renderOrder = 6; G.scene.add(this.snow);
  }

  add(x, y, z, o) {
    const i = this.next++ % this.n, v = this.v[i]; Object.assign(v, { life: 1, max: 1, vx: 0, vy: 0.6, vz: 0, grow: 3, base: 0.8, a: 0.5, spark: false }, o); v.max = v.life; this.p.set([x, y, z], i * 3); const c = o.color ?? [0.8, 0.8, 0.8]; this.c.set([c[0], c[1], c[2], v.a], i * 4); this.s[i] = v.base;
  }
  sparks(car, n = 8) { for (let i = 0; i < n; i++) this.add(car.x + (Math.random() - 0.5) * 1.8, car.y + 0.35 + Math.random() * 0.4, car.z + (Math.random() - 0.5) * 1.8, { life: 0.25 + Math.random() * 0.35, vx: car.vx * 0.6 + (Math.random() - 0.5) * 9, vy: 1 + Math.random() * 4, vz: car.vz * 0.6 + (Math.random() - 0.5) * 9, grow: 0, base: 0.07, a: 1, spark: true, color: [4, 1.9, 0.5] }); }
  clear() { this.mp.fill(0); this.ma.needsUpdate = true; this.trail.clear(); for (const v of this.v) v.life = 0; this.s.fill(0); }

  emit(car, dt) {
    const s = car.g?.surface, sp = car.speed; if (car.air > 0.15) { this.trail.delete(car); return; }
    const slide = (car.drifting && Math.abs(car.side) > 3) || Math.abs(car.side) > 8, hard = s === 'asphalt', loose = !hard && sp > 7;
    const fx = Math.sin(car.heading), fz = Math.cos(car.heading), w = [-0.75, 0.75].map((o) => [car.x - fx * 1.35 - fz * o, car.z - fz * 1.35 + fx * o]);
    const rate = slide ? 70 : loose ? Math.min(60, sp * 1.6) : hard && this.wet > 0.4 && sp > 14 ? 45 : 0; let n = rate * dt; n = Math.floor(n) + (Math.random() < n % 1 ? 1 : 0);
    for (let i = 0; i < n; i++) { const [x, z] = w[Math.random() < 0.5 ? 0 : 1], j = () => (Math.random() - 0.5) * 1.4;
      const o = s === 'snow' || s === 'snowroad' ? { color: [0.9, 0.94, 1], a: 0.5, life: 0.9, base: 0.5, grow: 3 } : hard ? (slide && !(this.wet > 0.4) ? { color: [0.78, 0.78, 0.8], a: 0.42, life: 1.5 + Math.random(), base: 0.7, grow: 3.4 } : { color: [0.6, 0.65, 0.7], a: 0.2, life: 0.5, base: 0.5, grow: 4 }) : { color: s === 'grass' ? [0.35, 0.33, 0.2] : [0.55, 0.42, 0.28], a: 0.5, life: 1.4 + Math.random(), base: 0.6, grow: 4 };
      this.add(x + j() * 0.3, car.y + 0.2, z + j() * 0.3, { ...o, vx: car.vx * 0.25 + j(), vy: 0.7 + Math.random() * 0.9, vz: car.vz * 0.25 + j() }); }
    if (!(slide && hard)) { this.trail.delete(car); return; }
    const last = this.trail.get(car), y = car.y + 0.035; if (last && Math.hypot(w[0][0] - last.w[0][0], w[0][1] - last.w[0][1]) < 0.5) return;
    if (last) { w.forEach(([x, z], i) => { const [px, pz] = last.w[i], l = Math.hypot(x - px, z - pz) || 1, a = (-(z - pz) / l) * 0.13, b = ((x - px) / l) * 0.13; this.mp.set([px - a, last.y, pz - b, px + a, last.y, pz + b, x - a, y, z - b, x + a, y, z + b], (this.mark++ % this.max) * 12); }); this.ma.needsUpdate = true; }
    this.trail.set(car, { w, y });
  }

  update(dt, sky, weather, focus) {
    this.wet = U.wet.value; const h = G.renderer.domElement.height; this.points.material.uniforms.uH.value = this.snow.material.uniforms.uH.value = h;
    this.uL.value.copy(sky.sunColor).multiplyScalar(sky.power * 0.16).add(sky.ambient); if (focus) this.uV.value.set(focus.vx, 0, focus.vz);
    for (let i = 0; i < this.n; i++) { const v = this.v[i]; if (v.life <= 0) { this.s[i] = 0; continue; } v.life -= dt; const t = 1 - v.life / v.max; if (v.spark) v.vy -= 14 * dt; else { v.vx *= 1 - 1.6 * dt; v.vz *= 1 - 1.6 * dt; } this.p[i * 3] += v.vx * dt; this.p[i * 3 + 1] += v.vy * dt; this.p[i * 3 + 2] += v.vz * dt; this.s[i] = v.life > 0 ? v.base * (1 + t * v.grow) : 0; this.c[i * 4 + 3] = v.spark ? 2 : v.a * (1 - t); }
    for (const k of ['position', 'aC', 'aS']) this.points.geometry.attributes[k].needsUpdate = true;
    this.uR.value += (weather.rain - this.uR.value) * Math.min(1, dt); this.uS.value += (weather.snow - this.uS.value) * Math.min(1, dt); this.rain.visible = this.uR.value > 0.02; this.snow.visible = this.uS.value > 0.02;
  }
}
