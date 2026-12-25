// All times and paths of the film. Used by the picture and by cues.mjs.
import { gallop, POSES, mixPose, mix, clamp, smooth } from './horse.js';
export const STRIDE = 2.15,
  PH0 = 0.333,
  T_END_GALLOP = 2.93,
  T_GATHER = 3.17,
  T_DRIVE = 3.5,
  T_APEX = 3.98,
  BIRDS = 1.42;
export const phase = (t) => PH0 + t * STRIDE;
const N = 601,
  DT = 1 / 120,
  tab = (f) => {
    const a = new Float64Array(N + 1);
    for (let i = 1; i <= N; i++) a[i] = a[i - 1] + f((i - 0.5) * DT) * DT;
    return (t) => {
      const x = clamp(t / DT, 0, N - 0.001),
        i = x | 0;
      return mix(a[i], a[i + 1], x - i);
    };
  };
export const rate = (t) => mix(1, 0.17, smooth(3.5, 4.0, t)); // slow motion for everything that flies
export const clock = tab(rate),
  dist = tab((t) => 900 * rate(t) * mix(1, 0.72, smooth(2.9, 3.2, t) * (1 - smooth(3.3, 3.5, t)))),
  hair = tab((t) => mix(1, 0.27, smooth(3.55, 4.1, t)));
const io = (k) => k * k * (3 - 2 * k),
  out = (k) => 1 - (1 - k) ** 2.2;
export function pose(t) {
  if (t < T_END_GALLOP) return gallop(phase(t));
  const g = gallop(Math.min(phase(t), phase(T_END_GALLOP) + 0.12));
  if (t < T_GATHER) return mixPose(g, POSES.gather, io((t - T_END_GALLOP) / (T_GATHER - T_END_GALLOP)));
  if (t < T_DRIVE) return mixPose(POSES.gather, POSES.drive, clamp((t - T_GATHER - 0.04) / (T_DRIVE - T_GATHER - 0.04)) ** 1.7);
  if (t < T_APEX) return mixPose(POSES.drive, POSES.apex, out((t - T_DRIVE) / (T_APEX - T_DRIVE)));
  return mixPose(POSES.apex, POSES.apex2, 1 - (1 - (t - T_APEX) / 1.1) ** 1.6);
}
export function camera(t) {
  const up = smooth(3.12, 4.15, t),
    push = smooth(3.2, 4.6, t) * 0.8 + 0.2 * smooth(4.2, 5.2, t),
    pre = smooth(0, 2.9, t);
  return {
    hor: mix(1262 - 26 * pre, 1500, up),
    sx: mix(mix(676, 640, pre), 566, up),
    sy: mix(mix(585, 610, pre), 806, up),
    z: mix(1 + 0.05 * pre, 1.36, push),
  };
}
export function horseAt(t) {
  const cam = camera(t),
    S = mix(3.86 + 0.16 * smooth(0, 2.9, t), 4.2, smooth(3.3, 4.4, t)),
    gy = cam.hor + 262,
    k = clamp((t - 3.4) / 1.45),
    jump = 1 - (1 - k) ** 3.1;
  return {
    S,
    x: 536 + 10 * Math.sin(t * 1.9) - 26 * smooth(2.9, 3.2, t) + 34 * smooth(3.3, 4.2, t),
    y: gy - 78 * S - jump * 592 * smooth(3.36, 3.6, t),
    gy,
    jump,
  };
}
