// flowers, leaves, vines. g = seconds since birth: rings open one after another. r = radius
import { K, C, PR, TAU, D, hash, clamp, lerp, pop, ss, petal, blade, dot, blob, at, flipW } from './kit.js';
const rosette = (n, r0, L, W, g, o, rot = 0, st = 0.012) => {
  for (let i = 0; i < n; i++) {
    const k = pop(g - ((i * 5) % n) * st, 1.6, 7.5);
    if (k <= 0) continue;
    const a = rot + (i / n) * TAU + (hash(i, n) - 0.5) * 0.07,
      j = 0.94 + 0.12 * hash(i, n + 7);
    petal({
      ...o,
      x: Math.cos(a) * r0 * k,
      y: Math.sin(a) * r0 * k,
      a: a + (1 - k) * 0.9,
      L: L * k * j,
      W: W * (0.4 + 0.6 * k),
      seed: i + n * 13,
      d: (o.d || 0) + hash(i, 3) * 0.22,
    });
  }
};
const dots = (n, r, s, g, col, rot = 0) => {
  K.c.fillStyle = C(col);
  for (let i = 0; i < n; i++) {
    const k = pop(g - i * 0.008),
      a = rot + (i / n) * TAU;
    dot(Math.cos(a) * r, Math.sin(a) * r, s * Math.max(0, k));
  }
};
const disc = (r, g, col, sh) => {
  const k = pop(g);
  if (k > 0) blob(0, 0, r * k, col, sh);
};
export const F = {
  // 1 Lowicz rose: discs of cut paper, each ring its own colour
  rose(r, g) {
    disc(r * 0.62, g, 'crim', -0.35);
    rosette(11, r * 0.36, r * 0.64, r * 0.46, g, { c1: 'crim', c2: 'red', pr: PR.fat, vein: 'wine' });
    rosette(9, r * 0.2, r * 0.52, r * 0.4, g - 0.11, { c1: 'pink', c2: 'cream', pr: PR.fat, in2: 0.4, d: 0.1 }, 0.2);
    rosette(8, r * 0.08, r * 0.4, r * 0.3, g - 0.22, { c1: 'red', c2: 'mari', pr: PR.fat, d: 0.2 }, 0.1);
    disc(r * 0.2, g - 0.3, 'mari');
    dots(8, r * 0.135, r * 0.028, g - 0.36, 'crim');
    disc(r * 0.07, g - 0.36, 'crim');
  },
  // 2 Zalipie daisy: loaded comma strokes
  daisy(r, g) {
    rosette(17, r * 0.2, r * 0.8, r * 0.25, g, { c1: 'cream', c2: 'pink', pr: PR.comma, in2: 0.5 });
    rosette(17, r * 0.16, r * 0.42, r * 0.12, g - 0.12, { c1: 'crim', pr: PR.comma, d: 0.15 }, TAU / 34);
    disc(r * 0.27, g - 0.18, 'mari');
    disc(r * 0.17, g - 0.24, 'red');
    dots(12, r * 0.22, r * 0.024, g - 0.28, 'wine');
    dots(6, r * 0.1, r * 0.026, g - 0.32, 'cream');
  },
  // 3 marigold / sunflower: pointed double ring, latticed heart
  sun(r, g) {
    rosette(16, r * 0.3, r * 0.7, r * 0.26, g, { c1: 'mari', c2: 'red', pr: PR.point, in2: 0.45 });
    rosette(16, r * 0.26, r * 0.5, r * 0.2, g - 0.1, { c1: 'red', c2: 'mari', pr: PR.point, d: 0.12 }, TAU / 32);
    const k = pop(g - 0.2);
    if (k <= 0) return;
    disc(r * 0.37, g - 0.2, 'wine');
    const c = K.c;
    c.save();
    c.beginPath();
    c.arc(0, 0, r * 0.33 * k, 0, TAU);
    c.clip();
    c.strokeStyle = C('gold');
    c.lineWidth = r * 0.018;
    for (let i = -4; i <= 4; i++)
      for (const s of [1, -1]) {
        c.beginPath();
        c.moveTo(i * r * 0.09 - s * r * 0.4, -r * 0.4);
        c.lineTo(i * r * 0.09 + s * r * 0.4, r * 0.4);
        c.stroke();
      }
    c.restore();
    dots(15, r * 0.37, r * 0.03, g - 0.26, 'cream');
    disc(r * 0.08, g - 0.3, 'turq');
  },
  // 4 poppy: five big silk petals, black blotches, seed crown
  poppy(r, g) {
    rosette(5, r * 0.05, r * 0.95, r * 1.02, g, { c1: 'pop2', c2: 'pop1', pr: PR.fat, in2: 0.8 }, -0.3, 0.03);
    rosette(5, r * 0.04, r * 0.74, r * 0.74, g - 0.12, { c1: 'pop1', c2: 'pop2', pr: PR.fat, in2: 0.5, d: 0.1 }, 0.33, 0.03);
    rosette(5, r * 0.12, r * 0.3, r * 0.2, g - 0.2, { c1: 'ink', pr: PR.drop, d: 0.2 }, 0.33);
    disc(r * 0.22, g - 0.25, 'ink');
    disc(r * 0.16, g - 0.28, 'turq');
    rosette(8, 0, r * 0.15, r * 0.04, g - 0.3, { c1: 'ink', pr: PR.comma });
    dots(18, r * 0.3, r * 0.02, g - 0.3, 'gold');
  },
  // 5 cornflower: toothed trumpets
  corn(r, g) {
    rosette(10, r * 0.18, r * 0.7, r * 0.4, g, { c1: 'turq', c2: 'cream', pr: PR.wedge, teeth: 4, in2: 0.22 });
    rosette(9, r * 0.1, r * 0.42, r * 0.26, g - 0.12, { c1: 'leafD', c2: 'turq', pr: PR.wedge, teeth: 3, d: 0.1 }, 0.3);
    disc(r * 0.2, g - 0.22, 'crim');
    rosette(9, 0, r * 0.3, r * 0.06, g - 0.26, { c1: 'pink', pr: PR.comma }, 0.1);
    disc(r * 0.08, g - 0.3, 'mari');
  },
  // 6 tulip from the side; points to +x like every stem end
  tulip(r, g) {
    const k = pop(g),
      o = ss(0, 0.5, g);
    for (const s of [-1, 1])
      petal({
        a: s * 0.62 * o * k,
        x: -r * 0.5,
        L: r * 1.5 * k,
        W: r * 0.62,
        b: -s * 0.5,
        c1: 'crim',
        c2: 'red',
        pr: PR.leaf,
        seed: 3 + s,
        vein: 'mari',
      });
    for (const s of [-1, 1])
      petal({
        a: s * 0.27 * o,
        x: -r * 0.5,
        L: r * 1.42 * pop(g - 0.07),
        W: r * 0.56,
        b: -s * 0.15,
        c1: 'pink',
        c2: 'cream',
        pr: PR.point,
        seed: 7 + s,
        in2: 0.5,
        d: 0.1,
      });
    petal({
      x: -r * 0.5,
      L: r * 1.22 * pop(g - 0.13),
      W: r * 0.66,
      c1: 'red',
      c2: 'mari',
      c3: 'wine',
      pr: PR.point,
      seed: 9,
      d: 0.2,
    });
    rosette(3, 0, 0, 0, -1, {});
    for (let i = -1; i <= 1; i++)
      blob(r * (1.18 - 0.1 * Math.abs(i)) * pop(g - 0.2), i * r * 0.42 * k, r * 0.06 * pop(g - 0.25), 'gold');
    petal({ x: -r * 0.62, a: 0.8, L: r * 0.5 * k, W: r * 0.2, c1: 'leaf', pr: PR.point });
    petal({ x: -r * 0.62, a: -0.8, L: r * 0.5 * k, W: r * 0.2, c1: 'leaf', pr: PR.point });
  },
  // 7 pomegranate: netted belly, toothed crown
  pome(r, g) {
    const k = pop(g),
      c = K.c;
    for (let i = -2; i <= 2; i++)
      petal({
        x: r * 0.45 * k,
        a: i * 0.32,
        L: r * 0.72 * pop(g - 0.12 - Math.abs(i) * 0.04),
        W: r * 0.3,
        c1: i % 2 ? 'mari' : 'cream',
        c2: i % 2 ? 'red' : 'pink',
        pr: PR.point,
        seed: i + 5,
        b: i * 0.22,
      });
    petal({ x: -r * 0.62 * k, L: r * 1.36 * k, W: r * 1.28 * k, c1: 'crim', c2: 'red', pr: PR.round, in2: 0.82, seed: 11 });
    if (k > 0.5) {
      c.save();
      c.scale(k, k * flipW(K.ph));
      blade(r * 1.1, r * 0.84, 0, PR.round);
      c.translate(0, 0);
      c.restore();
      K.c.fillStyle = C('gold');
      for (let i = 0; i < 4; i++)
        for (let j = 0; j <= (i % 2) + 1; j++) dot(-r * 0.32 + i * r * 0.2, (j - ((i % 2) + 1) / 2) * r * 0.27, r * 0.045 * k);
    }
    petal({ x: -r * 0.7 * k, a: 1.0, L: r * 0.6 * k, W: r * 0.24, c1: 'leaf', pr: PR.point, b: -0.6 });
    petal({ x: -r * 0.7 * k, a: -1.0, L: r * 0.6 * k, W: r * 0.24, c1: 'leaf', pr: PR.point, b: 0.6 });
  },
  // 8 forget-me-not
  small(r, g) {
    rosette(5, r * 0.12, r * 0.85, r * 0.72, g, { c1: 'turq', c2: 'cream', pr: PR.fat, in2: 0.4 }, 0.3);
    disc(r * 0.26, g - 0.1, 'mari');
    disc(r * 0.1, g - 0.14, 'crim');
  },
  smallp(r, g) {
    rosette(6, r * 0.12, r * 0.85, r * 0.62, g, { c1: 'pink', c2: 'crim', pr: PR.fat, in2: 0.4 }, 0.3);
    disc(r * 0.26, g - 0.1, 'mari');
    disc(r * 0.1, g - 0.14, 'wine');
  },
  berry(r, g) {
    for (let i = 0; i < 5; i++) {
      const a = (i - 2) * 0.5,
        k = pop(g - i * 0.03),
        R = r * (1 - 0.12 * Math.abs(i - 2));
      K.c.strokeStyle = C('leaf');
      K.c.lineWidth = r * 0.07;
      K.c.beginPath();
      K.c.moveTo(-r * 0.4, 0);
      K.c.quadraticCurveTo(r * 0.1, Math.sin(a) * R * 0.3, Math.cos(a) * R * k, Math.sin(a) * R * k);
      K.c.stroke();
      blob(Math.cos(a) * R * k, Math.sin(a) * R * k, r * 0.2 * k, i % 2 ? 'red' : 'crim');
      blob(Math.cos(a) * R * k - r * 0.06, Math.sin(a) * R * k - r * 0.06, r * 0.055 * k, 'cream');
    }
  },
};
export const LF = {
  // two-tone brush leaf
  brush(L, k, s) {
    petal({ L: L * k, W: L * 0.36, b: s * 0.5, c1: 'leaf', c2: 'leafD', pr: PR.leaf, in2: 0.5, vein: 'gold', seed: L | 0 });
  },
  // Lowicz saw-tooth leaf
  saw(L, k, s) {
    petal({ L: L * k, W: L * 0.44, b: s * 0.45, c1: 'leafD', c2: 'leaf', pr: PR.saw, in2: 0.6, vein: 'cream', seed: L | 0 });
  },
  // fern: paired comma strokes on a rib
  fern(L, k, s) {
    const n = 6;
    for (let i = n; i >= 1; i--) {
      const u = i / n,
        x = u * L * 0.8 * k,
        y = s * u * u * L * 0.16;
      for (const q of [-1, 1])
        petal({
          x,
          y,
          a: q * (1.05 - 0.35 * u) + s * 0.35 * u,
          L: L * 0.4 * (1.1 - 0.6 * u) * clamp(k * 1.6 - u * 0.6, 0, 1.2),
          W: L * 0.1,
          b: -q * 0.5,
          pr: PR.comma,
          c1: i % 2 ? 'leaf' : 'turq',
          seed: i,
        });
    }
    petal({ L: L * k, W: L * 0.045, b: s * 0.4, c1: 'gold', pr: (u) => 1 - u * 0.8, edge: 0 });
  },
  // lobed acanthus
  lobe(L, k, s) {
    petal({ L: L * k, W: L * 0.56, b: s * 0.9, c1: 'leaf', c2: 'mari', pr: PR.lobes, in2: 0.3, vein: 'wine', seed: L | 0 });
  },
  // heart leaf with dots
  heart(L, k, s) {
    for (const q of [-1, 1])
      petal({ a: q * 0.34, L: L * 0.86 * k, W: L * 0.5, b: -q * 0.75, c1: q === s ? 'leaf' : 'leafD', pr: PR.drop, seed: 4 + q });
    petal({ L: L * 0.7 * k, W: L * 0.05, c1: 'cream', pr: (u) => 1 - u * 0.7, edge: 0 });
  },
};
// ---- vines
export const bez = (P, n = 60) => {
  const o = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n,
      v = 1 - u;
    o.push([0, 1].map((k) => v * v * v * P[0][k] + 3 * v * v * u * P[1][k] + 3 * v * u * u * P[2][k] + u * u * u * P[3][k]));
  }
  return o;
};
export const turtle = (x, y, a, segs, st = 4) => {
  const o = [[x, y]];
  for (const [L, k0, k1] of segs) {
    const n = Math.ceil(L / st);
    for (let i = 0; i < n; i++) {
      a += lerp(k0, k1, i / n) * st;
      x += Math.cos(a) * st;
      y += Math.sin(a) * st;
      o.push([x, y]);
    }
  }
  return o;
};
export const mirror = (p) => p.map(([x, y]) => [1080 - x, y]);
export const vine = (p, w0, w1) => {
  const s = [0];
  for (let i = 1; i < p.length; i++) s.push(s[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  return { p, s, L: s[s.length - 1], w0, w1 };
};
export function on(v, u, bend) {
  const q = clamp(u) * v.L;
  let i = 1;
  while (i < v.s.length - 1 && v.s[i] < q) i++;
  const f = (q - v.s[i - 1]) / (v.s[i] - v.s[i - 1] || 1),
    a = bend(...v.p[i - 1]),
    b = bend(...v.p[i]);
  return [lerp(a[0], b[0], f), lerp(a[1], b[1], f), Math.atan2(b[1] - a[1], b[0] - a[0])];
}
export function drawVine(v, g, bend, c1 = 'leafD', c2 = 'leaf', line = 'gold') {
  if (g <= 0) return;
  const c = K.c,
    end = g * v.L,
    tp = Math.min(end, 70 + v.L * 0.12),
    l = [],
    r = [],
    m = [];
  let i = 0;
  const push = (p, q, s) => {
    const a = Math.atan2(q[1] - p[1], q[0] - p[0]),
      w =
        lerp(v.w0, v.w1, s / v.L) *
        Math.pow(clamp((end - s) / tp), 0.55) *
        0.5 *
        (0.35 + 0.65 * g) *
        (1 + 0.1 * Math.sin(s * 0.07)),
      nx = -Math.sin(a),
      ny = Math.cos(a);
    l.push([p[0] + nx * w, p[1] + ny * w]);
    r.push([p[0] - nx * w, p[1] - ny * w]);
    m.push([p[0] - nx * w * 0.35, p[1] - ny * w * 0.35, w]);
  };
  for (; i < v.p.length - 1 && v.s[i] < end; i++) push(bend(...v.p[i]), bend(...v.p[i + 1]), v.s[i]);
  const e = on(v, g, bend);
  if (g <= 1) push([e[0], e[1]], [e[0] + Math.cos(e[2]), e[1] + Math.sin(e[2])], end);
  if (l.length < 2) return;
  const mid = m[m.length >> 1],
    ph = K.ph;
  K.ph = -9;
  let split = m.length; // the wave recolours a vine from the inside point by point
  const seg = (a, b, day) => {
    if (b - a < 1) return;
    K.ph = day ? 9 : -9;
    c.beginPath();
    for (let j = a; j <= b; j++) c.lineTo(...l[j]);
    for (let j = b; j >= a; j--) c.lineTo(...r[j]);
    c.closePath();
    c.fillStyle = C(c1);
    c.fill();
    c.strokeStyle = C(c1, -0.5, 0.6);
    c.lineWidth = 1.2;
    c.stroke();
    c.strokeStyle = C(c2);
    c.lineCap = 'round';
    for (let j = a; j < b; j += 3) {
      const z = Math.min(b, j + 3);
      c.lineWidth = Math.max(0.7, m[j][2] * 0.75);
      c.beginPath();
      for (let q = j; q <= z; q++) c.lineTo(m[q][0], m[q][1]);
      c.stroke();
    }
  };
  const day = m.map((p) => ph > -5 && K.wave(p[0], p[1]) > 0.5);
  let a = 0;
  for (let j = 1; j < m.length; j++)
    if (day[j] !== day[a] || j === m.length - 1) {
      seg(a, j, day[a]);
      a = j;
    }
  K.ph = ph;
}
