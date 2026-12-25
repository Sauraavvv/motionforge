import { K, C, PR, TAU, D, hash, clamp, lerp, ss, pop, ring, keys, petal, dot, blob, at, phase, frontR, blade } from './kit.js';
import { F, LF, bez, turtle, mirror, vine, on, drawVine } from './flora.js';
import { tail, halo, smear, wings, body } from './bird.js';
import { T, WAVE } from './time.js';
import { makePost } from './post.js';
const W = LOOK.width,
  H = LOOK.height,
  SS = 2,
  VIEW = LOOK.tall ? 1 : 0.58, // the plan below is upright. A wide frame shows a bit less of its height and two more plants beside it
  screen = document.getElementById('c'),
  cv = document.createElement('canvas');
screen.width = W;
screen.height = H;
cv.width = W * SS;
cv.height = H * SS;
const c = cv.getContext('2d');
K.c = c;
K.wave = phase;
const post = makePost(screen, cv);
// ---- plant plan (world = final frame, 1080 x 1920). The right side is drawn, the left is its mirror with its own timing and small faults
const SEED = [540, 1782],
  TOP = [540, 1196],
  stem = vine(bez([SEED, [566, 1620], [512, 1400], TOP], 80), 25, 15);
const grow = (t) => {
    const x = clamp((t - T.shoot) / (T.stem - T.shoot));
    return 1 - Math.pow(1 - x, 2.4);
  },
  whenAt = (u) => {
    for (let t = T.shoot; t < 2; t += 0.005) if (grow(t) >= u) return t;
    return T.stem;
  };
const VN = [
  // u on stem, path, widths, leaves [u, kind, len, side]
  {
    u: 0.07,
    P: [
      [0, 0],
      [110, 90],
      [318, 150],
      [354, -52],
    ],
    w: [18, 8],
    lv: [
      [0.2, 'saw', 104, 1],
      [0.38, 'brush', 112, -1],
      [0.6, 'lobe', 104, 1],
      [0.76, 'heart', 72, -1],
    ],
  },
  {
    u: 0.33,
    P: [
      [0, 0],
      [90, -170],
      [190, 70],
      [292, -128],
    ],
    w: [21, 10],
    lv: [
      [0.2, 'saw', 136, -1],
      [0.42, 'fern', 158, 1],
      [0.6, 'lobe', 96, -1],
    ],
  },
  {
    u: 0.7,
    P: [
      [0, 0],
      [60, -150],
      [270, 70],
      [386, -190],
    ],
    w: [16, 7],
    lv: [
      [0.24, 'brush', 96, -1],
      [0.42, 'saw', 108, 1],
      [0.6, 'lobe', 92, -1],
      [0.78, 'brush', 78, 1],
    ],
  },
];
const sideF = {
  left: [
    ['daisy', 102],
    ['rose', 150],
    ['corn', 74],
  ],
  right: [
    ['sun', 102],
    ['poppy', 142],
    ['corn', 76],
  ],
};
const vines = [];
for (const [vi, v] of VN.entries())
  for (const s of [-1, 1]) {
    const a = on(stem, v.u, (x, y) => [x, y]),
      j = s < 0 ? 1 : 1.03,
      p = bez(v.P.map(([x, y], i) => [a[0] + s * x * (i ? j : 1), a[1] + y * j + (s > 0 && i > 1 ? [14, -26, 20][vi] : 0)])),
      t0 = whenAt(v.u) + (s < 0 ? 0 : 0.085);
    vines.push({ v: vine(p, ...v.w), s, t0, dur: [0.86, 0.64, 0.72][vi], f: sideF[s < 0 ? 'left' : 'right'][vi], lv: v.lv, vi });
  }
// free curls: turtle spirals branching from a vine or the stem [host index or -1 for stem, u, angle deg (right side), segments, end mark]
const CURL = [
  [
    0,
    0.58,
    -128,
    [
      [70, 0.004, 0.012],
      [110, 0.02, 0.05],
    ],
    'smallp',
    30,
  ],
  [
    1,
    0.16,
    40,
    [
      [60, 0.006, 0.012],
      [100, 0.02, 0.055],
    ],
    'small',
    22,
  ],
  [
    2,
    0.34,
    50,
    [
      [70, 0.008, 0.014],
      [130, 0.02, 0.06],
    ],
    'berry',
    38,
  ],
  [
    2,
    0.72,
    88,
    [
      [70, -0.004, -0.01],
      [120, -0.018, -0.055],
    ],
    'smallp',
    26,
  ],
  [
    -1,
    0.52,
    -28,
    [
      [80, -0.004, -0.012],
      [110, -0.02, -0.055],
    ],
    'small',
    28,
  ],
];
const curls = [];
const id = (x, y) => [x, y];
for (const [h, u, a, seg, m, r] of CURL)
  for (const s of [-1, 1]) {
    const host = h < 0 ? null : vines[h * 2 + (s < 0 ? 0 : 1)],
      o = on(host ? host.v : stem, u, id),
      p = turtle(0, 0, a * D, seg).map(([x, y]) => [o[0] + s * x, o[1] + y]);
    curls.push({
      v: vine(p, 8, 4),
      host,
      u,
      s,
      m,
      r,
      t0: host ? host.t0 + host.dur * u * 0.8 : whenAt(u) + 0.1 + (s > 0 ? 0.07 : 0),
      dur: 0.5,
      o,
    });
  }
const base = [
  [-150, 34, 'tulip', 44, -1.95],
  [156, 30, 'pome', 46, -1.2],
]; // two tulips from the seed
const tul = base.map(([x, y, k, r, a], i) => ({
  v: vine(bez([SEED, [540 + x * 0.5, 1836], [540 + x * 1.0, 1830], [540 + x * 1.05, 1700 + i * 10]]), 11, 6),
  f: [k, r],
  t0: 0.5 + i * 0.1,
  dur: 0.6,
  s: Math.sign(x),
}));
// ---- wind: idle sway, the bird's push when it opens, the gust of the beat
const bend = (x, y) => {
  const t = K.t,
    h = clamp((1800 - y) / 900) + Math.abs(x - 540) / 900,
    dx = x - 540,
    dy = y - 1000,
    d = Math.hypot(dx, dy) || 1,
    q = t - T.wave - d / 1900,
    a =
      ring(q, 1.2, 2.5) * 74 * Math.min(1, d / 380) * clamp((1840 - y) / 200) +
      ring(t - T.wings - 0.15 - d / 2600, 1.2, 4) * 13 * clamp((1840 - y) / 300);
  const sw = 6 * h;
  return [
    x + (dx / d) * a * 0.5 + Math.sin(t * 1.8 + y * 0.004 + x * 0.002) * sw,
    y + a * (0.35 + (0.5 * Math.abs(dx)) / 480) + Math.cos(t * 1.5 + x * 0.006) * sw * 0.5,
  ];
};
const gust = (x, y) => {
  const d = Math.hypot(x - 540, y - 1000);
  K.gu = ring(K.t - T.wave - d / 1900 - 0.03, 1.3, 2.5) * 1.15 + ring(K.t - T.wings - 0.2 - d / 2600, 1.3, 4) * 0.18;
  K.gd = Math.atan2(y - 1000, x - 540);
};
const put = (x, y, a, s, f) => {
  K.ph = phase(x, y);
  gust(x, y);
  at(x, y, 0, 1, () => {
    const q = K.gu,
      w = K.gd,
      c = K.c;
    c.rotate(w);
    c.scale(1 - 0.24 * Math.abs(q), 1 + 0.05 * q);
    c.rotate(-w);
    at(0, 0, a, s, f);
  });
}; // a flower head turns away from the wind
// ---- ghost ornament of the ground, painted once in two values
const ghost = [0, 1].map((day) => {
  const g = document.createElement('canvas'),
    S = 1.1;
  g.width = 1400 * S;
  g.height = 2300 * S;
  const x = g.getContext('2d');
  x.scale(S, S);
  x.translate(160, 160);
  x.translate(540, 0);
  x.scale(1.42, 1.42);
  x.translate(-540, 0);
  const old = K.c;
  K.c = x;
  K.t = 0;
  K.ph = -9;
  K.px = 1;
  K.gu = 0;
  const tone = day
    ? [
        [98, 8, 22],
        [116, 13, 24],
      ]
    : [
        [27, 22, 41],
        [34, 19, 38],
      ];
  for (const s of [-1, 1])
    for (let r = 0; r < 5; r++) {
      K.mono = tone[r % 2];
      const X = (q) => 540 + s * q,
        y = -40 + r * 330,
        v = vine(
          turtle(X(0), y + 246, s > 0 ? -0.5 : Math.PI + 0.5, [
            [250, s * -0.0005, s * -0.004],
            [250, s * -0.007, s * -0.012],
            [250, s * -0.016, s * -0.045],
          ]),
          16,
          8,
        );
      drawVine(v, 1, id, 'leaf', 'leaf');
      for (const [u, k, L, q] of [
        [0.16, 'saw', 130, 1],
        [0.3, 'lobe', 120, -1],
        [0.46, 'fern', 140, 1],
        [0.6, 'brush', 110, -1],
        [0.74, 'heart', 80, 1],
      ]) {
        const p = on(v, u, id);
        at(p[0], p[1], p[2] + q * s * 0.9, 1, () => LF[k](L, 1, q * s));
      }
      const e = on(v, 1, id);
      at(e[0], e[1], 0, 1, () => F[['sun', 'daisy', 'corn'][r % 3]](74, 9));
    }
  K.mono = null;
  K.c = old;
  return g;
});
function ground(t, cam) {
  const p = 0.9;
  c.fillStyle = C('ink', 0, 1, 0);
  c.fillRect(-2000, -2000, 5000, 6000);
  const ox = (cam.x - 540) * (1 - p),
    oy = (cam.y - 960) * (1 - p),
    img = (i) => {
      for (const n of LOOK.tall ? [0] : [-1, 0, 1]) c.drawImage(ghost[i], ox - 160 + n * 1400, oy - 160, 1400, 2300);
    };
  img(0);
  const R = frontR(t);
  if (R <= 0) return;
  const scal = (r, n, dep, rot) => {
    c.beginPath();
    for (let i = 0; i <= n * 6; i++) {
      const a = (i / (n * 6)) * TAU + rot,
        q = r + dep * Math.abs(Math.sin((i / 6) * Math.PI)) * Math.min(1, r / 200);
      c.lineTo(WAVE.x + Math.cos(a) * q, WAVE.y + Math.sin(a) * q);
    }
    c.closePath();
  };
  // cut-paper rings, each slower than the one in front
  const spin = t * 0.5;
  for (const [lag, n, dep, col, day] of [
    [0, 40, 30, 'gold', 0],
    [22, 40, 30, 'cream', 0],
    [58, 34, 40, 'mari', 0],
    [120, 30, 48, 'pink', 0],
    [190, 26, 58, 'red', 0],
    [285, 22, 66, 'crim', 0],
  ]) {
    const r = R - lag * Math.min(1, R / 500);
    if (r > 4 && r < 2100 + lag) {
      scal(r, n, dep, spin * (lag % 4 ? 1 : -1));
      c.fillStyle = C(col, 0, 1, day);
      c.fill();
    }
  }
  const r = R - 400 * Math.min(1, R / 560);
  if (r > 4) {
    c.save();
    scal(r, 20, 74, -spin);
    c.fillStyle = 'rgb(126,14,28)';
    c.fill();
    c.clip();
    img(1);
    const g = c.createRadialGradient(540, 780, 120, 540, 960, 1150);
    g.addColorStop(0, 'rgba(60,2,14,.62)');
    g.addColorStop(0.32, 'rgba(90,4,18,.2)');
    g.addColorStop(0.62, 'rgba(190,34,30,.20)');
    g.addColorStop(1, 'rgba(40,0,10,.55)');
    c.fillStyle = g;
    c.fillRect(-1600, -300, 4280, 2600);
    c.restore();
  }
}
const roots = [-1, 1].flatMap((s) =>
  [
    [1.2, 13, 0.044],
    [0.75, 22, 0.03],
  ].map(([a, L, k]) =>
    vine(
      turtle(540, 1800, Math.PI / 2 - s * a, [
        [L * 2, s * -0.004, s * k * 0.5],
        [L * 3.4, s * k * 0.8, s * k * 2.6],
      ]),
      8,
      3,
    ),
  ),
);
function seed(t) {
  K.ph = 0;
  for (const [i, r] of roots.entries()) drawVine(r, ss(0, 1, (t - 0.3 - i * 0.04) / 0.6), bend, 'gold', 'mari');
  const beat = Math.exp(-(((t - 0.02) / 0.06) ** 2)) * 0.16,
    sq = keys(t, [
      [0, 0],
      [0.09, 0.0],
      [0.17, 1],
      [0.23, -1.1, 'o'],
      [0.42, 0],
    ]),
    r = 25 * (1 + beat + 0.02 * Math.sin(t * 9));
  put(...SEED, 0, 1, () => {
    // rings of gold stitches pulse out of the seed; roots
    const c = K.c,
      gat = keys(t, [
        [0, 1.06],
        [0.06, 1.1, 's'],
        [0.19, 0.74, 's'],
        [0.3, 1.2, 'o'],
        [0.55, 1],
      ]);
    const o = 0.62 + 0.38 * ss(0, 0.3, t);
    for (let k = 0; k < 3; k++) {
      const out = k ? 1 - ss(0.9 - k * 0.1, 1.4 - k * 0.1, t) : 1;
      if (out <= 0) continue;
      const R0 = gat * 44 + gat * k * 27 + 9 * Math.exp(-t * 5) * Math.sin(t * 26 - k * 1.3);
      c.fillStyle = C(['cream', 'mari', 'gold'][k]);
      const n = 14 + k * 8;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + k * 0.2 + t * 0.25 * (k % 2 ? -1 : 1);
        dot(
          Math.cos(a) * R0 * (0.9 + 0.1 * o),
          Math.sin(a) * R0 * (0.9 + 0.1 * o),
          (4.2 - k * 0.7) * out * (1 + 0.35 * Math.sin(t * 20 - k * 1.6) * Math.exp(-t * 3)),
        );
      }
    }
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + TAU / 24,
        L = (1 - ss(0.6, 1.1, t)) * 24 + 4 * Math.sin(t * 20 - 1.2) * Math.exp(-t * 3);
      petal({
        x: Math.cos(a) * 118 * gat,
        y: Math.sin(a) * 118 * gat,
        a,
        L,
        W: 10,
        pr: PR.comma,
        c1: i % 2 ? 'crim' : 'turq',
        edge: 0,
        seed: i,
      });
      const a2 = a + TAU / 24,
        k2 = L / 24;
      petal({
        x: Math.cos(a2) * 136 * gat,
        y: Math.sin(a2) * 136 * gat,
        a: a2,
        L: 36 * k2,
        W: 15,
        b: 0.3,
        pr: PR.leaf,
        c1: 'leafD',
        c2: 'leaf',
        vein: 'gold',
        edge: 0,
        seed: i,
      });
    }
    c.save();
    c.scale(1 + sq * 0.2, 1 - sq * 0.2);
    blob(0, 0, r * 1.16, 'wine');
    blob(0, 0, r, 'red');
    c.strokeStyle = C('mari');
    c.lineWidth = 3.4;
    c.lineCap = 'round';
    c.beginPath();
    c.arc(0, 0, r * 0.68, 0.5, 2.3);
    c.stroke();
    petal({ x: -r * 0.55, y: -r * 0.1, a: -1.1, L: r * 0.95, W: r * 0.3, b: 0.9, pr: PR.comma, c1: 'cream', edge: 0 });
    c.restore();
  });
}
function bud(t, front) {
  // the crown flower on top of the stem: side view, petals drop open in pairs
  const e = on(stem, Math.min(1, grow(t)), bend);
  if (t < T.bud - 0.45) return;
  const sw = pop(t - T.bud + 0.4, 1.5, 6),
    hold = keys(t, [
      [T.bud + 0.1, 0],
      [T.open - 0.1, 1, 's'],
      [T.open, 1.25],
      [T.open + 0.1, 0, 'o'],
    ]);
  put(e[0], e[1] + 6, 0, sw, () => {
    const op = (i, d = 0) => pop(t - T.open - i * 0.035 - d, 1.3, 5.2);
    const one = (i, s, span, L, Wd, cl, y, curl, d) => {
      const k = op(Math.abs(i), d),
        a = -Math.PI / 2 + (0.1 * i + s * 0) * (1 - k) + i * span * k;
      petal({
        x: i * 5,
        y,
        a,
        L: L * (0.82 + 0.18 * k + hold * 0.04),
        W: Wd * (1 + hold * 0.16),
        b: curl * Math.sign(i) * k * (Math.abs(i) > 0.4 ? 1 : 0) + (1 - k) * -i * 0.1,
        ...cl,
        seed: 20 + ((i * 3) | 0),
        d: Math.abs(i) * 0.06,
      });
    };
    if (!front) {
      for (const i of [-4, 4, -3, 3, -2, 2, -1, 1, 0])
        one(i, 1, 0.37, 178, 84, { c1: 'cr1', c2: i % 2 ? 'cr2' : 'crim', pr: PR.fat, vein: 'wine' }, 0, 0.34, 0);
    } else {
      for (const i of [-3, 3, -2, 2, -1, 1])
        one(i, 1, 0.5, 138, 76, { c1: i % 2 ? 'cr2' : 'cr3', c2: i % 2 ? 'cr3' : 'cr2', pr: PR.fat, vein: 'cr1' }, 16, 0.5, 0.05);
      one(0, 1, 0, 104, 82, { c1: 'cr1', c2: 'cr2', c3: 'cream', pr: PR.fat }, 20, 0, 0.08);
      for (const i of [-1.6, 1.6, -0.75, 0.75, 0]) {
        const k = op(Math.abs(i), 0.1);
        petal({
          x: i * 6,
          y: 30,
          a: -Math.PI / 2 + i * (0.34 + 0.52 * k),
          L: 82 - Math.abs(i) * 6,
          W: 34,
          b: i * 0.4 * k,
          c1: 'leaf',
          c2: 'leafD',
          pr: PR.point,
          vein: 'gold',
          seed: 9 + i,
        });
      }
      blob(0, 34, 15, 'leafD');
      for (let i = -2; i <= 2; i++) blob(i * 11, 30 - Math.abs(i) * 3, 4, 'cream');
    }
  });
}
// when the bud bursts, stitches of gold fly up where the tail will later open
function rays(t) {
  const q = (t - T.open + 0.04) / 0.95;
  if (q <= 0 || q >= 1) return;
  const c = K.c;
  for (let i = 0; i < 13; i++) {
    const a = (i - 6) * 14.5 * D,
      L = 880 - 34 * Math.abs(i - 6) * 2;
    for (let k = 0; k < 24; k++) {
      const u = k / 24,
        head = 1.25 * (1 - (1 - q) ** 2.4),
        al = ss(0, 0.05, head - u) * (1 - ss(0.16, 0.62, head - u)) * (1 - ss(0.6, 1, q));
      if (al <= 0.02) continue;
      const r = 120 + u * L;
      c.fillStyle = C(k % 3 ? 'gold' : i % 2 ? 'mari' : 'cream');
      const x = 540 + Math.sin(a) * r * 0.72,
        y = 1150 - Math.cos(a) * r;
      if (k % 6 === 5)
        petal({
          x,
          y,
          a: Math.atan2(-Math.cos(a), Math.sin(a) * 0.72),
          L: 34 * al,
          W: 13,
          pr: PR.drop,
          c1: i % 2 ? 'red' : 'turq',
          edge: 0,
        });
      else dot(x, y, (k % 3 ? 3.6 : 5.4) * al);
    }
  }
}
const camAt = (t) => ({
  x: 540,
  y:
    keys(t, [
      [0, 1762],
      [0.2, 1770],
      [0.66, 1490, 's'],
      [1.14, 1190, 's'],
      [1.6, 1160],
      [2.36, 962, 's'],
      [T.crouch, 960],
      [T.slam, 975, 's'],
      [T.slam + 0.16, 945, 'o'],
      [T.proud + 0.1, 960],
      [5, 960],
    ]) + (T.slam + 0.16 < t ? 0 : 0),
  s: keys(t, [
    [0, 2.62],
    [0.2, 2.5],
    [0.62, 1.62, 's'],
    [1.06, 1.09, 's'],
    [1.6, 1.085],
    [2.45, 1.0, 's'],
    [T.crouch, 1.012],
    [T.slam, 1.055, 's'],
    [T.slam + 0.14, 0.975, 'o'],
    [T.proud + 0.15, 1.0],
    [5, 1.022],
  ]),
  r: Math.sin(t * 1.1 + 0.6) * 0.006 * (1 - ss(2, 3, t)),
});
const birdAt = (t) => [
  544 + Math.sin(t * 1.3) * 3,
  1034 +
    keys(t, [
      [T.crouch, 0],
      [T.crouch + 0.24, 20],
      [T.slam, 24],
      [T.slam + 0.2, -46, 'o'],
      [T.proud + 0.1, 4],
      [T.proud + 0.4, -4],
      [5, -4],
    ]),
];
function draw(t) {
  K.t = t;
  const cam = camAt(t);
  K.gu = 0;
  K.gd = 0;
  K.px = cam.s;
  K.ph = -9;
  c.setTransform(SS, 0, 0, SS, 0, 0);
  c.translate(W / 2, H / 2);
  c.rotate(cam.r);
  c.scale(cam.s * VIEW, cam.s * VIEW);
  c.translate(-cam.x, -cam.y);
  ground(t, cam);
  const B = birdAt(t);
  K.birdS = keys(t, [
    [T.rise, 0.5],
    [T.rise + 0.5, 1, 'o'],
  ]);
  const bird = (f) => {
    c.save();
    c.translate(...B);
    c.scale(K.birdS, K.birdS);
    K.gu = 0;
    f();
    c.restore();
  };
  K.gu = 0;
  tail(t, B);
  halo(t, B);
  smear(t, B);
  if (!LOOK.tall)
    for (const s of [-1, 1]) {
      const late = Math.max(0, t - 0.3);
      c.save();
      c.translate(s * 1010, 30);
      K.wave = (x, y) => phase(x + s * 1010, y);
      K.ph = -9;
      plant(late);
      bud(late, 0);
      bud(late, 1);
      seed(late);
      c.restore();
    }
  K.wave = phase;
  plant(t);
  rays(t);
  bud(t, 0);
  bird(() => {
    wings(t, B, -1);
    body(t, B);
    wings(t, B, 1);
  });
  bud(t, 1);
  seed(t);
  return { ...cam, s: cam.s * VIEW };
}
function plant(t) {
  for (const q of tul) {
    const g = ss(0, 1, (t - q.t0) / q.dur);
    K.ph = 0;
    drawVine(q.v, g, bend);
    if (g > 0.3)
      for (const [u, k, L, s] of [
        [0.45, 'brush', 92, 1],
        [0.7, 'brush', 70, -1],
      ]) {
        if (g > u) {
          const p = on(q.v, u, bend);
          put(p[0], p[1], p[2] + s * 0.55, 1, () => LF[k](L, pop(t - q.t0 - q.dur * u - 0.05), -s));
        }
      }
    if (g > 0.8) {
      const p = on(q.v, 1, bend);
      put(p[0], p[1], p[2], 1, () => F[q.f[0]](q.f[1], t - q.t0 - q.dur * 0.82));
    }
  }
  for (const q of curls) {
    const g = 1 - Math.pow(1 - clamp((t - q.t0) / q.dur), 2);
    if (g <= 0) continue;
    const h = q.host ? on(q.host.v, q.u, bend) : on(stem, q.u, bend),
      dx = h[0] - q.o[0],
      dy = h[1] - q.o[1];
    const bb = (x, y) => {
      const e = bend(x, y),
        z = bend(q.o[0], q.o[1]);
      return [e[0] + h[0] - z[0], e[1] + h[1] - z[1]];
    };
    K.ph = 0;
    drawVine(q.v, g, bb, 'leafD', 'leaf');
    const p = on(q.v, 1, bb);
    if (g > 0.85) put(p[0], p[1], p[2], 1, () => F[q.m](q.r, t - q.t0 - q.dur * 0.6));
  }
  K.ph = 0;
  drawVine(stem, grow(t), bend);
  for (const q of vines) {
    const g = 1 - Math.pow(1 - clamp((t - q.t0) / q.dur), 2.2);
    if (g <= 0) continue;
    K.ph = 0;
    drawVine(q.v, g, bend);
    for (const [u, k, L, s] of q.lv) {
      const tb = q.t0 + q.dur * (1 - Math.pow(1 - u, 1 / 2.2)) + 0.02,
        kk = pop(t - tb, 1.6, 6.5);
      if (kk > 0) {
        const p = on(q.v, u, bend),
          sd = s * q.s;
        put(p[0], p[1], p[2] + sd * (0.95 - 0.35 * Math.min(1, kk)), 1, () => LF[k](L, kk, -sd));
      }
    }
  }
  for (const u of [0.27, 0.56, 0.88])
    for (const s of [-1, 1]) {
      const tb = whenAt(u) + (s > 0 ? 0.07 : 0.02),
        kk = pop(t - tb, 1.6, 6.5);
      if (kk > 0) {
        const p = on(stem, u, bend);
        put(p[0], p[1], -Math.PI / 2 + s * (1.5 - 0.75 * Math.min(1, kk)), 1, () =>
          LF[u > 0.8 ? 'brush' : u > 0.5 ? 'fern' : 'saw']([104, 96, 74][u > 0.8 ? 2 : u > 0.5 ? 1 : 0], kk, s),
        );
      }
    }
  for (const q of vines) {
    const tb = q.t0 + q.dur * (q.vi ? 0.62 : 0.74),
      g = t - tb;
    if (g <= 0) continue;
    const p = on(q.v, Math.min(1, 1 - Math.pow(1 - clamp((t - q.t0) / q.dur), 2.2)), bend),
      sc = keys(g, [
        [0, 0.3],
        [0.3, 1, 'o'],
      ]);
    put(p[0], p[1], 0.15 * q.s + 0.1 * Math.sin(t * 1.4 + q.vi) + (1 - Math.min(1, g * 2)) * 0.5 * q.s, sc, () =>
      F[q.f[0]](q.f[1], g),
    );
  }
}
window.draw = (t) => post(draw(t), t);
