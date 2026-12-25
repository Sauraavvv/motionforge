// The great wave: an overturning profile curve (lip in front of its own face) swept along the crest, evaluated per frame.
import * as THREE from 'three';
import { hash, clamp, lerp, sstep, noise } from './util.js';
import { gmat } from './print.js';
// profile in units of wave height, curl toward -x: flat sea, trough, face, ceiling, lip tip, back of the crest, sea behind
const BRK = [
    [-14, 0],
    [-9, 0],
    [-6, 0],
    [-4, 0],
    [-2.8, -0.02],
    [-2, -0.035],
    [-1.4, -0.01],
    [-0.92, 0.07],
    [-0.52, 0.2],
    [-0.22, 0.38],
    [-0.03, 0.58],
    [-0.04, 0.77],
    [-0.19, 0.92],
    [-0.42, 0.985],
    [-0.66, 0.95],
    [-0.86, 0.87],
    [-0.99, 0.78],
    [-1.05, 0.715],
    [-1.06, 0.8],
    [-0.98, 0.93],
    [-0.79, 1.03],
    [-0.55, 1.11],
    [-0.25, 1.13],
    [0.08, 1.03],
    [0.42, 0.85],
    [0.8, 0.6],
    [1.25, 0.34],
    [1.8, 0.14],
    [2.6, 0.02],
    [4, 0],
    [6, 0],
    [9, 0],
    [14, 0],
  ],
  TIP = 17,
  K = BRK.length;
const arc = [0];
for (let k = 1; k < K; k++) arc.push(arc[k - 1] + Math.hypot(BRK[k][0] - BRK[k - 1][0], BRK[k][1] - BRK[k - 1][1]));
const A0 = 5,
  A1 = 28,
  SWL = BRK.map((p, k) => {
    if (k < A0 || k > A1) return p;
    const x = lerp(BRK[A0][0], BRK[A1][0], (arc[k] - arc[A0]) / (arc[A1] - arc[A0]));
    return [x, 0.97 * Math.exp(-Math.pow(Math.abs(x + 0.05) / 0.78, 1.45))];
  });
const US = [];
for (let k = 1; k < K - 2; k++) {
  const n = k < A0 ? [0, 14, 26, 28, 18][k] : k > A1 ? 8 : clamp(Math.ceil((arc[k + 1] - arc[k]) * 34), 6, 14);
  for (let j = 0; j < n; j++) {
    const f = j / n,
      f2 = f * f,
      f3 = f2 * f;
    US.push({
      k,
      b: [-0.5 * f + f2 - 0.5 * f3, 1 - 2.5 * f2 + 1.5 * f3, 0.5 * f + 2 * f2 - 1.5 * f3, -0.5 * f2 + 0.5 * f3],
      s: lerp(arc[k], arc[k + 1], f) - arc[TIP],
    });
  }
}
export const NU = US.length;
const uOf = (s) => {
  let i = 0;
  while (i < NU - 2 && US[i + 1].s < s) i++;
  return i + clamp((s - US[i].s) / (US[i + 1].s - US[i].s));
};
export const wmat = (extra) =>
  gmat(
    `in vec4 aS; out vec4 vS; out float vC;in float aC;`,
    `vS = aS; vC = aC;`,
    `in vec4 vS; in float vC; const float o9 = 11./9.; uniform float T, seed, hz, idb, wt, far; uniform mat4 boat; uniform vec4 bOn;
  ${SEA} float scal(float x){ x = fract(x)-.5; return sqrt(max(0., 1.-4.*x*x)); }`,
    `
  float s = vS.x, z = vS.y, sea = vS.z, hg = vS.w; id = idb; float up = s < 0. ? 1. : -1.;
  // stripes climb the face with the water: a tent field per tongue, cut at three levels like three blue blocks
  float fl = T*2.6*up; float wp = 1.0*vn(vec2(s*.15*hz - fl*.10, z*.20+seed)) + .30*vn(vec2(s*.42*hz - fl*.30, z*.55+7.+seed));
  float dn = s < 0. ? 1.18 : 1.5; float q = z*dn + wp*1.25 + seed*.37; float k = floor(q), r1 = h2(vec2(k, seed+3.)), r2 = h2(vec2(k, seed+8.)); float f = abs(fract(q) - .5 - (r2-.5)*.18);
  float reach = s < 0. ? smoothstep(-(9.+9.*r1), -(2.5+4.*r1), s) : smoothstep(9.+3.*r1, 1.5+2.*r1, s); float wd = mix(.10, .47, reach)*(.86+.22*vn(vec2(s*.55 - fl*.5, k*3.1)));
  float face = clamp(1. - f/wd, 0., 1.)*mix(.55, 1.0, reach); 
  float dt = length(vW - cameraPosition), sf = .42; { float h = seaH(vW.x, vW.z, T); vec2 u = vec2(dot(vW.xz, vec2(.86,.51)), dot(vW.xz, vec2(.51,-.86))); float c = u.y*.74 + .7*h + .34*sin(u.x*.23 + T*.2 + 1.2*sin(u.y*.3)) + .07*sin(u.x*.9 + u.y*.5 - T), kk = floor(c), ff = abs(fract(c)-.5);
    float len = .62*sin(u.x*.36 + kk*2.4 + T*.25) + .38*sin(u.x*.79 + kk*5.1 - T*.2), wid = .46*smoothstep(-.25, .85, len); float lens = clamp(1. - ff/max(wid, 1e-3), 0., 1.)*step(.001, wid); sf = mod(kk, 2.) < .5 ? .42 + .58*lens*smoothstep(.02,.30,wid) : .42 - .42*lens*smoothstep(.02,.22,wid); }
  float sb = clamp(sea + 1.5*sea*(1.-sea)*(abs(fract(q*.5)-.5)*4.-1.), 0., 1.); float fld = mix(face, sf, sb);
  float lod = smoothstep(75., 28., dt); float L = fld < .24 ? 0. : fld < mix(.60,.66,sea) ? 1. : fld < mix(.82,.88,sea) ? 2. : 3.; if (sea > .5 && dt > 60.) L = min(L, 1.);
  float deep = smoothstep(-9., -1., s)*(1.-sea)*step(s, 0.);
  float d0 = mix(.86, 1., deep), d1 = mix(.60, .70, deep), d2 = .30, d3 = .0; ink.r = L < .5 ? d0 : L < 1.5 ? d1 : L < 2.5 ? d2 : d3; band = L; float eng = smoothstep(.2, .75, sea)*step(dt, 48.); band += 8.*floor(.5 + (sf-.42)*5.*eng);
  // bokashi: the sea pales toward the horizon and the foot of the wave
  float hzn = smoothstep(20., 85., dt); ink.r = mix(ink.r, .22 + .05*L, hzn*.92); ink.r *= 1. - .16*(1.-sea)*smoothstep(-16., -9., s)*step(s,0.);
  w = wt*mix(1., .45, sea)*mix(1., .16, smoothstep(28., 75., dt)); bw = mix(2.6, .5, smoothstep(12., 60., dt)); if (eng > .5) bw *= .8; if (dt > 62.) { band = 0.; }
  // foam cap: scalloped, fractal lower border on both sides of the lip
  float zz = z + .35*vn(vec2(z*.9, T*.6)); float sc = scal(zz*.72)*.9 + scal(zz*1.7+.3)*.45 + scal(zz*3.9+.1)*.2;
  float grow = smoothstep(.05, .55, vC); float zN = mix(2.2, 4.9, smoothstep(0., 2.4, T)), side = 1. - smoothstep(zN - 2.6, zN + .4, z*o9), rim = 1. - smoothstep(6.5, 9., z*o9), df = (.12*rim + sc*.30*side)*grow, db = (.80 + sc*1.15 + .25*vn(vec2(zz*.4,5.)))*grow*side; db = max(db, (.40 + .10*sc)*rim*smoothstep(.0, .3, vC));
  if (sea < .5 && s > -df && s < db && (df + db) > .1) { float e = s < 0. ? s + df : db - s; band = 10.; ink.r = 0.; bw = 2.6; if (e < .13*grow) { band = 11.; ink.r = .30; } else if (s > 0. && e > .36 && e < .43) { band = 12.; ink.r = .30; bw = 1.2; }
    // pale strokes that run on from the fingers into the cap
    float fz = z*o9/.80, sk = abs(fract(fz + .1*vn(vec2(s*2., fz*.5))) - .5), kf = h2(vec2(floor(fz), 4.)); if (band < 10.5 && s < (.35 + .55*kf)*db && sk < .085*sqrt(max(0., 1. - max(s, 0.)/((.35 + .55*kf)*db)))) { band = 13.; ink.r = .30; bw = .0; } }
  // wash around the hull and the wake below it
  if (bOn.x > .5) { vec3 bp = (boat*vec4(vW,1.)).xyz; float ang = atan(bp.z, bp.x); float wk = smoothstep(.5, -4.5, bp.x); vec2 e = bp.xz/vec2(2.75, .78 + .25*wk); float rr = length(e) + .13*vn(vec2(bp.x*2.2 + T*5., bp.z*2.5)) + .07*vn(vec2(bp.x*6.+T*9., bp.z*6.));
    float tail = abs(abs(bp.z + .16*vn(vec2(bp.x*1.1 + T*4., 8.))) - (.35 + .30*max(0., -bp.x-1.2))) - (.17 + .07*vn(vec2(bp.x*2.+T*5., 3.)))*smoothstep(-7.5, -2.5, bp.x)*step(bp.x, -.6);
    if (abs(bp.y) < 2.2) { if (rr < 1.) { band = 20.; ink.r = rr > .87 ? .3 : .0; bw = 2.4; if (rr > .87) band = 21.; } else if (tail < 0. && bp.x > -7.) { band = 22.; ink.r = 0.; bw = 2.; } } }
`,
    {
      T: { value: 0 },
      seed: { value: 0 },
      hz: { value: 1 },
      idb: { value: 1 },
      wt: { value: 5.4 },
      far: { value: 0 },
      boat: { value: new THREE.Matrix4() },
      bOn: { value: new THREE.Vector4() },
      ...extra,
    },
  );
// open sea height field: the same expression in JS (geometry) and GLSL (blocks), so the printed contours are the real ones
const SEA = `float seaH(float x, float z, float t){ float p1 = 1.2*sin(.21*z+.13*x+1.)+.7*sin(.33*x-.27*z+2.+.3*t), p2 = 1.3*sin(.17*x+.29*z+4.), w1 = sin(.52*x+.16*z+1.5*t+p1), w2 = sin(.31*x-.47*z+1.2*t+p2), n3 = sin(.95*x+p2+.8*t)*sin(.8*z-.35*x+p1-.5*t); return clamp(.40*(1.-2.*sqrt(w1*w1+.015))+.32*w2+.34*n3+.02, -1., 1.); }`;
const seaH = new Function(
  'x',
  'z',
  't',
  SEA.slice(SEA.indexOf('{') + 1, -1)
    .replace(/float /, 'let ')
    .replace(/\b(sin|sqrt)\(/g, 'Math.$1(')
    .replace(/clamp\((.*), -1\., 1\.\)/, 'Math.max(-1, Math.min(1, $1))'),
);
export class Wave {
  // o: H height, z rows [zNear, zDense0, zDense1, zFar], len = crest half-lengths, shape(t) -> {rise, curl}
  constructor(o) {
    this.o = o;
    const zs = [];
    const [zn, d0, d1, zf] = o.z,
      dz = (this.dz = o.dz);
    for (let z = zn, st = (zn - d0) / 9; z > d0 + 1e-6;) {
      zs.push(z);
      z -= Math.max(dz, Math.min(z < 26 ? 0.42 : st, (z - d0) * 0.14 + dz));
    }
    this.r0 = zs.length;
    this.z0 = d0;
    for (let z = d0; z > d1; z -= dz) zs.push(z);
    this.r1 = zs.length - 1;
    for (let z = d1, st = dz; z > zf; st *= 1.09) {
      zs.push(z);
      z -= st;
    }
    this.zs = zs;
    const NR = (this.NR = zs.length),
      n = NR * NU;
    this.p = new Float32Array(n * 3);
    this.S = new Float32Array(n * 4);
    this.C = new Float32Array(n);
    this.crv = new Float32Array(NR);
    const ix = new Uint32Array((NR - 1) * (NU - 1) * 6);
    let q = 0;
    for (let r = 0; r < NR - 1; r++)
      for (let u = 0; u < NU - 1; u++) {
        const a = r * NU + u,
          b = a + 1,
          c = a + NU,
          d = c + 1;
        ix[q++] = a;
        ix[q++] = b;
        ix[q++] = c;
        ix[q++] = b;
        ix[q++] = d;
        ix[q++] = c;
      }
    const g = (this.geo = new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3));
    g.setAttribute('aS', new THREE.BufferAttribute(this.S, 4));
    g.setAttribute('aC', new THREE.BufferAttribute(this.C, 1));
    g.setIndex(new THREE.BufferAttribute(ix, 1));
    this.mat = wmat();
    this.mat.uniforms.seed.value = o.seed;
    this.mat.uniforms.idb.value = o.id;
    this.mat.uniforms.wt.value = o.wt ?? 5.4;
    this.mat.uniforms.hz.value = 9 / o.H;
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.uTip = uOf(0);
  }
  update(t) {
    const { o, zs, NR, p, S, C } = this,
      sh = o.shape(t),
      H = o.H,
      cx = new Float32Array(K),
      cy = new Float32Array(K);
    this.mat.uniforms.T.value = t;
    for (let r = 0; r < NR; r++) {
      const z = zs[r],
        e = Math.exp(-Math.pow(Math.abs(z / (z > 0 ? o.len[0] : o.len[1])), 2.2)),
        A = H * sh.rise * (0.05 + 0.95 * e) * (1 + 0.05 * noise(z * 0.3, t * 0.4, o.seed));
      const c = sh.curl * sstep(0.3, 0.92, e) * (1 + 0.1 * noise(z * 0.55, t * 0.5 + 4, o.seed + 2)),
        xo = o.sweep * z * z * (z > 0 ? 1.1 : 0.55) + 0.5 * noise(z * 0.22, 3, o.seed) + 0.8 * sstep(2.2, 5, t);
      this.crv[r] = c;
      for (let k = 0; k < K; k++) {
        const f = k < A0 || k > A1 ? 0 : 1;
        cx[k] = lerp(SWL[k][0], BRK[k][0], c) * lerp(H * (0.75 + 0.25 * sh.rise), A * 0.55 + H * 0.45, f * 0.6) + xo;
        cy[k] = lerp(SWL[k][1], BRK[k][1], c) * A;
      }
      for (let u = 0; u < NU; u++) {
        const q = US[u],
          k = q.k,
          b = q.b,
          i = r * NU + u;
        let x = b[0] * cx[k - 1] + b[1] * cx[k] + b[2] * cx[k + 1] + b[3] * cx[k + 2],
          y = b[0] * cy[k - 1] + b[1] * cy[k] + b[2] * cy[k + 1] + b[3] * cy[k + 2];
        // the open sea: sharp-crested swell; its height field is also what the stripe blocks are cut from, so stripes are true contours
        const flat = Math.max(sstep(1.25, 2.7, Math.abs(q.s) - (q.s > 0 ? 0.4 : 0)), 1 - sstep(0.12, 0.42, e));
        let hg = 0;
        if (flat > 0) {
          hg = seaH(x, z, t);
        }
        const nz =
          (((1 - flat) * 0.16 * H) / 9) *
          (noise(q.s * 2.4 - t * 1.4 * Math.sign(-q.s), z * 0.5, o.seed) +
            0.5 * noise(q.s * 5 - t * 2 * Math.sign(-q.s), z * 1.1, 3));
        p[i * 3] = x + nz * 0.8;
        p[i * 3 + 1] = y + nz * 0.5 + flat * hg * 0.42 * o.sea + (o.y ?? 0) - (o.sink ?? 0) * flat;
        p[i * 3 + 2] = z;
        S[i * 4] = q.s * 9;
        S[i * 4 + 1] = ((z * 9) / H) * (o.H < 9 ? 1 : 1);
        S[i * 4 + 2] = flat;
        S[i * 4 + 3] = hg;
        C[i] = c;
      }
    }
    for (const k of ['position', 'aS', 'aC']) this.geo.attributes[k].needsUpdate = true;
    this.mesh.updateMatrixWorld();
  }
  // point on the surface: s in profile arc units (0 = lip tip, <0 face), z along the crest (dense part only)
  at(s, z) {
    const r = clamp(this.r0 + (this.z0 - z) / this.dz, 0, this.NR - 2),
      u = uOf(s),
      r0 = Math.floor(r),
      u0 = Math.min(NU - 2, Math.floor(u)),
      fr = r - r0,
      fu = u - u0,
      p = this.p,
      g = (a, b, c) => p[(a * NU + b) * 3 + c];
    const P = [0, 1, 2].map((c) =>
      lerp(lerp(g(r0, u0, c), g(r0, u0 + 1, c), fu), lerp(g(r0 + 1, u0, c), g(r0 + 1, u0 + 1, c), fu), fr),
    );
    const a = Math.max(0, u0 - 1),
      b = Math.min(NU - 1, u0 + 2);
    let tx = g(r0, b, 0) - g(r0, a, 0),
      ty = g(r0, b, 1) - g(r0, a, 1),
      l = Math.hypot(tx, ty) || 1;
    return { p: P, t: [tx / l, ty / l], c: lerp(this.crv[r0], this.crv[r0 + 1], fr) };
  }
}
