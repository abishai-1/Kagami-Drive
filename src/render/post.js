// Ambient occlusion, volumetric fog with light shafts, bloom, motion blur and film-style colour.
import * as THREE from 'three';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { G, U } from './core.js';

const VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
const REC = 'uniform sampler2D tDepth; uniform mat4 iP,iV; vec3 vpos(vec2 u,float d){ vec4 p=iP*vec4(vec3(u,d)*2.-1.,1.); return p.xyz/p.w; } float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}\n';
export class Post {
  constructor() {
    const { q } = G, hf = { type: THREE.HalfFloatType };
    this.main = new THREE.WebGLRenderTarget(4, 4, { ...hf, samples: q.msaa }); this.main.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.ao = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false }); this.fog = new THREE.WebGLRenderTarget(4, 4, { ...hf, depthBuffer: false }); this.comp = new THREE.WebGLRenderTarget(4, 4, { ...hf, depthBuffer: false });
    const iP = { value: G.camera.projectionMatrixInverse }, iV = { value: G.camera.matrixWorld }, tDepth = { value: this.main.depthTexture }, res = (this.res = { value: new THREE.Vector2() });
    const sm = (uniforms, fragmentShader, defines = {}) => new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { tDepth, iP, iV, res, ...uniforms }, vertexShader: VS, fragmentShader: 'varying vec2 vUv; uniform vec2 res;\n' + REC + fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, defines }));
    this.aoQ = sm({ P: { value: G.camera.projectionMatrix } }, `uniform mat4 P; void main(){ float d=texture2D(tDepth,vUv).r; if(d>=.99999){gl_FragColor=vec4(1.);return;} vec3 p=vpos(vUv,d); if(-p.z>140.){gl_FragColor=vec4(1.);return;} vec3 n=normalize(cross(dFdx(p),dFdy(p)));
      float r=mix(.7,2.2,smoothstep(5.,60.,-p.z)), a=ign(gl_FragCoord.xy)*6.283, o=0.; for(int i=0;i<10;i++){ float f=(float(i)+.5)/10.; float t=a+float(i)*2.4; vec2 off=vec2(cos(t),sin(t))*sqrt(f)*r*P[1][1]/-p.z*.5; off.x*=res.y/res.x; vec2 u=vUv+off; vec3 s=vpos(u,texture2D(tDepth,u).r)-p; float l=length(s); o+=max(0.,dot(n,s)/(l+.001)-.12)*smoothstep(r*2.2,r*.3,l); } gl_FragColor=vec4(vec3(clamp(1.-o/10.*2.1,0.,1.)),1.); }`);
    this.fu = { sh: { value: null }, sm: { value: new THREE.Matrix4() }, hasSh: { value: 0 }, sun: { value: new THREE.Vector3() }, sunC: { value: new THREE.Color() }, amb: { value: new THREE.Color() }, mist: { value: 0.3 }, base: { value: 8 }, uTime: U.time, uNight: U.night, glow: { value: new THREE.Color() } };
    this.fogQ = sm(this.fu, `uniform highp sampler2DShadow sh; uniform mat4 sm; uniform float hasSh,mist,base,uTime,uNight; uniform vec3 sun,sunC,amb,glow;
      float hs(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));} float ns(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(hs(i),hs(i+vec3(1,0,0)),f.x),mix(hs(i+vec3(0,1,0)),hs(i+vec3(1,1,0)),f.x),f.y),mix(mix(hs(i+vec3(0,0,1)),hs(i+vec3(1,0,1)),f.x),mix(hs(i+vec3(0,1,1)),hs(i+vec3(1,1,1)),f.x),f.y),f.z);}
      float den(vec3 p){ return mist*(.0011+.0042*exp(-max(p.y-base,0.)/16.)); }
      void main(){ float d=texture2D(tDepth,vUv).r; bool skyP=d>=.99999; vec3 vp=vpos(vUv,d); vec3 o=iV[3].xyz, w=(iV*vec4(vp,1.)).xyz, r=w-o; float L=length(r); r/=L; if(skyP)L=5000.;
        float mu=dot(r,sun), g=.72, ph=.04+.35*(1.-g*g)/pow(1.+g*g-2.*g*mu,1.5)*.25; vec3 S=vec3(0.); float T=1.; float N=min(L,170.), j=ign(gl_FragCoord.xy); float prev=0.;
        for(int i=0;i<STEPS;i++){ float f=(float(i)+j)/float(STEPS); float t=N*f*f; float dt=max(t-prev,0.); prev=t; vec3 p=o+r*t; float k=den(p)*(.45+1.1*ns(p*.045+vec3(uTime*.12,0.,uTime*.07))); float s=1.;
          if(hasSh>.5){ vec4 c=sm*vec4(p,1.); c.xyz/=c.w; if(all(greaterThan(c.xyz,vec3(0.)))&&all(lessThan(c.xyz,vec3(1.))))s=texture(sh,vec3(c.xy,c.z-.0006)); }
          float e=exp(-k*dt); S+=T*(1.-e)*(sunC*ph*s*1.25+amb); T*=e; }
        if(L>N){ float far=L-N; vec3 p=o+r*N; float a=mist*.0011*far*.55; float b=abs(r.y)<1e-3?far:(1.-exp(-far*r.y/60.))*60./r.y; b=clamp(b,0.,far); a+=mist*.0016*exp(-max(p.y-base,0.)/60.)*b; a=min(a,skyP?1.4*smoothstep(.22,-.03,r.y)*min(mist,2.5):9.); float e=exp(-a); vec3 c=amb+sunC*ph*.55+glow*pow(max(mu,0.),6.)*.25*(1.-uNight); S+=T*(1.-e)*c; T*=e; }
        gl_FragColor=vec4(S,T); }`, { STEPS: q.volumetric });
    this.cu = { tC: { value: this.main.texture }, tA: { value: this.ao.texture }, tF: { value: this.fog.texture }, pv: { value: new THREE.Matrix4() }, blur: { value: 0 }, useAO: { value: q.ao ? 1 : 0 } };
    this.compQ = sm(this.cu, `uniform sampler2D tC,tA,tF; uniform mat4 pv; uniform float blur,useAO;
      void main(){ float d=texture2D(tDepth,vUv).r; vec3 p=vpos(vUv,d); float z=-p.z; vec2 h=2./res; float ao=0.,ws=0.; vec4 fg=vec4(0.); float fw=0.;
        for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){ vec2 u=vUv+vec2(i,j)*h*1.4; float zz=-vpos(u,texture2D(tDepth,u).r).z; float w=1./(1.+abs(zz-z)*2./(1.+z*.05)); ao+=texture2D(tA,u).r*w; ws+=w; fg+=texture2D(tF,u)*w; fw+=w; }
        ao=mix(1.,ao/ws,useAO); fg/=fw; vec3 c=texture2D(tC,vUv).rgb;
        if(blur>.001){ vec4 w=iV*vec4(p,1.); vec4 q=pv*w; vec2 v=(vUv-(q.xy/q.w*.5+.5))*blur*smoothstep(9.,20.,z); float l=length(v); v*=min(1.,.035/max(l,1e-5)); float j=ign(gl_FragCoord.xy); vec3 s=c; float n=1.; for(int i=0;i<7;i++){ vec2 u=vUv+v*((float(i)+j)/7.-.5)*1.6; float zz=-vpos(u,texture2D(tDepth,u).r).z; float k=smoothstep(8.,14.,zz); s+=min(texture2D(tC,u).rgb,vec3(20.))*k; n+=k; } c=s/n; }
        c*=ao; gl_FragColor=vec4(min(c*fg.a+fg.rgb,vec3(60.)),1.); }`);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.32, 0.65, 1.05);
    this.ou = { tC: { value: this.comp.texture }, exposure: { value: 1 }, uTime: U.time, speed: { value: 0 }, sat: { value: 1.06 } };
    this.outQ = sm(this.ou, `uniform sampler2D tC; uniform float exposure,uTime,speed,sat; vec3 aces(vec3 x){ const mat3 a=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777), b=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); x=a*x; x=(x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081); return clamp(b*x,0.,1.); }
      void main(){ vec2 q=vUv-.5; float r=dot(q,q); vec2 ca=q*r*(.004+.012*speed); vec3 c=vec3(texture2D(tC,vUv-ca).r,texture2D(tC,vUv).g,texture2D(tC,vUv+ca).b); c*=exposure; c*=1.-r*.62; c=aces(c); float l=dot(c,vec3(.21,.72,.07)); c=mix(vec3(l),c,sat); c=mix(c,c*c*(3.-2.*c),.16); c+=(ign(gl_FragCoord.xy+fract(uTime)*61.)-.5)/180.; gl_FragColor=vec4(c,1.); 
      #include <colorspace_fragment>
      }`);
    this.pv = new THREE.Matrix4(); this.motion = 1; this.exposure = 1;
  }
  resize(w, h) { this.main.setSize(w, h); this.comp.setSize(w, h); const a = Math.max(2, w >> 1), b = Math.max(2, h >> 1); this.ao.setSize(a, b); this.fog.setSize(a, b); this.bloom.setSize(w >> 1, h >> 1); this.res.value.set(w, h); }
  render(sky, dt, speed) {
    const { renderer: r, scene, camera, csm } = G; r.info.reset(); r.setRenderTarget(this.main); r.render(scene, camera);
    this.stats = { calls: r.info.render.calls, tris: r.info.render.triangles };
    const L = csm.lights[csm.lights.length - 1], f = this.fu; f.sh.value = L.shadow.map?.depthTexture ?? null; f.hasSh.value = f.sh.value ? 1 : 0; f.sm.value.copy(L.shadow.matrix); f.sun.value.copy(sky.light); f.sunC.value.copy(sky.sunColor).multiplyScalar(sky.power); f.amb.value.copy(sky.ambient).multiplyScalar(0.75); f.mist.value = sky.mist; f.glow.value.copy(sky.u.uGlow.value); f.base.value = this.base ?? 8;
    if (this.cu.useAO.value) { r.setRenderTarget(this.ao); this.aoQ.render(r); } r.setRenderTarget(this.fog); this.fogQ.render(r);
    this.cu.pv.value.copy(this.pv); this.cu.blur.value = this.motion * Math.min(1.4, 0.0125 / Math.max(dt, 0.002)) * (dt > 0 ? 1 : 0); r.setRenderTarget(this.comp); this.compQ.render(r); this.pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const n = U.night.value; this.bloom.strength = 0.22 + n * 0.3; this.bloom.threshold = 1.1 - n * 0.35; this.bloom.render(r, this.comp, this.comp, dt, false);
    const el = sky.elevation, low = Math.max(0, 1 - Math.abs(el - 4) / 16), e = 1.02 + n * 0.75 + low * 0.55 + (1 - sky.w.dim) * 0.35 * (1 - n); this.exposure += (e - this.exposure) * Math.min(1, dt * 1.5 + 0.02); this.ou.exposure.value = this.exposure; this.ou.speed.value = speed; r.setRenderTarget(null); this.outQ.render(r);
  }
}
