// the firebird: a spine with key poses, arms with lagging feathers, a tail fan. Local space: origin = heart of the body, faces left
import { K, C, PR, TAU, D, hash, clamp, lerp, ss, pop, ring, keys, petal, blade, dot, blob, at, phase, ax } from './kit.js';
import { F } from './flora.js';
import { T } from './time.js';
// spine poses: rump, belly, breast, neck root, neck, nape, head
const CURL = [
    [10, 150],
    [22, 128],
    [2, 108],
    [-22, 92],
    [-30, 120],
    [-12, 140],
    [10, 132],
  ],
  PEEK = [
    [22, 150],
    [40, 104],
    [14, 52],
    [-34, -6],
    [-18, -78],
    [30, -110],
    [2, -160],
  ],
  RISE = [
    [32, 140],
    [40, 70],
    [-4, 2],
    [-26, -104],
    [20, -206],
    [40, -290],
    [-24, -352],
  ],
  REST = [
    [62, 122],
    [48, 56],
    [-6, -14],
    [-14, -108],
    [34, -186],
    [38, -264],
    [-22, -312],
  ],
  DUCK = [
    [70, 128],
    [62, 76],
    [4, 26],
    [-22, -52],
    [6, -122],
    [8, -190],
    [-54, -222],
  ],
  BEAT = [
    [44, 182],
    [40, 56],
    [-4, -48],
    [-6, -150],
    [26, -236],
    [32, -318],
    [-22, -366],
  ],
  PROUD = [
    [62, 122],
    [50, 54],
    [-10, -20],
    [-20, -116],
    [36, -198],
    [44, -282],
    [-14, -334],
  ];
const spine = (t) =>
  keys(t, [
    [T.rise, CURL],
    [T.rise + 0.2, PEEK, 'o'],
    [T.rise + 0.52, RISE, 's'],
    [T.rise + 0.84, REST, 's'],
    [T.crouch, REST],
    [T.crouch + 0.22, DUCK, 's'],
    [T.slam, DUCK],
    [T.slam + 0.16, BEAT, 'o'],
    [T.proud - 0.02, REST, 's'],
    [T.proud + 0.55, PROUD, 's'],
    [T.gleam + 0.02, PROUD],
    [5.02, PROUD.map(([x, y], i) => [x - i * 1.6, y - i * 3.2]), 's'],
  ]).map((p, i) => [p[0] + Math.sin(t * 2.1 - i * 0.55) * i * 0.75, p[1] + Math.sin(t * 2.1 - i * 0.4) * 1.2]);
export const headAng = (t) =>
  keys(t, [
    [T.rise + 0.1, 0.9],
    [T.rise + 0.3, 0.55, 'o'],
    [T.rise + 0.6, -0.3, 's'],
    [T.rise + 0.92, 0.06],
    [2.75, 0.02],
    [3.05, -0.12],
    [T.crouch, -0.08],
    [T.crouch + 0.22, 0.3],
    [T.slam, 0.32],
    [T.slam + 0.14, -0.38, 'o'],
    [T.proud, 0.08],
    [T.proud + 0.45, -0.16],
    [T.gleam, -0.12],
    [5, -0.22, 's'],
  ]);
const WID = [26, 66, 90, 64, 42, 34, 31];
const cr = (P, u) => {
  const n = P.length - 1,
    q = clamp(u, 0, 0.9999) * n,
    i = q | 0,
    f = q - i,
    g = (k) => P[clamp(k, 0, n)],
    h = (j) => {
      const a = g(i - 1)[j],
        b = g(i)[j],
        c = g(i + 1)[j],
        d = g(i + 2)[j];
      return 0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f * f * f);
    };
  return [h(0), h(1)];
};
const wid = (u) => {
  const q = clamp(u, 0, 0.9999) * 6,
    i = q | 0,
    f = q - i,
    k = f * f * (3 - 2 * f);
  return lerp(WID[i], WID[i + 1], k);
};
// arm: [upper, fore, hand] angles in degrees from +x (up is negative), right wing
const armA = (t) =>
  keys(t, [
    [T.wings, [62, 84, 104]],
    [T.wings + 0.2, [30, 40, 60], 's'],
    [T.wings + 0.5, [-52, -44, -78], 'o'],
    [T.wings + 0.85, [-24, -12, -36], 's'],
    [T.crouch - 0.1, [-26, -14, -40]],
    [T.crouch + 0.22, [-47, -52, -66], 's'],
    [T.slam, [-50, -56, -71], 's'],
    [T.slam + 0.13, [14, 26, 44], 'i'],
    [T.slam + 0.24, [20, 34, 56], 'o'],
    [T.proud, [-24, -10, -14], 's'],
    [T.proud + 0.34, [-38, -26, -54], 's'],
    [T.proud + 0.7, [-28, -16, -42], 's'],
    [T.gleam - 0.12, [-25, -12, -36]],
    [T.gleam + 0.3, [-36, -24, -54], 's'],
    [5.02, [-33, -21, -49], 's'],
  ]);
const slow = (t) => Math.sin(t * 2.3) * 1.6;
export const armAt = (t) => armA(t); // cues read this
const N = 14;
function wing(t, side, B, vis) {
  // side 1 = near (right), -1 = far (left)
  const c = K.c,
    dl = side > 0 ? 0 : 0.055,
    tt = t - dl,
    g0 = ss(T.wings - 0.05, T.wings + 0.34, tt);
  if (g0 <= 0) return;
  const S = side > 0 ? [26, -58] : [-30, -62],
    len = [92, 104, 74].map((v) => v * (0.3 + 0.7 * g0) * (side > 0 ? 1 : 0.97)),
    off = side > 0 ? 0 : -5;
  const fk = (q) => {
    const a = armA(q);
    let x = 0,
      y = 0;
    const o = [[0, 0]];
    a.forEach((v, i) => {
      const r = (v + off + slow(q - i * 0.12)) * D;
      x += Math.cos(r) * len[i];
      y += Math.sin(r) * len[i];
      o.push([x, y, r]);
    });
    return o;
  };
  c.save();
  c.translate(...S);
  c.scale(side, 1);
  const gd0 = K.gd;
  const J = fk(tt),
    al = (u) => {
      const q = u * 3,
        i = Math.min(2, q | 0),
        f = q - i;
      return [lerp(J[i][0], J[i + 1][0], f), lerp(J[i][1], J[i + 1][1], f)];
    };
  const wx = B[0] + S[0],
    wy = B[1] + S[1],
    bw = K.birdS;
  const flipAt = (x, y) => phase(wx + side * x * bw, wy + y * bw) - 0.1;
  // two rows of long feathers, tips arrive late: every feather reads the arm a little in the past
  const row = (n, L0, L1, W, u0, u1, lag, cols, st, tipf) => {
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1),
        k = pop(tt - T.wings + 0.02 - (1 - f) * st * 0.72, 1.5, 6.5);
      if (k <= 0) continue;
      const Q = fk(tt - lag * (1 - f * 0.6) - 0.008 * i),
        hand = Q[3][2],
        hNow = J[3][2],
        drag = clamp((hand - hNow) * 0.55, -0.9, 0.9);
      const open = ss(0, 0.42, tt - T.wings - 0.06 - (1 - f) * st),
        inner = Math.max(1.62, hand + 1.15) + 0.1 * Math.sin(tt * 2 + i),
        a = lerp(1.5, lerp(hand - 0.12, inner, Math.pow(f, 0.86)), open),
        p = al(lerp(u0, u1, f)),
        L =
          lerp(L0, L1, Math.pow(f, 0.8)) *
          (1 + 0.05 * hash(i, 77)) *
          (0.42 + 0.58 * k) *
          Math.min(1, k * 4) *
          (i === 0 ? 0.9 : 1);
      K.ph = flipAt(p[0] + Math.cos(a) * L * 0.6, p[1] + Math.sin(a) * L * 0.6);
      const co = cols[i % cols.length],
        b = 0.32 + drag * 0.9 - (1 - open) * 0.2;
      petal({
        x: p[0],
        y: p[1],
        a,
        L,
        W: W * (0.55 + 0.45 * Math.min(1, k)),
        b,
        pr: PR.feather,
        c1: co[0],
        c2: co[1],
        vein: co[2],
        in2: 0.56,
        seed: i + n,
      });
      if (tipf && L > 60) {
        const e = ax(L, b, 0.85, 0),
          ca = Math.cos(a),
          sa = Math.sin(a),
          x = p[0] + ca * e[0] - sa * e[1],
          y = p[1] + sa * e[0] + ca * e[1];
        blob(x, y, W * 0.23 * k, co[3]);
        blob(x, y, W * 0.13 * k, co[4]);
        blob(x, y, W * 0.055 * k, 'cream');
      }
    }
  };
  row(
    N,
    212,
    118,
    47,
    0.98,
    0.16,
    0.075,
    [
      ['crim', 'red', 'gold', 'mari', 'wine'],
      ['red', 'mari', 'wine', 'turq', 'ink'],
    ],
    0.42,
    1,
  );
  row(
    12,
    112,
    74,
    36,
    0.93,
    0.1,
    0.05,
    [
      ['mari', 'cream', 'crim'],
      ['pink', 'cream', 'crim'],
    ],
    0.36,
  );
  row(
    11,
    60,
    44,
    28,
    0.9,
    0.06,
    0.03,
    [
      ['turq', 'leafD', 'cream'],
      ['leafD', 'turq', 'cream'],
    ],
    0.3,
  );
  // the arm itself: one thick loaded stroke, then dots
  K.ph = flipAt(J[1][0], J[1][1]);
  const w0 = 38 * g0,
    P = [];
  for (let i = 0; i <= 18; i++) P.push(cr([[-14, 6], J[1], J[2], J[3]], i / 18));
  const strip = (w, col) => {
    c.beginPath();
    const Lf = [],
      Rt = [];
    P.forEach((p, i) => {
      const q = P[Math.min(18, i + 1)],
        o = P[Math.max(0, i - 1)],
        a = Math.atan2(q[1] - o[1], q[0] - o[0]),
        ww = w * (1 - 0.72 * (i / 18) ** 1.3) * 0.5;
      Lf.push([p[0] - Math.sin(a) * ww, p[1] + Math.cos(a) * ww]);
      Rt.push([p[0] + Math.sin(a) * ww, p[1] - Math.cos(a) * ww]);
    });
    [...Lf, ...Rt.reverse()].forEach((p) => c.lineTo(...p));
    c.closePath();
    c.fillStyle = C(col);
    c.fill();
  };
  strip(w0, 'crim');
  strip(w0 * 0.68, 'red');
  for (let i = 1; i < 9; i++) blob(P[i * 2][0], P[i * 2][1], w0 * (0.13 - 0.008 * i), i % 2 ? 'cream' : 'mari');
  // shoulder rosette hides the joint
  if (side > 0) {
    K.ph = flipAt(0, 0);
    at(0, 4, 0.2 + J[1][2] * 0.4, 1, () => F.daisy(38 * g0, tt - T.wings - 0.12));
  }
  c.restore();
  K.gd = gd0;
}
// ---- tail
const ORN = ['drop', 'tulip', 'corn', 'heart', 'sun', 'eye', 'rose', 'pome', 'daisy', 'star', 'drop2'];
const O = {
  drop(r, g) {
    petal({ x: -r * 0.9, L: r * 2 * pop(g), W: r * 1.3, c1: 'pink', c2: 'crim', c3: 'cream', pr: PR.fat, in2: 0.66 });
    for (const s of [-1, 1])
      petal({ x: -r * 0.9, a: s * 0.9, L: r * 1.1 * pop(g - 0.08), W: r * 0.36, b: -s * 0.9, c1: 'mari', pr: PR.comma });
  },
  drop2(r, g) {
    petal({ x: -r * 0.9, L: r * 2 * pop(g), W: r * 1.3, c1: 'mari', c2: 'red', c3: 'cream', pr: PR.fat, in2: 0.66 });
    for (const s of [-1, 1])
      petal({ x: -r * 0.9, a: s * 0.9, L: r * 1.1 * pop(g - 0.08), W: r * 0.36, b: -s * 0.9, c1: 'turq', pr: PR.comma });
  },
  heart(r, g) {
    const k = pop(g);
    for (const s of [-1, 1])
      petal({
        x: -r * 0.9,
        a: s * 0.3,
        L: r * 1.95 * k,
        W: r * 1.08,
        b: -s * 0.55,
        c1: 'red',
        c2: 'crim',
        pr: PR.comma,
        in2: 0.7,
        seed: 5 + s,
      });
    petal({ x: -r * 0.5, L: r * 1.0 * pop(g - 0.1), W: r * 0.5, c1: 'cream', c2: 'turq', pr: PR.point });
    for (const s of [-1, 1])
      for (let i = 0; i < 3; i++) blob(r * (0.05 + i * 0.32) * k, s * r * (0.62 - i * 0.06) * k, r * 0.07, 'mari');
  },
  star(r, g) {
    for (let i = 0; i < 8; i++)
      petal({
        a: (i * TAU) / 8,
        L: r * (i % 2 ? 0.82 : 1.08) * pop(g - i * 0.012),
        W: r * 0.46,
        c1: i % 2 ? 'turq' : 'cream',
        c2: i % 2 ? 'leafD' : 'red',
        pr: PR.point,
        seed: i,
      });
    blob(0, 0, r * 0.24 * pop(g - 0.1), 'mari');
    blob(0, 0, r * 0.12 * pop(g - 0.14), 'crim');
  },
  eye(r, g) {
    for (let i = 0; i < 15; i++) {
      const a = (i - 7) * 0.185;
      petal({
        x: -r * 0.2,
        a,
        L: r * (1.42 - 0.02 * Math.abs(i - 7)) * pop(g - Math.abs(i - 7) * 0.012),
        W: r * 0.3,
        c1: i % 2 ? 'mari' : 'red',
        c2: 'cream',
        pr: PR.fat,
        in2: 0.3,
        seed: i,
      });
    }
    const k = pop(g - 0.1),
      k2 = pop(g - 0.18);
    petal({ x: -r * 1.05, L: r * 2 * k, W: r * 1.6, c1: 'crim', pr: PR.fat });
    petal({ x: -r * 0.72, L: r * 1.5 * k2, W: r * 1.12, c1: 'turq', c2: 'cream', pr: PR.fat, in2: 0.74, d: 0.1 });
    petal({ x: -r * 0.32, L: r * 0.86 * pop(g - 0.24), W: r * 0.66, c1: 'ink', pr: PR.fat, d: 0.2 });
    blob(r * 0.16, -r * 0.08, r * 0.1 * pop(g - 0.3), 'cream');
  },
};
const NF = 11,
  ANG = (() => {
    const s = [0],
      n = 400,
      A = 79 * D;
    let x = -398 * Math.sin(A),
      y = -690 * Math.cos(A);
    for (let i = 1; i <= n; i++) {
      const a = -A + (2 * A * i) / n,
        X = 398 * Math.sin(a),
        Y = -690 * Math.cos(a);
      s.push(s[i - 1] + Math.hypot(X - x, Y - y));
      x = X;
      y = Y;
    }
    return [...Array(NF)].map((_, j) => {
      const i = s.findIndex((v) => v >= (s[n] * j) / (NF - 1) - 1e-6);
      return -A + (2 * A * i) / n;
    });
  })(); // evenly spaced along the arch
export function tail(t, B) {
  const c = K.c,
    R = [B[0] + 40, B[1] + 62];
  if (t < T.tail - 0.02) return;
  // rest places on a leaning arch
  const list = [...Array(NF).keys()].sort((a, b) => Math.abs(b - 5) - Math.abs(a - 5)),
    fs = [];
  for (const i of list) {
    const m = Math.abs(i - 5),
      t0 = T.tail + m * 0.055 + (i > 5 ? 0.025 : 0),
      g = pop(t - t0, 1.15, 5.2),
      len = ss(0, 0.42, t - t0);
    if (len <= 0) continue;
    const fan = keys(t, [
        [T.slam + 0.12, 1],
        [T.proud + 0.25, 0.92, 's'],
        [T.gleam - 0.1, 0.925],
        [T.gleam + 0.34, 1.02, 'b'],
      ]),
      ph = ANG[i] * (0.12 + 0.88 * g) * fan,
      sh = (i % 2 ? 0.925 : 1) * (0.7 + 0.3 * fan),
      e0 = [545 + 398 * sh * Math.sin(ph), 850 - 690 * sh * Math.cos(ph) + (i > 5 ? 10 : 0)];
    // gust and body drag: tips lag behind the rump, the beat presses the fan down and it springs back
    const q = t - T.slam - 0.03 - m * 0.022,
      dip = ring(q, 1.25, 3.1) * (46 + 5 * m),
      lift = -ss(T.crouch, T.crouch + 0.25, t) * (1 - ss(T.slam, T.slam + 0.1, t)) * 14,
      sw = Math.sin(t * 1.9 + i * 0.7) * 5 * g;
    const e = [
      e0[0] + Math.sign(ph) * dip * 0.35 + sw + Math.sin(ph) * lift,
      e0[1] + dip * 0.8 - Math.cos(ph) * lift + Math.cos(t * 1.7 + i) * 3,
    ];
    const E = [lerp(R[0], e[0], len), lerp(R[1], e[1], len)];
    const dx = E[0] - R[0],
      dy = E[1] - R[1],
      L = Math.hypot(dx, dy),
      s = Math.sign(i - 5) || 0.4;
    const mid = [R[0] + dx * 0.5 - dy * 0.1 * s * -1, R[1] + dy * 0.5 + dx * 0.1 * s * -1];
    fs.push({ i, m, L, R, mid, E, t0, len, s, tb: ring(q, 1.25, 3.1) });
  }
  const qp = (f, u) => {
      const v = 1 - u;
      return [0, 1].map((k) => v * v * f.R[k] + 2 * v * u * f.mid[k] + u * u * f.E[k]);
    },
    qa = (f, u) => {
      const p = qp(f, u - 0.01),
        q = qp(f, u + 0.01);
      return Math.atan2(q[1] - p[1], q[0] - p[0]);
    };
  const strip = (f, u0, u1, w, col, sh = 0, half = 0) => {
    const Lp = [],
      Rp = [];
    for (let k = 0; k <= 34; k++) {
      const kk = Math.sin(((k / 34) * Math.PI) / 2),
        u = lerp(u0, u1, kk),
        p = qp(f, u),
        a = qa(f, u),
        h = w(kk);
      Lp.push([p[0] - Math.sin(a) * h * (half > 0 ? 0 : 1), p[1] + Math.cos(a) * h * (half > 0 ? 0 : 1)]);
      Rp.push([p[0] + Math.sin(a) * h * (half < 0 ? 0 : 1), p[1] - Math.cos(a) * h * (half < 0 ? 0 : 1)]);
    }
    c.beginPath();
    [...Lp, ...Rp.reverse()].forEach((p) => c.lineTo(...p));
    c.closePath();
    c.fillStyle = C(col, sh);
    c.fill();
  };
  // broad dark vanes first: one big quiet shape that holds the fan together
  for (const f of fs) {
    const p = qp(f, 0.8);
    K.ph = phase(...p);
    const w = (u) =>
        (8 + (f.i === 5 ? 92 : 80) * Math.pow(u, 1.25)) *
        Math.sqrt(Math.max(0, 1 - Math.max(0, (u - 0.8) / 0.2) ** 2)) *
        (0.3 + 0.7 * f.len),
      tone = f.i % 2 ? 'wine' : 'teal';
    strip(f, 0, 1.1, (u) => w(u) + 3.5, 'gold', -0.35);
    strip(f, 0, 1.1, w, tone);
    strip(f, 0, 1.09, (u) => w(u) * 0.96, tone, 0.09, 1);
    c.lineCap = 'round';
    for (let k = 3; k < 25; k++) {
      const u = k / 25;
      if (u > 0.98 || u > f.len) break;
      const p = qp(f, u),
        a = qa(f, u);
      for (const s of [-1, 1]) {
        const h = w(Math.min(1, u + 0.05)) * 0.84;
        c.strokeStyle = C(f.i % 2 ? 'blood' : 'leafD', 0.06, 0.8);
        c.lineWidth = 2.6;
        c.beginPath();
        c.moveTo(...p);
        c.quadraticCurveTo(
          p[0] + Math.cos(a + s * 0.9) * h * 0.7,
          p[1] + Math.sin(a + s * 0.9) * h * 0.7,
          p[0] + Math.cos(a + s * 0.72) * h * 1.24,
          p[1] + Math.sin(a + s * 0.72) * h * 1.24,
        );
        c.stroke();
      }
    }
  }
  for (const f of fs) {
    strip(f, 0, 0.98, (u) => 4.6 - 2.4 * u, 'gold');
    for (let k = 0; k < 7; k++) {
      const u = 0.5 + k * 0.052,
        g = pop(t - f.t0 - 0.16 - k * 0.025);
      if (g <= 0) continue;
      const p = qp(f, u),
        a = qa(f, u);
      K.ph = phase(...p);
      for (const s of [-1, 1])
        petal({
          x: p[0],
          y: p[1],
          a: a + s * 0.62,
          L: (20 + k * 3.4) * g,
          W: 9 + k * 0.8,
          b: -s * 0.5,
          pr: PR.comma,
          c1: ['mari', 'pink', 'red'][f.i % 3],
          edge: 0,
          seed: k,
        });
    }
    const g = t - f.t0 - 0.3,
      r = [50, 62, 60, 66, 62, 86, 66, 62, 62, 60, 52][f.i],
      o = ORN[f.i],
      a = qa(f, 0.98);
    K.ph = phase(...f.E);
    const gu = K.gu,
      gd = K.gd;
    K.gu = f.tb * 0.5 * f.s;
    K.gd = a + 1.57;
    if (g > 0) {
      at(
        f.E[0],
        f.E[1],
        a + 0.22 * ring(t - T.gleam - 0.06 - f.m * 0.05, 1.5, 3),
        1 + 0.17 * Math.exp(-(((t - T.gleam - 0.06 - f.m * 0.05) / 0.085) ** 2)),
        () => (O[o] || F[o])(r, g),
      );
    }
    K.gu = gu;
    K.gd = gd;
  }
}
// dark nimbus: keeps the air around the head empty
export function halo(t, B) {
  const g = pop(t - T.tail - 0.02, 1.2, 5.5);
  if (g <= 0) return;
  const h = headPos(t, B),
    x = h[0] + 26,
    y = h[1] - 40,
    r = 172 * g;
  K.ph = phase(x, y);
  blob(x, y, r + 5, 'gold');
  blob(x, y, r, 'night');
  const c = K.c;
  for (let i = 0; i < 44; i++) {
    const a = (i / 44) * TAU + t * 0.12;
    c.fillStyle = C(i % 4 ? 'gold' : 'cream');
    dot(x + Math.cos(a) * (r - 13), y + Math.sin(a) * (r - 13), i % 4 ? 2.2 : 4);
  }
}
// dry-brush arcs behind the hard downstroke
export function smear(t, B) {
  const q = (t - T.slam - 0.03) / 0.2;
  if (q <= 0 || q >= 1) return;
  const c = K.c;
  c.lineCap = 'round';
  for (const s of [-1, 1])
    for (let i = 0; i < 9; i++) {
      const r = 212 + i * 24 + 20 * hash(i, 6),
        a1 = lerp(-1.25, 0.75, Math.min(1, q * 1.7)),
        a0 = lerp(-1.25, 0.75, clamp(q * 1.7 - 0.55 + 0.04 * hash(i, 4)));
      if (a1 - a0 < 0.02) continue;
      c.strokeStyle = C(['mari', 'cream', 'red', 'gold'][i % 4], 0, 0.95 * (1 - q * q));
      c.lineWidth = (3 + 21 * hash(i, 8) ** 1.6) * (1 - q * 0.75);
      c.beginPath();
      for (let k = 0; k <= 12; k++) {
        const a = lerp(a0 + 0.3 * hash(i, 1), a1, k / 12);
        c.lineTo(B[0] + s * (30 + Math.cos(a) * r), B[1] - 60 + Math.sin(a) * r);
      }
      c.stroke();
    }
}
// ---- body
export function wings(t, B, side) {
  wing(t, side, B);
}
export function body(t, B) {
  const c = K.c,
    P = spine(t),
    s = K.birdS,
    pt = [],
    g = ss(T.rise, T.rise + 0.35, t);
  if (g <= 0) return;
  for (let i = 0; i <= 44; i++) pt.push(cr(P, i / 44));
  const nor = (i) => {
      const a = pt[Math.max(0, i - 1)],
        b = pt[Math.min(44, i + 1)],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
    },
    puff = 1 + 0.07 * ring(t - T.slam - 0.05, 1.4, 3) + 0.012 * Math.sin(t * 3);
  const path = (m) => {
    c.beginPath();
    for (let i = 0; i <= 44; i++) {
      const n = nor(i),
        w = wid(i / 44) * m * puff * (0.5 + 0.5 * g);
      c.lineTo(pt[i][0] + n[0] * w, pt[i][1] + n[1] * w);
    }
    for (let i = 44; i >= 0; i--) {
      const n = nor(i),
        w = wid(i / 44) * m * puff * (0.5 + 0.5 * g);
      c.lineTo(pt[i][0] - n[0] * w, pt[i][1] - n[1] * w);
    }
    c.closePath();
  };
  const ph0 = phase(B[0], B[1]);
  K.ph = ph0;
  path(1.05);
  c.fillStyle = C('wine');
  c.fill();
  path(1);
  c.fillStyle = C('crim');
  c.fill();
  c.save();
  path(1);
  c.clip();
  const rows = 21,
    cols = [
      ['crim', 'red'],
      ['red', 'mari'],
      ['mari', 'cream', 'crim'],
      ['red', 'crim'],
      ['turq', 'leafD', 'cream'],
    ],
    BANDS = [0, 1, 0, 1, 2, 0, 3, 0, 3, 0, 3, 1, 2, 4, 3, 0, 3, 1, 3, 1, 1]; // overlapping scale feathers, tail end first
  for (let r = 0; r < rows; r++) {
    const u = 0.03 + (r / rows) * 0.95,
      i = Math.round(u * 44),
      n = nor(i),
      w = wid(u) * puff,
      cnt = u > 0.62 ? 3 : u > 0.48 ? 5 : 6,
      a = Math.atan2(n[0], -n[1]) + 0;
    const dir = Math.atan2(
      pt[Math.max(0, i - 1)][1] - pt[Math.min(44, i + 1)][1],
      pt[Math.max(0, i - 1)][0] - pt[Math.min(44, i + 1)][0],
    );
    for (let k = 0; k < cnt; k++) {
      const v = (((k + (r % 2 ? 0.5 : 0)) / (cnt - 0.5)) * 2 - 1) * 1.06,
        co = cols[BANDS[r]],
        x = pt[i][0] + n[0] * v * w,
        y = pt[i][1] + n[1] * v * w,
        sz = lerp(46, 27, u) * (1 - 0.15 * Math.abs(v)),
        ruff = ring(t - T.slam - 0.06 - r * 0.012, 1.8, 4) * 0.25;
      K.ph = ph0 - r * 0.012;
      petal({
        x,
        y,
        a: dir + v * 0.3 + ruff * v,
        L: sz * 1.25,
        W: sz * 0.86,
        pr: PR.fat,
        c1: co[0],
        c2: co[1],
        c3: co[2],
        in2: 0.56,
        seed: r * 7 + k,
      });
    }
  }
  c.restore();
  K.ph = ph0;
  path(1);
  c.strokeStyle = C('gold');
  c.lineWidth = 3;
  c.stroke();
  // collar where neck meets breast
  {
    const i = 25,
      n = nor(i),
      w = wid(i / 44) * puff;
    for (let k = 0; k <= 8; k++) {
      const v = (k / 8) * 2 - 1,
        sag = (1 - v * v) * 10,
        tx = -n[1],
        ty = n[0];
      blob(pt[i][0] + n[0] * v * w * 0.98 + tx * sag * 0, pt[i][1] + n[1] * v * w * 0.98 + sag, 6.2, k % 2 ? 'turq' : 'cream');
    }
  }
  // breast flower
  {
    const i = 14,
      n = nor(i);
    at(pt[i][0] + n[0] * -34, pt[i][1] + n[1] * -34, -0.2, 1, () => {
      blob(0, 0, 40 * pop(t - T.rise - 0.55), 'wine');
      F.rose(38, t - T.rise - 0.5);
    });
  }
  head(t, P[6], ph0);
}
function head(t, H, ph0) {
  const c = K.c,
    a = headAng(t),
    lag = headAng(t - 0.07) - a,
    crest = pop(t - T.rise - 0.42, 1.4, 5);
  K.ph = ph0 - 0.05;
  K.nf = 1;
  at(H[0], H[1], a, 1.26, () => {
    // crest: plumes with drops, trailing the head
    for (let i = 0; i < 7; i++) {
      const f = i / 6,
        k = pop(t - T.rise - 0.4 - i * 0.035, 1.5, 5.5);
      if (k <= 0) continue;
      const an =
          lerp(-1.95, -0.35, f) +
          (1 - Math.min(1, crest)) * (1 - f) * 1.2 +
          lag * 2.2 +
          0.05 * Math.sin(t * 3 + i) +
          ring(t - T.slam - 0.08 - i * 0.01, 1.7, 3.2) * 0.28 +
          (f - 0.45) * 0.34 * ss(T.gleam - 0.06, T.gleam + 0.16, t),
        L = (78 + 40 * Math.sin(Math.PI * (f * 0.8 + 0.15))) * k,
        b = 0.55 + lag * 2,
        r = 10.5 + 3 * Math.sin(Math.PI * f),
        x = 12,
        y = -22;
      petal({ x, y, a: an, L, W: 5, b, pr: (u) => 1 - 0.3 * u, c1: 'gold', edge: 0 });
      const e = ax(L, b, 1, 0),
        X = x + Math.cos(an) * e[0] - Math.sin(an) * e[1],
        Y = y + Math.sin(an) * e[0] + Math.cos(an) * e[1];
      petal({
        x: X - Math.cos(an + b) * r,
        y: Y - Math.sin(an + b) * r,
        a: an + b,
        L: r * 3.1,
        W: r * 2,
        pr: PR.fat,
        c1: i % 2 ? 'turq' : 'red',
        c2: i % 2 ? 'cream' : 'mari',
        c3: 'crim',
        in2: 0.6,
        seed: i,
      });
    }
    const cry = keys(t, [
      [T.slam + 0.02, 0],
      [T.slam + 0.14, 1, 'o'],
      [T.slam + 0.42, 0.8],
      [T.slam + 0.62, 0],
    ]); // beak opens with the beat
    petal({ x: -30, y: 8, a: Math.PI - 0.28 - cry * 0.5, L: 40, W: 17, b: -0.35, pr: PR.drop, c1: 'crim', seed: 3 });
    petal({
      x: -26,
      y: 0,
      a: Math.PI + 0.04 + cry * 0.12,
      L: 62,
      W: 30,
      b: -0.62,
      pr: PR.drop,
      c1: 'mari',
      c2: 'cream',
      in2: 0.34,
      seed: 2,
    });
    c.beginPath();
    c.ellipse(2, 0, 43, 37, -0.12, 0, TAU);
    c.fillStyle = C('red');
    c.fill();
    c.strokeStyle = C('gold');
    c.lineWidth = 3;
    c.stroke();
    for (let i = 0; i < 6; i++)
      petal({
        x: 24,
        y: -16 + i * 7.5,
        a: -0.35 + i * 0.17,
        L: 25,
        W: 9,
        pr: PR.comma,
        c1: i % 2 ? 'mari' : 'crim',
        edge: 0,
        seed: i,
      });
    petal({ x: -8, y: -30, a: 0.35, L: 40, W: 10, b: 0.5, pr: PR.comma, c1: 'crim', edge: 0 });
    blob(-4, 21, 8.5, 'pink'); // cheek
    // eye
    const bl = 1 - Math.exp(-(((t - T.blink) / 0.045) ** 2)),
      op = clamp(ss(T.eye, T.eye + 0.16, t) * 1.12 - 0.12 * ss(T.eye + 0.16, T.eye + 0.3, t)) * bl,
      ex = -8,
      ey = -5;
    c.save();
    c.translate(ex, ey);
    c.beginPath();
    c.ellipse(0, 0, 20.5, 19, 0, 0, TAU);
    c.fillStyle = C('wine');
    c.fill();
    blob(0, 0, 18, 'mari', -0.12);
    c.beginPath();
    c.ellipse(0, 0, 17.5, 16.4 * Math.max(0.001, op), 0, 0, TAU);
    c.fillStyle = C('cream', 0, 1, 0);
    c.fill();
    c.clip();
    const lx = keys(t, [
      [2.3, -3],
      [2.5, -4],
      [2.62, 3],
      [2.95, 3],
      [3.05, -4],
      [4.45, -4],
      [4.6, -2.5],
    ]);
    c.fillStyle = '#0f8f8a';
    dot(lx, 0, 12.4);
    c.fillStyle = '#0d0810';
    dot(lx - 0.6, 0, 8.8);
    c.fillStyle = '#fffaf0';
    dot(lx + 3.6, -4.4, 3.6);
    c.restore();
    petal({ x: ex + 44, y: ey + 9, a: Math.PI + 0.1, L: 60, W: 9, b: 0.85, pr: PR.drop, c1: 'wine', edge: 0 });
    if (op < 0.3) {
      c.strokeStyle = C('ink');
      c.lineWidth = 4;
      c.lineCap = 'round';
      c.beginPath();
      c.arc(ex, ey - 6, 17, 0.5, Math.PI - 0.5);
      c.stroke();
    }
    const gl = ss(T.gleam, T.gleam + 0.1, t) * (1 - 0.55 * ss(T.gleam + 0.12, T.gleam + 0.36, t));
    if (gl > 0.01) {
      c.save();
      c.translate(ex + 5, ey - 7);
      c.rotate(0.5 * (t - T.gleam));
      c.fillStyle = '#fffdf2';
      c.beginPath();
      for (let i = 0; i < 8; i++) {
        const r = i % 2 ? 3.2 : 27 * gl,
          q = (i / 8) * TAU;
        c.lineTo(Math.cos(q) * r, Math.sin(q) * r);
      }
      c.closePath();
      c.fill();
      c.restore();
    }
  });
  K.nf = 0;
}
export const headPos = (t, B) => {
  const h = spine(t)[6];
  return [B[0] + h[0] * K.birdS, B[1] + h[1] * K.birdS];
};
