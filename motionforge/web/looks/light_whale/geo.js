// Humpback surface as (curve, s, a, b) grids + everything that is drawn from it: points, streamlines, feature lines, shed-light streaks, crown.
import { L, SN, NC, PEC, FLU, T_IMPACT, CENTER, FLUKE, HD, key, ss, norm, cross } from './rig.js';
let sd = 7;
export const rnd = () => {
  sd = (sd + 0x6d2b79f5) | 0;
  let t = Math.imul(sd ^ (sd >>> 15), 1 | sd);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const PI = Math.PI,
  gs = (x, w) => Math.exp(-(x * x) / (w * w)),
  mix = (a, b, k) => a + (b - a) * k;
const tab = (u, v) => {
  const k = u.map((x, i) => [x, v[i]]);
  const lut = new Float32Array(4097);
  for (let i = 0; i <= 4096; i++) lut[i] = key((i / 4096) ** 2, k);
  return (x) => {
    const y = Math.sqrt(Math.min(1, Math.max(0, x))) * 4096,
      i = Math.min(4095, y | 0);
    return mix(lut[i], lut[i + 1], y - i);
  };
};
const US = [0, 0.004, 0.015, 0.04, 0.08, 0.14, 0.2, 0.27, 0.35, 0.45, 0.55, 0.65, 0.75, 0.83, 0.9, 0.95, 1];
const top = tab(
  US,
  [0, 0.007, 0.013, 0.021, 0.03, 0.042, 0.056, 0.072, 0.082, 0.083, 0.075, 0.061, 0.045, 0.034, 0.026, 0.019, 0.01],
);
const bot = tab(
  US,
  [0, 0.012, 0.025, 0.043, 0.064, 0.092, 0.114, 0.127, 0.128, 0.113, 0.09, 0.066, 0.047, 0.035, 0.026, 0.019, 0.01],
);
const wid = tab(
  US,
  [0, 0.015, 0.03, 0.046, 0.061, 0.077, 0.091, 0.102, 0.104, 0.096, 0.078, 0.053, 0.033, 0.0205, 0.0145, 0.011, 0.008],
);
export const mouthA = (u) => mix(1.36, 1.62, ss(0, 0.15, u)) + 0.42 * ss(0.13, 0.215, u);
// tubercles: [u, angle, radius m, height m]
export const TUB = [];
for (let i = 0; i < 7; i++) TUB.push([0.018 + i * 0.0185, 0, 0.075, 0.055]);
for (const s of [1, -1]) {
  for (let i = 0; i < 8; i++) TUB.push([0.014 + i * 0.0185 + 0.004 * (i % 2), s * (0.62 - 0.012 * i), 0.07, 0.055]);
  for (let i = 0; i < 10; i++) TUB.push([0.012 + i * 0.0165, s * (1.12 + 0.02 * i), 0.062, 0.05]);
  for (let i = 0; i < 10; i++) TUB.push([0.012 + i * 0.0155, s * (mouthA(0.012 + i * 0.0155) + 0.26), 0.066, 0.055]);
  for (let i = 0; i < 4; i++) TUB.push([0.012 + i * 0.012, s * (2.15 + 0.1 * i), 0.06, 0.045]);
}
const EYE = [0.212, 1.8];
export function body(u, a) {
  // -> [x, y, z] metres in the straight pose; a = 0 back, PI belly
  a = ((((a + PI) % (2 * PI)) + 2 * PI) % (2 * PI)) - PI;
  const A = Math.abs(a),
    c = Math.cos(a),
    s = Math.sin(a),
    n = 2 / (2.35 - 0.55 * ss(0.6, 0.86, u)),
    R = [top(u), bot(u), wid(u)];
  let y = Math.sign(c) * Math.abs(c) ** n * (c > 0 ? R[0] : R[1]) * L,
    z = Math.sign(s) * Math.abs(s) ** n * R[2] * L;
  const r = Math.hypot(y, z) || 1e-6;
  let d = 0;
  const m = mouthA(u),
    hf = ss(0, 0.02, u) * (1 - ss(0.185, 0.222, u));
  if (u < 0.24) {
    d += hf * (0.085 * ss(m - 0.02, m + 0.07, A) - 0.05 * gs(A - m, 0.035) - 0.05 * (1 - ss(m - 0.1, m, A)) * ss(0.6, 1.2, A));
  }
  if (u < 0.2)
    for (const q of TUB) {
      const dx = (u - q[0]) * L;
      if (Math.abs(dx) < 0.25) {
        let da = a - q[1];
        const dd = dx * dx + (da * r) ** 2;
        if (dd < 0.06) d += q[3] * Math.exp(-dd / (q[2] * q[2]));
      }
    }
  {
    const e = (u - EYE[0]) * L,
      f = (A - EYE[1]) * r,
      q = e * e + f * f;
    if (q < 1)
      d += 0.05 * Math.exp(-q / 0.012) - 0.025 * gs(Math.sqrt(q) - 0.15, 0.04) + 0.05 * gs(e + 0.05, 0.3) * gs(f + 0.3, 0.07);
  }
  d += 0.07 * gs((u - 0.172) * L, 0.28) * gs(A * r - 0.13, 0.1); // blowhole guard
  const pz = ss(m + 0.3, m + 0.5, A) * ss(0.018, 0.05, u) * (1 - ss(0.5 - 0.1 * (PI - A), 0.56 - 0.1 * (PI - A), u));
  if (pz > 0) d += pz * 0.066 * (Math.abs(Math.sin((PI - A) * 14)) ** 0.55 - 0.75);
  const fin =
    u < 0.55 || u > 0.76
      ? 0
      : u < 0.672
        ? ss(0.565, 0.672, u) ** 1.7
        : (1 - ss(0.672, 0.7, u)) * 0.75 + 0.25 * (1 - ss(0.69, 0.76, u));
  d += 0.46 * fin * gs(A * r, 0.1 + 0.16 * (1 - fin)); // dorsal hump and fin
  if (u > 0.7 && u < 0.95) d += 0.05 * Math.max(0, Math.sin((u - 0.7) * L * 7)) ** 2 * gs(A * r, 0.1) * (1 - ss(0.9, 0.95, u)); // knuckles
  const k = 1 + d / Math.max(r, 0.05);
  return [u * L, y * k, z * k];
}
// pectoral and fluke planforms: leading edge, trailing edge, thickness along the span p
const K =
    (...k) =>
    (p) =>
      key(p, k),
  pLE = K([0, 0.4], [0.1, 0.52], [0.25, 0.62], [0.45, 0.56], [0.65, 0.4], [0.8, 0.13], [0.9, -0.04], [0.96, -0.17], [1, -0.31]),
  pTE = K(
    [0, -0.4],
    [0.1, -0.52],
    [0.25, -0.6],
    [0.45, -0.55],
    [0.65, -0.47],
    [0.8, -0.42],
    [0.9, -0.4],
    [0.96, -0.37],
    [1, -0.32],
  );
const PT = [
  [0.13, 0.12],
  [0.235, 0.1],
  [0.335, 0.085],
  [0.43, 0.115],
  [0.52, 0.075],
  [0.61, 0.08],
  [0.69, 0.06],
  [0.77, 0.055],
  [0.84, 0.05],
  [0.905, 0.04],
  [0.955, 0.03],
];
const fLE = K([0, 1.05], [0.05, 0.78], [0.13, 0.56], [0.28, 0.36], [0.5, 0.08], [0.75, -0.38], [0.9, -0.74], [1, -1.14]),
  fTE = K(
    [0, -0.4],
    [0.03, -0.6],
    [0.09, -0.92],
    [0.2, -1.1],
    [0.35, -1.08],
    [0.52, -1.0],
    [0.7, -1.0],
    [0.86, -1.09],
    [1, -1.17],
  );
export function plan(k, p) {
  if (k < 3) {
    let le = pLE(p);
    for (const q of PT) le += q[1] * gs(p - q[0], 0.022);
    return [le, pTE(p) + 0.028 * Math.sin(p * 70) * ss(0.05, 0.3, p) * (1 - p), mix(0.3, 0.05, p ** 0.8)];
  }
  return [
    fLE(p),
    fTE(p) +
      (0.016 * Math.sin(p * 83 + 2 * Math.sin(p * 9)) + 0.026 * Math.sin(p * 37 + 1) + 0.012 * Math.sin(p * 151)) *
        ss(0.03, 0.12, p) *
        (1 - ss(0.85, 1, p)),
    mix(0.3, 0.045, p ** 0.55),
  ];
}
export function limbP(k, p, a) {
  // a: 0 leading edge -> PI trailing edge over the top, -> 2PI back underneath
  const [le, te, th] = plan(k, p),
    c = (1 - Math.cos(a)) / 2,
    y =
      Math.sign(Math.sin(a)) *
      th *
      2.6 *
      (0.2969 * Math.sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c ** 3 - 0.1036 * c ** 4) *
      (1 - ss(0.985, 1, p) * 0.8);
  return [p * (k < 3 ? PEC : FLU), y, mix(le, te, c)];
}
export const surf = (k, u, a) => (k === 0 ? body(u, a) : limbP(k, u, a));
export const nrm = (k, u, a) => {
  const e = 1e-3,
    u0 = Math.max(1e-4, u - e),
    u1 = Math.min(1, u + e),
    A = surf(k, u0, a),
    B = surf(k, u1, a),
    C = surf(k, u, a - 0.004),
    D = surf(k, u, a + 0.004);
  const n = norm(cross([D[0] - C[0], D[1] - C[1], D[2] - C[2]], [B[0] - A[0], B[1] - A[1], B[2] - A[2]]));
  return k === 0 ? n : n.map((x) => -x);
};
export const auX = (k, s) => (k * SN + 0.5 + s * (SN - 1)) / (SN * NC);
const uOf = (k, g) => (k === 0 ? g ** 1.35 * 0.995 : g);
function grid(k, nu, na) {
  const P = new Float32Array((nu + 1) * (na + 1) * 3),
    N = new Float32Array(P.length);
  for (let i = 0; i <= nu; i++)
    for (let j = 0; j <= na; j++) P.set(surf(k, Math.max(uOf(k, i / nu), 1e-5), (j / na) * 2 * PI), (i * (na + 1) + j) * 3);
  const g = (i, j) => {
    i = Math.min(nu, Math.max(0, i));
    j = (j + na) % na;
    const o = (i * (na + 1) + j) * 3;
    return [P[o], P[o + 1], P[o + 2]];
  };
  for (let i = 0; i <= nu; i++)
    for (let j = 0; j <= na; j++) {
      const a = g(i - 1, j),
        b = g(i + 1, j),
        c = g(i, j - 1),
        d = g(i, j + 1);
      N.set(
        norm(cross([d[0] - c[0], d[1] - c[1], d[2] - c[2]], [b[0] - a[0], b[1] - a[1], b[2] - a[2]])).map((x) => (k ? -x : x)),
        (i * (na + 1) + j) * 3,
      );
    }
  return { P, N, nu, na, k, len: k === 0 ? L : k < 3 ? PEC : FLU };
}
const GR = [
  [1100, 640],
  [420, 200],
  [420, 200],
  [340, 240],
  [340, 240],
];
// orientation check: outward normals must point away from the axis
{
  const n = nrm(0, 0.4, 0),
    m = nrm(1, 0.4, PI / 2);
  if (n[1] * 1 < 0) throw new Error('body normals inside out');
  if (m[1] < 0) throw new Error('limb normals inside out');
}
export function depthMesh() {
  const at = [],
    ix = [];
  for (let k = 0; k < 5; k++) {
    const [nu, na] = k ? [120, 40] : [420, 200],
      b = at.length / 3;
    for (let i = 0; i <= nu; i++)
      for (let j = 0; j <= na; j++) {
        const p = surf(k, Math.max(uOf(k, i / nu), 1e-5), (j / na) * 2 * PI);
        at.push(auX(k, p[0] / (k === 0 ? L : k < 3 ? PEC : FLU)), p[1], p[2]);
        if (i < nu && j < na) {
          const o = b + i * (na + 1) + j;
          ix.push(o, o + 1, o + na + 1, o + 1, o + na + 2, o + na + 1);
        }
      }
  }
  return { at: new Float32Array(at), ix: new Uint32Array(ix) };
}
export function whalePoints(total) {
  // density follows curvature and detail
  const gr = GR.map((g, k) => grid(k, ...g)),
    cdf = [],
    cell = [];
  let sum = 0;
  const boost = [1, 1.25, 1.25, 1.9, 1.9];
  for (const g of gr) {
    const w = g.na + 1;
    for (let i = 0; i < g.nu; i++)
      for (let j = 0; j < g.na; j++) {
        const o = (i * w + j) * 3,
          r = o + 3,
          d = o + w * 3,
          P = g.P,
          N = g.N,
          ax = P[r] - P[o],
          ay = P[r + 1] - P[o + 1],
          az = P[r + 2] - P[o + 2],
          bx = P[d] - P[o],
          by = P[d + 1] - P[o + 1],
          bz = P[d + 2] - P[o + 2];
        const ar = Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx);
        const cv =
          Math.hypot(N[r] - N[o], N[r + 1] - N[o + 1], N[r + 2] - N[o + 2]) / (Math.hypot(ax, ay, az) + 0.004) +
          Math.hypot(N[d] - N[o], N[d + 1] - N[o + 1], N[d + 2] - N[o + 2]) / (Math.hypot(bx, by, bz) + 0.004);
        sum += ar * (0.55 + Math.min(3.2, cv * 0.33)) * boost[g.k];
        cdf.push(sum);
        cell.push([g.k, i, j]);
      }
  }
  const A = new Float32Array(total * 4),
    B = new Float32Array(total * 4);
  let c = 0;
  for (let n = 0; n < total; n++) {
    const t = ((n + rnd()) / total) * sum;
    while (cdf[c] < t && c < cdf.length - 1) c++;
    const [k, i, j] = cell[c],
      g = gr[k],
      w = g.na + 1,
      o = (i * w + j) * 3,
      x = rnd(),
      y = rnd(),
      W = [(1 - x) * (1 - y), x * (1 - y), (1 - x) * y, x * y],
      O = [o, o + 3, o + w * 3, o + w * 3 + 3];
    const I = (S, a) => W[0] * S[O[0] + a] + W[1] * S[O[1] + a] + W[2] * S[O[2] + a] + W[3] * S[O[3] + a];
    A[n * 4] = auX(k, I(g.P, 0) / g.len);
    A[n * 4 + 1] = I(g.P, 1);
    A[n * 4 + 2] = I(g.P, 2);
    A[n * 4 + 3] = rnd();
    const nn = norm([I(g.N, 0), I(g.N, 1), I(g.N, 2)]);
    B[n * 4] = nn[0];
    B[n * 4 + 1] = nn[1];
    B[n * 4 + 2] = nn[2];
    {
      const u = I(g.P, 0) / g.len;
      B[n * 4 + 3] = (0.55 + 0.9 * rnd() ** 3) * (k === 0 ? 1 - ss(0.925, 0.97, u) : k > 2 ? ss(0, 0.1, u + 0.05) : 1);
    }
  }
  return { A, B, n: total };
}
export function whaleLines() {
  // polylines on the skin; every segment = two skin points
  const A = [],
    B = [],
    N = [];
  const line = (k, pts, w, tag = 0) => {
    let pr = null,
      q = 0;
    const sd = rnd();
    pts.forEach(([u, a, f], i) => {
      const p = surf(k, u, a),
        n = nrm(k, u, a),
        len = k === 0 ? L : k < 3 ? PEC : FLU,
        c = [auX(k, p[0] / len), p[1] + n[1] * 0.012, p[2] + n[2] * 0.012];
      if (pr) {
        q += Math.hypot(p[0] - pr.p[0], p[1] - pr.p[1], p[2] - pr.p[2]);
        A.push(...pr.c, sd);
        B.push(...c, q);
        N.push(...n, w * (f ?? 1));
      }
      pr = { c, p };
    });
  };
  // direction field: along the body, deflected round the eye and the root of the pectoral, with a slow swirl
  const defl = (u, a) => {
    let d = 0.1 * Math.sin(a * 2 + u * 17) + 0.07 * Math.sin(a * 5 - u * 31);
    const S = Math.sign(a) || 1,
      A0 = Math.abs(a);
    for (const [cu, ca, ru, st] of [
      [0.212, 1.8, 0.02, 9],
      [0.285, 1.98, 0.05, 9],
    ]) {
      const x = (u - cu) / ru,
        y = (A0 - ca) / (ru * 9),
        r2 = x * x + y * y;
      d += ((-S * st * x * y) / (0.35 + r2 * r2)) * 0.55;
    }
    return d;
  };
  for (let i = 0; i < 460; i++) {
    let u = 0.004 + rnd() ** 1.6 * 0.62,
      a = (rnd() * 2 - 1) * PI;
    const len = 0.12 + rnd() * 0.55,
      u1 = Math.min(0.95, u + len),
      pts = [],
      u0 = u;
    const wv = Math.abs(a) > mouthA(u) + 0.35 && u < 0.5 ? 0.35 : 1;
    while (u < u1) {
      const f = (u - u0) / (u1 - u0);
      pts.push([u, a, Math.sin(PI * Math.min(1, f * 1.02)) ** 0.7]);
      a += defl(u, a) * 0.006 * 3;
      u += 0.006;
    }
    if (pts.length > 3) line(0, pts, (0.35 + 0.9 * rnd() ** 2) * wv);
  }
  for (let j = 0; j <= 27; j++)
    for (const s of j ? [1, -1] : [1]) {
      const a = PI - ((j + 0.5) * PI) / 14;
      if (a < 1.75) continue;
      const pts = [];
      for (let u = 0.02; u < 0.56; u += 0.0045) {
        if (a > mouthA(u) + 0.32 && u < 0.54 - 0.1 * (PI - a))
          pts.push([u, s * a, ss(0.02, 0.05, u) * (1 - ss(0.46 - 0.1 * (PI - a), 0.54 - 0.1 * (PI - a), u))]);
      }
      if (pts.length > 4) line(0, pts, 0.95);
    }
  for (let j = 0; j < 18; j++)
    for (const s of [1, -1]) {
      const a = PI - (j * PI) / 14;
      if (a < 1.75) continue;
      const pts = [];
      for (let u = 0.03; u < 0.5; u += 0.0045)
        if (a > mouthA(u) + 0.36) pts.push([u, s * a + 0.03, 0.6 * ss(0.03, 0.07, u) * (1 - ss(0.4, 0.5, u))]);
      if (pts.length > 4) line(0, pts, 0.3);
    }
  for (const s of [1, -1])
    for (const o of [-0.045, 0.05, 0.085]) {
      const pts = [];
      for (let u = 0.003; u < 0.222; u += 0.003) pts.push([u, s * (mouthA(u) + o), 1 - 0.6 * ss(0.2, 0.222, u)]);
      line(0, pts, o < 0.06 ? 2.2 : 1);
    } // lips
  for (const s of [1, -1])
    for (const r of [0.055, 0.1]) {
      const pts = [];
      for (let i = 0; i <= 40; i++) {
        const t = (i / 40) * 2 * PI;
        pts.push([EYE[0] + ((Math.cos(t) * r) / L) * 1.25, s * (EYE[1] + (Math.sin(t) * r) / 1.35)]);
      }
      line(0, pts, r < 0.08 ? 2.6 : 1);
    }
  for (const q of TUB)
    for (const f of [0.75, 1.35]) {
      const r = q[2] * f,
        R = Math.max(0.12, Math.hypot(...body(q[0], q[1]).slice(1))),
        pts = [];
      for (let i = 0; i <= 18; i++) {
        const t = (i / 18) * 2 * PI;
        pts.push([Math.max(0.001, q[0] + (Math.cos(t) * r) / L), q[1] + (Math.sin(t) * r) / R]);
      }
      line(0, pts, f < 1 ? 1.6 : 0.8);
    }
  {
    const pts = [];
    for (let u = 0.3; u < 0.97; u += 0.003) pts.push([u, 0, ss(0.3, 0.5, u) * (1 - ss(0.9, 0.97, u))]);
    line(0, pts, 1.6);
  }
  for (let k = 1; k < 5; k++) {
    const pec = k < 3,
      m = pec ? 34 : 46;
    for (const up of [1, -1])
      for (let i = 0; i < m; i++) {
        const f = (i + 0.3 + 0.4 * rnd()) / m,
          a0 = Math.acos(1 - 2 * f),
          p0 = pec ? 0.02 : 0.0,
          p1 = pec ? 0.6 + 0.39 * rnd() : 0.45 + 0.54 * rnd(),
          pts = [];
        for (let p = p0; p <= p1; p += 0.011) {
          const g = Math.min(
            0.995,
            Math.max(0.005, f + 0.05 * Math.sin(p * 7 + i) * f * (1 - f) * 4 + (pec ? 0 : (f - 0.5) * -0.0)),
          );
          pts.push([p, up * Math.acos(1 - 2 * g), (1 - ss(p1 - 0.25, p1, p)) * (0.4 + 0.6 * ss(0, 0.1, p))]);
        }
        line(k, pts, 0.4 + 0.8 * rnd() ** 2);
      }
    for (const e of [0.02, 0.1, -0.1]) {
      const pts = [];
      for (let p = 0; p <= 0.996; p += 0.004) pts.push([p, e, pec ? 1 : ss(0.05, 0.16, p)]);
      line(k, pts, e === 0.02 ? 2.6 : 1);
    }
    for (const e of [PI - 0.02, PI - 0.12, PI + 0.12]) {
      const pts = [];
      for (let p = 0; p <= 0.996; p += 0.004) pts.push([p, e]);
      line(k, pts, e === PI - 0.02 ? 2.6 : 1);
    }
  }
  return { A: new Float32Array(A), B: new Float32Array(B), N: new Float32Array(N), n: A.length / 4 };
}
// light shed like water: each emitter leaves a streakline of ballistic particles; a segment joins two successive births
export function shed(pose, g) {
  const E = [];
  for (let k = 1; k < 5; k++)
    for (let i = 0; i < (k < 3 ? 620 : 640); i++) {
      const p = 0.03 + (0.965 * (i + rnd() * 0.8)) / (k < 3 ? 620 : 640);
      E.push([k, p, PI + (rnd() - 0.5) * 0.3, 1.15, i / 60]);
      if (i % 3 === 0) E.push([k, p, (rnd() - 0.5) * 0.3, 0.6, i / 60 + 9]);
    }
  for (const a of [1.45, 1.9, 2.4, 2.95])
    for (const s of [1, -1])
      for (let i = 0; i < 420; i++)
        E.push([0, 0.01 + (0.88 * (i + rnd())) / 420, s * (a + (rnd() - 0.5) * 0.12), i < 110 ? 1.3 : 0.9, i / 40 + a * 7]);
  const out = [],
    dt = 1 / 42,
    h = 1 / 90;
  const nz = (x, y) =>
    Math.sin(x * 1.7 + y * 2.3) * 0.5 + Math.sin(x * 4.1 - y * 3.7 + 1) * 0.3 + Math.sin(x * 9.7 + y * 5.1 + 2) * 0.2;
  for (const [k, u, a, w, id] of E) {
    const p = surf(k, u, a),
      n = nrm(k, u, a),
      s = p[0] / (k === 0 ? L : k < 3 ? PEC : FLU),
      sd = rnd();
    let pr = null,
      te = null,
      wet = false;
    for (let tb = 0.35; tb < 5.35; tb += dt) {
      const P = pose.skin(k, s, p[1], p[2], tb),
        ab = P[1] > 0.05;
      if (ab && !wet) te = tb;
      wet = ab;
      if (!ab) {
        pr = null;
        continue;
      }
      const Q = pose.skin(k, s, p[1], p[2], tb - h),
        N = pose.dir(k, s, n, tb),
        age = tb - te,
        st =
          w *
          Math.min(1, age * 14) *
          (Math.exp(-age * (tb > 3.6 ? 1.5 : 1.25)) + 0.05) *
          Math.max(0, 0.62 + 0.75 * nz(id, tb * 3.2)) *
          (tb > 3.6 ? 0.05 + 0.95 * ss(4.12, 4.45, tb) : 1);
      const v = [0, 1, 2].map(
        (i) => ((P[i] - Q[i]) / h) * (tb > 3.6 ? 0.22 : k ? 0.42 : 0.7) + N[i] * (0.55 + 0.35 * nz(id + 5, tb * 2)),
      );
      v[0] += 0.35 * nz(id * 1.3, tb * 2 + 3);
      v[2] += 0.35 * nz(id * 1.1 + 4, tb * 2);
      const c = [P, v, tb, st, sd];
      if (pr && pr[3] + st > 0.03) out.push(...pr[0], pr[2], ...pr[1], pr[3], ...P, tb, ...v, st);
      pr = c;
    }
  }
  return { D: new Float32Array(out), n: out.length / 16 };
}
// splash crowns: ballistic sheet born along an ellipse; woven from "vertical" streaklines and rings, with fingers and droplets at the rim
export function crowns(g) {
  const out = [],
    drops = [];
  const list = [
    {
      c: [CENTER[0], CENTER[2]],
      t: T_IMPACT - 0.09,
      ax: 3.3,
      az: 1.5,
      dur: 0.46,
      up: 8.7,
      o: 2.0,
      nf: 2100,
      nt: 70,
      w: 1,
      fg: 17,
      dr: 80000,
    },
    {
      c: [CENTER[0], CENTER[2]],
      t: T_IMPACT - 0.06,
      ax: 2.0,
      az: 0.9,
      dur: 0.16,
      up: 11.2,
      o: 2.6,
      nf: 900,
      nt: 30,
      w: 0.4,
      fg: 31,
      dr: 26000,
    },
    {
      c: [HD[0] * -2.2, HD[2] * -2.2],
      t: 0.5,
      ax: 1.45,
      az: 1.45,
      dur: 0.5,
      up: 5.6,
      o: 1.5,
      nf: 900,
      nt: 44,
      w: 1,
      fg: 11,
      dr: 22000,
    },
    {
      c: [FLUKE[0], FLUKE[2] + 0.3],
      t: 3.92,
      ax: 1.5,
      az: 0.5,
      dur: 0.3,
      up: 3.4,
      o: 1.0,
      nf: 700,
      nt: 30,
      w: 0.5,
      fg: 15,
      dr: 9000,
    },
  ];
  for (const s of list) {
    const ph = [rnd() * 6, rnd() * 6, rnd() * 6];
    const hd = Math.atan2(HD[2], HD[0]);
    const part = (f, x, j) => {
      const fi = 0.5 + 0.5 * Math.sin(f * s.fg + ph[0] + 1.6 * Math.sin(f * 3 + ph[1])),
        f2 = 0.5 + 0.5 * Math.sin(f * s.fg * 2.7 + ph[2]),
        en = (0.8 + 0.15 * fi ** 1.5 + 0.06 * f2 * fi + 0.05 * Math.sin(f * 7 + ph[2])) * (0.86 + 0.14 * Math.sin(f * 2 + ph[1])),
        k = 1 - 0.78 * x ** 0.8,
        ca = Math.cos(f),
        sa = Math.sin(f),
        lx = ca * s.ax * (1 + 0.15 * x),
        lz = sa * s.az * (1 + 0.25 * x),
        nl = norm([ca / s.ax, 0, sa / s.az]);
      const ro = (x, z) => [x * Math.cos(hd) - z * Math.sin(hd), x * Math.sin(hd) + z * Math.cos(hd)],
        p = ro(lx, lz),
        d = ro(nl[0], nl[2]);
      const vo = s.o * (0.55 + 0.6 * en) * (0.32 + 0.8 * k) * (j ? 0.85 + 0.4 * j : 1),
        vu = s.up * en * k * (j ? 0.8 + 0.35 * j : 1);
      return {
        P: [s.c[0] + p[0], 0, s.c[1] + p[1]],
        v: [d[0] * vo, vu, d[1] * vo],
        t: s.t + x * s.dur,
        w: s.w * (0.6 + 0.4 * fi) * (1 - 0.55 * x),
      };
    };
    const old = s.up > 6,
      put = (a, b, w) => old || out.push(...a.P, a.t, ...a.v, a.w * w, ...b.P, b.t, ...b.v, b.w * w);
    for (let i = 0; i < s.nf; i++) {
      const f = (i / s.nf) * 2 * PI,
        f1 = ((i + 1) / s.nf) * 2 * PI,
        br = rnd() ** 5 * 5 + 0.16;
      let pr = null;
      for (let j = 0; j <= s.nt; j++) {
        const c = part(f, j / s.nt);
        if (pr) put(pr, c, br);
        pr = c;
        if (j % 2 === 0 && j < s.nt * 0.9) put(c, part(f1, j / s.nt), 0.3 + (j % 10 === 0 ? 2.2 : 0));
      }
    }
    for (let i = 0; i < s.dr; i++) {
      const c = part(rnd() * 2 * PI, rnd() ** 2.2 * 0.75, rnd());
      const w = c.w * (0.3 + rnd() ** 4 * 2.6);
      old || drops.push(...c.P, c.t, ...c.v, w);
    }
  }
  return { D: new Float32Array(out), n: out.length / 16, drops: new Float32Array(drops), nd: drops.length / 8 };
}
export function starTrails() {
  const A = [],
    B = [],
    pl = norm([-0.1, 0.47, -1]),
    e1 = norm(cross(pl, [0, 1, 0])),
    e2 = cross(e1, pl);
  for (let i = 0; i < 420; i++) {
    const r = 0.04 + 1.15 * rnd() ** 0.75,
      a0 = rnd() * 2 * PI,
      ln = 0.18 + 0.5 * rnd() ** 2,
      w = 0.22 + rnd() ** 3 * 0.9,
      m = 48;
    for (let j = 0; j < m; j++) {
      const f = j / m;
      A.push(r, a0 + ln * f, a0 + ln * (f + 1 / m), w * Math.sin(PI * (f + 0.5 / m)));
    }
  }
  return { A: new Float32Array(A), n: A.length / 4, pl, e1, e2 };
}
export function seaLines() {
  const A = [],
    B = [];
  const wp = (x, z) => [
    x + 0.55 * Math.sin(z * 0.31 + x * 0.12) + 0.3 * Math.sin(z * 0.83 - x * 0.2 + 2),
    z + 0.5 * Math.sin(x * 0.27 + z * 0.1 + 1) + 0.22 * Math.sin(x * 0.9 + z * 0.3),
  ];
  const hw = (z) => 9 + 0.47 * (36 - z);
  const nA = 560,
    zA = (f) => 36 - 40 * (f * 1.55) - 190 * Math.max(0, f - 0.45) ** 2.2 * 4;
  for (let i = 0; i < nA; i++) {
    const z = zA((i + 0.6 * rnd()) / nA),
      sd = rnd(),
      w = 0.3 + 1.1 * rnd() ** 3 + (i % 9 === 0 ? 0.9 : 0),
      m = 420;
    let p = null;
    for (let j = 0; j <= m; j++) {
      const x = ((j / m) * 2 - 1) * hw(z),
        c = wp(x, z);
      if (p) {
        A.push(p[0], p[1], sd, w);
        B.push(c[0], c[1], x, p[2]);
      }
      p = [c[0], c[1], x];
    }
  }
  const nB = 460;
  for (let i = 0; i < nB; i++) {
    const x = ((i + 0.6 * rnd()) / nB) * 2 - 1,
      sd = rnd(),
      w = 0.3 + 1.1 * rnd() ** 3,
      m = 420;
    let p = null;
    for (let j = 0; j <= m; j++) {
      const z = zA(j / m),
        c = wp(x * hw(z), z);
      if (p) {
        A.push(p[0], p[1], sd, -w);
        B.push(c[0], c[1], z, p[2]);
      }
      p = [c[0], c[1], z];
    }
  }
  return { A: new Float32Array(A), B: new Float32Array(B), n: A.length / 4, hw, zA, wp };
}
