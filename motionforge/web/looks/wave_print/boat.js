// Slender working boat, eight crouching rowers and a helmsman. Local axes: +x bow, +y up, z abeam.
import { lerp, clamp, sstep } from './util.js';
const beam = (x) =>
    0.6 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(x < 0 ? x / 3.1 : x / 3.55), x < 0 ? 3.2 : 2.1)), 0.62) + 0.035,
  keel = (x) => 0.1 * (x / 2.6) ** 2 + 0.95 * Math.max(0, (x - 1.3) / 2.2) ** 2 + 0.22 * Math.max(0, (-x - 1.6) / 1.2) ** 2,
  sheer = (x) => 0.5 + 0.05 * x * x * 0.5 + 1.12 * Math.max(0, (x - 1.0) / 2.4) ** 2 + 0.3 * Math.max(0, (-x - 1.4) / 1.2) ** 2;
export const STROKE = 0.92; // seconds per stroke
export const pull = (t, r) => {
  const p = (((t / STROKE - r * 0.045) % 1) + 1) % 1;
  return p < 0.55
    ? { h: sstep(0, 0.55, p), dip: Math.sin((p / 0.55) * 3.1416) }
    : { h: 1 - sstep(0.55, 1, p), dip: -0.75 * Math.sin(((p - 0.55) / 0.45) * 3.1416) };
};
export function boat(B, t) {
  const NX = 44,
    xs = [...Array(NX + 1)].map((_, i) => lerp(-2.85, 3.5, i / NX));
  let id = 5000;
  const set = (ink, w = 2.2, bw = 1.4, kind = 0, band = 0) => {
    B.ink = ink;
    B.w = w;
    B.bw = bw;
    B.kind = kind;
    B.band = band;
  };
  const strip = (f0, f1) => {
    const b = B.n;
    for (let i = 0; i <= NX; i++) {
      const p = f0(xs[i]),
        q = f1(xs[i]);
      B.v(p[0], p[1], p[2], i / NX, 0);
      B.v(q[0], q[1], q[2], i / NX, 1);
    }
    B.grid(b, NX + 1, 2);
  };
  // clinker planks: three strakes a side, each lapping over the one below
  B.id = id++;
  for (const s of [-1, 1]) {
    const P = (x, f, o) => {
      const b = beam(x),
        k = keel(x),
        h = sheer(x);
      return [x, lerp(k, h, Math.pow(f, 1.5)), s * (b * Math.pow(Math.sin(f * 1.5708), 0.72) + o)];
    };
    [
      [0, 0.42, [0.0, 0, 0.95, 0.35]],
      [0.4, 0.73, [0, 0, 0.82, 0.1]],
      [0.71, 1, [0, 0, 0.62, 0]],
    ].forEach(([a, b, ink], j) => {
      set(ink, 4.2, 2.2, 0, j + (s > 0 ? 4 : 0));
      strip(
        (x) => P(x, a, 0.03 + j * 0.008),
        (x) => P(x, b, 0.045 + j * 0.008),
      );
    });
    set([0.95, 0, 0, 0], 3.6, 2.2, 0, 8);
    strip(
      (x) => {
        const p = P(x, 1, 0.075);
        p[1] += 0.045;
        return p;
      },
      (x) => {
        const p = P(x, 0.93, 0.078);
        return p;
      },
    );
    strip(
      (x) => {
        const p = P(x, 1, 0.075);
        p[1] += 0.045;
        return p;
      },
      (x) => {
        const p = P(x, 1, -0.02);
        p[1] += 0.045;
        return p;
      },
    );
    set([0.12, 0.1, 0.85, 0.3], 2, 1.6, 0, 9);
    strip(
      (x) => {
        const p = P(x, 1, -0.02);
        p[1] += 0.045;
        return p;
      },
      (x) => [x, Math.max(keel(x) + 0.16, lerp(keel(x), sheer(x), 0.35)), s * Math.max(0, beam(x) * 0.72 - 0.03)],
    );
  }
  set([0, 0, 0.45, 0.25], 2, 1.4, 0, 10);
  strip(
    (x) => [x, Math.max(keel(x) + 0.16, lerp(keel(x), sheer(x), 0.35)), -Math.max(0, beam(x) * 0.72 - 0.03)],
    (x) => [x, Math.max(keel(x) + 0.16, lerp(keel(x), sheer(x), 0.35)), Math.max(0, beam(x) * 0.72 - 0.03)],
  );
  set([0, 0.95, 0.0, 0], 3, 2, 0, 11);
  B.id = id++;
  B.tube(
    [
      [3.18, 1.3, 0, 0.1],
      [3.42, 1.62, 0, 0.115],
      [3.62, 1.92, 0, 0.1],
      [3.72, 2.1, 0, 0.05],
    ],
    8,
  ); // painted stem head
  for (const x of [-1.95, -1.05, -0.15, 0.75, 1.65]) {
    B.id = id++;
    set([0, 0, 0.8, 0.3], 1.8);
    B.tube(
      [
        [x, 0.47 + 0.03 * x * x * 0.5, -beam(x), 0.05],
        [x, 0.47 + 0.03 * x * x * 0.5, beam(x), 0.05],
      ],
      6,
    );
  }
  // crew
  const robe = [
    [0.95, 0, 0, 0],
    [0.62, 0, 0, 0],
    [0.95, 0, 0, 0],
    [0.33, 0, 0, 0],
  ];
  for (let r = 0; r < 4; r++)
    for (const s of [-1, 1]) {
      const x = 1.35 - r * 0.9,
        d = lerp(keel(x), sheer(x), 0.35) + 0.16,
        { h, dip } = pull(t, r + (s > 0 ? 0.3 : 0)),
        lean = lerp(-0.62, 0.3, h),
        z = s * 0.27,
        T = 0.56;
      const hip = [x, d + 0.16, z],
        sh = [x + Math.sin(lean) * T, d + 0.18 + Math.cos(lean) * T * 0.92, z * 1.02],
        hand = [x - lerp(0.98, 0.34, h), d + 0.42 - dip * 0.1, z * 1.05],
        ink = robe[(r + (s > 0 ? 1 : 0)) % 4];
      B.id = id++;
      set(ink, 2.8, 1.6, 0, 0);
      B.tube(
        [
          [hip[0] + 0.1, hip[1] - 0.1, z, 0.13],
          [hip[0] + 0.04, hip[1], z, 0.2],
          [lerp(hip[0], sh[0], 0.5) + 0.07, lerp(hip[1], sh[1], 0.52), z, 0.205],
          [sh[0] + 0.03, sh[1] - 0.03, z, 0.19],
          [sh[0] - 0.05, sh[1] + 0.08, z, 0.09],
        ],
        9,
        [0, 0, 1],
        0.95,
      );
      set([0, 0.92, 0, 0], 2, 1.6, 0, 1);
      B.tube(
        [
          [hip[0] + 0.055, hip[1] + 0.05, z, 0.212],
          [hip[0] + 0.065, hip[1] + 0.12, z, 0.216],
        ],
        9,
        [0, 0, 1],
        0.97,
      ); // sash
      B.id = id++;
      set(ink, 2.2);
      B.tube(
        [
          [hip[0], hip[1] - 0.03, z + s * 0.06, 0.12],
          [x - 0.3, d + 0.3, z + s * 0.1, 0.105],
          [x - 0.4, d + 0.08, z + s * 0.09, 0.07],
          [x - 0.52, d + 0.03, z + s * 0.09, 0.05],
        ],
        7,
      );
      B.id = id++;
      set(ink, 2.2);
      const el = [lerp(sh[0], hand[0], 0.45), lerp(sh[1], hand[1], 0.5) - 0.1 * h, z + s * 0.1 * h];
      B.tube(
        [
          [sh[0] - 0.02, sh[1] - 0.02, z + s * 0.1, 0.1],
          [el[0], el[1], el[2] + s * 0.05, 0.085],
        ],
        7,
      );
      set([0, 0.1, 0.28, 0.75], 1.8, 1.4, 0, 1);
      B.tube(
        [
          [el[0], el[1], el[2] + s * 0.05, 0.058],
          [hand[0], hand[1], hand[2], 0.05],
          [hand[0] - 0.06, hand[1], hand[2], 0.045],
        ],
        6,
      );
      const hd = [sh[0] - 0.1 + Math.sin(lean) * 0.1, sh[1] + 0.19, z];
      B.id = id++;
      set([0, 0.1, 0.28, 0.75], 1.8);
      B.tube(
        [
          [hd[0], hd[1] - 0.11, z, 0.05],
          [hd[0], hd[1] - 0.05, z, 0.098],
          [hd[0], hd[1] + 0.04, z, 0.105],
          [hd[0], hd[1] + 0.11, z, 0.05],
        ],
        8,
        [1, 0, 0],
      );
      const ha = lean * 0.55,
        hx = Math.sin(ha),
        hy = Math.cos(ha);
      B.id = id++;
      for (const [a, b, ra, rb, ink2, bd] of [
        [0.02, 0.05, 0.27, 0.275, [0, 0, 0.75, 0.2], 0],
        [0.05, 0.13, 0.272, 0.155, [0, 0, 0.42, 0], 1],
        [0.13, 0.205, 0.155, 0.02, [0, 0, 0.42, 0], 2],
      ]) {
        set(ink2, 2.4, 1.2, 0, bd);
        B.tube(
          [
            [hd[0] + hx * a, hd[1] + hy * a, z, ra],
            [hd[0] + hx * b, hd[1] + hy * b, z, rb],
          ],
          12,
          [hy, -hx, 0],
        );
      } // straw hat
      const pv = [x - 0.56, sheer(x - 0.56) + 0.09, s * (beam(x - 0.56) + 0.03)],
        dx = [pv[0] - hand[0], pv[1] - hand[1], pv[2] - hand[2]],
        L = Math.hypot(...dx),
        u = dx.map((v) => v / L),
        at = (l) => [hand[0] + u[0] * l, hand[1] + u[1] * l, hand[2] + u[2] * l];
      B.id = id++;
      set([0, 0, 0.7, 0.15], 1.7);
      B.tube(
        [
          [...at(-0.1), 0.03],
          [...at(L), 0.034],
          [...at(L + 1.25), 0.032],
          [...at(L + 1.4), 0.075],
          [...at(L + 1.95), 0.085],
          [...at(L + 2.05), 0.04],
        ],
        6,
        [0, 1, 0],
        0.9,
      );
    }
  {
    // helmsman, half risen, leaning on the long sweep
    const sw = Math.sin(t * 2.1) * 0.12,
      x = -2.05,
      d = 0.42;
    B.id = id++;
    set([0.95, 0, 0, 0], 2.8);
    B.tube(
      [
        [x, d - 0.1, 0, 0.16],
        [x - 0.02, d + 0.18, 0, 0.19],
        [x + 0.12, d + 0.55, sw, 0.2],
        [x + 0.24, d + 0.74, sw, 0.17],
        [x + 0.3, d + 0.84, sw, 0.08],
      ],
      9,
      [0, 0, 1],
    );
    set([0, 0.92, 0, 0], 2, 1.6, 0, 1);
    B.tube(
      [
        [x, d + 0.22, 0, 0.2],
        [x + 0.02, d + 0.3, sw * 0.3, 0.206],
      ],
      9,
      [0, 0, 1],
    );
    B.id = id++;
    set([0, 0.1, 0.28, 0.75], 1.8);
    B.tube(
      [
        [x + 0.33, d + 0.86, sw, 0.05],
        [x + 0.35, d + 0.93, sw, 0.1],
        [x + 0.37, d + 1.02, sw, 0.1],
        [x + 0.38, d + 1.09, sw, 0.05],
      ],
      8,
      [1, 0, 0],
    );
    B.id = id++;
    set([0, 0, 0.42, 0], 2.4, 1.2);
    B.tube(
      [
        [x + 0.38, d + 1.04, sw, 0.28],
        [x + 0.39, d + 1.07, sw, 0.28],
        [x + 0.41, d + 1.15, sw, 0.15],
        [x + 0.43, d + 1.22, sw, 0.02],
      ],
      12,
      [1, 0, 0],
    );
    B.id = id++;
    set([0.62, 0, 0, 0], 2.2);
    B.tube(
      [
        [x + 0.16, d + 0.68, sw + 0.17, 0.09],
        [x - 0.04, d + 0.48, sw + 0.28, 0.075],
        [x - 0.26, d + 0.52, 0.16 + sw, 0.05],
      ],
      7,
    );
    B.id = id++;
    set([0, 0, 0.7, 0.15], 2);
    B.tube(
      [
        [x + 0.1, d + 0.72, sw * 1.6 + 0.2, 0.035],
        [x - 0.85, d + 0.22, 0.05, 0.04],
        [x - 1.9, d - 0.3, -sw * 2, 0.04],
        [x - 2.05, d - 0.38, -sw * 2.1, 0.1],
        [x - 2.75, d - 0.72, -sw * 2.8, 0.11],
        [x - 2.85, d - 0.77, -sw * 2.9, 0.05],
      ],
      6,
      [0, 0, 1],
      0.5,
    );
    // pennant: the one red note before the sun
    const px = -2.62;
    B.id = id++;
    set([0, 0, 0.7, 0.15], 1.8);
    B.tube(
      [
        [px, 0.75, 0.24, 0.035],
        [px - 0.1, 1.9, 0.24, 0.03],
        [px - 0.18, 2.95, 0.24, 0.02],
      ],
      6,
      [0, 0, 1],
    );
    B.id = id++;
    const b0 = B.n;
    for (let i = 0; i <= 14; i++)
      for (let j = 0; j <= 3; j++) {
        const u = i / 14,
          y = 2.86 - (j / 3) * 0.52 * (1 - 0.55 * u);
        set([0, 0.95, 0.04, 0], 2.6, 1.6, 0, 0);
        B.v(
          px - 0.17 - u * 1.45,
          y - u * 0.22 + 0.13 * Math.sin(u * 5 - t * 9) * u,
          0.24 + 0.2 * Math.sin(u * 6.5 - t * 10 + 0.5) * u,
          u,
          j / 3,
        );
      }
    B.grid(b0, 15, 4);
  }
}
