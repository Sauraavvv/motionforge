// A crane that starts folded like a claw of foam and opens in the air. +x forward, wings along z.
import { lerp, clamp, sstep } from './util.js';
export const BEAT = 2.05; // wing beats per second
export function crane(B, id, ph, f, glide = 0) {
  B.id = id;
  const set = (ink, band, w = 2.6, bw = 1.6) => {
    B.ink = ink;
    B.band = band;
    B.w = w * B.ws;
    B.bw = bw * B.ws * B.ws;
    B.kind = 2;
  };
  const W = [0, 0, 0, 0],
    dk = [clamp(f * 1.6 - 0.5) * 0.97, 0, 0, 0];
  // quick strong downstroke, slower recovery; elbow and hand arrive late
  const wv = (p) => {
      p = ((p % 1) + 1) % 1;
      return p < 0.42 ? Math.cos((p / 0.42) * Math.PI) : -Math.cos(((p - 0.42) / 0.58) * Math.PI);
    },
    a0 = wv(ph),
    a1 = wv(ph - 0.1),
    a2 = wv(ph - 0.19),
    am = 1 - 0.6 * glide,
    bob = -0.055 * wv(ph - 0.22) * f;
  const nk = f,
    y = bob;
  set(W, 0, 2.8);
  B.tube(
    [
      [-0.5, y + 0.02, 0, 0.012],
      [-0.4, y + 0.015, 0, 0.055],
      [-0.24, y - 0.01, 0, 0.105],
      [-0.02, y - 0.02, 0, 0.125],
      [0.18, y, 0, 0.1],
      [0.3, y + 0.025, 0, 0.062],
      [0.4, y + 0.05, 0, 0.04],
    ],
    9,
  );
  const nx = lerp(0.45, 1, nk),
    N = [
      [0.38, 0.045, 0.044],
      [0.52, 0.085, 0.032],
      [0.66, 0.1, 0.028],
      [0.78, 0.105, 0.028],
    ].map(([x, h, r]) => [0.38 + (x - 0.38) * nx, y + h + (1 - nk) * (x - 0.38) * 0.9, 0, r]);
  set(dk, 1, 2.6);
  B.tube(N, 7);
  const e = N[3];
  set(W, 2, 2.4);
  B.tube(
    [
      [e[0] - 0.01, e[1], 0, 0.028],
      [e[0] + 0.045, e[1] + 0.006, 0, 0.042],
      [e[0] + 0.1, e[1] + 0.002, 0, 0.022],
    ],
    7,
  );
  set([0, clamp(f * 2 - 0.8), 0, 0], 3, 2);
  B.tube(
    [
      [e[0] + 0.015, e[1] + 0.034, 0, 0.012],
      [e[0] + 0.05, e[1] + 0.044, 0, 0.024],
      [e[0] + 0.085, e[1] + 0.026, 0, 0.01],
    ],
    6,
  );
  set([0.3 * f, 0, 0.5 * f, 0], 4, 1.8);
  B.tube(
    [
      [e[0] + 0.09, e[1], 0, 0.017],
      [e[0] + 0.25, e[1] - 0.018, 0, 0.003],
    ],
    5,
  );
  set(dk, 5, 1.6);
  for (const s of [-1, 1])
    B.tube(
      [
        [-0.34, y - 0.03, s * 0.035, 0.014],
        [-0.62, y - 0.02 - 0.03 * a1, s * 0.03, 0.01],
        [-0.9 * lerp(0.6, 1, f), y - 0.035 - 0.05 * a2, s * 0.03, 0.008],
      ],
      4,
    );
  for (const s of [-1, 1]) {
    const th = [0.1 + 0.62 * a0 * am, 0.04 + 0.66 * a1 * am, -0.02 + 0.74 * a2 * am].map((v, i) => lerp(1.25 + 0.1 * i, v, f)),
      up = clamp((a0 - a1) * -1.2 + 0.15),
      psi = [lerp(-0.2, -0.2, f), lerp(1.1, 0.16 + 0.25 * up, f), lerp(1.45, 0.34 + 0.45 * up, f)],
      len = [0.24, 0.4, 0.24].map((l) => l * lerp(0.55, 1, f));
    const P = [[0.13, y + 0.05, s * 0.07]],
      D = [],
      C = [];
    for (let i = 0; i < 3; i++) {
      const q = psi[i],
        a = th[i];
      D.push([-Math.sin(q), Math.cos(q) * Math.sin(a), s * Math.cos(q) * Math.cos(a)]);
      C.push([-Math.cos(q), -Math.sin(q) * Math.sin(a), -s * Math.sin(q) * Math.cos(a)]);
      const p = P[i];
      P.push(p.map((v, k) => v + D[i][k] * len[i]));
    }
    const quill = (p, d, side, l, w) => {
      const b = B.n;
      for (let i = 0; i <= 5; i++) {
        const x = i / 5,
          ww = w * Math.sqrt(Math.max(0, 1 - Math.pow(x, 3.2))) * (0.75 + 0.25 * Math.min(1, x * 3)),
          c = [0, 1, 2].map((k) => p[k] + d[k] * l * x);
        c[1] += 0.05 * x * x * -a2 * f;
        B.v(c[0] - side[0] * ww, c[1] - side[1] * ww, c[2] - side[2] * ww, x, 0);
        B.v(c[0] + side[0] * ww, c[1] + side[1] * ww, c[2] + side[2] * ww, x, 1);
      }
      B.grid(b, 6, 2);
    };
    const on = (i, x) => P[i].map((v, k) => lerp(v, P[i + 1][k], x)),
      mixn = (a, b, x) => {
        const v = a.map((q, k) => lerp(q, b[k], x)),
          l = Math.hypot(...v) || 1;
        return v.map((q) => q / l);
      },
      fl = lerp(0.55, 1, f);
    for (let i = 0; i < 10; i++) {
      const x = i / 9,
        seg = x < 0.38 ? 0 : 1,
        p = seg ? on(1, (x - 0.38) / 0.62) : on(0, x / 0.38),
        c = mixn(C[0], C[1], x),
        d = D[seg];
      p[1] -= 0.016;
      set(x > 0.97 ? W : dk, 20 + i);
      quill(p, c, d, (0.33 + 0.05 * Math.sin(x * 3.14)) * fl, 0.047 * fl);
    } // secondaries, dark
    for (let i = 0; i < 8; i++) {
      const x = i / 7,
        p = on(2, x),
        d = mixn(C[2], D[2], 0.1 + 0.84 * x),
        sd = mixn(
          D[2],
          C[2].map((v) => -v),
          0.1 + 0.84 * x,
        );
      set(W, 40 + i, 2.6, 1.7);
      quill(p, d, sd, (0.42 + 0.2 * Math.sin(0.5 + x * 2.2)) * fl, 0.046 * fl);
    } // primaries, spread like fingers
    set(W, 60, 2.8, 1.7);
    const b = B.n;
    for (let i = 0; i < 4; i++) {
      const c = C[Math.min(2, i)],
        w = [0.23, 0.21, 0.17, 0.05][i] * fl,
        p = P[i];
      for (const [k, h] of [
        [-0.035, 0],
        [0.1, 0.022],
        [1, 0.006],
      ])
        B.v(
          p[0] + c[0] * (k < 0 ? k : w * k),
          p[1] + c[1] * (k < 0 ? k : w * k) + h,
          p[2] + c[2] * (k < 0 ? k : w * k),
          i / 3,
          k,
        );
    }
    B.grid(b, 4, 3);
  } // coverts
}
