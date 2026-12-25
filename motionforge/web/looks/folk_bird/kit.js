// maths, two palettes, and the brush: every painted mark in the film goes through blade()/petal()
import { WAVE, T } from './time.js';
export const TAU = Math.PI * 2,
  D = Math.PI / 180;
export const hash = (a, b = 0) => {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
};
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)),
  lerp = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  x = clamp((x - a) / (b - a));
  return x * x * (3 - 2 * x);
};
export const pop = (x, f = 1.75, z = 7) => (x <= 0 ? 0 : 1 - Math.exp(-z * x) * Math.cos(TAU * f * x)); // overshoot ~14 %, settled after .6 s
export const ring = (x, f = 1.5, z = 3.4) => (x <= 0 ? 0 : Math.exp(-z * x) * Math.sin(TAU * f * x));
// keys: [time, value(s), ease to get here]; o = out, i = in, s = both, b = back
const E = {
  o: (x) => 1 - (1 - x) ** 3,
  i: (x) => x * x * x,
  s: (x) => x * x * (3 - 2 * x),
  b: (x) => 1 + 2.4 * (x - 1) ** 3 + 1.4 * (x - 1) ** 2,
  l: (x) => x,
};
export function keys(t, ks) {
  if (t <= ks[0][0]) return ks[0][1];
  for (let i = 1; i < ks.length; i++)
    if (t < ks[i][0]) {
      const [a, va] = ks[i - 1],
        [b, vb, e = 's'] = ks[i],
        k = E[e]((t - a) / (b - a));
      return Array.isArray(va)
        ? va.map((v, j) => (Array.isArray(v) ? v.map((w, n) => lerp(w, vb[j][n], k)) : lerp(v, vb[j], k)))
        : lerp(va, vb, k);
    }
  return ks[ks.length - 1][1];
}
// palette: [night, day]
const PAL = {
  ink: ['#0c0a12', '#2a0610'],
  red: ['#e5391c', '#ffbe32'],
  crim: ['#b01230', '#f2761b'],
  pink: ['#f27d9d', '#fdeccb'],
  mari: ['#f8a41c', '#fff0cf'],
  leaf: ['#4ba23c', '#12867f'],
  leafD: ['#1d6a3c', '#0a4a52'],
  turq: ['#1fb0a6', '#f58aa5'],
  cream: ['#fcecca', '#fff6e0'],
  gold: ['#dba440', '#ffd368'],
  wine: ['#4a0c22', '#4d0512'],
  plum: ['#2a0c25', '#5e0a14'],
  teal: ['#0c3b40', '#0b3a44'],
  pop1: ['#e5391c', '#35b9ab'],
  pop2: ['#b01230', '#0d6f74'],
  cr1: ['#8f1050', '#0d6a70'],
  cr2: ['#ee6c93', '#f58aa5'],
  cr3: ['#fcecca', '#fff6e0'],
  night: ['#0a0810', '#33040f'],
  blood: ['#7d0d26', '#c93f16'],
};
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
for (const k in PAL) PAL[k] = PAL[k].map(rgb);
export const K = { c: null, t: 0, ph: -9, gu: 0, gd: 0, px: 1, mono: null }; // ph = palette flip phase here, gu/gd = gust strength and direction in local angle, px = screen px per unit
const css = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
export const C = (k, sh = 0, a = 1, p = K.ph > 0.5 ? 1 : 0) => {
  if (K.mono) {
    const m = K.mono,
      f = /ink|wine|teal|plum/.test(k) ? 0.55 : /cream|gold|mari/.test(k) ? 1.35 : 1;
    return css(
      m.map((v) => v * f),
      a,
    );
  }
  const c = PAL[k][p];
  return css(sh ? c.map((v) => (sh > 0 ? v + (255 - v) * sh : v * (1 + sh))) : c, a);
};
// phase of the colour wave for something at world x, y
export const frontR = (t) => {
  const x = t - T.wave;
  return x <= 0 ? 0 : WAVE.v * x * (0.55 + 0.45 * Math.min(1, x / 0.35));
};
export const phase = (x, y) => (frontR(K.t) - Math.hypot(x - WAVE.x, y - WAVE.y) * 0.96) / 420;
export const flipW = (ph) => (K.nf || ph <= 0 || ph >= 1 ? 1 : Math.max(0.06, Math.abs(Math.cos(Math.PI * ph))));
// width profiles over u = 0 base .. 1 tip
export const PR = {
  round: (u) => Math.pow(Math.sin(Math.PI * Math.pow(u, 0.78)), 0.72),
  fat: (u) => Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(u, 1.25))), 0.6) * (0.35 + 0.65 * Math.min(1, u * 1.8)),
  point: (u) => Math.sin(Math.PI * Math.pow(u, 0.72)) * (1 - 0.25 * u),
  leaf: (u) => Math.pow(Math.sin(Math.PI * Math.pow(u, 0.62)), 1.05),
  comma: (u) => (u < 0.74 ? Math.pow(u / 0.74, 1.25) : Math.sqrt(Math.max(0, 1 - ((u - 0.74) / 0.26) ** 2))),
  drop: (u) => (u < 0.3 ? Math.sqrt(Math.max(0, 1 - ((0.3 - u) / 0.3) ** 2)) : Math.pow(1 - (u - 0.3) / 0.7, 1.15)),
  saw: (u) => {
    const s = u * 7,
      f = s - Math.floor(s);
    return Math.sin(Math.PI * Math.pow(u, 0.62)) * (1 - 0.34 * f * Math.min(1, (1 - u) * 3)) * 1.12;
  },
  feather: (u) =>
    Math.pow(Math.min(1, u * 2.6), 0.7) *
    (u < 0.72 ? 0.82 + (0.18 * u) / 0.72 : Math.sqrt(Math.max(0, 1 - ((u - 0.72) / 0.28) ** 2))),
  wedge: (u) => 0.16 + 0.84 * Math.pow(u, 0.9),
  lobes: (u) => {
    const s = u * 4.2,
      f = s - Math.floor(s);
    return Math.sin(Math.PI * Math.pow(u, 0.66)) * (0.62 + 0.5 * Math.pow(Math.sin(Math.PI * Math.min(1, f * 0.92 + 0.08)), 0.7));
  },
};
// point on an arc-shaped axis of length L and total bend b, v across
const ax = (L, b, u, v) => {
  const s = u * L,
    k = Math.abs(b) < 1e-3 ? 1e-3 / L : b / L,
    a = k * s;
  return [Math.sin(a) / k - Math.sin(a) * v, (1 - Math.cos(a)) / k + Math.cos(a) * v];
};
export { ax };
export function blade(L, W, b, pr, u0 = 0, u1 = 1, off = 0, teeth = 0) {
  // builds the path only
  const c = K.c,
    n = pr === PR.saw || pr === PR.lobes ? 42 : Math.min(26, 11 + (((L * K.px) / 9) | 0));
  c.beginPath();
  let s = 0;
  for (let i = 0; i <= n; i++) {
    const u = teeth || n === 42 ? i / n : 0.5 - 0.5 * Math.cos((Math.PI * i) / n),
      p = ax(L, b, u0 + (u1 - u0) * u, ((off + pr(u)) * W) / 2);
    s++ ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]);
  }
  if (teeth)
    for (let i = 1; i < teeth * 2; i++) {
      const v = 1 - i / teeth,
        p = ax(L, b, i % 2 ? 1.2 - 0.1 * Math.abs(v) : 0.97, ((v * W) / 2) * pr(1));
      c.lineTo(p[0], p[1]);
    }
  for (let i = n; i >= 0; i--) {
    const u = teeth || n === 42 ? i / n : 0.5 - 0.5 * Math.cos((Math.PI * i) / n),
      p = ax(L, b, u0 + (u1 - u0) * u, ((off - pr(u)) * W) / 2);
    c.lineTo(p[0], p[1]);
  }
  c.closePath();
}
// one loaded-brush mark: body, second colour laid on top, bristle streaks, a lifted highlight, a vein
export function petal({
  x = 0,
  y = 0,
  a = 0,
  L,
  W,
  b = 0,
  pr = PR.round,
  c1,
  c2,
  c3,
  vein,
  teeth = 0,
  seed = 1,
  d = 0,
  in2 = 0.64,
  dots = 0,
  edge = 1,
}) {
  if (L < 0.6) return;
  const c = K.c,
    ph0 = K.ph,
    ph = ph0 - d;
  K.ph = ph;
  W *= flipW(ph);
  b += K.gu * Math.sin(K.gd - a);
  c.save();
  c.translate(x, y);
  c.rotate(a);
  const big = Math.min(L, W * 2) * K.px;
  blade(L, W, b, pr, 0, 1, 0, teeth);
  if (big > 20 && !K.mono) {
    const g = c.createLinearGradient(0, 0, L, 0);
    g.addColorStop(0, C(c1, -0.42));
    g.addColorStop(0.5, C(c1, -0.04));
    g.addColorStop(1, C(c1, 0.12));
    c.fillStyle = g;
  } else c.fillStyle = C(c1);
  c.fill();
  if (edge && big > 14) {
    c.strokeStyle = C(c1, -0.55, 0.55);
    c.lineWidth = Math.min(2.2, W * 0.05);
    c.stroke();
  }
  if (big > 16) {
    const n = big > 60 ? 9 : 5;
    c.lineCap = 'round'; // bristles
    for (let i = 0; i < n; i++) {
      const h = hash(seed * 31 + i, 5),
        v = ((i + 0.5) / n) * 2 - 1 + (h - 0.5) * 0.2,
        u0 = 0.1 + h * 0.22,
        u1 = 0.62 + hash(seed * 17 + i, 9) * 0.3;
      c.strokeStyle = C(c1, i % 3 === 0 ? -0.3 : 0.28, 0.34);
      c.lineWidth = W * (0.03 + 0.05 * hash(i, seed));
      c.beginPath();
      for (let k = 0; k <= 5; k++) {
        const u = lerp(u0, u1, k / 5),
          p = ax(L, b, u, (v * 0.8 * pr(u) * W) / 2);
        k ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]);
      }
      c.stroke();
    }
  }
  if (c2) {
    blade(L, W * in2, b, teeth ? PR.comma : pr, 0.06, 0.8, 0);
    c.fillStyle = C(c2);
    c.fill();
    if (big > 34)
      for (let i = 0; i < 4; i++) {
        const v = (i - 1.5) / 2.4,
          h = hash(seed + i, 3);
        c.strokeStyle = C(c2, i % 2 ? 0.3 : -0.25, 0.4);
        c.lineWidth = W * 0.035;
        c.beginPath();
        for (let k = 0; k <= 4; k++) {
          const u = lerp(0.2 + h * 0.1, 0.55 + h * 0.2, k / 4),
            p = ax(L, b, u, (v * in2 * pr(u) * W) / 2);
          k ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]);
        }
        c.stroke();
      }
  }
  if (c3 && big > 9) {
    blade(L, W * 0.2, b, PR.comma, 0.16, 0.6, 0);
    c.fillStyle = C(c3);
    c.fill();
  }
  if (vein && big > 12) {
    blade(L, Math.max(1.6, W * 0.07), b, (u) => 1 - u * 0.8, 0, 0.9);
    c.fillStyle = C(vein);
    c.fill();
  }
  if (dots && big > 16) {
    c.fillStyle = C('cream');
    for (let i = 0; i < dots; i++) {
      const p = ax(L, b, 0.3 + (0.5 * i) / Math.max(1, dots - 1), 0);
      dot(p[0], p[1], W * 0.06 * (1 + i * 0.25));
    }
  }
  c.restore();
  K.ph = ph0;
}
export const dot = (x, y, r) => {
  if (r < 0.15) return;
  const c = K.c;
  c.beginPath();
  c.ellipse(x, y, r, r * 0.93, 1, 0, TAU);
  c.fill();
};
export const blob = (x, y, r, col, sh) => {
  K.c.fillStyle = C(col, sh);
  dot(x, y, r);
};
export const at = (x, y, a, s, f) => {
  const c = K.c,
    px = K.px,
    gd = K.gd;
  c.save();
  c.translate(x, y);
  c.rotate(a);
  c.scale(s, s);
  K.px *= s;
  K.gd -= a;
  f();
  c.restore();
  K.px = px;
  K.gd = gd;
};
