// 2D horse: skeleton in units (withers = 100 high, facing +x, y up) -> parts (tubes and contours) that can be filled or painted.
// Leg angles: degrees from straight down, + = distal end swings forward, in the frame of the trunk.
const R = Math.PI / 180,
  dir = (a) => [Math.sin(a * R), -Math.cos(a * R)],
  add = (p, d, l) => [p[0] + d[0] * l, p[1] + d[1] * l];
export const mix = (a, b, k) => a + (b - a) * k,
  clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)),
  smooth = (a, b, x) => {
    x = clamp((x - a) / (b - a));
    return x * x * (3 - 2 * x);
  };
const cr = (a, b, c, d, t) =>
  0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
const rot = (p, c, a) => {
  const s = Math.sin(a * R),
    k = Math.cos(a * R),
    x = p[0] - c[0],
    y = p[1] - c[1];
  return [c[0] + x * k - y * s, c[1] + x * s + y * k];
};

// --- gallop keys over one limb cycle (0 = hoof lands, .22 = lifts) ---
const FORE = [
  // p, humerus, radius, cannon, pastern
  [0, -26, 27, 25, 46],
  [0.11, -44, 0, -1, 58],
  [0.22, -60, -30, -33, -4],
  [0.34, -58, -20, -84, -112],
  [0.47, -44, 20, -98, -138],
  [0.62, -26, 58, -44, -88],
  [0.77, -14, 66, 38, 8],
  [0.9, -17, 44, 41, 40],
];
const HIND = [
  // p, femur, tibia, metatarsus, pastern
  [0, 52, -14, 28, 46],
  [0.11, 32, -36, 0, 58],
  [0.22, 4, -50, -36, -8],
  [0.34, 4, -80, -44, -96],
  [0.47, 28, -80, -8, -84],
  [0.62, 54, -62, 26, -34],
  [0.77, 70, -38, 48, 18],
  [0.9, 64, -20, 42, 42],
];
function cyc(K, p) {
  p -= Math.floor(p);
  const n = K.length;
  let i = n - 1;
  while (K[i][0] > p) i--;
  const g = (j) => K[(j + n) % n],
    t0 = g(i)[0],
    t1 = i + 1 < n ? g(i + 1)[0] : 1,
    k = (p - t0) / (t1 - t0);
  return [1, 2, 3, 4].map((c) => cr(g(i - 1)[c], g(i)[c], g(i + 1)[c], g(i + 2)[c], k));
}
const LAND = { fh: 0, nh: 0.1, ff: 0.33, nf: 0.48 };
export function gallop(ph) {
  const c = (o, k = 1) => Math.cos((ph * k - o) * 2 * Math.PI);
  return {
    y: 5 + 3.2 * c(0.88),
    pitch: 1.5 + 4.5 * c(0.12),
    flex: 4 + 9 * c(0.9),
    neck: 39 + 6.5 * c(0.02),
    arch: 5 + 2 * c(0.9),
    head: -40 + 6 * c(0.14),
    scap: 0,
    legs: { fh: cyc(HIND, ph - LAND.fh), nh: cyc(HIND, ph - LAND.nh), ff: cyc(FORE, ph - LAND.ff), nf: cyc(FORE, ph - LAND.nf) },
  };
}
// --- the leap, drawn as separate key poses ---
export const POSES = {
  gather: {
    y: -6,
    pitch: 12,
    flex: 17,
    neck: 58,
    arch: 11,
    head: -58,
    scap: 0,
    legs: { fh: [58, -34, 22, 44], nh: [46, -46, 12, 50], ff: [-34, 34, -78, -118], nf: [-24, 52, -52, -92] },
  },
  drive: {
    y: 6,
    pitch: 30,
    flex: 2,
    neck: 36,
    arch: 9,
    head: -62,
    scap: 0,
    legs: { fh: [4, -46, -40, -4], nh: [-10, -54, -50, -30], ff: [-24, 58, -58, -100], nf: [-14, 70, -14, -52] },
  },
  apex: {
    y: 0,
    pitch: 27,
    flex: -3,
    neck: 34,
    arch: 11,
    head: -64,
    scap: 0,
    legs: { fh: [-2, -84, -60, -98], nh: [-14, -62, -64, -66], ff: [-20, 56, -50, -96], nf: [-6, 74, 50, 24] },
  },
  apex2: {
    y: 0,
    pitch: 21,
    flex: -7,
    neck: 33,
    arch: 12,
    head: -60,
    scap: 0,
    legs: { fh: [-6, -94, -74, -112], nh: [-18, -66, -72, -78], ff: [-18, 62, -34, -80], nf: [-4, 78, 64, 44] },
  },
};
export function mixPose(a, b, k) {
  const o = {};
  for (const n of ['y', 'pitch', 'flex', 'neck', 'arch', 'head']) o[n] = mix(a[n], b[n], k);
  o.legs = {};
  for (const l in a.legs) o.legs[l] = a.legs[l].map((v, i) => mix(v, b.legs[l][i], k));
  return o;
}

// --- shapes ---
const TORSO = [
  [-51, 91],
  [-46, 95.5],
  [-36, 99.5],
  [-22, 100],
  [-8, 97.5],
  [6, 96],
  [18, 97.5],
  [28, 101.5],
  [38, 104],
  [45.5, 97],
  [50, 87],
  [51, 76],
  [47.5, 66],
  [40, 57.5],
  [30, 52.5],
  [18, 50],
  [2, 50.5],
  [-12, 54],
  [-22, 62],
  [-34, 68],
  [-45, 75],
  [-51.5, 84],
];
const FT = [
  [1, 0.02, 8.6, 8.6],
  [1, 0.2, 7.4, 7.2],
  [1, 0.5, 5.5, 5],
  [1, 0.82, 4, 3.7],
  [2, 0, 4.4, 4],
  [2, 0.14, 3.4, 3.7],
  [2, 0.5, 2.7, 3.1],
  [2, 0.85, 2.9, 3.4],
  [3, 0, 3.4, 4.1],
  [3, 0.5, 2.8, 2.9],
  [3, 1, 3.3, 3.2],
];
const HT = [
  [1, 0.02, 9, 0],
  [1, 0.24, 7.8, 9.6],
  [1, 0.5, 6, 6.8],
  [1, 0.8, 4.3, 4.6],
  [2, -0.02, 4.2, 6.3],
  [2, 0.12, 3.8, 4.7],
  [2, 0.3, 3.1, 3.4],
  [2, 0.6, 2.8, 3.1],
  [2, 0.87, 3, 3.5],
  [3, 0, 3.5, 4.2],
  [3, 0.5, 2.9, 3],
  [3, 1, 3.4, 3.3],
];
const HEAD = [
  [-3, 6.5],
  [3, 9],
  [9, 9.2],
  [16, 7.6],
  [24, 6],
  [31, 5.4],
  [36.5, 5],
  [40.5, 3.2],
  [42, 0.2],
  [41.4, -2.8],
  [39.4, -4.9],
  [37, -6.6],
  [33, -7.3],
  [28, -7.4],
  [22, -8.9],
  [16, -11.4],
  [9, -13.4],
  [3, -13],
  [-3, -9],
  [-7, -1],
];
export function spline(P, closed, n = 6) {
  const N = P.length,
    o = [],
    g = (i) => (closed ? P[(i + N) % N] : P[clamp(i, 0, N - 1)]);
  for (let i = 0; i < (closed ? N : N - 1); i++)
    for (let j = 0; j < n; j++) {
      const t = j / n;
      o.push([cr(g(i - 1)[0], g(i)[0], g(i + 1)[0], g(i + 2)[0], t), cr(g(i - 1)[1], g(i)[1], g(i + 1)[1], g(i + 2)[1], t)]);
    }
  if (!closed) o.push(P[N - 1]);
  return o;
}
// tube: joints + stations -> front / back edges (open splines sampled evenly in station space)
function tube(J, ST, F0, B0) {
  const seg = J.slice(1).map((p, i) => {
      const d = [p[0] - J[i][0], p[1] - J[i][1]],
        l = Math.hypot(...d) || 1;
      return [d[0] / l, d[1] / l, l];
    }),
    F = [...F0],
    B = [...B0];
  for (const [i, k, f, b] of ST) {
    const s = seg[i],
      c = [J[i][0] + s[0] * s[2] * k, J[i][1] + s[1] * s[2] * k];
    let d = s;
    const near = k < 0.12 ? 1 - Math.abs(k) / 0.24 : k > 0.88 ? 1 - (1 - k) / 0.24 : 0,
      o = k < 0.12 ? seg[i - 1] : seg[i + 1];
    if (near > 0 && o) {
      const x = s[0] * near + o[0] * (1 - near),
        y = s[1] * near + o[1] * (1 - near),
        l = Math.hypot(x, y) || 1;
      d = [x / l, y / l];
    }
    const n = [-d[1], d[0]];
    F.push([c[0] + n[0] * f, c[1] + n[1] * f]);
    if (b) B.push([c[0] - n[0] * b, c[1] - n[1] * b]);
  }
  return { F: spline(F, false, 4), B: spline(B, false, 4) };
}
const LOIN = [-8, 90];
// upper / lower edge of a closed contour at n even x steps, so torso and head can be painted as tubes too
function edges(C, x0, x1, n) {
  const P = spline(C, true, 8),
    up = [],
    lo = [];
  for (let i = 0; i <= n; i++) {
    const x = mix(x0, x1, i / n);
    let a = -1e9,
      b = 1e9;
    for (let j = 0; j < P.length; j++) {
      const p = P[j],
        q = P[(j + 1) % P.length];
      if ((p[0] - x) * (q[0] - x) <= 0 && p[0] !== q[0]) {
        const y = mix(p[1], q[1], (x - p[0]) / (q[0] - p[0]));
        a = Math.max(a, y);
        b = Math.min(b, y);
      }
    }
    up.push([x, a]);
    lo.push([x, b]);
  }
  return [up, lo];
}
const TE = edges(TORSO, -50, 50.5, 26),
  HE = edges(HEAD, -5, 41, 18);
export function build(P) {
  const T = (p) => {
      const q = rot(p, LOIN, P.flex * (1 - smooth(-28, 8, p[0])));
      return q;
    },
    W = (p) => {
      const q = rot(p, [0, 78], P.pitch);
      return [q[0], q[1] + P.y];
    },
    parts = {},
    joints = {};
  const top = T([-22, 100]),
    torso = spline(TORSO.map(T).map(W), true, 5);
  parts.torso = { poly: torso, F: TE[0].map(T).map(W), B: TE[1].map(T).map(W) };
  // legs
  for (const l in P.legs) {
    const a = P.legs[l],
      far = l[0] === 'f',
      fore = l[1] === 'f';
    let J,
      ST,
      F0,
      B0,
      pst = a[3];
    if (fore) {
      const o = far ? 1.5 : 0,
        SJ = [43 + o + (a[0] + 40) * 0.06, 69 + (a[0] + 40) * 0.07],
        E = add(SJ, dir(a[0]), 19),
        K = add(E, dir(a[1]), 26.5),
        F = add(K, dir(a[2]), 20.5),
        C = add(F, dir(pst), 7.2);
      J = [[31 + o, 83], E, K, F, C];
      ST = FT;
      F0 = [
        [40 + o, 93],
        [49 + o, 80],
        [SJ[0] + 6, SJ[1] - 2],
      ];
      B0 = [
        [24 + o, 93],
        [20 + o, 78],
        [(E[0] + 19) / 2 - 6, (E[1] + 70) / 2],
      ];
    } else {
      const o = far ? 2 : 0,
        fx = P.flex * 0.55,
        H = T([-35 + o, 81]),
        S = add(H, dir(a[0] + fx), 23.5),
        K = add(S, dir(a[1] + fx * 0.5), 31),
        F = add(K, dir(a[2]), 29),
        C = add(F, dir(pst), 7.2);
      J = [H, S, K, F, C];
      ST = HT;
      F0 = [T([-28 + o, 97]), T([-17 + o, 86]), [mix(T([-17, 78])[0], S[0] + 11, 0.6), mix(T([-17, 78])[1], S[1], 0.5)]];
      const bt = T([-54 + o, 81]),
        td = dir(a[1] + fx * 0.5),
        g = [S[0] + td[0] * 7 - td[1] * -11.5, S[1] + td[1] * 7 - td[0] * 11.5],
        bow = (k) => [mix(bt[0], g[0], k) - 1.5, mix(bt[1], g[1], k)];
      B0 = [T([-45 + o, 95.5]), T([-52.5 + o, 88]), bow(0.12), bow(0.62)];
    }
    const sole = pst > 34 ? (pst - 34) * 0.15 : pst - 34,
      C = J[4],
      dn = dir(sole),
      fw = [-dn[1], dn[0]],
      h = [
        [-1, 3],
        [2.4, 4.4],
        [6, 6.6],
        [6.2, 1.5],
        [5.8, -3],
        [2, -3.4],
        [-1, -3],
      ].map(([d, f]) => [C[0] + dn[0] * d + fw[0] * f, C[1] + dn[1] * d + fw[1] * f]);
    const t = tube(J, ST, F0, B0),
      F = t.F.map(W),
      B = t.B.map(W);
    parts[l] = { F, B, poly: [...F, ...B.slice().reverse()], hoof: h.map(W), far, joints: J.map(W) };
    joints[l] = W([(h[3][0] + h[4][0]) / 2, (h[3][1] + h[4][1]) / 2]);
  }
  // neck: curved centre line, tapering
  const nb = [37, 85],
    nl = 51,
    na = P.neck,
    pole = [nb[0] + Math.cos(na * R) * nl, nb[1] + Math.sin(na * R) * nl],
    md = [(nb[0] + pole[0]) / 2 - Math.sin(na * R) * P.arch, (nb[1] + pole[1]) / 2 + Math.cos(na * R) * P.arch],
    up = [],
    lo = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14,
      u = 1 - t,
      c = [0, 1].map((j) => u * u * nb[j] + 2 * u * t * md[j] + t * t * pole[j]),
      d = [0, 1].map((j) => 2 * u * (md[j] - nb[j]) + 2 * t * (pole[j] - md[j])),
      l = Math.hypot(...d),
      n = [-d[1] / l, d[0] / l],
      wu = mix(17.5, 7.6, t ** 0.8),
      wl = mix(19, 9.4, t ** 0.8);
    up.push(W([c[0] + n[0] * wu, c[1] + n[1] * wu]));
    lo.push(W([c[0] - n[0] * wl, c[1] - n[1] * wl]));
  }
  parts.neck = { F: up, B: lo, poly: [...up, ...lo.slice().reverse()] };
  const ho = [pole[0] - 1, pole[1] - 1],
    H = (p) => W(rot([ho[0] + p[0], ho[1] + p[1]], ho, P.head));
  parts.head = { poly: spline(HEAD.map(H), true, 5), at: H, F: HE[0].map(H), B: HE[1].map(H) };
  parts.ears = {
    polys: [
      [
        [-3, 5],
        [-8, 7.5],
        [-13.5, 12],
        [-6, 12],
        [0.5, 8],
      ],
      [
        [0, 6],
        [-4, 9.5],
        [-8, 15.5],
        [-1, 13],
        [4.5, 8.5],
      ],
    ].map((e) => spline(e.map(H), true, 4)),
  };
  return {
    parts,
    hooves: joints,
    at: (p) => W(T(p)),
    W,
    dock: W(T([-49, 91.5])),
    crest: up,
    order: ['fh', 'ff', 'torso', 'neck', 'ears', 'head', 'nh', 'nf'],
  };
}
