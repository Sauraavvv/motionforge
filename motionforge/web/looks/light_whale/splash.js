// v2 impact splash: water made of light. A curling film thrown from the real outline of the falling body (each station fires when it touches),
// a rim that breaks into beaded ligaments, droplets on curved ballistic arcs, an off-centre plume, dense spray at the base. All motion = launch velocity + gravity + drag.
import { L, HD, T_IMPACT, FLUKE, ss, norm } from './rig.js';
import { body } from './geo.js';
let q = 4242;
const R = () => {
  q = (q + 0x6d2b79f5) | 0;
  let t = Math.imul(q ^ (q >>> 15), 1 | q);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}; // own generator: the shared one must stay in step with v1
const mix = (a, b, k) => a + (b - a) * k,
  gau = () => (R() + R() + R() - 1.5) * 0.82,
  H = (x, y) => {
    const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
const vn = (x, y) => {
  const i = Math.floor(x),
    j = Math.floor(y),
    f = x - i,
    g = y - j,
    u = f * f * (3 - 2 * f),
    v = g * g * (3 - 2 * g);
  return mix(mix(H(i, j), H(i + 1, j), u), mix(H(i, j + 1), H(i + 1, j + 1), u), v);
};
const fb = (x, y) => vn(x, y) * 0.55 + vn(x * 2.1 + 7, y * 2.1 + 3) * 0.3 + vn(x * 4.3 + 1, y * 4.3 + 9) * 0.15;
export function splash(pose) {
  const PX = [-HD[2], 0, HD[0]],
    O = [],
    st = (s, sg) => {
      const r = Math.abs(body(s, Math.PI / 2)[2]);
      let t = 2.9;
      while (t < 3.2 && pose.skin(0, s, 0, 0, t)[1] > 0.75 * r) t += 0.004;
      t = Math.max(2.975, t);
      const c = pose.skin(0, s, 0, 0, t);
      return { c, r, t, sg };
    };
  for (let i = 0; i <= 150; i++) {
    const a = st(mix(0.74, 0.07, i / 150), 1);
    O.push({ p: [a.c[0] + PX[0] * a.r, a.c[2] + PX[2] * a.r], n: [PX[0], PX[2]], t: a.t, r: a.r });
  }
  {
    const a = st(0.07, 1);
    for (let i = 1; i < 40; i++) {
      const f = Math.PI / 2 - (i / 40) * Math.PI,
        n = [HD[0] * Math.cos(f) + PX[0] * Math.sin(f), HD[2] * Math.cos(f) + PX[2] * Math.sin(f)];
      O.push({ p: [a.c[0] + n[0] * a.r, a.c[2] + n[1] * a.r], n, t: a.t, r: a.r });
    }
  }
  for (let i = 0; i <= 150; i++) {
    const a = st(mix(0.07, 0.74, i / 150), -1);
    O.push({ p: [a.c[0] - PX[0] * a.r, a.c[2] - PX[2] * a.r], n: [-PX[0], -PX[2]], t: a.t, r: a.r });
  }
  let ell = 0;
  O.forEach((o, i) => {
    if (i) ell += Math.hypot(o.p[0] - O[i - 1].p[0], o.p[1] - O[i - 1].p[1]);
    o.l = ell;
  });
  const at = (l) => {
    l = Math.min(ell - 1e-4, Math.max(0, l));
    let a = 0,
      b = O.length - 1;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      O[m].l <= l ? (a = m) : (b = m);
    }
    const f = (l - O[a].l) / Math.max(1e-6, O[b].l - O[a].l),
      g = (x, y) => mix(x, y, f),
      A = O[a],
      B = O[b],
      nn = norm([g(A.n[0], B.n[0]), 0, g(A.n[1], B.n[1])]);
    return { p: [g(A.p[0], B.p[0]), g(A.p[1], B.p[1])], n: [nn[0], nn[2]], t: g(A.t, B.t), r: g(A.r, B.r) };
  };
  // film: l = metres along the outline, x = 0 rim (first out) .. 1 foot (last out)
  const DUR = 0.36,
    film = (l, x) => {
      const o = at(l),
        far = 0.5 - 0.5 * (o.n[0] * 0.2 + o.n[1] * 0.98),
        ends = ss(0, 1.6, l) * ss(0, 1.6, ell - l),
        str = (0.35 + 0.65 * (o.r / 1.45) ** 1.3) * mix(0.45, 1, ends),
        big = fb(l * 0.55 + 3, x * 0.7),
        mid = fb(l * 1.7 + 11, x * 1.6),
        wr = fb(l * 2.6, x * 3 + 5) - 0.5,
        wr2 = fb(l * 2.2 + 31, x * 2.6 + 9) - 0.5;
      const vu = mix(5.6, 11.2, far) * str * (0.45 + 0.75 * big + 0.35 * mid) * (1 - 0.8 * x ** 0.75),
        vo = mix(2.9, 3.0, far) * (0.55 + 0.5 * big + 0.3 * mid) * (1 - 0.55 * x),
        T = [-o.n[1], o.n[0]],
        lat = 2.6 * wr2 * (1 - 0.4 * x) + 1.1 * (fb(l * 0.4 + 50, 2) - 0.5);
      return {
        P: [o.p[0] + o.n[0] * (0.25 + x * 1.15), 0.1 * wr, o.p[1] + o.n[1] * (0.25 + x * 1.15)],
        t: o.t + x * DUR,
        v: [o.n[0] * (vo + wr * 1.8) + T[0] * lat, vu * (1 + 0.5 * wr), o.n[1] * (vo + wr * 1.8) + T[1] * lat],
        hole: Math.min(1, fb(l * 1.9 + 70, x * 3.2) * 1.25 - 0.1 + 0.35 * x),
        curl: Math.max(0, 1 - x / 0.22),
        str,
      };
    };
  const pt = [],
    sg = []; // pt: P,tb | v,w | k,curl,hole,streak   sg: P,tb | v,w | Q,tb | u,w | k,curl,hole,bead | lag0,lag1,_,_
  const seg = (a, b, wa, wb, k, bead = 0, l0 = 0, l1 = 0) =>
    sg.push(
      ...a.P,
      a.t,
      ...a.v,
      wa,
      ...b.P,
      b.t,
      ...b.v,
      wb,
      k,
      0.5 * ((a.curl || 0) + (b.curl || 0)),
      a.hole ?? 2,
      bead,
      l0,
      l1,
      0,
      0,
    );
  for (let i = 0; i < 420000; i++) {
    const x = R() ** 1.25,
      f = film(R() * ell, x);
    pt.push(
      ...f.P,
      f.t,
      ...f.v,
      (0.5 + 1.1 * R() ** 3) * (0.55 + 0.45 * f.str) * (1 - ss(0.6, 1, x)),
      1.2,
      f.curl,
      f.hole,
      0.004,
    );
  }
  for (const [x, w] of [
    [0, 2.3],
    [0.008, 1.5],
    [0.02, 1],
    [0.045, 0.6],
    [0.08, 0.7],
    [0.14, 0.4],
    [0.2, 0.5],
    [0.28, 0.3],
    [0.37, 0.4],
    [0.5, 0.3],
    [0.65, 0.3],
  ]) {
    const n = 1500;
    let p = film(0, x);
    for (let i = 1; i <= n; i++) {
      const c = film((i / n) * ell, Math.min(1, x + 0.03 * (vn(i * 0.02, x * 40) - 0.5) * (x > 0.01 ? 1 : 0)));
      seg(p, c, w, w, 1.2);
      p = c;
    }
  }
  // ligaments pulled out of the rim, uneven spacing and length, each a small bundle that beads and snaps
  const tips = [];
  for (let g = 0; g < 3; g++)
    for (let l = 0.3; l < ell - 0.3; l += 0.16 + 0.62 * R() ** 1.7) {
      const x0 = g * 0.045 + R() * 0.02,
        f = film(l, x0),
        len = 0.03 + 0.3 * R() ** 2.4,
        sw = [gau() * 3.2, gau() * 1.6 - 0.8, gau() * 3.2],
        ph = R() * 6.3,
        W = (0.5 + 1.1 * R()) * (g ? 0.6 : 1);
      if (Math.hypot(...f.v) < 2) continue;
      const lig = (s, o) => ({
        P: f.P,
        t: f.t,
        curl: f.curl * (1 - s),
        v: [0, 1, 2].map(
          (a) =>
            f.v[a] * (1 + len * s) + sw[a] * s * s * 1.3 + 0.55 * Math.sin(ph + s * 8 + a * 2) * s ** 0.7 + o[a] * (1 - 0.75 * s),
        ),
      });
      for (let b = 0; b < 6; b++) {
        const o = [gau() * 0.16, gau() * 0.16, gau() * 0.16];
        let p = lig(0, o);
        for (let j = 1; j <= 18; j++) {
          const c = lig(j / 18, o);
          seg(
            p,
            c,
            W * (1 - (0.45 * j) / 18),
            W * (1 - (0.45 * j) / 18),
            1.2 - (0.15 * j) / 18,
            3 + b * 1.7 + j * (1 + 0.12 * b),
          );
          p = c;
        }
      }
      tips.push(lig(1, [0, 0, 0]));
    }
  // droplets: arcs = curved trails along the real path, then fine spray
  const arc = (d, w, k, len, n) => {
    for (let j = 0; j < n; j++)
      seg(d, d, w * (1 - j / n) ** 1.4, w * (1 - (j + 1) / n) ** 1.4, k, 0, (len * j) / n, (len * (j + 1)) / n);
  };
  const drop = (x, sp) => {
    const f = film(R() * ell, x),
      m = 0.55 + 0.65 * R() ** 1.6;
    return {
      P: f.P,
      t: f.t + R() * 0.05,
      v: [f.v[0] * m + gau() * sp, f.v[1] * (m + 0.12 * gau()) + gau() * sp * 0.6, f.v[2] * m + gau() * sp],
    };
  };
  for (const d of tips)
    for (let i = 0; i < 4; i++)
      arc(
        { ...d, v: d.v.map((a) => a * (1 + 0.1 * i + 0.06 * R()) + gau() * 0.25) },
        1.5 * (0.4 + R()),
        1.1 + 0.5 * R(),
        0.12 + 0.1 * R(),
        7,
      );
  for (let i = 0; i < 2600; i++) arc(drop(R() ** 2 * 0.3, 1.5), 0.25 + 1.5 * R() ** 4, 0.9 + 1.3 * R(), 0.08 + 0.16 * R(), 7);
  for (let i = 0; i < 90000; i++) {
    const d = drop(R() ** 1.6 * 0.6, 1.7);
    pt.push(...d.P, d.t, ...d.v, 0.25 + 2.6 * R() ** 5, 1.2 + 1.8 * R(), 0, 2, 0.014);
  }
  // plume where the chest hit: off centre, leaning away, made of jets of different speed
  {
    const o = at(ell * 0.66),
      c0 = pose.skin(0, 0.27, 0, 0, T_IMPACT),
      B = [mix(c0[0], o.p[0], 0.75), mix(c0[2], o.p[1], 0.75)],
      lean = [o.n[0] * 0.9 + HD[0] * 0.8, o.n[1] * 0.9 + HD[2] * 0.8];
    for (let j = 0; j < 64; j++) {
      const a = R() * 6.283,
        rr = Math.sqrt(R()),
        dx = Math.cos(a) * rr,
        dz = Math.sin(a) * rr,
        sp = (23 - 10 * rr) * (0.55 + 0.5 * R()),
        w = 0.4 + 1.1 * R() ** 2,
        t0 = T_IMPACT + 0.02 + 0.1 * R(),
        ph = R() * 9,
        k = 1.35 + 0.35 * R();
      const jet = (x, o) => ({
        P: [B[0] + dx * 0.55, 0, B[1] + dz * 0.45],
        t: t0 + x * 0.22,
        hole: 2,
        v: [
          lean[0] * (0.8 + 0.5 * x) + dx * 2.9 + 0.9 * (vn(x * 5 + ph, 1) - 0.5) + o[0],
          sp * (1 - 0.72 * x ** 0.8) * (1 + 0.1 * (vn(x * 9 + ph, 5) - 0.5)),
          lean[1] * (0.8 + 0.5 * x) + dz * 2.9 + 0.9 * (vn(x * 5 + ph, 8) - 0.5) + o[2],
        ],
      });
      for (let b = 0; b < 5; b++) {
        const o = [gau() * 0.55, 0, gau() * 0.55];
        let p = jet(0, o);
        for (let i = 1; i <= 22; i++) {
          const c = jet(i / 22, o);
          seg(p, c, w * 0.55 * (1 - (0.5 * i) / 22), w * 0.55 * (1 - (0.5 * i) / 22), k, 3 + i);
          p = c;
        }
      }
      for (let i = 0; i < 1700; i++) {
        const f = jet(R() ** 1.3, [gau() * 1.1, 0, gau() * 1.1]),
          m = 0.8 + 0.4 * R();
        pt.push(
          ...f.P,
          f.t,
          f.v[0] * m,
          f.v[1] * m + gau() * 0.8,
          f.v[2] * m,
          (0.3 + 1.6 * R() ** 4) * w * 0.9,
          k + R() * 0.9,
          0,
          2,
          0.01,
        );
      }
      for (let i = 0; i < 9; i++) {
        const f = jet(R() * 0.4, [gau() * 1.3, 0, gau() * 1.3]);
        arc({ ...f, v: [f.v[0], f.v[1] * (0.85 + 0.3 * R()), f.v[2]] }, w * (0.4 + R()), k * 0.85, 0.09 + 0.12 * R(), 7);
      }
    }
  }
  // churned spray hugging the foot of the splash while the cavity opens
  for (let i = 0; i < 170000; i++) {
    const o = at(R() * ell),
      a = R() ** 1.4 * 0.72,
      out = 0.3 + a * 2.7 + gau() * 0.4,
      s = (0.4 + (0.6 * o.r) / 1.45) * (1 - 0.55 * a);
    pt.push(
      o.p[0] + o.n[0] * out,
      0.35 * R() ** 2,
      o.p[1] + o.n[1] * out,
      o.t + a,
      o.n[0] * (0.4 + 1.5 * R()) + gau() * 1.1,
      (0.5 + 4.6 * R() ** 2.4) * s,
      o.n[1] * (0.4 + 1.5 * R()) + gau() * 1.1,
      0.25 + 0.9 * R() ** 3,
      1.9 + 1.3 * R(),
      0,
      2,
      0.01,
    );
  }
  // small collar of spray where the tail stock lifts out
  for (let i = 0; i < 26000; i++) {
    const a = R() * 6.283,
      t = 3.93 + 0.5 * R() ** 1.5,
      r = 0.5 + 0.5 * R();
    pt.push(
      FLUKE[0] + Math.cos(a) * r * 1.2,
      -0.05,
      FLUKE[2] + Math.sin(a) * r * 0.6,
      t,
      Math.cos(a) * (0.3 + R()) + gau() * 0.4,
      0.5 + 3 * R() ** 2.2,
      Math.sin(a) * (0.3 + R()) + gau() * 0.4,
      0.25 + 0.8 * R() ** 3,
      1.4,
      0,
      2,
      0.01,
    );
  }
  const out = { pt: new Float32Array(pt), np: pt.length / 12, sg: new Float32Array(sg), ns: sg.length / 24 };
  if (out.pt.some((x) => !Number.isFinite(x)) || out.sg.some((x) => !Number.isFinite(x))) throw new Error('splash has NaN');
  return out;
}
