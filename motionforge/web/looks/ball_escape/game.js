/* The whole game of ball_escape, worked out before the first picture. The music reads the same list of bounces. */
import { dice } from '/craft/moves.js';
export const RATE = 960, KEEP = 96;
export function play(P, number, seconds) {
  const d = dice(number * 7919 + 17), n = P.names.length, G = 620, R = 26, all = P.rings, rings = Array.from({ length: all }, (_, i) => ({ r: 160 + i * (325 / Math.max(1, all - 1)), a: d() * 6.283, w: (i % 2 ? -1 : 1) * (.75 + d() * .75) * (1 - i * .035), gap: .40 - i * .012, broken: 1e9, by: -1 }));
  const b = Array.from({ length: n }, (_, i) => { const a = d() * 6.283, q = 6.283 * i / n; return { x: Math.cos(q) * (n > 1 ? 62 : 0), y: Math.sin(q) * (n > 1 ? 62 : 0), u: Math.cos(a) * 520, v: Math.sin(a) * 520, out: 1e9 }; });
  const steps = Math.round(seconds * RATE), tape = new Float32Array((Math.floor(steps / (RATE / KEEP)) + 2) * n * 2), hits = []; let kept = 0, won = -1, when = 1e9; const save = () => { for (const q of b) { tape[kept++] = q.x; tape[kept++] = q.y; } }; save();
  for (let s = 0; s < steps; s++) {
    const t = s / RATE, dt = 1 / RATE; b.forEach((q) => { q.v += G * dt; q.x += q.u * dt; q.y += q.v * dt; });
    for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) { const A = b[i], B = b[j], x = A.x - B.x, y = A.y - B.y, e = Math.hypot(x, y); if (e < 2 * R && e > 0) { const X = x / e, Y = y / e, k = (A.u - B.u) * X + (A.v - B.v) * Y, o = (2 * R - e) / 2; A.x += X * o; A.y += Y * o; B.x -= X * o; B.y -= Y * o; if (k < 0) { A.u -= k * X; A.v -= k * Y; B.u += k * X; B.v += k * Y; hits.push({ t, i, j, x: B.x + X * R, y: B.y + Y * R, ring: -1 }); } } }
    for (const [k, g] of rings.entries()) {
      if (t >= g.broken) continue; const turn = g.a + g.w * t;
      b.forEach((q, i) => {
        const e = Math.hypot(q.x, q.y); if (e < g.r - R - 5 || e > g.r + R) return; const a = Math.atan2(q.y, q.x), off = Math.abs(((a - turn) % 6.283185 + 9.424778) % 6.283185 - Math.PI);
        if (off < g.gap) { if (e > g.r && t < g.broken) { g.broken = t; g.by = i; hits.push({ t, i, x: q.x, y: q.y, ring: k, broke: true }); if (k === all - 1) { won = i; when = t; } } return; }
        if (e < g.r) { const X = q.x / e, Y = q.y / e, o = q.u * X + q.v * Y; q.x = X * (g.r - R - 5); q.y = Y * (g.r - R - 5); if (o > 0) { q.u -= 2 * o * X; q.v -= 2 * o * Y; const spin = g.w * 60; q.u -= Y * spin; q.v += X * spin; const v = Math.hypot(q.u, q.v), want = 760 + 26 * rings.filter((z) => t >= z.broken).length, c = v < want ? 1.05 : v > want * 1.35 ? .95 : 1; q.u *= c; q.v *= c; hits.push({ t, i, x: X * g.r, y: Y * g.r, ring: k, a }); } }
      });
    }
    if ((s + 1) % (RATE / KEEP) === 0) save();
  }
  return { rings, hits, won, when, n, at(i, t) { const f = Math.max(0, Math.min(kept / n / 2 - 1.001, t * KEEP)), a = Math.floor(f), k = f - a, A = (a * n + i) * 2, B = A + n * 2; return [tape[A] + (tape[B] - tape[A]) * k, tape[A + 1] + (tape[B + 1] - tape[A + 1]) * k]; } };
}
/* Plays one game after the other until one ends at the right moment, with rings that fall all along the way. */
export function fair(P) {
  const goal = P.seconds - 2.1; let best, near = 1e9;
  for (let i = 0; i < 260; i++) {
    const g = play(P, P.round * 1000 + i, P.seconds + 1.5); if (g.won < 0) continue; const times = g.rings.map((q) => q.broken).sort((a, b) => a - b); let gap = times[0] - goal * .3; for (let k = 1; k < times.length; k++) gap = Math.max(gap, times[k] - times[k - 1] - goal * .34);
    const miss = Math.abs(g.when - goal) + Math.max(0, gap) * .7 + (new Set(g.rings.map((q) => q.by)).size < Math.min(2, g.n) ? 2 : 0); if (miss < near) { near = miss; best = g; } if (miss < .22) break;
  }
  return best;
}
