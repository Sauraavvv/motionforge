// Sky (bokashi, sun, mist bands) and the far mountain with its foothills
import * as THREE from 'three';
import { gmat } from './print.js';
import { hash, noise, clamp, sstep, lerp } from './util.js';
export function makeSky(U) {
  const m = new THREE.Mesh(
    new THREE.SphereGeometry(400, 48, 32),
    gmat(
      ``,
      ``,
      `uniform vec3 sun; uniform float sunR, T;
  float mist(vec2 a, float y, float hgt, float sd){ // one long band with rounded, stepped ends
    float x = a.x*1.0 + sd; float c = floor(x/.62), f = fract(x/.62)-.5; float hw = .26 + .17*h2(vec2(c, sd)); float yy = y + (h2(vec2(c, sd+4.))-.5)*hgt*2.2; vec2 q = vec2(max(abs(f)-hw+hgt*.8, 0.)*.62, a.y-yy); return length(q) - hgt*.5; }`,
      `
  id = 0.; w = 0.; bw = 0.; vec3 d = normalize(vW - cameraPosition); float el = asin(clamp(d.y,-1.,1.)), az = atan(d.x, -d.z); vec2 a = vec2(az, el);
  // bokashi: blue wiped upward, a warm band over the sea
  ink.r = .46*smoothstep(.34, .80, el + .02*vn(vec2(az*3.,1.))) + .16*smoothstep(.10,.34,el); ink.a = .62*smoothstep(.22, .03, el)*smoothstep(-.02, .05, el); ink.b = .50*smoothstep(.36, .12, el)*smoothstep(.0, .12, el);
  float r = acos(clamp(dot(d, sun), -1., 1.)); float disc = 1.-smoothstep(sunR-.0004, sunR+.0004, r);
  float low = smoothstep(-sunR, sunR*.5, el - asin(sun.y)); 
  ink = mix(ink, vec4(0., mix(.62, 1., low), mix(.55,.12,low), 0.), disc);
  float m1 = min(mist(a, .135, .020, 2.3), mist(a, .115, .016, 5.9)), m2 = min(mist(a, .30, .022, 9.1), mist(a, .325, .015, 3.7)), m3 = min(mist(a, .47, .026, 1.1), mist(a, .50, .017, 6.6));
  float e = smoothstep(.0006, -.0006, min(m1, min(m2, m3))); ink = mix(ink, vec4(.0, .0, .0, .16), e *= 1. - disc); if (e > .5 && disc < .5) { band = 1.; bw = 1.1; }
  if (el < .004) ink = vec4(.27, 0., 0., 0.);`,
      U,
    ),
  );
  m.frustumCulled = false;
  m.renderOrder = -10;
  return m;
}
export function makeMountain() {
  // a real, asymmetrical volcanic cone with gullies; far enough to need its own haze plate
  const R = 150,
    N = 420,
    g = new THREE.BufferGeometry(),
    p = [],
    hh = [],
    ix = [];
  const height = (x, z) => {
    const r = Math.hypot(x, z),
      a = Math.atan2(z, x),
      q = r / 46;
    let h = 21.5 * Math.pow(Math.max(0, 1 - q / (1.55 + 0.22 * Math.cos(a - 0.4))), 1.95) * 1.12;
    const gul = Math.sin(a * 13 + 2.2 * noise(a * 2.1, r * 0.06) + r * 0.05),
      gul2 = Math.sin(a * 29 + r * 0.12);
    h += (gul * 0.55 + gul2 * 0.22) * sstep(1, 12, r) * sstep(62, 16, r);
    const top = 19.2 + 0.7 * Math.sin(x * 1.1 + 0.6) + 0.35 * Math.sin(x * 2.7);
    if (h > top) h = top + (h - top) * 0.1;
    h +=
      5.0 * Math.exp(-(((x + 52) / 17) ** 2 + ((z - 18) / 14) ** 2)) +
      3.6 * Math.exp(-(((x - 58) / 24) ** 2 + ((z - 20) / 14) ** 2)) +
      2.6 * Math.exp(-(((x + 84) / 20) ** 2 + ((z - 14) / 14) ** 2));
    return h + 0.35 * noise(x * 0.22, z * 0.22) * sstep(30, 60, r) - 0.6;
  };
  for (let j = 0; j <= 220; j++)
    for (let i = 0; i <= N; i++) {
      const x = ((i / N) * 2 - 1) * R,
        z = lerp(-70, 60, j / 220),
        h = height(x, z);
      p.push(x, h, z);
      hh.push(h);
    }
  for (let j = 0; j < 220; j++)
    for (let i = 0; i < N; i++) {
      const a = j * (N + 1) + i;
      ix.push(a, a + 1, a + N + 1, a + 1, a + N + 2, a + N + 1);
    }
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setIndex(ix);
  const m = new THREE.Mesh(
    g,
    gmat(
      `out vec3 vP;`,
      `vP = position;`,
      `in vec3 vP;`,
      `id = 3.; w = 2.6; bw = 1.7; float a = atan(vP.z, vP.x), r = length(vP.xz);
    float zig = 2.1*abs(fract(a*2.07+.25*vn(vec2(a*3.,1.)))-.5)*2. + 1.5*abs(fract(a*5.3+.3*vn(vec2(a*9.,2.)))-.5)*2. + .7*vn(vec2(a*17., r*.3)); float line = 11.6 + zig*1.35 - .6;
    ink.r = mix(.50, .10, smoothstep(12., 1.2, vP.y)); ink.a = .35*smoothstep(9., 1., vP.y); band = 0.;
    if (vP.y > line && r < 40.) { band = 1.; ink = vec4(0.); float c = fract(a*3.4 + .16*vn(vec2(a*4., r*.35))); if (c < .10*smoothstep(19.5, 13., vP.y)+.015 && vP.y < 18.8) { band = 2.; ink.r = .36; } }
    else if (r < 40.) { float c = fract(a*3.4 + .5 + .22*vn(vec2(a*4., r*.3))); if (c < .11*smoothstep(4., 12., vP.y)) { ink.r += .20; } }
    if (vP.y < .02) discard;`,
    ),
  );
  m.scale.y = 0.88;
  return m;
}
