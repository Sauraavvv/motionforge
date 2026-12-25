import { build, mix, clamp, smooth } from './horse.js';
import { painter, W, H } from './paint.js';
import { pose, camera, horseAt, clock, dist, hair, phase, PH0, STRIDE, BIRDS, T_END_GALLOP, T_DRIVE } from './timing.js';
let sd = 5661;
const rnd = () => {
  sd = (sd + 0x6d2b79f5) | 0;
  let x = Math.imul(sd ^ (sd >>> 15), 1 | sd);
  x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
};
const hash = (a, b = 0) => {
  let h = Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x7f4a7c15, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 13), 0x27d4eb2f);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};
const rr = (a, b) => a + (b - a) * rnd(),
  C = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255].map((v) => v / 255),
  mc = (a, b, k) => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)],
  mul = (a, k) => a.map((v) => Math.min(1, v * k)),
  TAU = Math.PI * 2;
const ramp = (R, x) => {
  if (x <= R[0][0]) return R[0][1];
  for (let i = 1; i < R.length; i++)
    if (x < R[i][0]) return mc(R[i - 1][1], R[i][1], (x - R[i - 1][0]) / (R[i][0] - R[i - 1][0]));
  return R[R.length - 1][1];
};
// The picture is planned on an upright 1080 x 1920 sheet. A wide frame looks at a lower and wider part of it, and SIDE is how far the
// sky, the hills and the wheat go on past the two edges of that sheet.
const VIEW = LOOK.tall ? { k: 1, x: 540, y: 960 } : { k: 0.76, x: 560, y: 1085 },
  SIDE = LOOK.tall ? 0 : 800,
  MORE = (1080 + 2 * SIDE) / 1080,
  FX = (x) => (x - VIEW.x) * VIEW.k + W / 2,
  FY = (y) => (y - VIEW.y) * VIEW.k + H / 2,
  LOW = VIEW.y + H / 2 / VIEW.k;
const paint = painter(document.getElementById('c'), rnd),
  D = new Float32Array(20 * 200000);
let n = 0;
function put(a, b, c, d, c1, c2, load, seed, w, grow = 1, taper = 0, mask = 0) {
  if (grow <= 0.01 || w < 0.3) return;
  const o = n++ * 20;
  D[o] = FX(a[0]);
  D[o + 1] = FY(a[1]);
  D[o + 2] = FX(b[0]);
  D[o + 3] = FY(b[1]);
  D[o + 4] = FX(c[0]);
  D[o + 5] = FY(c[1]);
  D[o + 6] = FX(d[0]);
  D[o + 7] = FY(d[1]);
  D[o + 8] = c1[0];
  D[o + 9] = c1[1];
  D[o + 10] = c1[2];
  D[o + 11] = load;
  D[o + 12] = c2[0];
  D[o + 13] = c2[1];
  D[o + 14] = c2[2];
  D[o + 15] = seed;
  D[o + 16] = w * VIEW.k;
  D[o + 17] = Math.min(1, grow);
  D[o + 18] = taper;
  D[o + 19] = mask;
}

// ---------- sky: strokes ride a whirl round the sun and four eddies ----------
const EDDY = [
  [0, 0, 300, 270],
  [-335, -395, 135, -330],
  [285, -520, 125, -300],
  [455, 40, 95, -210],
  [-60, -800, 170, 260],
  [-500, 190, 110, -190],
  ...(SIDE ? [[830, -210, 150, -300], [-930, -170, 165, 280], [1080, 190, 90, 200]] : []),
]; // x y radius speed
function flow(x, y) {
  let u = 26,
    v = -4;
  for (let i = 0; i < EDDY.length; i++) {
    const [ex, ey, R, s] = EDDY[i];
    const dx = x - ex,
      dy = y - ey,
      r = Math.hypot(dx, dy) + 1,
      k = r / R,
      f = s * k * Math.exp(0.5 * (1 - k * k) * (i ? 0.9 : 0.5));
    u += (-dy / r) * f - (dx / r) * f * 0.1;
    v += (dx / r) * f - (dy / r) * f * 0.1;
  }
  return [u, v];
}
// the real eye of each eddy (the big whirl pushes it off its nominal place)
const EYE = EDDY.map(([ex, ey, R], i) => {
  let best = [ex, ey],
    m = 1e9;
  if (i)
    for (let a = -1.3; a <= 1.3; a += 0.04)
      for (let b = -1.3; b <= 1.3; b += 0.04) {
        const q = [ex + a * R, ey + b * R],
          f = Math.hypot(...flow(...q));
        if (f < m) {
          m = f;
          best = q;
        }
      }
  return best;
});
const go = (p, dt) => {
  const a = flow(p[0], p[1]),
    b = flow(p[0] + (a[0] * dt) / 2, p[1] + (a[1] * dt) / 2);
  return [p[0] + b[0] * dt, p[1] + b[1] * dt];
};
const along = (p, L) => {
  const a = flow(p[0], p[1]),
    l = Math.hypot(...a) + 1;
  const q = [p[0] + ((a[0] / l) * L) / 2, p[1] + ((a[1] / l) * L) / 2],
    b = flow(q[0], q[1]),
    m = Math.hypot(...b) + 1;
  return [p[0] + (b[0] / m) * L, p[1] + (b[1] / m) * L];
};
const SKY = [
  [0, C(0xffe27a)],
  [185, C(0xffc650)],
  [245, C(0xf99c3a)],
  [330, C(0xe76a30)],
  [440, C(0xc23a38)],
  [550, C(0x8c264a)],
  [670, C(0x581d50)],
  [810, C(0x351a54)],
  [1000, C(0x1f1240)],
];
const TEAL = C(0x1f7a6c),
  SEA = C(0x4aa58c),
  LILAC = C(0x8a5aa8),
  PEACH = C(0xffb27a),
  LEMON = C(0xfff0a0),
  ROSE = C(0xe8687a),
  INK = C(0x1d1136);
function skyCol(x, y, t, h) {
  const r = Math.hypot(x, y),
    th = Math.atan2(y, x),
    arm = Math.sin(3 * th + 6.2 * Math.log(r / 150 + 0.3) - 1.15 * t),
    arm2 = Math.sin(5 * th - 4 * Math.log(r / 150 + 0.3) + 1.9 - 0.7 * t);
  let e = 0,
    near = 0;
  for (let i = 1; i < EDDY.length; i++) {
    const R = EDDY[i][2],
      [ex, ey] = EYE[i],
      q = Math.hypot(x - ex, y - ey) / R;
    if (q < 1.7) {
      const k = 1 - smooth(0.2, 1.7, q),
        sp = Math.sin(Math.atan2(y - ey, x - ex) * 2 + q * 5 - t * 2 * Math.sign(EDDY[i][3]));
      e += k * (sp * 165 + 60);
      near = Math.max(near, k * (0.5 + 0.5 * sp));
    }
  }
  let c = ramp(SKY, r * 0.97 - (r > 230 ? 92 * arm + 30 * arm2 : 0) * smooth(230, 420, r) - e + (h - 0.5) * 115);
  if (r > 330) {
    const k = smooth(0.45, 1, -arm) * smooth(330, 560, r);
    if (h > 0.62) c = mc(c, r > 640 ? TEAL : SEA, k * 0.75);
    else if (h < 0.16) c = mc(c, LILAC, 0.5);
  }
  if (near > 0.55 && h > 0.5) c = mc(c, h > 0.8 ? SEA : PEACH, (near - 0.4) * 1.0);
  return c;
}
const mkSky = (N, w, L, life, bias) =>
  Array.from({ length: N }, (_, i) => ({
    i,
    w: w[0] + (w[1] - w[0]) * rnd() ** 1.4,
    L: rr(...L),
    life: life * rr(0.8, 1.25),
    ph: rr(0, 9),
    h: rnd(),
    bias,
  }));
const SKYL = [
  mkSky(Math.round(760 * MORE), [70, 125], [220, 420], 3.0, 0),
  mkSky(Math.round(2500 * MORE), [22, 58], [80, 270], 2.0, 0),
  mkSky(Math.round(4200 * MORE), [7, 22], [40, 170], 1.6, 1),
];
const COAT = Array.from({ length: Math.round(230 * MORE) }, (_, i) => ({ x: rr(-640 - SIDE, 640 + SIDE), y: rr(-900, 700), h: rnd(), i })),
  ARCS = Array.from({ length: 46 }, (_, i) => ({ r: rr(205, 560), a: rnd() * TAU, h: rnd(), i }));
function under(t, cam) {
  const X = (p) => [cam.sx + p[0] * cam.z, cam.sy + p[1] * cam.z];
  for (const s of ARCS) {
    const da = rr2(s.i, 0.35, 0.9),
      P = (k) => {
        const a = s.a + t * 0.5 + da * k,
          w = s.r * (1 + 0.05 * Math.sin(a * 3 + s.h * 6));
        return X([Math.cos(a) * w, Math.sin(a) * w]);
      };
    if (t < 1.4 && P(0.5)[1] < cam.hor - 20)
      put(
        P(0),
        P(0.33),
        P(0.67),
        P(1),
        s.h > 0.6 ? C(0xd9883e) : s.h > 0.3 ? C(0x8a3a2a) : C(0x4a2030),
        C(0xb8643a),
        0.72,
        s.h * 9,
        5 + 15 * hash(s.i, 3),
        s.h < 0.7 ? 1 : (t - s.h * 0.2) / 0.2,
        0.5,
      );
  }
  for (const s of COAT) {
    const g = (t - 0.02 - Math.hypot(s.x, s.y) / 1500 - s.h * 0.16) / 0.3;
    if (g <= 0) continue;
    const p = [s.x, s.y],
      a = along(p, 110),
      b = along(a, 110),
      c = along(b, 110),
      k = skyCol(a[0], a[1], t, 0.45);
    put(X(p), X(a), X(b), X(c), mul(k, 0.82), k, 0.8, s.h * 9, 165 * cam.z, g);
  }
  for (let i = 1; i < EDDY.length; i++)
    for (let j = 0; j < 5; j++) {
      const a0 = j * 1.3 + t * 2 * Math.sign(EDDY[i][3]),
        P = (k) => X([EYE[i][0] + Math.cos(a0 + k * 4) * (4 + j * 9), EYE[i][1] + Math.sin(a0 + k * 4) * (4 + j * 9)]);
      put(
        P(0),
        P(0.33),
        P(0.67),
        P(1),
        j % 2 ? C(0xe07848) : C(0x8c2c50),
        C(0xffb878),
        0.9,
        i + j * 0.3,
        30 * cam.z,
        (t - 0.6 - i * 0.06) / 0.3,
      );
    }
}
const rr2 = (i, a, b) => mix(a, b, hash(i, 91));
function sky(t, cam) {
  const X = (p) => [cam.sx + p[0] * cam.z, cam.sy + p[1] * cam.z],
    top = (LOW - H / VIEW.k - cam.sy) / cam.z - 130,
    bot = (cam.hor - cam.sy) / cam.z + 60,
    hw = 660 + SIDE;
  SKYL.forEach((A, li) => {
    const out = [];
    for (const s of A) {
      const k = Math.floor((t + s.ph) / s.life),
        tb = k * s.life - s.ph,
        id = s.i * 7 + li * 40009;
      let p = [mix(-hw, hw, hash(id, k * 3)), mix(top, bot, hash(id, k * 3 + 1))],
        r = Math.hypot(p[0], p[1]);
      if (s.bias && hash(id, k * 3 + 2) > 0.35 + 0.65 * Math.exp(-(((r - 330) / 330) ** 2))) continue;
      const rv = -0.16 + 0.74 * clamp(r / 1100) + 0.2 * s.h + li * 0.07,
        eb = Math.max(tb, rv);
      if ((t < eb && rv > 0) || eb > tb + s.life) continue;
      out.push([eb, p, s, k, tb]);
    }
    out.sort((a, b) => a[0] - b[0]);
    for (const [eb, p0, s, k, tb] of out) {
      let p = p0;
      const age = t - tb - s.life / 2;
      for (let j = 0; j < 4; j++) p = go(p, (age / 4) * 0.8);
      if (Math.hypot(p[0], p[1]) < 158) continue;
      const L = s.L * clamp(Math.hypot(...p) / 330, 0.45, 1.15),
        c = skyCol(p[0], p[1], t, s.h),
        b = Math.floor(t * 10 + s.h * 3),
        jit = (hash(s.i, b) - 0.5) * 5 + (((s.h * 7) % 1) - 0.5) * (li ? 20 : 34),
        a1 = along(p, L * 0.33),
        a2 = along(a1, L * 0.33),
        a3 = along(a2, L * 0.33),
        c2 = s.h > 0.5 ? mul(c, 1.2) : mc(mul(c, 0.8), LILAC, 0.1),
        end = clamp((tb + s.life - t) / 0.3),
        q = X(p),
        e = X(a3);
      q[0] += jit;
      e[1] += jit;
      put(q, X(a1), X(a2), e, c, c2, (0.62 + 0.5 * s.h) * end, s.h * 17 + k, s.w * cam.z, (t - eb) / (li ? 0.26 : 0.34));
    }
  });
}
const SUN = Array.from({ length: 470 }, (_, i) => {
  const r = 178 * Math.sqrt((i + 0.2) / 470);
  return { r, a: rnd() * TAU, L: rr(0.5, 1.0), w: rr(16, 34), h: rnd(), i };
}).sort((a, b) => hash(a.i) - hash(b.i));
function sun(t, cam) {
  for (let i = 0; i < 9; i++) {
    const y = (i - 4) * 36,
      x = Math.sqrt(Math.max(0, 168 * 168 - y * y)),
      Q = (k) => [cam.sx + k * x * cam.z, cam.sy + (y + Math.sin(k * 2 + i) * 5) * cam.z];
    put(Q(-1), Q(-0.33), Q(0.33), Q(1.08), C(0xffe888), C(0xfff6c0), 0.8, i * 0.7, 52 * cam.z);
  }
  for (const s of SUN) {
    const w = 0.55,
      a0 = s.a + t * w,
      da = Math.min(1.6, (74 * s.L) / (s.r + 14)),
      P = (k) => {
        const a = a0 + da * k;
        return [cam.sx + Math.cos(a) * s.r * cam.z, cam.sy + Math.sin(a) * s.r * cam.z];
      },
      c = mc(C(0xfffbdc), C(0xffdc62), clamp((s.r / 178) ** 2 + (s.h - 0.5) * 0.4));
    put(
      P(0),
      P(0.33),
      P(0.67),
      P(1),
      c,
      s.h > 0.7 ? C(0xffc95a) : C(0xfff7c4),
      1.05,
      s.h * 13,
      s.w * cam.z,
      1 - 0.0 * s.h - Math.max(0, 0.15 - t) * s.h * 4,
    );
  }
}

// ---------- far hills ----------
const SPAN = 1500 + 2 * SIDE;
const HILL = [0, 1, 2].map((l) =>
  Array.from({ length: Math.round([190, 220, 220][l] * MORE) }, (_, i) => ({ x: rnd() * SPAN, d: rnd(), h: rnd(), i })),
);
function hills(t, cam, di) {
  const pal = [
    [C(0x6a2c62), C(0x93385a)],
    [C(0x4d2a6b), C(0x2f5c6b)],
    [C(0x35204f), C(0x27564f)],
  ];
  HILL.forEach((A, l) => {
    const amp = [104, 74, 42][l] * cam.z,
      off = di * [0.012, 0.022, 0.036][l],
      f = (x) =>
        cam.hor - amp * (0.45 + 0.32 * Math.sin((x + off) * 0.0052 + l * 2.1) + 0.2 * Math.sin((x + off) * 0.0131 + l * 4));
    for (const s of A) {
      const x = ((((s.x - off) % SPAN) + SPAN) % SPAN) - 210 - SIDE,
        L = 104 - l * 20,
        y = f(x),
        y1 = cam.hor + 10,
        dy = s.d ** 1.5 * (y1 - y),
        P = (k) => [x + (k - 0.5) * L, f(x + (k - 0.5) * L) + dy],
        lit = Math.exp(-(((x - cam.sx) / 330) ** 2)) * (1 - s.d) * 0.5,
        c = mc(pal[l][s.h > 0.55 ? 1 : 0], C(0xffa04c), lit);
      put(
        P(0),
        P(0.33),
        P(0.67),
        P(1),
        c,
        mul(c, 1.3),
        0.8,
        s.h * 9 + l,
        (21 - l * 3) * cam.z,
        (t - 0.1 - 0.7 * s.h - Math.abs(x - 540) / 1600) / 0.22,
      );
    }
  });
}

// ---------- wheat ----------
const HR = 262,
  FIELD = 900,
  yOf = (d) => FIELD * d ** 1.35,
  sOf = (d) => 0.1 + 1.3 * d ** 1.2,
  dH = (HR / FIELD) ** (1 / 1.35),
  sH = sOf(dH),
  ROWS = 40;
const ROW = Array.from({ length: ROWS }, (_, j) => {
  const d = (j + 0.5) / ROWS,
    s = sOf(d),
    wide = SPAN,
    k = Math.round(mix(125, 104, d) * MORE);
  return {
    d,
    s,
    wide,
    stalk: Array.from({ length: k }, (_, i) => ({ X: ((i + rnd()) / k) * wide, h: rnd(), g: rnd(), l: rr(0.78, 1.2), id: i })),
    fill: Array.from({ length: Math.round(mix(46, 26, d) * MORE) }, (_, i) => ({ X: rnd() * wide, h: rnd(), id: i, y: rnd() })),
  };
});
const W_FILL = [
    [0, C(0xd98a4a)],
    [0.15, C(0xb8562f)],
    [0.38, C(0x7c2c38)],
    [0.65, C(0x4a1a44)],
    [1, C(0x24123c)],
  ],
  W_STALK = [
    [0, C(0xf2b45c)],
    [0.2, C(0xe08c34)],
    [0.45, C(0xc4642a)],
    [0.7, C(0x96402e)],
    [1, C(0x5e2440)],
  ];
function wheat(t, cam, di, hs, front) {
  const tw = clock(t),
    air = smooth(0.05, 0.5, hs.jump);
  for (let j = 0; j < ROWS; j++) {
    const R = ROW[j];
    if (R.d > dH !== front) continue;
    const y0 = cam.hor + yOf(R.d) * mix(1, cam.z, 0.35),
      s = R.s * mix(1, cam.z, 0.5),
      dk = smooth(LOW - 400, LOW + 60, y0),
      par = (R.s / sH) ** 0.75,
      off = di * par;
    if (y0 - 320 * s > LOW) continue;
    const rel = (R.d - dH) * 6,
      near = (x) => {
        const dx = (x - hs.x) / (hs.S * 100);
        return { push: Math.exp(-rel * rel) * (1 - air) * Math.exp((-dx * dx) / (dx > 0 ? 0.55 : 2.6)), dx };
      };
    const birth = (x, h) => -0.04 + Math.abs(x - hs.x) / 1700 + Math.abs(R.d - dH) * 0.55 + h * 0.42;
    for (const f of R.fill) {
      const x = ((((f.X - off) % R.wide) + R.wide) % R.wide) - 210 - SIDE,
        L = (90 + 150 * f.h) * (s + 0.25),
        y = y0 - f.y * 60 * s,
        q = near(x),
        wv = Math.sin(x * 0.006 + off * 0.006 + j) * 14 * s,
        glow = Math.exp(-(((x - cam.sx) / 260) ** 2)) * (1 - R.d) * 0.55;
      let c = mc(ramp(W_FILL, R.d + (f.h - 0.5) * 0.2), C(0xffc75e), glow);
      if (f.h > 0.86) c = mc(c, C(0x2c6e58), 0.6);
      const shd = front ? Math.exp(-(((x - hs.x) / 400) ** 2) - ((R.d - dH - 0.06) * 7) ** 2) * (0.75 - 0.5 * air) : 0;
      c = mc(c, INK, shd);
      put(
        [x - L / 2, y + wv * 0.3],
        [x - L / 6, y - wv * 0.4],
        [x + L / 6, y - wv * 0.5],
        [x + L / 2, y + wv * 0.2],
        c,
        mul(c, 1.28),
        0.75,
        f.h * 11 + j,
        46 * (s + 0.22),
        (t - birth(x, f.h) + 0.1) / 0.25,
      );
    }
    for (const k of R.stalk) {
      const x = ((((k.X - off) % R.wide) + R.wide) % R.wide) - 210 - SIDE,
        q = near(x),
        wind = Math.sin(k.X * 0.011 + j * 0.5 - tw * 5.2) * 0.5 + Math.sin(k.X * 0.027 + tw * 8.3 + k.h * 2) * 0.18,
        reb = q.dx < 0 ? Math.sin(-q.dx * 7) * 0.25 : 0,
        b = -0.14 - 0.22 * mix(0.25, 1, 1 - air) + wind * 0.3 + (k.g - 0.5) * 0.35 - q.push * (q.dx > 0 ? -0.75 : 1.05 + reb),
        hh = 238 * s * k.l * (1 - 0.3 * q.push),
        y = y0 + (k.g - 0.5) * 22 * s,
        g = (t - birth(x, k.h) - 0.1) / 0.24;
      if (g <= 0) continue;
      const P = (u) => [x + Math.sin(b * u * 1.25) * hh * u, y - Math.cos(b * u * 1.25) * hh * u],
        gust = 0.5 + 0.5 * Math.sin(k.X * 0.011 + j * 0.5 - tw * 5.2 + 0.8),
        glow = Math.exp(-(((x - cam.sx) / 250) ** 2)) * (1 - dk) * (1 - R.d * 0.6),
        shd = front ? Math.exp(-(((x - hs.x) / 400) ** 2) - ((R.d - dH - 0.06) * 7) ** 2) * (0.62 - 0.45 * air) : 0;
      let c = mc(ramp(W_STALK, R.d + (k.h - 0.5) * 0.35), LEMON, clamp(gust ** 2 * 0.2 + glow * 0.5 - 0.1));
      c = mc(c, ramp(W_FILL, R.d + 0.1), clamp((1 - gust) * 0.75 * smooth(0.1, 0.4, R.d) + dk * 0.5 - glow * 0.3));
      if (k.h > 0.9) c = mc(c, C(0x3f8a5e), 0.7);
      else if (k.h < 0.13) c = mc(c, C(0x8e2350), 0.65);
      c = mc(c, C(0x4a1a44), shd);
      const boil = Math.floor(t * 10 + k.g * 3);
      put(
        P(0),
        P(0.33),
        P(0.67),
        P(0.98),
        c,
        mul(c, 0.72),
        0.8,
        k.h * 19 + (boil % 3) * 0.13,
        (6 + 9 * k.g) * (s + 0.12),
        g,
        0.35,
      );
      if (g > 0.7) {
        const a = P(0.8),
          e = P(1.17),
          m1 = P(0.92),
          m2 = P(1.05),
          ec = mc(
            mc(C(0xe88f30), LEMON, clamp(gust ** 2 * 0.55 + glow * 0.75 + k.g * 0.3 - 0.15)),
            C(0x8a2c34),
            clamp(
              shd * 1.1 +
                (k.h < 0.3 ? 0.55 : 0) +
                smooth(0.1, 0.4, R.d) * 0.85 * (1 - gust) +
                dk * 0.5 * (1.1 - gust) -
                glow * 0.3,
            ),
          );
        put(
          a,
          m1,
          m2,
          e,
          ec,
          k.g > 0.5 ? C(0xf08a34) : mul(ec, 1.15),
          1.15,
          k.h * 23,
          (9 + 7 * k.h) * (s + 0.13),
          (g - 0.7) * 3,
          0.75,
        );
      }
    }
  }
}
// clods and torn stalks thrown by the hooves
const EV = [];
for (let k = 0; k < 9; k++)
  for (const [o, z] of [
    [0, 8],
    [0.1, 9],
    [0.33, 5],
    [0.48, 5],
  ]) {
    const te = (k + o - PH0) / STRIDE;
    if (te > 0.2 && te < T_END_GALLOP + 0.1) EV.push({ te, z, x: o < 0.2 ? -32 : 34, p: 1 });
  }
EV.push({ te: T_DRIVE - 0.05, z: 210, x: -50, p: 2.3 });
const BITS = EV.flatMap((e) =>
  Array.from({ length: e.z }, () => ({
    ...e,
    vx: e.p > 1 ? rr(-900, 520) : rr(-420, 60),
    vy: e.p > 1 ? 260 + 1500 * rnd() ** 1.5 : rr(170, 560),
    h: rnd(),
    r: rr(-9, 9),
    a: rnd() * TAU,
    L: rr(12, 30),
    dx: rr(-40, 40) * e.p,
  })),
);
function bits(t, cam, di) {
  for (const b of BITS) {
    if (t < b.te) continue;
    const a = clock(t) - clock(b.te);
    if (a > 1.1) continue;
    const h0 = horseAt(b.te),
      hN = horseAt(t),
      x = h0.x + b.x * h0.S + b.dx + b.vx * a - (di - dist(b.te)) * 0.45,
      y = hN.gy - 12 - b.vy * a + 900 * a * a;
    if (y > hN.gy + 30) continue;
    const r = Math.atan2(1800 * a - b.vy, b.vx) + (b.h - 0.5) * 1.5 + b.r * a * 0.3,
      L = b.L,
      u = Math.cos(r),
      v = Math.sin(r),
      c = b.h > 0.9 ? C(0x6a2038) : b.h > 0.35 ? C(0xffcf5a) : C(0xf0802e);
    put(
      [x - u * L, y - v * L],
      [x - u * L * 0.3 + v * 3, y - v * L * 0.3 - u * 3],
      [x + u * L * 0.3 + v * 3, y + v * L * 0.3 - u * 3],
      [x + u * L, y + v * L],
      c,
      mul(c, 1.25),
      1,
      b.h * 7,
      8 + 8 * b.h,
      1,
      0.6,
    );
  }
}

// ---------- birds ----------
export const FLOCK = Array.from({ length: 27 }, (_, i) => ({
  i,
  t0: BIRDS + 0.55 * (i / 27) ** 1.2,
  x: i % 3 ? rr(60, 560) : rr(700, 1000),
  a: rr(0, 1),
  r: rr(315, 500),
  f: rr(3.6, 4.8),
  ph: rnd(),
  z: rr(0.55, 1.3),
  sw: rr(0.14, 0.27),
  h: rnd(),
}));
function birds(t, cam) {
  for (const b of FLOCK) {
    const a = t - b.t0;
    if (a < 0) continue;
    const k = 1 - Math.exp(-a * 1.25),
      sx = b.x,
      sy = cam.hor + 60,
      th1 = -3.0 + b.a * 1.6 + b.sw * a,
      r = b.r * cam.z * mix(0.86, 1.02, smooth(0, 3, a)),
      ex = cam.sx + Math.cos(th1) * r * 0.82,
      ey = cam.sy + Math.sin(th1) * r * 1.05,
      P = (q) => {
        const kk = clamp(q);
        return [mix(sx, ex, kk) + Math.sin(kk * 3.1) * (b.h - 0.5) * 220, mix(sy, ey, kk ** 0.82)];
      },
      p = P(k),
      p2 = P(k + 0.02),
      sz = b.z * mix(62, 36, smooth(0.2, 2.6, a)) * smooth(-0.02, 0.12, a);
    if (p[0] < 40 || p[0] > 1040 || p[1] < 50) {
      /* the frame edge fades them out by size, never a cut */
    }
    let dx = p2[0] - p[0] + b.sw * -Math.sin(th1) * 6 * a,
      dy = p2[1] - p[1] + b.sw * Math.cos(th1) * 6 * a;
    const l = Math.hypot(dx, dy) + 0.001;
    dx /= l;
    dy /= l;
    const flip = dx < 0 ? -1 : 1,
      edge = smooth(0, 70, Math.min(p[0] + SIDE, 1080 + SIDE - p[0], p[1] - (LOW - H / VIEW.k))),
      S = sz * edge,
      wt = clock(t) * 0.7 + t * 0.3,
      fl = Math.sin(TAU * (b.f * wt + b.ph)),
      lag = Math.sin(TAU * (b.f * wt + b.ph) - 0.9),
      c = mc(C(0x1a0f2c), C(0x4a163c), b.h * 0.7),
      c2 = b.h > 0.6 ? C(0x8a2a3e) : C(0x2b2050);
    const bank = clamp(dx * 0.5, -0.45, 0.45),
      cb = Math.cos(bank),
      sb = Math.sin(bank),
      pt = (f, u) => [p[0] + (f * cb + u * sb) * S, p[1] + (f * sb - u * cb) * S],
      hd = [dx * 0.42 * S, dy * 0.42 * S];
    put(
      [p[0] - hd[0], p[1] - hd[1]],
      [p[0] - hd[0] * 0.4, p[1] - hd[1] * 0.4],
      [p[0] + hd[0] * 0.5, p[1] + hd[1] * 0.5],
      [p[0] + hd[0] * 1.15, p[1] + hd[1] * 1.15],
      c,
      c2,
      1.1,
      b.h * 5,
      S * 0.34,
      1,
      0.5,
    );
    for (const q of [-1, 1]) {
      const far = q * flip < 0 ? 0.82 : 1.05,
        w = [q * 0.52 * far, 0.26 + fl * 0.34],
        e = [q * 1.18 * far * (1 - 0.22 * Math.abs(lag)), 0.06 + fl * 0.38 + lag * 0.5];
      put(
        pt(-q * 0.04, 0),
        pt(w[0] * 0.62, w[1] * 0.8),
        pt(mix(w[0], e[0], 0.32), mix(w[1], e[1], 0.3) + 0.04),
        pt(...e),
        q > 0 ? c : mc(c, C(0x5a1c44), 0.4),
        c2,
        1,
        b.h * 3 + q,
        S * 0.27,
        1,
        0.8,
      );
    }
  }
}

// ---------- horse ----------
const mcv = document.createElement('canvas');
mcv.width = W / 2;
mcv.height = H / 2;
const mx = mcv.getContext('2d', { willReadFrequently: true });
const PART = {
    fh: [190, 2.7, 13],
    ff: [170, 2.6, 13],
    torso: [430, 5.2, 19],
    neck: [230, 4.2, 15],
    head: [170, 2.8, 8.5],
    nh: [330, 3.7, 14],
    nf: [270, 3.4, 13],
  },
  SEEDS = {},
  LEN = { fh: 130, nh: 130, ff: 112, nf: 112, torso: 100, neck: 58, head: 46 };
for (const k in PART) {
  const [N, w, L] = PART[k];
  SEEDS[k] = [];
  for (let pass = 0; pass < 2; pass++)
    for (let i = 0; i < N * (pass ? 0.9 : 1); i++) {
      const u = clamp(((i + rnd()) / (N * (pass ? 0.9 : 1))) * 1.04 - 0.02),
        low = k[1] === 'h' || k[1] === 'f' ? mix(1.35, 0.62, smooth(0.25, 0.6, u)) : 1;
      SEEDS[k].push({
        u,
        v: rr(-0.96, 0.96),
        w: w * low * (pass ? 0.58 : 1.15) * rr(0.8, 1.2),
        L: L * low * rr(0.75, 1.25) * (pass ? 0.85 : 1.1),
        h: rnd(),
        g: rnd(),
        b: rnd() < 0.1 ? -1 : (pass ? 0.45 : 0.12) + rnd() * 0.62,
        id: i + pass * 1000,
        pass,
      });
    }
  SEEDS[k].sort((a, b) => a.pass - b.pass || a.h - b.h);
}
const EDGE = {};
for (const k in PART)
  EDGE[k] = Array.from({ length: Math.round(LEN[k] / 3.4) }, (_, i) => i).flatMap((i) =>
    [-1, 1].map((v) => ({ u: (i + rnd() * 0.8) / Math.round(LEN[k] / 3.4), v, h: rnd(), g: rnd(), b: rnd() })),
  );
const H_RAMP = [
  [0, C(0x170b22)],
  [0.25, C(0x2a1028)],
  [0.45, C(0x471624)],
  [0.62, C(0x742a20)],
  [0.8, C(0xb35228)],
  [0.93, C(0xf09a40)],
  [1, C(0xffcf72)],
];
const FORM = {
  // soft light and dark masses in (u, v): u0, v0, su, sv, amount
  torso: [
    [0.44, 0.5, 0.2, 0.42, 0.2],
    [0.08, 0.7, 0.12, 0.4, 0.16],
    [0.24, -0.25, 0.08, 0.7, -0.2],
    [0.67, -0.05, 0.08, 0.8, -0.12],
    [0.5, -0.45, 0.3, 0.3, -0.08],
    [0.92, 0.1, 0.07, 0.5, 0.12],
  ],
  nh: [
    [0.15, 0.15, 0.09, 0.4, 0.3],
    [0.09, -0.75, 0.1, 0.25, -0.14],
    [0.2, 0.9, 0.12, 0.22, -0.09],
    [0.29, -0.7, 0.06, 0.4, -0.14],
    [0.42, 0.25, 0.09, 0.5, 0.2],
    [0.6, 0.2, 0.04, 0.6, 0.14],
    [0.8, 0.1, 0.1, 0.5, 0.08],
  ],
  nf: [
    [0.13, 0.4, 0.08, 0.4, 0.28],
    [0.22, -0.75, 0.12, 0.35, -0.13],
    [0.28, 0.1, 0.04, 0.5, -0.12],
    [0.4, 0.25, 0.09, 0.5, 0.22],
    [0.6, 0.2, 0.04, 0.6, 0.14],
    [0.8, 0.1, 0.1, 0.5, 0.08],
  ],
  neck: [
    [0.45, 0.35, 0.3, 0.3, 0.2],
    [0.35, -0.5, 0.35, 0.2, -0.18],
    [0.4, -0.88, 0.4, 0.16, 0.12],
    [0.97, -0.2, 0.06, 0.8, -0.16],
    [0.03, 0, 0.08, 0.9, -0.1],
  ],
  head: [
    [0.24, -0.15, 0.12, 0.4, 0.22],
    [0.62, 0.5, 0.2, 0.3, 0.2],
    [0.42, -0.75, 0.12, 0.3, -0.16],
    [0.55, -0.2, 0.12, 0.22, -0.12],
    [0.9, 0, 0.06, 0.5, 0.1],
  ],
  fh: [[0.4, 0.2, 0.1, 0.5, 0.12]],
  ff: [[0.4, 0.2, 0.1, 0.5, 0.12]],
};
const lock = (N, K, L, W3) =>
  Array.from({ length: N }, (_, i) => {
    const l = i % K,
      tier = i / N;
    return {
      l,
      tier,
      ks: hash(l, 77),
      h: rnd(),
      g: rnd(),
      o: rnd() - 0.5,
      L: mix(...L, hash(l, 78)) * rr(0.72, 1.08),
      sp: rnd(),
      w: (tier < 0.3 ? W3[0] : tier < 0.68 ? W3[1] : W3[2]) * rr(0.7, 1.3),
      tone: tier < 0.3 ? rr(0.0, 0.2) : tier < 0.72 ? rr(0.22, 0.6) : rr(0.45, 0.97),
    };
  });
const MANE = lock(190, 15, [32, 60], [7.5, 4.6, 2.3]),
  TAIL = lock(140, 9, [46, 66], [7.5, 5, 2.4]);
const HAIR = [C(0x25102c), C(0x4e1530), C(0x8e2230), C(0xc93a2c), C(0xf0762e), C(0xffb23e), C(0xffe07a)];
function horse(t, cam, hs) {
  const rig = build(pose(t)),
    P = rig.parts,
    S = hs.S,
    X = (p) => [hs.x + p[0] * S, hs.y - (p[1] - 78) * S],
    hero = smooth(3.4, 4.2, t);
  // silhouette: crisp drawing that keeps the brush inside the animal
  mx.filter = 'none';
  mx.fillStyle = '#000';
  mx.fillRect(0, 0, W / 2, H / 2);
  mx.filter = 'blur(1.6px)';
  mx.fillStyle = '#fff';
  mx.beginPath();
  const poly = (q) => {
    q.forEach((v, j) => {
      const s = X(v);
      mx[j ? 'lineTo' : 'moveTo'](FX(s[0]) / 2, FY(s[1]) / 2);
    });
    mx.closePath();
  };
  const one = (q) => {
    mx.beginPath();
    poly(q);
    mx.fill('nonzero');
  };
  for (const o of rig.order) {
    const q = P[o];
    (q.polys || [q.poly]).forEach(one);
    if (q.hoof) one(q.hoof);
  }
  mx.filter = 'none';
  const im = mx.getImageData(0, 0, W / 2, H / 2).data,
    inside = (p) => {
      const x = (FX(p[0]) / 2) | 0,
        y = (FY(p[1]) / 2) | 0;
      return x < 0 || y < 0 || x >= W / 2 || y >= H / 2 ? 0 : im[(y * (W / 2) + x) * 4] / 255;
    };
  const at = (k, u, v) => {
      const q = P[k],
        m = q.F.length - 1,
        x = clamp(u) * m,
        i = Math.min(m - 1, x | 0),
        f = x - i,
        a = [mix(q.B[i][0], q.B[i + 1][0], f), mix(q.B[i][1], q.B[i + 1][1], f)],
        b = [mix(q.F[i][0], q.F[i + 1][0], f), mix(q.F[i][1], q.F[i + 1][1], f)],
        w = (v + 1) / 2;
      return [mix(a[0], b[0], w), mix(a[1], b[1], w)];
    },
    nrm = (k, u) => {
      const a = at(k, u, -1),
        b = at(k, u, 1),
        l = Math.hypot(b[0] - a[0], b[1] - a[1]) + 0.01;
      return [(b[0] - a[0]) / l, (b[1] - a[1]) / l, l];
    };
  const sunU = [(cam.sx - hs.x) / S, 78 - (cam.sy - hs.y) / S],
    toSun = (p) => {
      const x = sunU[0] - p[0],
        y = sunU[1] - p[1],
        l = Math.hypot(x, y) + 24;
      return [x / l, y / l];
    };
  const boil = (g) => Math.floor(t * 12 + g * 2.99);
  const gestures = 1 - smooth(0.5, 1.3, t);
  function body(k) {
    const far = k[0] === 'f',
      leg = k !== 'torso' && k !== 'neck' && k !== 'head',
      dl = LEN[k];
    if (t > 0.1)
      for (let i = 0; i < 26; i++) {
        const u = (i + 0.5) / 26,
          w = nrm(k, u)[2],
          g = (t - 0.1 - hash(i, 5) * 0.75) / 0.2,
          du = 0.055;
        put(
          X(at(k, u - du, 0)),
          X(at(k, u - du / 3, 0)),
          X(at(k, u + du / 3, 0)),
          X(at(k, u + du, 0)),
          far ? C(0x2a1236) : C(0x3a1428),
          C(0x5a1c2a),
          0.5,
          i + (boil(hash(i)) % 2) * 0.2,
          w * S * 1.12,
          g,
          0,
          1,
        );
      }
    for (const s of SEEDS[k]) {
      if (t < s.b) continue;
      const b = boil(s.g),
        j = hash(s.id, b) - 0.5,
        du = s.L / dl / 2,
        v = clamp(s.v + j * 0.1, -0.97, 0.97),
        p = at(k, s.u, v),
        m = nrm(k, s.u),
        nx = m[0] * v,
        ny = m[1] * v,
        nz = Math.sqrt(1 - v * v),
        L = toSun(p),
        rim = Math.max(0, nx * L[0] + ny * L[1]);
      const lb = k === 'nh' || k === 'nf' ? smooth(0.12, 0.42, s.u) : 1;
      let e =
        0.2 +
        0.2 * mix(0.72, nz, lb) +
        0.46 * rim * rim * lb +
        0.14 * Math.max(0, ny) * lb +
        0.16 * Math.max(0, -ny) * lb * (1 - hero * 0.3) +
        (s.h - 0.5) * 0.15 -
        0.03;
      e = mix(0.4 + (s.h - 0.5) * 0.15, e, lb);
      for (const [u0, v0, su, sv, a] of FORM[k]) e += a * 1.25 * Math.exp(-(((s.u - u0) / su) ** 2) - ((v - v0) / sv) ** 2);
      if (far) e = e * 0.55 - 0.02;
      let c = ramp(H_RAMP, e);
      if (s.h > 0.9) c = mc(c, far ? C(0x3a2a6a) : C(0x5a2f7a), 0.5);
      else if (s.h < 0.05 && !far) c = mc(c, C(0x1f6a62), 0.5);
      if (far) c = mc(c, C(0x3c1a4a), 0.35);
      const c2 = mc(ramp(H_RAMP, e + 0.11), C(0x64284a), s.g > 0.8 ? 0.4 : 0);
      put(
        X(at(k, s.u - du, v)),
        X(at(k, s.u - du / 3, v)),
        X(at(k, s.u + du / 3, clamp(v + j * 0.1, -1, 1))),
        X(at(k, s.u + du, v)),
        c,
        c2,
        0.8 + 0.3 * s.h,
        s.h * 31 + (b % 3) * 0.37,
        s.w * S,
        s.b < 0 ? 1 : (t - s.b) / 0.16,
        0.1,
        1,
      );
    }
    if (P[k].hoof) {
      const q = P[k].hoof.map(X),
        c = far ? C(0x1c0e28) : C(0x24122a),
        g = (t - 0.2) / 0.2;
      const A = mc2(q[0], q[6]),
        B = mc2(q[2], q[4]),
        O = mc2(A, B, -0.3),
        Z = mc2(A, B, 2.4);
      put(O, mc2(O, Z, 0.33), mc2(O, Z, 0.67), Z, c, far ? c : C(0x40203a), 0.6, 0.3, 17 * S, g, 0, 1);
      if (!far)
        put(
          q[0],
          mc2(q[0], q[2], 0.33),
          mc2(q[0], q[2], 0.67),
          q[2],
          C(0xb8683c),
          C(0xe89a50),
          1,
          0.7,
          1.7 * S,
          (t - 0.6) / 0.2,
          0.4,
          1,
        );
    }
  }
  const mc2 = (a, b, k = 0.5) => [mix(a[0], b[0], k), mix(a[1], b[1], k)];
  function rims(k) {
    const far = k[0] === 'f';
    for (const s of EDGE[k]) {
      if (s.u > 0.95 && k.length < 3) continue;
      const p = at(k, s.u, s.v),
        m = nrm(k, s.u),
        n2 = [m[0] * s.v, m[1] * s.v];
      if (
        inside(X([p[0] + n2[0] * 2.6, p[1] + n2[1] * 2.6])) > 0.35 ||
        (k === 'neck' && s.v > 0 && s.u < 0.93) ||
        [-1, 1].some((z) => {
          const a = at(k, s.u + (z * 8) / LEN[k], s.v);
          return inside(X([a[0] + n2[0] * 2.6, a[1] + n2[1] * 2.6])) > 0.5;
        })
      )
        continue;
      const L = toSun(p),
        f = n2[0] * L[0] + n2[1] * L[1],
        du = (13 + 12 * s.h) / LEN[k] / 2,
        vv = s.v * (1 - 1.3 / Math.max(m[2], 3)),
        pts = [-1, -0.33, 0.33, 1].map((q) => X(at(k, s.u + q * du, vv)));
      if (gestures > 0.02 && s.h < 0.8)
        put(
          ...pts.map((q, i) => [q[0] + (s.g - 0.5) * 7, q[1] + (s.h - 0.5) * 9]),
          C(0x3a1524),
          C(0x7a2a26),
          0.85,
          s.g * 9 + (boil(s.g) % 3) * 0.3,
          (1.3 + 1.6 * s.g) * S * gestures ** 0.5,
          1,
          0.55,
        );
      if (t < 0.5 + s.b * 0.7) continue;
      const e = clamp(f * 0.95 + 0.16 + hero * 0.16) * (far ? 0.55 : 1);
      if (e < 0.16 && s.g > 0.5) continue;
      const c =
        e > 0.5 ? mc(C(0xff9634), C(0xffeb9c), clamp((e - 0.45) * 1.9 + (s.h - 0.5) * 0.4)) : mc(C(0x7a1f3c), C(0xf2682e), e * 2);
      put(
        ...pts,
        c,
        mc(c, C(0xffc860), 0.5),
        1.2,
        s.g * 9 + (boil(s.g) % 3) * 0.3,
        (1.0 + 1.5 * e * (0.5 + 0.8 * s.g)) * S * (k === 'head' ? 0.62 : k === 'torso' || k === 'neck' ? 1.1 : 0.85),
        (t - 0.5 - s.b * 0.7) / 0.15,
        0.4,
      );
    }
  }
  const th = hair(t),
    run = 1 - smooth(3.5, 4.1, t);
  function strand(root, a0, a1, L, s, amp, g) {
    const pts = [root],
      w0 = th * 12.5 + s.ks * 2.2;
    let p = root;
    for (let i = 1; i <= 3; i++) {
      const a =
        mix(a0, a1, smooth(0, 2.4, i)) +
        amp * Math.sin(w0 - i * 1.5 + s.o * 0.5) * (0.18 + 0.22 * i) +
        s.o * 0.3 * (1.6 - i * 0.42);
      p = [p[0] + (Math.cos(a) * L) / 3, p[1] + (Math.sin(a) * L) / 3];
      pts.push(p);
    }
    const q = clamp(s.tone + hero * 0.06, 0, 0.999) * 6,
      c = mc(HAIR[q | 0], HAIR[(q | 0) + 1], q % 1),
      j = Math.min(5.99, q + 1.3),
      c2 = mc(HAIR[j | 0], HAIR[(j | 0) + 1], j % 1);
    put(...pts.map(X), c, c2, 1.05, s.h * 21 + (boil(s.g) % 3) * 0.29, s.w * S, g, 0.9);
  }
  function tail() {
    const d = rig.dock;
    for (const s of TAIL)
      strand(
        [d[0] + 3 + s.o * 2, d[1] + (s.ks - 0.5) * 5 - 0.5],
        mix(2.35, 2.85, s.ks),
        mix(2.8, 3.5, s.ks * 0.6 + s.sp * 0.4) + 0.14 * Math.sin(th * 13.5 + 0.6) * run - hero * 0.05,
        s.L * (s.tier < 0.3 ? 0.86 : 1),
        s,
        0.9,
        s.g < 0.16 && s.tier > 0.3 ? 1 : (t - 0.1 - s.h * 0.7) / 0.25,
      );
  }
  function mane() {
    const A = P.neck.F;
    for (const s of MANE) {
      const u = clamp((s.l + 0.5 + s.o * 1.1) / 14),
        x = (1 - u) * (A.length - 1.01),
        i = x | 0,
        f = x - i,
        p = [mix(A[i][0], A[i + 1][0], f), mix(A[i][1], A[i + 1][1], f)],
        q = nrm('neck', x / (A.length - 1)),
        root = [p[0] - q[0] * 3, p[1] - q[1] * 3];
      strand(
        root,
        mix(2.0, 2.3, s.ks) + (P.neck.F[14][1] - A[0][1] > 45 ? 0.1 : 0),
        mix(2.72, 3.2, s.ks) + 0.16 * Math.sin(th * 13.5 - 0.5 - u) * run - hero * 0.06,
        s.L * mix(1.05, 0.74, u) * mix(1, 1.46, hero),
        s,
        0.95,
        s.g < 0.16 && s.tier > 0.3 ? 1 : (t - 0.1 - s.h * 0.7) / 0.25,
      );
    }
    for (let i = 0; i < 9; i++) {
      const s = MANE[60 + i * 9];
      strand(P.head.at([i * 0.7 - 1, 8]), 2.3, 2.9, 15 + s.h * 9, { ...s, w: 2.4 }, 0.8, (t - 0.3 - i * 0.05) / 0.2);
    }
  }
  const fill = () => {
    for (let i = 0; i < 15; i++) {
      const y = 128 - i * 11,
        P2 = (k) => X([-105 + 215 * k, y + 5 * Math.sin(k * 4 + i)]);
      put(
        P2(0),
        P2(0.33),
        P2(0.67),
        P2(1.1),
        C(0x2a1028),
        C(0x3a1628),
        0.45,
        i * 0.37,
        17 * S,
        (t - 0.42 - hash(i, 8) * 0.4) / 0.3,
        0,
        1,
      );
    }
  };
  tail();
  fill();
  for (const k of ['fh', 'ff']) {
    body(k);
    rims(k);
  }
  body('torso');
  body('neck');
  body('nh');
  body('nf');
  // ears, head and the few strokes that make a face
  P.ears.polys.forEach((e, i) => {
    const q = e.map(X),
      l = q.length,
      a = q[0],
      m = q[((l * 2) / 5) | 0],
      tip = m,
      b = q[l - 1],
      base = mc2(a, b),
      g = (t - 0.1) / 0.2;
    put(
      mc2(base, tip, -0.4),
      mc2(base, tip, 0.5),
      mc2(base, tip, 1.4),
      mc2(base, tip, 2.3),
      i ? C(0x5a1f28) : C(0x34142c),
      C(0x7a3228),
      0.8,
      i + 0.2,
      13 * S,
      1,
      0,
      1,
    );
    put(
      b,
      mc2(b, tip, 0.3),
      mc2(b, tip, 0.65),
      tip,
      C(0xff9a40),
      C(0xffd070),
      1.1,
      i + 0.6,
      1.1 * S,
      i ? (t - 0.6) / 0.2 : 0,
      0.5,
    );
  });
  body('head');
  const hd = (a, b, c, d, c1, c2, w, tp = 0.6, tb = 0.7) =>
    put(
      X(P.head.at(a)),
      X(P.head.at(b)),
      X(P.head.at(c)),
      X(P.head.at(d)),
      c1,
      c2,
      1.05,
      a[0] * 0.37 + (boil(0.4) % 3) * 0.2,
      w * S,
      (t - tb) / 0.15,
      tp,
    );
  hd([2, -9.5], [7, -11], [12, -9.5], [16, -6.5], C(0x2a1026), C(0x54202c), 1.5);
  hd([14, 1.2], [21, 0.8], [28, 0.4], [33, 0.6], C(0xa84c2c), C(0xd88040), 1.6);
  hd([16, -3.6], [23, -3.2], [29, -3], [34, -3.4], C(0x4e1a2a), C(0x7a2c2c), 1.5);
  hd([32, -4.6], [35, -4.2], [38, -3.6], [40.5, -2.6], C(0x1a0c20), C(0x3a1628), 0.8);
  hd([35.6, 1.4], [36.6, 2.5], [38, 2.2], [38.4, 0.8], C(0x140a1c), C(0x2a1024), 1.7);
  hd([9.5, 5.4], [11.5, 6.3], [14, 5.7], [16, 4], C(0xd8803c), C(0xffb75c), 1.1);
  hd([10.4, 3.9], [11.8, 4.7], [13.4, 4.1], [14.8, 2.8], C(0x12081a), C(0x241026), 2.5, 0.4, 0.15);
  hd([12.0, 4.5], [12.4, 4.7], [12.8, 4.6], [13.2, 4.3], C(0xfff0c0), C(0xffd890), 0.8, 0.3, 0.8);
  for (const k of ['torso', 'neck', 'nh', 'nf', 'head']) rims(k);
  mane();
  return rig;
}

window.draw = (t) => {
  n = 0;
  const cam = camera(t),
    di = dist(t),
    hs = horseAt(t);
  under(t, cam);
  sky(t, cam);
  sun(t, cam);
  hills(t, cam, di);
  wheat(t, cam, di, hs, false);
  birds(t, cam);
  horse(t, cam, hs);
  bits(t, cam, di);
  wheat(t, cam, di, hs, true);
  paint.draw(D, n, mcv);
};
