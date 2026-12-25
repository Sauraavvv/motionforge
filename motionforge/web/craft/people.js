/* Toy people for the 3D styles: round limbs, a big head and a face that can act. One person is a tree of joints, and a pose is a plain list
   of angles, so two poses can be blended like two numbers. A person stands about 2 units tall, faces +z, and its left is on +x. */
import { THREE, clamp, mix, matte, mesh, group, ball, turned, pipe } from './film.js';

/* An arm or a leg is [forward, outward, bend, twist] in radians. Zero is hanging down. */
export const REST = { y: 0, x: 0, squash: 0, hip: [0, 0, 0], chest: [0, 0, 0], head: [0, 0, 0], la: [0, .16, .22, 0], ra: [0, .16, .22, 0], ll: [0, .05, 0, 0], rl: [0, .05, 0, 0], open: 0, smile: 1, brow: 0, look: [0, 0], blink: 0, wide: 0, hop: 0, free: 0 };
/* hop lifts the lower foot off the ground. With free the hips stay at their own height y, for falling, sitting and hanging. */
export const pose = (o) => Object.fromEntries(Object.entries({ ...REST, ...o }).map(([k, v]) => [k, REST[k]?.map ? REST[k].map((r, i) => v[i] ?? r) : v]));
export const blend = (a, b, k) => Object.fromEntries(Object.keys(a).map((n) => [n, Array.isArray(a[n]) ? a[n].map((v, i) => mix(v, b[n][i], k)) : mix(a[n], b[n], k)]));
/* The other way round, for a crowd that dances in mirror image */
export const flip = (p) => ({ ...p, x: -p.x, hip: [p.hip[0], -p.hip[1], -p.hip[2]], chest: [p.chest[0], -p.chest[1], -p.chest[2]], head: [p.head[0], -p.head[1], -p.head[2]], la: p.ra, ra: p.la, ll: p.rl, rl: p.ll, look: [-p.look[0], p.look[1]] });
/* One step is half a turn. The body is highest when a leg passes under it. */
export function walking(turn, size = 1) { const s = Math.sin(turn), c = Math.cos(turn); return pose({ y: -Math.abs(s) * .05 * size, hip: [0, s * .10 * size, 0], chest: [.06 * size, -s * .16 * size, 0], la: [-s * .75 * size, .14, .35 + Math.max(0, -s) * .5 * size, 0], ra: [s * .75 * size, .14, .35 + Math.max(0, s) * .5 * size, 0], ll: [s * .62 * size, .03, Math.max(0, c) * 1.05 * size, 0], rl: [-s * .62 * size, .03, Math.max(0, -c) * 1.05 * size, 0] }); }

const capsule = (r, len, n) => { const g = new THREE.CapsuleGeometry(r, len, Math.max(2, n >> 2), n); g.translate(0, -len / 2, 0); return g; };
const shapes = new Map(), shape = (key, make) => { if (!shapes.has(key)) shapes.set(key, make()); return shapes.get(key); };

/* A face that can act, for people and for anything else that should have one. It is about .5 wide and looks along +z. */
export function visage(face, c) {
  const { S } = c;
  const white = S('#fffdf8'), black = S('#1c1418'), eye = [1, -1].map((s) => { const g = group([s * .118, .045, 0], face); mesh(shape('w', () => { const q = new THREE.SphereGeometry(.082, 18, 14); q.scale(1, 1.12, .55); return q; }), white, [0, 0, 0], g); const p = mesh(shape('p', () => { const q = new THREE.SphereGeometry(.045, 14, 12); q.scale(1, 1.1, .5); return q; }), black, [0, 0, .034], g); const lid = mesh(shape('li', () => { const q = new THREE.TorusGeometry(.07, .014, 6, 18, Math.PI * .8); q.rotateZ(Math.PI * 1.1); return q; }), black, [0, .035, .02], g); return { g, p, lid }; });
  const brow = [1, -1].map((s) => mesh(shape('br', () => { const q = new THREE.CapsuleGeometry(.018, .10, 4, 8); q.rotateZ(Math.PI / 2); return q; }), S(c.hair), [s * .12, .185, .012], face));
  if (c.gown) mesh(shape('bi', () => new THREE.SphereGeometry(.026, 12, 10)), S('#d8143c'), [0, .15, .035], face);
  mesh(shape('no', () => new THREE.SphereGeometry(.042, 12, 10)), S(c.nose ?? c.skin), [0, -.035, .035], face);
  const curve = shape('sm', () => { const q = new THREE.TorusGeometry(.085, .015, 8, 20, Math.PI * .8); q.rotateZ(Math.PI * 1.1); return q; }), grin = mesh(curve, black, [0, -.075, .005], face);
  const hole = group([0, -.135, -.004], face); mesh(shape('mo', () => { const q = new THREE.SphereGeometry(.085, 18, 14); q.scale(1, 1, .35); return q; }), S('#5d1420'), [0, 0, 0], hole); mesh(shape('tg', () => { const q = new THREE.SphereGeometry(.052, 14, 10); q.scale(1, .6, .4); return q; }), S('#f0707c'), [0, -.045, .012], hole);
  if (c.whiskers === 'cat') for (const s of [-1, 1]) for (const y of [-.02, .03]) { const w = mesh(shape('wh', () => { const q = new THREE.CylinderGeometry(.006, .006, .2, 5); q.rotateZ(Math.PI / 2); return q; }), black, [s * .23, -.09 + y, -.02], face); w.rotation.z = s * y * 6; w.rotation.y = s * .5; }
  else if (c.whiskers) for (const s of [-1, 1]) { const w = mesh(shape('ms', () => { const q = new THREE.SphereGeometry(.07, 14, 10); q.scale(1.1, .42, .45); return q; }), S(c.hair), [s * .062, -.088, .028], face); w.rotation.z = -s * .25; }
  if (c.lashes) for (const s of [1, -1]) for (const [x, r] of [[.045, -.9], [.075, -.45]]) { const l = mesh(shape('la', () => { const q = new THREE.CapsuleGeometry(.009, .06, 3, 6); q.translate(0, .03, 0); return q; }), black, [s * (.118 + x), .115 - x * .35, .02], face); l.rotation.z = s * r; }
  return { node: face, set(p) {
      eye.forEach(({ g, p: b, lid }) => { const shut = p.blink > .6; lid.visible = shut; b.visible = !shut; g.children[0].visible = !shut; g.scale.set(1 + p.wide * .22, shut ? 1 : Math.max(.08, (1 - p.blink) * (1 + p.wide * .28)), 1); b.position.set(p.look[0] * .035, p.look[1] * .04, .034); });
      brow.forEach((b, i) => { const s = i ? -1 : 1; b.position.y = .185 + p.wide * .035 + Math.max(0, p.brow) * .02; b.rotation.z = -s * p.brow * .5; });
      const talk = p.open > .06; hole.visible = talk; grin.visible = !talk; hole.scale.set(mix(.75, 1, p.open) * (1 - p.wide * .15), Math.max(.12, p.open), 1); grin.scale.set(1, clamp(p.smile, -1, 1) || .05, 1); grin.position.y = -.075 - (p.smile < 0 ? .085 : 0);
  } };
}

export function person(o = {}, into) {
  const c = { skin: '#c98a5e', top: '#e8563f', bottom: '#2f4a7a', shoes: '#2a2430', hair: '#231a1c', hat: '', cut: 'short', whiskers: false, gown: false, sleeves: true, head: 1, n: 18, stuff: (k) => matte(k), hatColor: '#ffc52e', ...o };
  const paint = new Map(), S = (k) => { if (!paint.has(k)) paint.set(k, c.stuff(k)); return paint.get(k); }, N = c.n;
  const root = group([0, 0, 0], into), hips = group([0, .86, 0], root), chest = group([0, .06, 0], hips), neck = group([0, .53, 0], chest), head = group([0, .06, 0], neck);
  const leg = (side) => {
    const a = group([side * .14, .02, 0], hips), b = group([0, 0, 0], a), k = group([0, -.40, 0], b); mesh(shape('t' + N, () => capsule(.115, .40, N)), S(c.bottom), [0, 0, 0], b); mesh(shape('s' + N, () => capsule(.098, .34, N)), S(c.gown ? c.skin : c.bottom), [0, 0, 0], k);
    const f = mesh(shape('f' + N, () => { const g = new THREE.SphereGeometry(1, N, Math.max(6, N >> 1)); g.scale(.115, .085, .19); return g; }), S(c.shoes), [0, -.40, .065], k); return { a, b, k, f };
  };
  const arm = (side) => {
    const a = group([side * .27, .43, 0], chest), b = group([0, 0, 0], a), k = group([0, -.31, 0], b); mesh(shape('u' + N, () => capsule(.088, .31, N)), S(c.sleeves ? c.top : c.skin), [0, 0, 0], b); mesh(shape('l' + N, () => capsule(.072, .27, N)), S(c.sleeves === 'long' ? c.top : c.skin), [0, 0, 0], k);
    const h = group([0, -.34, 0], k); mesh(shape('h' + N, () => new THREE.SphereGeometry(.098, N, Math.max(6, N >> 1))), S(c.skin), [0, 0, 0], h); return { a, b, k, h };
  };
  const L = { la: arm(1), ra: arm(-1), ll: leg(1), rl: leg(-1) };
  mesh(shape('b' + N, () => turned([[0, -.13], [.15, -.12], [.235, -.02], [.24, .12], [.25, .28], [.235, .42], [.15, .52], [0, .555]], N)), S(c.top), [0, 0, 0], chest).scale.z = .80;
  const gown = c.gown && mesh(shape('g' + N, () => turned([[0, .10], [.22, .10], [.27, -.05], [.40, -.45], [.47, -.72], [.44, -.74], [0, -.70]], N)), S(c.bottom), [0, 0, 0], hips);
  /* The head, and what is on it */
  const big = group([0, .30, 0], head); big.scale.setScalar(c.head); big.position.y = .30 * c.head; mesh(shape('H' + N, () => { const g = new THREE.SphereGeometry(.33, N + 10, N); g.scale(1, 1.02, .95); return g; }), S(c.skin), [0, 0, 0], big);
  const hair = S(c.hair), cap = (r, from) => shape(`c${r}${from}${N}`, () => new THREE.SphereGeometry(r, N + 6, N, 0, Math.PI * 2, 0, from));
  if (c.cut !== 'none' && c.hat !== 'turban') { const m = mesh(cap(.352, 1.45), hair, [0, .025, -.03], big); m.rotation.x = -.42; if (c.cut === 'bun') mesh(ball(.15, N), hair, [0, .37, -.16], big); if (c.cut === 'long') { const b = mesh(ball(.30, N), hair, [0, -.12, -.14], big); b.scale.set(1.05, 1.25, .72); } if (c.cut === 'tuft') for (const [x, r] of [[-.07, .5], [.02, 0], [.11, -.5]]) { const t = mesh(shape('q', () => new THREE.ConeGeometry(.05, .2, 8)), hair, [x, .39, .06], big); t.rotation.z = r; } }
  if (c.hat === 'helmet') { const m = S(c.hatColor); mesh(cap(.37, 1.5), m, [0, .06, 0], big); const b = mesh(shape('hb' + N, () => new THREE.CylinderGeometry(.42, .43, .035, N + 8)), m, [0, .085, .05], big); b.scale.z = 1.08; const r = mesh(shape('hr', () => new THREE.TorusGeometry(.365, .035, 8, 20, Math.PI)), m, [0, .07, 0], big); r.rotation.y = Math.PI / 2; }
  if (c.hat === 'turban') { const m = S(c.hatColor); for (const [y, r, t, z] of [[.13, .27, .12, 0], [.23, .23, .12, .3], [.33, .14, .11, -.2]]) { const q = mesh(shape(`tb${r}`, () => new THREE.TorusGeometry(r, t, 12, 28)), m, [0, y, -.01], big); q.rotation.x = Math.PI / 2; q.rotation.y = z * .5; } }
  if (c.hat === 'ears') for (const s of [-1, 1]) { const e = mesh(shape('ear', () => new THREE.ConeGeometry(.13, .26, 4 + (N >> 1))), S(c.skin), [s * .20, .33, 0], big); e.rotation.z = -s * .32; const i = mesh(shape('ear2', () => new THREE.ConeGeometry(.075, .17, 4 + (N >> 1))), S('#ff9fb0'), [s * .195, .315, .055], big); i.rotation.z = -s * .32; }
  else for (const s of [-1, 1]) mesh(shape('e' + N, () => new THREE.SphereGeometry(.07, 12, 10)), S(c.skin), [s * .325, -.02, 0], big);
  const face = visage(group([0, -.02, .305], big), { ...c, S });
  const spot = new THREE.Vector3(); let tail; if (c.tail) tail = mesh(new THREE.BufferGeometry(), S(c.skin), [0, 0, 0], hips);
  const turn = (l, side, a, knee) => { l.a.rotation.set(-a[0], 0, side * a[1]); l.b.rotation.y = side * (a[3] ?? 0); l.k.rotation.x = knee ? a[2] : -a[2]; };
  const self = {
    root, hips, chest, head: big, hands: { l: L.la.h, r: L.ra.h }, limbs: L, height: 2.05,
    set(p) {
      const q = 1 - p.squash; root.userData.pose = p; hips.position.set(p.x, .86 * q + p.y, 0); hips.scale.set(1 / Math.sqrt(q), q, 1 / Math.sqrt(q)); hips.rotation.set(...p.hip); chest.rotation.set(...p.chest); neck.rotation.set(p.head[0] * .4, p.head[1] * .4, p.head[2] * .4); head.rotation.set(p.head[0] * .6, p.head[1] * .6, p.head[2] * .6);
      turn(L.la, 1, p.la); turn(L.ra, -1, p.ra); turn(L.ll, 1, p.ll, 1); turn(L.rl, -1, p.rl, 1);
      if (gown) { const a = Math.max(p.ll[1], p.rl[1]), b = Math.max(Math.abs(p.ll[0]), Math.abs(p.rl[0])); gown.scale.set(1.02 + Math.sin(a) * 1.55, 1 - Math.sin(Math.max(a, b * .5)) * .22, 1.02 + Math.sin(Math.min(1.4, b)) * .95); }
      /* Feet stay flat on the ground unless they are in the air. */
      for (const [l, a] of [[L.ll, p.ll], [L.rl, p.rl]]) l.f.rotation.x = clamp(a[0] - a[2], -.9, .9) * .7;
      if (p.free < .5) { root.updateWorldMatrix(true, true); let low = 1e9; for (const l of [L.ll, L.rl]) { l.f.getWorldPosition(spot); root.worldToLocal(spot); low = Math.min(low, spot.y); } hips.position.y += .085 - low + p.hop; }
      face.set(p);
    },
    /* Bends an arm or a leg so that its end comes to a point of the world. */
    reach(name, to, out = .35) {
      const l = L[name], arm = name[1] === 'a', side = name[0] === 'l' ? 1 : -1, A = arm ? .31 : .40, B = arm ? .34 : .40, v = new THREE.Vector3(...to); l.a.parent.updateWorldMatrix(true, false); l.a.parent.worldToLocal(v).sub(l.a.position);
      const d = clamp(v.length(), Math.abs(A - B) + .02, A + B - .002), bend = Math.PI - Math.acos(clamp((A * A + B * B - d * d) / (2 * A * B), -1, 1)), lift = Math.acos(clamp((A * A + d * d - B * B) / (2 * A * d), -1, 1)); v.normalize();
      const down = v.clone().negate(), hint = new THREE.Vector3(side * out, arm ? -.6 : 0, arm ? -.5 : 1).normalize(), z = hint.sub(down.clone().multiplyScalar(hint.dot(down))).normalize(); if (arm) z.negate(); const x = new THREE.Vector3().crossVectors(down, z), m = new THREE.Matrix4().makeBasis(x, down, z);
      l.a.quaternion.setFromRotationMatrix(m).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), arm ? lift : -lift)); l.b.rotation.y = 0; l.k.rotation.x = arm ? -bend : bend;
    },
    wag(t) { if (!tail) return; tail.geometry.dispose(); const s = Math.sin(t * 7) * .25; tail.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, .02, -.16], [s * .4, .02, -.42], [s, .22, -.60], [s * 1.6, .52, -.58]].map((q) => new THREE.Vector3(...q))), 18, .05, 10); },
  };
  self.set(REST); return self;
}
