// Moving sun and moon, clouds, stars, aurora, and the lighting they produce.
import * as THREE from 'three';
import { G, U } from './core.js';
import { clamp, lerp, smooth } from '../world/util.js';

const C = (h) => new THREE.Color(h);
// Sun height in degrees -> colours. Values between rows are blended.
const KEYS = [
  { e: -14, zen: C(0x060c1d), hor: C(0x14233f), sun: C(0x8fb0e8), power: 1.15, amb: 1.15, glow: C(0x101a30) },
  { e: -6, zen: C(0x0b1736), hor: C(0x3a3550), sun: C(0x8fb0e8), power: 0.4, amb: 0.95, glow: C(0x7a3b3a) },
  { e: 0, zen: C(0x24406f), hor: C(0xd98a5a), sun: C(0xff7a35), power: 1.5, amb: 0.85, glow: C(0xff7a3a) },
  { e: 8, zen: C(0x2d62a8), hor: C(0xe3b98d), sun: C(0xffb273), power: 3.0, amb: 0.8, glow: C(0xffb070) },
  { e: 25, zen: C(0x2f74c4).multiplyScalar(1.15), hor: C(0xc6dcec).multiplyScalar(1.2), sun: C(0xffe3c0), power: 4.2, amb: 0.95, glow: C(0xffe2bd) },
  { e: 70, zen: C(0x2a70c8).multiplyScalar(1.2), hor: C(0xc2dcf2).multiplyScalar(1.3), sun: C(0xfff3e2), power: 4.8, amb: 1.0, glow: C(0xfff0dc) },
];

export class Sky {
  constructor() {
    const u = (this.u = { uSun: { value: new THREE.Vector3(0, 1, 0) }, uMoon: { value: new THREE.Vector3(0, 1, 0) }, uZen: { value: C(0) }, uHor: { value: C(0) }, uGlow: { value: C(0) }, uSunCol: { value: C(0) },
      uCloud: { value: 0.4 }, uAurora: { value: 0 }, uNight: U.night, uTime: U.time, uFlash: { value: 0 }, uEnv: { value: 0 } });
    this.mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false, uniforms: u,
      vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }',
      fragmentShader: `varying vec3 d; uniform vec3 uSun,uMoon,uZen,uHor,uGlow,uSunCol; uniform float uEnv,uCloud,uAurora,uNight,uTime,uFlash;
      float h(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
      float n(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);}
      float fb(vec3 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*n(p);p=p*2.07+3.1;a*=.5;}return s;}
      void main(){
        vec3 v=normalize(d); float y=max(v.y,0.), sd=max(dot(v,uSun),0.);
        vec3 c=mix(uHor,uZen,pow(clamp(y*1.5,0.,1.),.55));
        c+=uGlow*(pow(sd,6.)*.22+pow(sd,40.)*.5)*(1.-uNight*.8)*exp(-y*1.2);
        c+=uSunCol*smoothstep(.99985,.99996,dot(v,uSun))*60.*step(-.02,uSun.y);
        if(uNight>.02){ vec3 q=v*260.; vec3 id=floor(q); float r=h(id+7.); float s=smoothstep(.35,.0,length(fract(q)-.5))*step(.9965,r);
          c+=vec3(.8,.9,1.)*s*uNight*(1.2+.8*sin(uTime*3.+r*900.))*smoothstep(0.,.2,v.y);
          float m=dot(v,uMoon); vec3 mv=v-uMoon*m; c+=vec3(.9,.95,1.)*uNight*(smoothstep(.99955,.9997,m)*(1.6+1.2*n(mv*220.))+pow(max(m,0.),300.)*.12); }
        if(uAurora>.01&&v.y>.02){ vec3 a=vec3(0.); for(int i=0;i<18;i++){ float f=float(i)/18.; vec2 p=v.xz/(v.y+.12)*(1.+f*.55); float w=n(vec3(p*.55,uTime*.035))*3.1; float k=1.-abs(sin(p.x*.75+w+p.y*.35)); k=pow(k,9.)*(.35+.9*n(vec3(p*5.,uTime*.25))); a+=k*mix(vec3(.08,1.,.45),vec3(.55,.15,1.),f)*(1.-f*.75); } c+=a*.13*uAurora*smoothstep(.02,.3,v.y); }
        if(v.y>.015){ vec2 p=v.xz/(v.y+.09)*1.15; vec3 q=vec3(p+uTime*.004,uTime*.006); float w=fb(q); float k=smoothstep(1.-uCloud,1.-uCloud+.34,w*1.25);
          if(k>.001){ float l=fb(q+vec3(uSun.xz*.22,0.)); float shade=clamp((w-l)*2.6+.55,0.,1.); vec3 lite=uSunCol*.2+uHor*.55, dark=mix(uZen,uHor,.45)*.62;
            vec3 cc=mix(dark,lite,shade)+uGlow*pow(sd,8.)*.5*(1.-k*.6)*(1.-uNight); cc+=uFlash*vec3(.7,.8,1.); c=mix(c,cc,k*smoothstep(.015,.16,v.y)*.94); } }
        if(v.y<0.)c=mix(c,uHor*.35,smoothstep(0.,-.25,v.y));
        if(uEnv>.5){ float l=dot(c,vec3(.3,.55,.15)); c=mix(c,vec3(l)*vec3(1.03,1.,.95),.55); if(v.y<0.)c=mix(c,vec3(l)*vec3(1.1,1.,.82),.5); }
        gl_FragColor=vec4(max(c,0.),1.);
      }` });
    this.mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(10, 5), this.mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 1000;
    G.scene.add(this.mesh);
    this.envScene = new THREE.Scene(); const em = new THREE.Mesh(new THREE.IcosahedronGeometry(50, 4), this.mat.clone()); em.material.uniforms = { ...u, uEnv: { value: 1 } };
    em.material.vertexShader = 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }'; this.envScene.add(em);
    this.pmrem = new THREE.PMREMGenerator(G.renderer);
    this.fill = new THREE.HemisphereLight(0xff9fc8, 0x4a6cff, 0); G.scene.add(this.fill); this.envIn = 0; this.hour = 12; this.fog = 0; this.light = new THREE.Vector3();
    this.sunColor = C(0); this.ambient = C(0); this.w = { cloud: 0.4, mist: 0, dim: 1 };
  }

  // hour 0-24, weather { cloud, mist, dim }, aurora 0-1
  update(hour, weather, aurora, dt) {
    for (const k in weather) this.w[k] = lerp(this.w[k] ?? weather[k], weather[k], clamp(dt * 0.5));
    this.hour = hour;
    const a = ((hour - 6) / 12) * Math.PI, lift = 0.95, u = this.u, sun = u.uSun.value.set(Math.cos(a), Math.sin(a) * lift, 0.42).normalize();
    const e = Math.asin(sun.y) * 57.3; let i = 0; while (i < KEYS.length - 2 && e > KEYS[i + 1].e) i++;
    const A = KEYS[i], B = KEYS[i + 1], t = clamp((e - A.e) / (B.e - A.e)), { dim, cloud, mist } = this.w, grey = clamp((cloud - 0.55) * 2);
    const night = (U.night.value = 1 - smooth(e, -7, 3)); this.elevation = e;
    u.uMoon.value.set(-sun.x, Math.max(0.35, -sun.y), -0.5).normalize();
    for (const [n, k] of [['uZen', 'zen'], ['uHor', 'hor'], ['uGlow', 'glow']]) { const c = u[n].value.lerpColors(A[k], B[k], t), g = c.r * 0.3 + c.g * 0.5 + c.b * 0.2; c.lerp(new THREE.Color(g, g * 1.02, g * 1.06), grey * 0.75).multiplyScalar(lerp(1, dim, 0.6)); }
    this.sunColor.lerpColors(A.sun, B.sun, t); u.uSunCol.value.copy(this.sunColor);
    const power = lerp(A.power, B.power, t) * dim;
    const l = this.light.copy(e > -3 ? sun : u.uMoon.value); l.y = Math.max(l.y, 0.09); l.normalize();
    u.uCloud.value = cloud; u.uAurora.value = aurora * night;
    if (u.uFlash.value > 0) u.uFlash.value = Math.max(0, u.uFlash.value - dt * 4);
    for (const L of G.csm.lights) { L.color.copy(this.sunColor); L.intensity = power + u.uFlash.value * 2; }
    G.csm.lightDirection.copy(l).negate(); this.power = power;
    this.ambient.copy(u.uHor.value).lerp(u.uZen.value, 0.35).multiplyScalar(lerp(1, 0.9, night));
    this.mist = mist;
    G.scene.environmentIntensity = lerp(A.amb, B.amb, t) * lerp(1.6, 1.9, night) * (1 + (this.city ?? 0) * night * 0.45); this.fill.intensity = (this.city ?? 0) * night * 0.35;
    if ((this.envIn -= dt) <= 0) { this.envIn = 2.5; this.refreshEnv(); }
  }
  refreshEnv() {
    const au = this.u.uAurora.value; this.u.uAurora.value = au * 0.6;
    const rt = this.pmrem.fromScene(this.envScene, 0, 0.1, 100); this.u.uAurora.value = au;
    G.scene.environment = rt.texture; this.old?.dispose(); this.old = rt;
  }
}
export const WEATHER = {
  clear: { cloud: 0.42, mist: 0.25, dim: 1, rain: 0, snow: 0 }, cloudy: { cloud: 0.72, mist: 0.5, dim: 0.5, rain: 0, snow: 0 },
  rain: { cloud: 0.95, mist: 1.2, dim: 0.28, rain: 1, snow: 0 }, fog: { cloud: 0.6, mist: 3.6, dim: 0.6, rain: 0, snow: 0 }, snow: { cloud: 0.85, mist: 1.7, dim: 0.45, rain: 0, snow: 1 },
};
