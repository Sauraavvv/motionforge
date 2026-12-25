// One connected foam fringe: fingers web into each other at the root and melt into the white cap printed on the wave, in a steady big-small-middle-small rhythm.
import { hash, lerp, clamp, sstep, smoother } from './util.js';
const add = (p, d, s) => [p[0] + d[0] * s, p[1] + d[1] * s, p[2] + d[2] * s],
  mix2 = (a, b, x, y) => [a[0] * x + b[0] * y, a[1] * x + b[1] * y, a[2] * x + b[2] * y];
// frame: F forward, N outer side (the finger curls away from it), S along the lip
function finger(B, C, F, N, S, o, depth, seed, t) {
  const n = [14, 9, 7][depth],
    m = [10, 8, 6][depth],
    base = B.n,
    kids = [],
    { len, r, curl, lift } = o;
  let P = C;
  for (let i = 0; i <= n; i++) {
    const x = i / n,
      ph = lift - curl * Math.pow(x, 1.3) + 0.07 * Math.sin(t * 3.6 - x * 3 + o.ph) * x,
      D0 = mix2(F, N, Math.cos(ph), Math.sin(ph)),
      U = mix2(F, N, -Math.sin(ph), Math.cos(ph)),
      ps = o.hook * Math.pow(x, 1.5),
      D = mix2(D0, S, Math.cos(ps), Math.sin(ps)),
      Q = mix2(S, D0, Math.cos(ps), -Math.sin(ps));
    if (i) P = add(P, D, len / n);
    const rr = r * (Math.pow(1 - x, 0.72) + 0.02),
      web = depth ? 1 : 1 + Math.max(0, o.half / r - 1) * Math.pow(Math.max(0, 1 - x / 0.55), 1.7); // the root flares into its neighbours
    for (let j = 0; j < m; j++) {
      const a = (j / m) * 6.28318,
        c = Math.cos(a) * rr * web,
        s = Math.sin(a) * rr * 0.7;
      B.v(P[0] + Q[0] * c + U[0] * s, P[1] + Q[1] * c + U[1] * s, P[2] + Q[2] * c + U[2] * s, x, j / m);
    }
    for (let k = 0; k < o.kids; k++)
      if (i === Math.round(n * lerp(0.24, 0.66, o.kids > 1 ? k / (o.kids - 1) : 0.5))) kids.push([k, P, D, U, x, rr, Q]);
  }
  B.grid(base, n + 1, m, true);
  for (const [k, p, d, u, x, rr, q] of kids) {
    const yaw = lerp(-lerp(0.5, 0.85, hash(seed, k, depth)), ((k + seed) % 2 ? 1 : -1) * 0.26, o.turn),
      F2 = mix2(d, q, Math.cos(yaw), Math.sin(yaw)),
      S2 = mix2(q, d, Math.cos(yaw), -Math.sin(yaw)); // claws leave on the convex side and hook the same way
    finger(
      B,
      p,
      F2,
      u,
      S2,
      {
        hook: o.hook * 1.35,
        turn: o.turn,
        len: len * lerp(0.52, 0.36, x),
        r: rr * 0.8,
        curl: curl * 1.25,
        lift: lerp(0.35, 0.78, o.turn),
        kids: depth ? 0 : 1,
        ph: o.ph + k,
      },
      depth + 1,
      seed + k * 3 + 1,
      t,
    );
  }
}
export function makeFringe(wave, o) {
  const L = [],
    beat = [1, 0.5, 0.76, 0.42];
  let z = o.z0;
  for (let i = 0; z > o.z1; i++) {
    const b = beat[i % 4];
    L.push({ z, b, i });
    z -= o.step * lerp(0.92, 1.08, hash(i, 5));
  }
  const env = (z, t) => sstep(o.near(t), o.near(t) - 2.4, z) * lerp(1, 0.62, sstep(-1, o.z1, z));
  const root = (z) => {
    const q = wave.at(0.015, z),
      F = [-q.t[0], -q.t[1], 0];
    return { q, F, N: [F[1], -F[0], 0] };
  };
  return (B, t) => {
    const turn = smoother(0.3, 2.9, t); // hooks swing from sideways to under as the camera comes round, so they always show in profile
    B.ink = [0, 0, 0, 0];
    B.id = o.id;
    B.band = 0;
    B.w = 4.4;
    B.bw = 2;
    B.kind = 1;
    B.kind = 1;
    for (const f of L) {
      const { q, F, N } = root(f.z),
        g = env(f.z, t) * sstep(0.05, 0.6, q.c) * o.grow(t, f);
      if (g < 0.24) continue;
      B.w = 4.4 * clamp(g * 1.6, 0.35, 1);
      const yaw = 0.2 + 0.1 * Math.sin(f.i * 2.4),
        S0 = [0, 0, 1],
        F1 = mix2(F, S0, Math.cos(yaw), Math.sin(yaw)),
        S = mix2(S0, F, Math.cos(yaw), -Math.sin(yaw));
      finger(
        B,
        add(add(q.p, F, -0.04), N, -0.13),
        F1,
        N,
        S,
        {
          len: 2.5 * f.b * Math.pow(g, 0.85),
          r: 0.235 * lerp(0.62, 1, f.b) * Math.pow(g, 0.8),
          hook: lerp(-1.25, -0.12, turn),
          turn,
          curl: lerp(1.5, 2.25, g) + 0.15 * Math.sin(f.i * 1.7),
          lift: 0.3,
          kids: f.b > 0.9 ? 3 : f.b > 0.6 ? 2 : 0,
          half: o.step * 0.95 * Math.min(1, g * 1.7),
          ph: -f.z * 0.7,
        },
        0,
        f.i,
        t,
      );
    }
  };
}
