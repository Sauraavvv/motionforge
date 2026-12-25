import * as THREE from 'three';
import { makeAccum } from 'accum';
import { bakePose, key, ss, L, SN, NC, T0, DT, ROWS, T_IMPACT, CENTER, FLUKE, HD } from './rig.js';
import * as G from './geo.js';
import { splash } from './splash.js';
const A = makeAccum(document.getElementById('c')),
  R = A.renderer,
  W = LOOK.width,
  H = LOOK.height,
  GRAV = 8.2,
  cam = new THREE.PerspectiveCamera(LOOK.fov(38, 0.78), W / H, 0.5, 900);
await new Promise((r) => setTimeout(r, 50)); // let the load event fire before the long bake
const pose = bakePose();
const tex = (d) => {
  const t = new THREE.DataTexture(d, SN * NC, ROWS, THREE.RGBAFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
};
R.getContext().getExtension('OES_texture_float_linear');
const NL = 12,
  U = {
    tPos: { value: tex(pose.pos) },
    tTan: { value: tex(pose.tan) },
    tUp: { value: tex(pose.up) },
    dW: { value: null },
    dS: { value: null },
    w: { value: 0 },
    res: { value: new THREE.Vector2(W, H) },
    fpx: { value: 1 },
    zf: { value: 30 },
    apt: { value: 0.045 },
    shut: { value: 0 },
    ev: { value: [0, 1, 2].map(() => new THREE.Vector4()) },
    dome: { value: new THREE.Vector4() },
    LP: { value: Array.from({ length: NL }, () => new THREE.Vector4()) },
    LC: { value: Array.from({ length: NL }, () => new THREE.Vector3()) },
    invP: { value: new THREE.Matrix4() },
    camW: { value: new THREE.Matrix4() },
    gl: { value: 1 },
    fin: { value: 0 },
    uw: { value: 1 },
    cav: { value: new THREE.Vector4() },
    cvc: { value: new THREE.Vector4() },
    fk: { value: 1 },
    occ: { value: 0 },
  };
const COMMON = `precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D tPos, tTan, tUp, dW, dS; uniform float w, fpx, zf, apt, gl, fin; uniform vec2 res; uniform vec4 ev[3], dome, LP[${NL}]; uniform vec3 LC[${NL}]; uniform float uw; uniform vec4 cav, cvc; uniform float fk, occ;
float h1(float n){ return fract(sin(n*127.1)*43758.5453); }
float vn(float x){ float i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(h1(i),h1(i+1.),f); }
void fr(float au, float t, out vec3 c, out vec3 T, out vec3 Up){ vec2 uv=vec2(au,((t-(${T0}))/${DT}+.5)/${ROWS}.); c=texture(tPos,uv).xyz; T=normalize(texture(tTan,uv).xyz); Up=texture(tUp,uv).xyz; Up=normalize(Up-T*dot(Up,T)); }
float wv(vec2 p, vec2 d, float k, float a, float ph){ float s=.5+.5*sin(dot(p,d)*k-w*sqrt(9.*k)+ph); return a*(2.*pow(s,1.8)-.85); }
float sea(vec2 p){ float far=1./(1.+length(p)*.006);
  float h=wv(p,vec2(.35,.94),.30,.30,0.)+wv(p,vec2(-.62,.78),.52,.17,1.7)+wv(p,vec2(.9,.43),.9,.09,4.)+wv(p,vec2(-.2,.98),1.55,.055,2.)+wv(p,vec2(.71,-.7),2.6,.03,5.)+wv(p,vec2(-.95,.3),4.3,.014,3.);
  h*=far; vec2 q=p-dome.xy; h+=dome.z*exp(-dot(q,q)/(dome.w*dome.w));
  for(int i=0;i<3;i++){ float tau=w-ev[i].z; if(tau<=0.) continue; vec2 e=p-ev[i].xy; float r=length(e), s=r-1.2-5.6*tau*(1.-.05*tau); float env=exp(-max(s,0.)*max(s,0.)*3.)*exp(min(s,0.)*.30);
    h+=ev[i].w*cos(s*2.1)*env*smoothstep(0.,.35,tau)/sqrt(1.+r*.35)*exp(-tau*.35); h-=ev[i].w*1.3*exp(-r*r/(3.+tau*4.))*smoothstep(0.,.15,tau)*exp(-tau*2.6); }
  if(cav.w>0.){ vec2 e=p-cvc.xy; float r=length(vec2(dot(e,cvc.zw)/cav.x,dot(e,vec2(-cvc.w,cvc.z))/cav.y)); h-=cav.z*exp(-r*r*r*r); h+=cav.w*exp(-(r-1.32)*(r-1.32)*11.); }
  return h; }
float ringE(vec2 p){ float o=0.; for(int i=0;i<3;i++){ float tau=w-ev[i].z; if(tau<=0.) continue; float r=length(p-ev[i].xy), s=r-1.2-5.6*tau*(1.-.05*tau); o+=ev[i].w*(exp(-s*s*1.6)+.55*pow(.5+.5*cos(s*2.1),3.)*exp(min(s,0.)*.28)*exp(-max(s,0.)*4.))*exp(-tau*.55)*smoothstep(0.,.2,tau); } return o; }
`;
// one primitive for everything: a gaussian (or bokeh disc) swept along a segment. Points = energy spread along the segment, threads = constant energy per length.
const EMIT =
  COMMON +
  `flat out vec4 vG; flat out vec3 vC; out vec2 vP;
vec2 px(vec3 q){ vec4 c=projectionMatrix*viewMatrix*vec4(q,1.); return (c.xy/c.w*.5+.5)*res; }
float vz(vec3 q){ return -(viewMatrix*vec4(q,1.)).z; }
float vis(sampler2D d, vec3 q, float b){ return 1.-smoothstep(b, b*2.2, vz(q)-textureLod(d, px(q)/res, 0.).r); }
void kill(){ gl_Position=vec4(9.,9.,9.,1.); vC=vec3(0.); vG=vec4(1.); vP=vec2(0.); }
void emit(vec3 a, vec3 b, float r0, vec3 col, float line){ float za=vz(a), zb=vz(b); if(min(za,zb)<1.5 || max(col.r,max(col.g,col.b))<1e-5){ kill(); return; }
  float z=.5*(za+zb), coc=apt*fpx*abs(1./z-1./zf); vec2 pa=px(a), pb=px(b), d=pb-pa; float len=length(d); vec2 e=len>1e-3?d/len:vec2(1.,0.), n=vec2(-e.y,e.x);
  float disc=(line<.5&&coc>2.4)?1.:0., s=disc>.5?coc:sqrt(r0*r0+coc*coc*.3); len=max(len,.4); float m=disc>.5?s+1.5:s*3.; vec2 c=vec2(gl_VertexID&1, gl_VertexID>>1); vec2 q=vec2(mix(-m,len+m,c.x), mix(-m,m,c.y));
  float fl=line>.5?30./z:900./(z*z); if(line<.5) fl/=len; vP=q; vG=vec4(s,len,disc,line); vC=col*fl; vec2 o=(pa+e*q.x+n*q.y)/res*2.-1.; gl_Position=vec4(o,0.,1.); if(any(greaterThan(abs(o),vec2(3.)))) kill(); }
`;
const FS = `precision highp float; flat in vec4 vG; flat in vec3 vC; in vec2 vP; out vec4 o;
float erf(float x){ float t=1./(1.+.47047*abs(x)); float r=1.-(.3480242*t-.0958798*t*t+.7478556*t*t*t)*exp(-x*x); return x<0.?-r:r; }
void main(){ float k; if(vG.z>.5){ float d=length(vec2(vP.x-clamp(vP.x,0.,vG.y),vP.y)), q=d/vG.x; k=(1.-smoothstep(vG.x-1.,vG.x+1.,d))*(.75+.5*q*q)*vG.y/(3.1416*vG.x*vG.x+2.*vG.x*vG.y); } else { float s=vG.x*1.41421; k=exp(-vP.y*vP.y/(s*s))/(vG.x*2.5066)*.5*(erf(vP.x/s)-erf((vP.x-vG.y)/s)); } o=vec4(vC*k,1.); }`;
const mat = (vs) =>
  new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: U,
    vertexShader: EMIT + vs,
    fragmentShader: FS,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    blendEquation: THREE.AddEquation,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
const inst = (n, at) => {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3));
  g.setIndex([0, 1, 2, 1, 3, 2]);
  for (const k in at) g.setAttribute(k, at[k]);
  g.instanceCount = n;
  return g;
};
const V4 = (d) => new THREE.InstancedBufferAttribute(d, 4),
  il = (d, stride, names) => {
    const b = new THREE.InstancedInterleavedBuffer(d, stride);
    return Object.fromEntries(names.map((n, i) => [n, new THREE.InterleavedBufferAttribute(b, 4, i * 4)]));
  };
const scene = new THREE.Scene(),
  put = (g, m) => {
    const x = new THREE.Mesh(g, m);
    x.frustumCulled = false;
    scene.add(x);
    return x;
  };
const SKINCOL = `
const vec3 GOLD=vec3(1.,.56,.17), ROSE=vec3(1.,.25,.25), CREAM=vec3(1.,.80,.52), TEAL=vec3(.10,.72,.66), MINT=vec3(.62,1.,.84), DEEP=vec3(.02,.20,.27);
vec3 skinCol(vec3 p, vec3 n, vec3 v, float fil){ float nv=dot(n,v); vec3 Lk=normalize(vec3(-.62,.66,.30)); float kd=max(dot(n,Lk)*.85+.15,0.), rim=pow(1.-clamp(nv,0.,1.),3.), back=max(dot(n,normalize(vec3(.75,.1,-.55))),0.);
  vec3 c=mix(ROSE,GOLD,smoothstep(-.35,.45,dot(n,Lk)))*(.07+.75*kd*kd)*(1.-.35*fin)+CREAM*rim*(.30+.9*kd)+ROSE*back*.7*rim+ROSE*.10*max(-n.y,0.);
  c=mix(c, (ROSE*.10+CREAM*1.5*rim*smoothstep(-.4,.7,n.y+.3)+GOLD*.9*rim), fin*.85)*(1.-.5*fin*(1.-min(rim*3.,1.)));
  float dp=sea(p.xz)-p.y; if(dp>0.) c*=1.+2.6*max(1.-uw,0.); if(dp>0.) c=mix(c,vec3(dot(c,vec3(.5)))*vec3(1.,.45,.3),.5)*exp(-uw*(dp*2.4+max(vz(p)-textureLod(dS,px(p)/res,0.).r,0.)*.3)); if(uw>1.) c*=mix(1.,smoothstep(-1.6,-.5,p.y),min(uw-1.,1.))*exp(-occ*max(vz(p)-textureLod(dS,px(p)/res,0.).r-.3,0.)); return c; }
`;
const pts = G.whalePoints(900000),
  lin = G.whaleLines(),
  sh = G.shed(pose, GRAV),
  cr = G.crowns(GRAV),
  sl = G.seaLines(),
  dm = G.depthMesh();
put(
  inst(pts.n, { aA: V4(pts.A), aN: V4(pts.B) }),
  mat(
    `in vec4 aA, aN;` +
      SKINCOL +
      `void main(){ vec3 c,T,Up; fr(aA.x,w,c,T,Up); vec3 B=cross(T,Up), n=T*aN.x+Up*aN.y+B*aN.z, p=c+Up*aA.y+B*aA.z, v=normalize(cameraPosition-p); float nv=dot(n,v); if(nv<-.04||p.y<-5.){ kill(); return; }
  float o=vis(dW,p,aA.x<.2?.13:.05); vec3 col=skinCol(p,n,v,0.)*aN.w*o; float tw=.75+.5*vn(aA.w*900.+w*3.); emit(p,p,.62,col*tw*WPT,0.); }`.replace(
        'WPT',
        '.34',
      ),
  ),
);
put(
  inst(lin.n, { aA: V4(lin.A), aB: V4(lin.B), aN: V4(lin.N) }),
  mat(
    `in vec4 aA, aB, aN;` +
      SKINCOL +
      `void main(){ vec3 c,T,Up; fr(aA.x,w,c,T,Up); vec3 B=cross(T,Up), a=c+Up*aA.y+B*aA.z; fr(aB.x,w,c,T,Up); B=cross(T,Up); vec3 b=c+Up*aB.y+B*aB.z, n=T*aN.x+Up*aN.y+B*aN.z, v=normalize(cameraPosition-b); float nv=dot(n,v), eb=(aA.x>.6&&aN.w>1.8)?(1.-fk)*step(3.6,w):0.; { float pk=mod(aA.x*320.-.5,64.)/63.; eb*=smoothstep(.06,.2,pk)*smoothstep(.99,.93,pk); } if(nv<-.7*eb||b.y<-5.){ kill(); return; }
  float o=vis(dW,b,aB.x<.2?.15:.06+.3*eb)*mix(smoothstep(0.,.12,nv),1.,eb), pu=pow(vn(aA.w*77.+aB.w*.55-w*2.6),2.5); vec3 col=(skinCol(b,n,v,1.)*1.1+CREAM*.05*exp(-max(sea(b.xz)-b.y,0.)*1.5))*aN.w*o*(.45+2.2*pu)*(1.+2.*eb); emit(a,b,.75,col*.62,1.); }`,
  ),
);
const BAL = `vec3 bal(vec4 p, vec4 v, float t){ float a=t-p.w; float d=(1.-exp(-a*.35))/.35; return p.xyz+v.xyz*vec3(d,a,d)-vec3(0.,${(GRAV / 2).toFixed(2)}*a*a,0.); }
`;
const seg = (kind) =>
  mat(
    `in vec4 aP, aV, aQ, aW;` +
      SKINCOL +
      BAL +
      `void main(){ if(w<=aP.w||w-aP.w>2.2){ kill(); return; } float tb=min(aQ.w,w), k=(tb-aP.w)/max(aQ.w-aP.w,1e-5); vec4 q=mix(aP,aQ,k), qv=mix(aV,aW,k); vec3 a=bal(aP,aV,w), b=bal(q,qv,w); float age=w-aP.w, h=b.y-sea(b.xz); if(h<-.05){ kill(); return; }
  float st=mix(aV.w,qv.w,.5), len=distance(a,b), thin=1./(1.+len*4.); float o=vis(dW,b,.05);
  ${kind ? `float e=st*exp(-age*.75)*smoothstep(1.75,1.05,age)*.62; vec3 col=mix(mix(CREAM,GOLD,smoothstep(0.,.5,age)),ROSE,smoothstep(.45,1.35,age));` : `float e=st*(1.1*exp(-age*2.4)+.10)*smoothstep(1.9,.9,age); vec3 col=mix(mix(CREAM,GOLD,smoothstep(0.,.3,age)),ROSE,smoothstep(.3,1.1,age));`}
  emit(a,b,.72,col*e*thin*o*smoothstep(-.05,.25,h)*(aP.w>3.9?fk:1.)*${kind ? '.62' : '.30'},1.); }`,
  );
put(inst(sh.n, il(sh.D, 16, ['aP', 'aV', 'aQ', 'aW'])), seg(0));
put(inst(cr.n, il(cr.D, 16, ['aP', 'aV', 'aQ', 'aW'])), seg(1));
put(
  inst(cr.nd, il(cr.drops, 8, ['aP', 'aV'])),
  mat(
    `in vec4 aP, aV;` +
      SKINCOL +
      BAL +
      `void main(){ float age=w-aP.w; if(age<=.01||age>2.2){ kill(); return; } vec3 b=bal(aP,aV,w), a=bal(aP,aV,w-.012); float h=b.y-sea(b.xz); if(h<0.){ kill(); return; } vec3 col=mix(mix(CREAM,GOLD,smoothstep(0.,.5,age)),ROSE,smoothstep(.5,1.4,age)); emit(a,b,.75,col*aV.w*exp(-age*.8)*smoothstep(1.8,1.1,age)*vis(dW,b,.05)*(aP.w>3.9?fk:1.)*.75,0.); }`,
  ),
);
const sp = splash(pose),
  AGE =
    'vec3 col=mix(mix(CREAM,GOLD,smoothstep(0.,.35,age)),ROSE,.7*smoothstep(.35,1.05,age)); float life=smoothstep(1.2,.55,age);';
const WAT = `vec3 wat(vec4 p, vec4 v, vec2 kc, float t){ float a=max(t-p.w,0.), k=kc.x, e=(1.-exp(-k*a))/k; vec3 q=p.xyz+v.xyz*e; q.y+=${GRAV.toFixed(2)}/k*(e-a); if(kc.y>0.){ float th=kc.y*min(a*5.2,3.9), g=.34*kc.y*min(a*2.2,1.); vec2 o=normalize(v.xz+1e-4); q+=g*vec3(o.x*sin(th),cos(th)-1.,o.y*sin(th)); } return q; }
float film(float ho, float age){ if(ho>1.5) return 1.; float th=age*.82-.10, d=ho-th; return smoothstep(-.02,.03,d)*(1.+2.6*exp(-d*d*700.)); }
`;
put(
  inst(sp.np, il(sp.pt, 12, ['aP', 'aV', 'aK'])),
  mat(
    `in vec4 aP, aV, aK;` +
      SKINCOL +
      WAT +
      `void main(){ float age=w-aP.w; if(age<=0.||age>1.5){ kill(); return; } vec3 b=wat(aP,aV,aK.xy,w), a=wat(aP,aV,aK.xy,w-aK.w); float h=b.y-sea(b.xz); if(h<-.04){ kill(); return; } ${AGE} float fo=film(aK.z,age); emit(a,b,.68,col*aV.w*life*fo*vis(dW,b,.05)*(.12+.88*vis(dS,b,.35))*smoothstep(0.,.03,age)*(aK.z>1.5?.30:.17),0.); }`,
  ),
);
put(
  inst(sp.ns, il(sp.sg, 24, ['aP', 'aV', 'aQ', 'aW', 'aK', 'aL'])),
  mat(
    `in vec4 aP, aV, aQ, aW, aK, aL;` +
      SKINCOL +
      WAT +
      `void main(){ float ta=w-aL.x, tb=w-aL.y, age=w-aP.w; if(ta<=aP.w||tb<=aQ.w-1e-4&&aL.y<=0.||age>1.5){ kill(); return; } tb=max(tb,aQ.w); vec3 a=wat(aP,aV,aK.xy,ta), b=wat(aQ,aW,aK.xy,tb); float h=min(a.y-sea(a.xz),b.y-sea(b.xz)); if(h<-.03){ kill(); return; } ${AGE} float fo=film(aK.z,age), len=distance(a,b), thin=aL.y>0.?1.:1./(1.+len*3.5); if(aK.w>0.){ float be=pow(.5+.5*cos(aK.w*2.1+age*3.),2.); fo*=mix(1.,be*2.2,smoothstep(.15,.6,age)); } emit(a,b,.72,col*.5*(aV.w+aW.w)*life*fo*thin*vis(dW,b,.05)*(.12+.88*vis(dS,b,.35))*.55,1.); }`,
  ),
);
put(
  inst(sl.n, { aA: V4(sl.A), aB: V4(sl.B) }),
  mat(
    `in vec4 aA, aB;` +
      SKINCOL +
      `void main(){ vec2 pa=aA.xy, pb=aB.xy; float ty=aA.w<0.?1.57:0., aw=abs(aA.w), wo=.03*sin(aB.z*4.6+ty+aA.z*20.), wa=.03*sin(aB.w*4.6+ty+aA.z*20.); vec3 a=vec3(pa.x,sea(pa)+wa,pa.y), b=vec3(pb.x,sea(pb)+wo,pb.y); if(vz(b)<1.5){ kill(); return; } float e=.12; vec3 n=normalize(vec3(b.y-sea(pb+vec2(e,0.))-wo,e,b.y-sea(pb+vec2(0.,e))-wo)); vec3 vd=b-cameraPosition; float D=length(vd); vd/=D; vec3 r=reflect(vd,n); r.y=abs(r.y);
  float o=vis(dS,b+vec3(0.,.05,0.),.18+D*.012); float crest=smoothstep(-.35,.75,b.y), fres=pow(1.-max(dot(n,-vd),0.),3.), pu=pow(vn(aA.z*91.+aB.z*.32-w*1.3),3.);
  vec3 col=mix(DEEP,TEAL,crest)*(.25+.9*crest)+MINT*pow(crest,3.)*.55; col*=.35+1.5*pu; col+=MINT*pow(max(dot(r,normalize(vec3(-.25,.22,-1.))),0.),14.)*.55*(.5+pu);
  vec3 hot=vec3(0.); for(int i=0;i<${NL};i++){ vec3 q=LP[i].xyz-b; float d2=dot(q,q)*(i<10?1.:2.6); if(LP[i].y<-.2) hot+=LC[i]*exp(LP[i].y*.27)*vec3(1.,.8,.7)*4.5/(d2*d2*.05+d2*.5+1.4); else { vec3 l=q/sqrt(d2); hot+=LC[i]*(.9*max(dot(n,l),0.)+.12)/(d2*.5+1.2)*1.5+LC[i]*(i<10?.13:.05)*exp(-(1.-dot(r,l))*42.)*exp(-D*0.)*smoothstep(1.,14.,D); } }
  float re=ringE(pb); hot*=vec3(1.,.82,.72)/(1.+hot.r*.35); col=col*(1.+re*1.1)*(1.-.8*smoothstep(.0,.6,hot.r))+hot*(.5+pu)*(1.+re*1.5)+mix(MINT,mix(GOLD,CREAM,.5),clamp(re*1.6,0.,1.))*re*1.35*(.4+pu); float fog=exp(-D*.0065);
  emit(a,b,.70,col*aw*o*fog*.55,1.); }`,
  ),
);
const st = G.starTrails(),
  v3 = (a) => `vec3(${a.map((x) => x.toFixed(5))})`;
put(
  inst(st.n, { aA: V4(st.A) }),
  mat(
    `in vec4 aA; vec3 sp(float a){ a+=w*.05; float r=aA.x; return cameraPosition+420.*(${v3(st.pl)}*cos(r)+(${v3(st.e1)}*cos(a)+${v3(st.e2)}*sin(a))*sin(r)); } void main(){ vec3 a=sp(aA.y), b=sp(aA.z); float el=(b.y-cameraPosition.y)/420.; if(el<.01){ kill(); return; } emit(a,b,.7,mix(vec3(.10,.50,.60),vec3(.45,.75,.80),fract(aA.x*37.))*aA.w*3.*smoothstep(.01,.16,el)*vis(dW,b,1.),1.); }`,
  ),
);
// depth prepass (distance along the view axis) for the whale and for whale + sea
const dMat = (vs) =>
  new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: U,
    side: THREE.DoubleSide,
    vertexShader: COMMON + 'out float z;' + vs,
    fragmentShader: 'precision highp float; in float z; out vec4 o; void main(){ o=vec4(z,0.,0.,1.); }',
  });
const mkS = (m) => {
  const s = new THREE.Scene();
  m.frustumCulled = false;
  s.add(m);
  return s;
};
const wg = new THREE.BufferGeometry();
wg.setAttribute('position', new THREE.BufferAttribute(dm.at, 3));
wg.setIndex(new THREE.BufferAttribute(dm.ix, 1));
const dwS = mkS(
  new THREE.Mesh(
    wg,
    dMat(
      'void main(){ vec3 c,T,Up; fr(position.x,w,c,T,Up); vec4 v=viewMatrix*vec4(c+Up*position.y+cross(T,Up)*position.z,1.); z=-v.z; gl_Position=projectionMatrix*v; }',
    ),
  ),
);
const sg = new THREE.BufferGeometry();
{
  const p = [],
    ix = [],
    nz = 420,
    nx = 300;
  for (let i = 0; i <= nz; i++)
    for (let j = 0; j <= nx; j++) {
      const z = sl.zA(i / nz),
        c = sl.wp(((j / nx) * 2 - 1) * sl.hw(z), z);
      p.push(c[0], 0, c[1]);
      if (i < nz && j < nx) {
        const o = i * (nx + 1) + j;
        ix.push(o, o + 1, o + nx + 1, o + 1, o + nx + 2, o + nx + 1);
      }
    }
  sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3));
  sg.setIndex(ix);
}
const dsS = mkS(
  new THREE.Mesh(
    sg,
    dMat(
      'void main(){ vec4 v=viewMatrix*vec4(position.x,sea(position.xz),position.z,1.); z=-v.z; gl_Position=projectionMatrix*v; }',
    ),
  ),
);
const drt = () =>
  new THREE.WebGLRenderTarget(W, H, {
    type: THREE.FloatType,
    format: THREE.RedFormat,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
  });
const RW = drt(),
  RS = drt();
U.dW.value = RW.texture;
U.dS.value = RS.texture;
// air glow: closed-form in-scatter of the warm lights, cut off by the depth of the whale and the sea; ink sky with a low teal horizon
const haze = new THREE.ShaderMaterial({
  glslVersion: THREE.GLSL3,
  uniforms: U,
  depthTest: false,
  depthWrite: false,
  vertexShader: 'out vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
  fragmentShader:
    COMMON +
    `uniform mat4 invP, camW; in vec2 vUv; out vec4 o;
float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); float a=h1(i.x+i.y*57.), b=h1(i.x+1.+i.y*57.), c=h1(i.x+i.y*57.+57.), d=h1(i.x+i.y*57.+58.); return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }
void main(){ vec4 q=invP*vec4(vUv*2.-1.,1.,1.); vec3 e=normalize(q.xyz/q.w), rd=(camW*vec4(e,0.)).xyz, ro=camW[3].xyz; float tm=min(min(texture(dW,vUv).r,texture(dS,vUv).r)/-e.z,400.); float el=rd.y;
  vec3 c=vec3(.0010,.0034,.0062)+vec3(.004,.030,.036)*exp(-abs(el)*9.)*smoothstep(-.06,.0,el)+vec3(.0015,.006,.010)*exp(-abs(el)*2.2);
  float ds=texture(dS,vUv).r; if(ds<1e5&&ds<texture(dW,vUv).r) c*=.35; vec2 np=vec2(atan(rd.x,-rd.z)*7.,el*9.); float tx=.8+.4*n2(np*vec2(9.,1.1)+vec2(w*.1,w*.9))*n2(np*vec2(3.,.8)+vec2(3.,w*.4));
  for(int i=0;i<${NL};i++){ vec3 p=ro-LP[i].xyz; float b=dot(rd,p), k=dot(p,p)+LP[i].w; float h2=max(k-b*b,1e-3), s=1./sqrt(h2); float I=s*(atan((tm+b)*s)-atan(b*s)); c+=LC[i]*I*gl*tx*smoothstep(-3.,.4,LP[i].y)*exp(-sqrt(h2)*(i<10?.30:i==10?.42:.27))*1.9; }
  o=vec4(c,1.); }`,
});
// ---- world time, camera, lights ----
const warp = (t) => t,
  CAVC = pose.skin(0, 0.36, 0, 0, T_IMPACT);
const look = new THREE.Vector3();
function update(t) {
  const w = warp(t);
  U.w.value = w;
  const az =
      (key(t, [
        [-0.1, -20],
        [1.2, -14],
        [2.4, 2],
        [3.4, 13],
        [5.1, 19],
      ]) *
        Math.PI) /
      180,
    dist = key(t, [
      [-0.1, 14.5],
      [0.6, 18],
      [1.7, 29],
      [2.8, 32],
      [3.7, 29.5],
      [5.1, 15.8],
    ]),
    hy = key(t, [
      [-0.1, 4.9],
      [0.45, 3.5],
      [1.0, 1.8],
      [2.2, 1.5],
      [3.65, 5.2],
      [5.1, 1.9],
    ]);
  const lx = key(t, [
      [-0.1, -1.4],
      [1, -1.2],
      [2.2, 0.7],
      [2.7, 1.3],
      [3.3, 1.35],
      [5.1, 0.5],
    ]),
    ly = key(t, [
      [-0.1, -0.95],
      [0.7, 2.3],
      [1.8, 5.6],
      [2.3, 5.4],
      [3.2, 2.5],
      [3.75, 1.6],
      [5.1, 2.5],
    ]),
    lz = key(t, [
      [-0.1, 1],
      [2, 0],
      [3.1, -1],
      [5.1, -1.6],
    ]);
  cam.position.set(lx + Math.sin(az) * dist, hy, lz + Math.cos(az) * dist);
  const sk = Math.exp(-Math.max(0, w - T_IMPACT) * 5) * (w > T_IMPACT ? 1 : 0) * 0.1;
  cam.position.y += sk * Math.sin((w - T_IMPACT) * 38);
  look.set(lx, ly + sk * Math.sin((w - T_IMPACT) * 31 + 1), lz);
  cam.lookAt(look);
  cam.updateMatrixWorld(true);
  const near = ss(2.97, 3.6, w) * (1 - ss(3.7, 4.65, w)),
    pull = 8.2 * near;
  cam.position.x -= Math.sin(az) * pull;
  cam.position.z -= Math.cos(az) * pull;
  cam.position.y += 1.2 * ss(2.99, 3.45, w) * (1 - ss(3.45, 3.95, w)) - 1.9 * ss(3.5, 4.0, w) * (1 - ss(4.0, 4.6, w));
  cam.lookAt(look);
  cam.updateMatrixWorld(true);
  {
    const c = w - 3.0,
      open = c > 0 && w < 4.5 ? ss(0, 0.2, c) * (1 - ss(0.4, 1.05, c)) : 0;
    U.cav.value.set(
      2.9 + 1.5 * Math.max(0, c),
      1.45 + 1.5 * Math.max(0, c),
      2.1 * open,
      0.55 * open * ss(0.25, 0.55, c) + 1e-6 * (open > 0),
    );
    U.cvc.value.set(CAVC[0], CAVC[2], HD[0], HD[2]);
  }
  U.zf.value =
    -pull +
    key(t, [
      [-0.1, 14],
      [0.6, 17.5],
      [1.7, 29],
      [3, 31],
      [3.7, 29.8],
      [5.1, 15.8],
    ]);
  U.ev.value[0].set(HD[0] * -2.2, HD[2] * -2.2, 0.62, 0.34);
  U.ev.value[1].set(CENTER[0], CENTER[2], T_IMPACT, 1.25);
  U.ev.value[2].set(FLUKE[0], FLUKE[2], 3.95, 0.28);
  U.dome.value.set(HD[0] * -2.4, HD[2] * -2.4, 1.25 * ss(-0.5, 0.5, w) * (1 - ss(0.55, 1.05, w)), 2.7);
  const LP = U.LP.value,
    LC = U.LC.value,
    set = (i, p, soft, I, r, g, b) => {
      LP[i].set(p[0], p[1], p[2], soft);
      LC[i].set(r * I, g * I, b * I);
    };
  [0.06, 0.2, 0.34, 0.48, 0.62, 0.8].forEach((s, i) => {
    const p = pose.skin(0, s, 0, 0, w);
    set(i, p, 2.5, w < 3.62 ? 1 - 0.5 * ss(3.2, 3.6, w) : 0.3, 1, 0.46, 0.15);
  });
  [1, 2].forEach((k, i) => set(6 + i, pose.skin(k, 0.7, 0, 0, w), 1.2, 0.45, 1, 0.42, 0.24));
  const ca = w - T_IMPACT,
    boom = ca > 0 ? ss(0, 0.08, ca) * (6 * Math.exp(-ca * 3) + 0.9 * Math.exp(-ca * 0.7)) : 0;
  set(8, [CENTER[0], 0.9, CENTER[2]], 3, boom + 1.6 * near * (1 - ss(3.6, 4.0, w)), 1, 0.55, 0.26);
  set(9, [CENTER[0] * 0.5, 2.2 + ca * 0.3, CENTER[2] - 1], 7, boom * 0.8, 1, 0.36, 0.28);
  const v = [FLUKE[0] - cam.position.x, FLUKE[2] - cam.position.z],
    vl = Math.hypot(...v),
    f = Math.max(ss(3.6, 4.7, w), 0.62 * ss(3.72, 4.05, w));
  set(
    10,
    [FLUKE[0] + (v[0] / vl) * 9, 1.9 - 1.0 * ss(3.6, 3.8, w) * (1 - ss(4.1, 4.5, w)), FLUKE[2] + (v[1] / vl) * 9],
    4,
    80 * f,
    1,
    0.5,
    0.15,
  );
  set(11, [FLUKE[0] + (v[0] / vl) * 16, 0.6, FLUKE[2] + (v[1] / vl) * 16], 9, 26 * f, 1, 0.27, 0.2);
  const gw = 1 - ss(0.55, 1.0, w);
  if (gw > 0) {
    const d = U.dome.value;
    set(8, [d.x, -0.7 + 0.3 * w, d.y], 1.5, (1.5 + 2.2 * ss(-0.3, 0.55, w)) * gw, 1, 0.5, 0.16);
    set(9, [d.x, d.z + 0.1, d.y - 0.6], 1.2, (0.5 + 0.9 * ss(-0.2, 0.5, w)) * gw, 1, 0.5, 0.2);
  }
  U.uw.value = 0.24 + 0.76 * ss(0.45, 1.0, w) + 3 * ss(3.06, 3.3, w) * (1 - ss(4.1, 4.5, w));
  U.occ.value = 2.4 * ss(3.36, 3.5, w) * (1 - ss(4.1, 4.5, w));
  U.fk.value = ss(4.2, 4.6, w);
  U.gl.value = 0.012;
  U.fin.value = ss(3.65, 4.0, w);
}
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), haze);
quad.frustumCulled = false;
const hs = new THREE.Scene();
hs.add(quad);
const oc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1),
  far = new THREE.Color(1e6, 0, 0),
  blk = new THREE.Color(0, 0, 0);
function draw(target) {
  U.fpx.value = H / 2 / Math.tan((cam.fov * Math.PI) / 360);
  U.invP.value.copy(cam.projectionMatrixInverse);
  U.camW.value.copy(cam.matrixWorld);
  R.autoClear = false;
  const gl = R.getContext();
  for (const [rt, ss] of [
    [RW, [dwS]],
    [RS, [dsS]],
  ]) {
    R.setRenderTarget(rt);
    R.clear(true, true, false);
    gl.clearBufferfv(gl.COLOR, 0, [1e6, 0, 0, 1]);
    for (const s of ss) R.render(s, cam);
  }
  R.setRenderTarget(target);
  R.clear();
  R.render(hs, oc);
  R.render(scene, cam);
  R.autoClear = true;
}
window.draw = (t) =>
  A.frame(t, {
    camera: cam,
    N: Math.max(2, Math.round(14 * LOOK.props.detail)),
    shutter: 1 / 60,
    update,
    draw,
    grade: { exposure: 1, bloom: 0.1, threshold: 0, mode: 1, sat: 1.18, contrast: 1.04, vig: 0.22, grain: 0.012 },
  });
