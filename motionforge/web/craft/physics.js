/* MotionForge's own small physics. Balls fall, bump, pile up and roll, in a flat world or a deep one.
   A picture may be asked for in any order, so nothing is worked out while it is drawn. The whole course of events runs once, in equal small
   steps and without chance, and is kept on a tape. The tape then tells where everything is at any moment.
   Steps are short and each one first moves the balls, then pushes them apart, and takes the speed from where they really went. That keeps a
   heap at rest, where springs would tremble. */
export function world(o = {}) {
  const set = { rate: 240, keep: 60, turns: 1, gravity: [0, -9.8, 0], bounce: .35, rub: .25, drag: .02, flat: false, rest: .04, loud: .6, ...o };
  const balls = [], planes = [], bars = [], posts = [];
  const self = {
    set, balls,
    /* at and v are [x, y, z]. Before born and after gone a ball does not exist. */
    ball(b) { balls.push({ v: [0, 0, 0], r: .1, born: 0, gone: 1e9, ...b }); return balls.length - 1; },
    /* Everything stays on the side that the normal points to. far may be a function of time, for a floor that moves. */
    plane(normal, far, more = {}) { planes.push({ normal, far, from: 0, till: 1e9, ...more }); return self; },
    /* A round stick between two points of a flat world, and a round pin. */
    bar(a, b, r = .05, more = {}) { bars.push({ a, b, r, from: 0, till: 1e9, ...more }); return self; },
    post(at, r, more = {}) { posts.push({ at, r, from: 0, till: 1e9, ...more }); return self; },
    run(seconds) {
      const n = balls.length, D = 3, dt = 1 / set.rate, steps = Math.ceil(seconds * set.rate), skip = Math.max(1, Math.round(set.rate / set.keep)), kept = Math.floor(steps / skip) + 2;
      const p = new Float64Array(n * D), q = new Float64Array(n * D), v = new Float64Array(n * D), was = new Float64Array(n * D), r = Float64Array.from(balls, (b) => b.r), w = Float64Array.from(balls, (b) => 1 / (b.mass ?? (set.flat ? b.r * b.r : b.r ** 3))), roll = new Float64Array(n), alive = new Uint8Array(n);
      balls.forEach((b, i) => { for (let k = 0; k < D; k++) { p[i * D + k] = b.at[k] ?? 0; v[i * D + k] = b.v[k] ?? 0; } });
      const cell = 2.02 * r.reduce((a, b) => Math.max(a, b), .001), size = 1 << Math.max(8, Math.ceil(Math.log2(n * 2 + 1))), start = new Int32Array(size + 1), list = new Int32Array(n), cx = new Int32Array(n), cy = new Int32Array(n), cz = new Int32Array(n), slot = new Int32Array(n);
      const hash = (a, b, c) => (Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791)) & size - 1;
      const tape = new Float32Array(kept * n * 4), events = [], hits = []; let shots = 0;
      const save = () => { for (let i = 0; i < n; i++) { const a = (shots * n + i) * 4; tape[a] = p[i * D]; tape[a + 1] = p[i * D + 1]; tape[a + 2] = p[i * D + 2]; tape[a + 3] = roll[i]; } shots++; };
      /* Push apart along (x, y, z), which has length 1. other < 0 is something that never moves. */
      const push = (i, j, x, y, z, deep, how) => {
        const a = w[i], b = j < 0 ? 0 : w[j], s = deep / (a + b), I = i * D, J = j * D; p[I] += x * s * a; p[I + 1] += y * s * a; p[I + 2] += z * s * a; if (j >= 0) { p[J] -= x * s * b; p[J + 1] -= y * s * b; p[J + 2] -= z * s * b; }
        hits.push(i, j, x, y, z, deep, how?.bounce ?? set.bounce, how?.speed ?? 0);
      };
      save();
      for (let s = 0; s < steps; s++) {
        const t = s * dt, hold = 1 - set.drag * dt; hits.length = 0;
        for (let i = 0; i < n; i++) {
          const b = balls[i], I = i * D; alive[i] = t >= b.born && t < b.gone ? 1 : 0; if (!alive[i]) { q[I] = p[I]; q[I + 1] = p[I + 1]; q[I + 2] = p[I + 2]; continue; }
          for (let k = 0; k < D; k++) { v[I + k] = (v[I + k] + set.gravity[k] * (b.weight ?? 1) * dt) * hold; was[I + k] = v[I + k]; q[I + k] = p[I + k]; p[I + k] += v[I + k] * dt; } if (set.flat) p[I + 2] = b.at[2] ?? 0;
        }
        /* Sort the balls into boxes, so that each is compared with its neighbors only. */
        start.fill(0); for (let i = 0; i < n; i++) { cx[i] = Math.floor(p[i * D] / cell); cy[i] = Math.floor(p[i * D + 1] / cell); cz[i] = set.flat ? 0 : Math.floor(p[i * D + 2] / cell); slot[i] = hash(cx[i], cy[i], cz[i]); if (alive[i]) start[slot[i]]++; }
        for (let i = 1; i <= size; i++) start[i] += start[i - 1]; for (let i = n - 1; i >= 0; i--) if (alive[i]) list[--start[slot[i]]] = i;
        for (let turn = 0; turn < set.turns; turn++) {
          if (!set.ghosts) for (let i = 0; i < n; i++) {
            if (!alive[i]) continue; const I = i * D;
            for (let dz = set.flat ? 0 : -1; dz <= (set.flat ? 0 : 1); dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
              const a = cx[i] + dx, b = cy[i] + dy, c = cz[i] + dz, h = hash(a, b, c);
              for (let k = start[h], end = start[h + 1]; k < end; k++) { const j = list[k]; if (j <= i || cx[j] !== a || cy[j] !== b || cz[j] !== c) continue; const J = j * D, x = p[I] - p[J], y = p[I + 1] - p[J + 1], z = set.flat ? 0 : p[I + 2] - p[J + 2], R = r[i] + r[j], d2 = x * x + y * y + z * z; if (d2 >= R * R || d2 < 1e-12) continue; const d = Math.sqrt(d2); push(i, j, x / d, y / d, z / d, R - d); }
            }
          }
          for (let i = 0; i < n; i++) {
            if (!alive[i]) continue; const I = i * D;
            for (const f of posts) { if (t < f.from || t >= f.till) continue; const x = p[I] - f.at[0], y = p[I + 1] - f.at[1], z = set.flat ? 0 : p[I + 2] - (f.at[2] ?? 0), R = r[i] + f.r, d2 = x * x + y * y + z * z; if (d2 < R * R && d2 > 1e-12) { const d = Math.sqrt(d2); push(i, -1, x / d, y / d, z / d, R - d, f); } }
            for (const f of bars) { if (t < f.from || t >= f.till) continue; const ax = f.a[0], ay = f.a[1], bx = f.b[0] - ax, by = f.b[1] - ay, k = Math.min(1, Math.max(0, ((p[I] - ax) * bx + (p[I + 1] - ay) * by) / (bx * bx + by * by))), x = p[I] - ax - bx * k, y = p[I + 1] - ay - by * k, R = r[i] + f.r, d2 = x * x + y * y; if (d2 < R * R && d2 > 1e-12) { const d = Math.sqrt(d2); push(i, -1, x / d, y / d, 0, R - d, f); } }
            for (const f of planes) { if (t < f.from || t >= f.till || (f.only && !f.only(i))) continue; const far = typeof f.far === 'function' ? f.far(t) : f.far, [x, y, z] = f.normal, d = p[I] * x + p[I + 1] * y + p[I + 2] * z - far - r[i]; if (d < 0) push(i, -1, x, y, z, -d, f); }
          }
        }
        for (let i = 0; i < n; i++) if (alive[i]) for (let k = 0; k < D; k++) v[i * D + k] = (p[i * D + k] - q[i * D + k]) / dt;
        for (let h = 0; h < hits.length; h += 8) {
          const i = hits[h], j = hits[h + 1], x = hits[h + 2], y = hits[h + 3], z = hits[h + 4], deep = hits[h + 5], e = hits[h + 6], I = i * D, J = j * D, a = w[i], b = j < 0 ? 0 : w[j], of = (u, k) => u[I + k] - (j < 0 ? 0 : u[J + k]);
          const before = of(was, 0) * x + of(was, 1) * y + of(was, 2) * z, now = of(v, 0) * x + of(v, 1) * y + of(v, 2) * z; let give = 0;  /* Being pushed apart is no reason to fly off. */
          if (now > 0) give = -now; if (before < -set.loud) { give = Math.max(give, -e * before - now); if (events.length < 60000) events.push({ t, i, j, speed: -before, at: [p[I], p[I + 1], p[I + 2]] }); }
          const sx = of(v, 0) - now * x, sy = of(v, 1) - now * y, sz = of(v, 2) - now * z, slip = Math.sqrt(sx * sx + sy * sy + sz * sz), grip = slip > 1e-9 ? Math.min(1, set.rub * deep / dt / slip) : 0;
          const X = (x * give - sx * grip) / (a + b), Y = (y * give - sy * grip) / (a + b), Z = (z * give - sz * grip) / (a + b); v[I] += X * a; v[I + 1] += Y * a; v[I + 2] += Z * a; if (j >= 0) { v[J] -= X * b; v[J + 1] -= Y * b; v[J + 2] -= Z * b; }
        }
        for (let i = 0; i < n; i++) { if (!alive[i]) continue; const I = i * D, go = Math.hypot(v[I], v[I + 1], v[I + 2]); roll[i] += go / r[i] * dt; if (go < set.rest) for (let k = 0; k < D; k++) p[I + k] = q[I + k] + (p[I + k] - q[I + k]) * .2; }
        if ((s + 1) % skip === 0) save();
      }
      const every = skip * dt, last = shots - 1;
      return { events, seconds, count: n,
        /* Where ball i is at a moment, and how far it has rolled, written into out = [x, y, z, angle]. */
        at(i, t, out = [0, 0, 0, 0]) { const f = Math.min(last, Math.max(0, t / every)), a = Math.floor(f), k = f - a, A = (a * n + i) * 4, B = (Math.min(last, a + 1) * n + i) * 4; for (let c = 0; c < 4; c++) out[c] = tape[A + c] + (tape[B + c] - tape[A + c]) * k; return out; },
        there: (i, t) => t >= balls[i].born && t < balls[i].gone };
    },
  };
  return self;
}
/* Tries one beginning after the other until the story ends when it should. good returns true for a course that fits. */
export function search(make, good, most = 400) { let best = null, near = 1e9; for (let i = 0; i < most; i++) { const run = make(i), miss = good(run); if (miss < near) { near = miss; best = run; } if (miss <= 0) break; } return best; }
