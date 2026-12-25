// Whale pose: five "bone curves" (spine, two pectorals, two fluke halves) sampled SN times each, baked for every world time.
// A skin point is (curve, s, a, b): C(s) + a*U(s) + b*B(s), B = T x U.
export const L = 14,
  SN = 64,
  NC = 5,
  T0 = -0.4,
  DT = 1 / 90,
  ROWS = 560,
  PEC = 4.7,
  FLU = 2.75;
export const T_IMPACT = 3.05,
  SWAP = 3.62,
  PSI = (50 * Math.PI) / 180,
  HD = [Math.cos(PSI), 0, -Math.sin(PSI)];
const D = Math.PI / 180,
  add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k],
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  norm = (a) => {
    const l = Math.hypot(...a) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };
const rot = (v, k, a) => {
  const c = Math.cos(a),
    s = Math.sin(a),
    x = cross(k, v),
    d = dot(k, v) * (1 - c);
  return [0, 1, 2].map((i) => v[i] * c + x[i] * s + k[i] * d);
};
export const ss = (a, b, x) => {
  x = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return x * x * (3 - 2 * x);
};
// monotone cubic through keys [[t, v], ...]
export function key(t, k) {
  const n = k.length;
  if (t <= k[0][0]) return k[0][1];
  if (t >= k[n - 1][0]) return k[n - 1][1];
  let i = 0;
  while (t > k[i + 1][0]) i++;
  const sl = (j) => (k[j + 1][1] - k[j][1]) / (k[j + 1][0] - k[j][0]),
    tan = (j) => {
      if (j === 0 || j === n - 1) return 0;
      const a = sl(j - 1),
        b = sl(j);
      return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
    };
  const h = k[i + 1][0] - k[i][0],
    x = (t - k[i][0]) / h,
    m0 = tan(i) * h,
    m1 = tan(i + 1) * h,
    x2 = x * x,
    x3 = x2 * x;
  return (2 * x3 - 3 * x2 + 1) * k[i][1] + (x3 - 2 * x2 + x) * m0 + (3 * x2 - 2 * x3) * k[i + 1][1] + (x3 - x2) * m1;
}
const TA = 2.03,
  G = 9.4 * (1.02 ** 2) ** -1,
  YA = 5.1;
function comY(t) {
  const y = (t) => YA - 0.5 * G * (t - TA) ** 2,
    tj = 0.62;
  if (t < tj) {
    const x = Math.max(t, -0.4) / tj,
      v = -G * (tj - TA) * tj,
      y0 = -7.0,
      v0 = 1.2;
    const x2 = x * x,
      x3 = x2 * x;
    return x < 0 ? y0 + v0 * x : (2 * x3 - 3 * x2 + 1) * y0 + (x3 - 2 * x2 + x) * v0 + (3 * x2 - 2 * x3) * y(tj) + (x3 - x2) * v;
  }
  if (t < T_IMPACT) return y(t);
  return y(T_IMPACT) - 4 * (1 - Math.exp(-(t - T_IMPACT) * 1.7)) - 3.4 * ss(T_IMPACT + 0.27, SWAP, t);
}
export const CENTER = [HD[0] * 1.9, 0, HD[2] * 1.9],
  FLUKE = [0.5, 0, -1.6];
const breach = {
  pitch: [
    [-0.4, 80],
    [0.6, 79],
    [1.4, 74],
    [2.0, 63],
    [2.5, 40],
    [3.05, 3],
    [3.6, -14],
  ],
  roll: [
    [-0.4, 72],
    [0.6, 80],
    [1.3, 118],
    [2.0, 176],
    [2.6, 204],
    [3.05, 214],
    [3.6, 218],
  ],
  bend: [
    [-0.4, -0.02],
    [0.5, -0.05],
    [1.1, 0.02],
    [1.8, 0.075],
    [2.4, 0.085],
    [2.95, 0.03],
    [3.15, -0.03],
    [3.6, 0],
  ],
};
function spine(t) {
  const P = [],
    T = [],
    U = [],
    ds = L / (SN - 1);
  if (t < SWAP) {
    const i0 = Math.round(0.42 * (SN - 1)),
      th = key(t, breach.pitch) * D,
      F = add([0, Math.sin(th), 0], HD, Math.cos(th)),
      U0 = add([0, Math.cos(th), 0], HD, -Math.sin(th)),
      h = key(t, [
        [-0.4, -3.2],
        [0.5, -2.6],
        [2, -0.1],
        [3.05, 1.6],
        [3.6, 2.2],
      ]);
    const roll = (i) => key(t - ((0.22 * Math.abs(i - i0)) / SN) * (i > i0 ? 1.6 : -0.3), breach.roll) * D;
    P[i0] = [HD[0] * h, comY(t), HD[2] * h];
    T[i0] = F.map((x) => -x);
    U[i0] = rot(U0, F, roll(i0));
    for (const dir of [1, -1])
      for (let i = i0 + dir; i >= 0 && i < SN; i += dir) {
        const j = i - dir,
          s = i / (SN - 1),
          k = key(t - 0.25 * Math.max(0, s - 0.42), breach.bend) * (s < 0.2 ? 0.35 : s > 0.6 ? 1.5 : 1) * dir * ds;
        const B = cross(T[j], U[j]);
        let t1 = rot(T[j], B, -k * -1),
          u1 = rot(U[j], B, k);
        const dr = roll(i) - roll(j);
        u1 = rot(u1, t1, -dr);
        T[i] = norm(t1);
        U[i] = norm(add(u1, T[i], -dot(u1, T[i])));
        P[i] = add(add(P[j], T[j], (dir * ds) / 2), T[i], (dir * ds) / 2);
      }
  } else {
    // the dive: tail up, head down and away from the camera
    const e = 1 - ss(4.08, 4.45, t),
      mx = (a, b) => a + (b - a) * e,
      yaw =
        mx(
          key(t, [
            [3.6, -34],
            [4.4, -20],
            [5.2, -8],
          ]),
          -10,
        ) * D,
      cam = [Math.sin(yaw), 0, Math.cos(yaw)],
      al =
        mx(
          key(t, [
            [3.6, 62],
            [4.0, 48],
            [4.5, 8],
            [5.0, -6],
            [5.4, -8],
          ]),
          9,
        ) * D;
    const y = key(t, [
      [3.6, -8],
      [3.78, -3],
      [4.1, 0.9],
      [4.55, 2.95],
      [4.95, 3.3],
      [5.4, 3.2],
    ]);
    const n = SN - 1;
    T[n] = add([0, Math.cos(al), 0], cam, Math.sin(al));
    U[n] = norm(add([0, Math.sin(al), 0], cam, -Math.cos(al)));
    P[n] = [FLUKE[0], y, FLUKE[2]];
    const lean =
      key(t, [
        [3.6, 10],
        [4.5, 7],
        [5.2, -5],
      ]) * D;
    T[n] = rot(T[n], cam, lean);
    U[n] = rot(U[n], cam, lean);
    for (let i = n - 1; i >= 0; i--) {
      const s = i / n,
        k =
          (s > 0.8
            ? mx(
                key(t, [
                  [3.6, -0.16],
                  [4.1, -0.17],
                  [4.6, 0.06],
                  [5.4, 0.13],
                ]),
                0.02,
              )
            : 0.15) * -ds,
        B = cross(T[i + 1], U[i + 1]);
      T[i] = norm(rot(T[i + 1], B, k));
      U[i] = norm(rot(U[i + 1], B, k));
      P[i] = add(add(P[i + 1], T[i + 1], -ds / 2), T[i], -ds / 2);
    }
  }
  return { P, T, U };
}
// pectorals: sweep (+ toward tail), elevation (+ toward the back), feather (twist). The tip reads older angles than the root = drag.
const fin = [
  {
    sw: [
      [-0.4, 66],
      [0.9, 62],
      [1.5, 26],
      [2.05, -12],
      [2.5, -20],
      [3.0, 16],
      [3.3, 30],
    ],
    el: [
      [-0.4, -30],
      [0.9, -26],
      [1.5, 6],
      [2.1, 24],
      [2.6, -8],
      [3.05, -34],
    ],
    tw: [
      [0, 25],
      [1.5, 30],
      [2.2, -8],
      [3, -20],
    ],
  },
  {
    sw: [
      [-0.4, 66],
      [1.0, 62],
      [1.7, 34],
      [2.3, 14],
      [2.7, -4],
      [3.05, 24],
    ],
    el: [
      [-0.4, -30],
      [1.0, -24],
      [1.7, 2],
      [2.3, 12],
      [2.7, -14],
      [3.05, -36],
    ],
    tw: [
      [0, 25],
      [1.6, 28],
      [2.3, 4],
      [3, -16],
    ],
  },
];
function limb(sp, c, t) {
  const P = [],
    T = [],
    U = [],
    n = SN - 1,
    pec = c < 3,
    side = c % 2 ? 1 : -1,
    len = pec ? PEC : FLU,
    ds = len / n,
    at = pec ? Math.round(0.285 * n) : n,
    t0 = sp.T[at],
    u0 = sp.U[at],
    b0 = cross(t0, u0);
  let p = pec ? add(add(sp.P[at], u0, -0.62), b0, side * 0.98) : add(sp.P[at], t0, -0.35);
  for (let i = 0; i <= n; i++) {
    const s = i / n;
    let d, ch;
    if (pec) {
      const f = fin[c - 1],
        tt = t - 0.34 * s ** 1.3,
        sw = key(tt, f.sw) * D + s * s * 0.22,
        el = key(tt, f.el) * D - 0.12 * s,
        tw = key(tt, f.tw) * D;
      d = add(
        add(
          b0.map((x) => x * side * Math.cos(sw) * Math.cos(el)),
          t0,
          Math.sin(sw) * Math.cos(el),
        ),
        u0,
        Math.sin(el),
      );
      ch = rot(
        add(
          t0.map((x) => -x * Math.cos(sw)),
          b0,
          side * Math.sin(sw),
        ),
        d,
        side * tw,
      );
    } else {
      const tt = t - 0.16 * s,
        fl =
          (t < SWAP
            ? key(tt, [
                [-0.4, 20],
                [0.3, -18],
                [0.8, 14],
                [1.4, 0],
              ])
            : ((z) => z + (-9 - z) * (1 - ss(4.08, 4.45, tt)))(
                key(tt, [
                  [3.6, -40],
                  [4.15, -46],
                  [4.6, 14],
                  [4.82, 20],
                  [5.2, 11],
                ]),
              )) *
          D *
          (0.25 + 0.75 * s);
      d = add(
        b0.map((x) => x * side * Math.cos(fl)),
        u0,
        Math.sin(fl),
      );
      ch = t0.map((x) => -x);
    }
    d = norm(d);
    ch = norm(add(ch, d, -dot(ch, d)));
    P.push(i ? (p = add(p, d, ds)) : p);
    T.push(d);
    U.push(norm(cross(ch, d)));
  }
  return { P, T, U };
}
export function bakePose() {
  const W = SN * NC,
    pos = new Float32Array(W * ROWS * 4),
    tan = new Float32Array(W * ROWS * 4),
    up = new Float32Array(W * ROWS * 4);
  for (let r = 0; r < ROWS; r++) {
    const t = T0 + r * DT,
      sp = spine(t),
      cs = [sp, limb(sp, 1, t), limb(sp, 2, t), limb(sp, 3, t), limb(sp, 4, t)];
    cs.forEach((c, k) => {
      for (let i = 0; i < SN; i++) {
        const o = (r * W + k * SN + i) * 4;
        for (let a = 0; a < 3; a++) {
          pos[o + a] = c.P[i][a];
          tan[o + a] = c.T[i][a];
          up[o + a] = c.U[i][a];
        }
        pos[o + 3] = tan[o + 3] = up[o + 3] = 1;
      }
    });
  }
  if (pos.some((x) => !Number.isFinite(x))) throw new Error('pose has NaN');
  const samp = (arr, c, s, t, out) => {
    const y = Math.min(ROWS - 1.001, Math.max(0, (t - T0) / DT)),
      x = c * SN + Math.min(0.99999, Math.max(0, s)) * (SN - 1),
      xi = x | 0,
      yi = y | 0,
      fx = x - xi,
      fy = y - yi;
    for (let a = 0; a < 3; a++) {
      const g = (i, j) => arr[((yi + j) * W + xi + i) * 4 + a];
      out[a] = (g(0, 0) * (1 - fx) + g(1, 0) * fx) * (1 - fy) + (g(0, 1) * (1 - fx) + g(1, 1) * fx) * fy;
    }
    return out;
  };
  const c0 = [0, 0, 0],
    t0 = [0, 0, 0],
    u0 = [0, 0, 0];
  const skin = (c, s, a, b, t) => {
    samp(pos, c, s, t, c0);
    samp(tan, c, s, t, t0);
    samp(up, c, s, t, u0);
    const B = cross(t0, u0);
    return [c0[0] + u0[0] * a + B[0] * b, c0[1] + u0[1] * a + B[1] * b, c0[2] + u0[2] * a + B[2] * b];
  };
  const dir = (c, s, n, t) => {
    samp(tan, c, s, t, t0);
    samp(up, c, s, t, u0);
    const B = cross(t0, u0);
    return [0, 1, 2].map((i) => t0[i] * n[0] + u0[i] * n[1] + B[i] * n[2]);
  };
  return { pos, tan, up, W, skin, dir };
}
