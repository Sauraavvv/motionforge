// The toys of the site. All of them are built here from simple shapes: turned wood under bright lacquer, like the toys of Channapatna.
import * as THREE from 'three';
import { RoundedBoxGeometry } from '../vendor/addons/RoundedBoxGeometry.js';
import { GLYPHS } from './glyphs.js';
import { COLUMNS, ROWS } from './samples.js';

export const C = { red: '#EE2E24', gold: '#FFAE12', green: '#12A150', blue: '#2347F2', pink: '#FF5A9D', sea: '#10B9B2', ivory: '#FFEFD0', ink: '#1C1046', navy: '#2C3468', orange: '#FF7A1A' };
export const BRIGHT = [C.red, C.blue, C.pink, C.green, C.gold, C.sea, C.orange];
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a, b, k) => a + (b - a) * k;
export const smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
export const back = (x) => { x = clamp(x) - 1; return 1 + 2.4 * x * x * x + 1.4 * x * x; };          // goes a little too far and returns

const paints = new Map();
export function lac(color, rough = .34) {
  const key = color + rough;
  if (!paints.has(key)) paints.set(key, new THREE.MeshPhysicalMaterial({ color, roughness: rough, clearcoat: rough > .6 ? 0 : 1, clearcoatRoughness: .1, envMapIntensity: rough > .6 ? .3 : .8 }));
  return paints.get(key);
}
export const glow = (color) => new THREE.MeshBasicMaterial({ color, toneMapped: false });
/** The upper face of a stage, without gloss, so that its color stays strong under the lamps. */
export function face(r, color, y, parent, inner = 0) { const m = put(inner ? new THREE.RingGeometry(inner, r, 96) : new THREE.CircleGeometry(r, 96), lac(color, .9), 0, y, 0, parent); m.rotation.x = -Math.PI / 2; m.castShadow = false; return m; }
export function put(geometry, material, x = 0, y = 0, z = 0, parent) {
  const m = new THREE.Mesh(geometry, material); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent?.add(m); return m;
}

// ---------------------------------------------------------------- turned parts
/** A disc or a barrel with soft edges. It stands on y = 0. */
export function drum(r, h, edge = .06, swell = 0, around = 64) {
  edge = Math.min(edge, h / 2, r); const p = [new THREE.Vector2(0, 0)];
  for (let i = 0; i <= 6; i++) { const a = -Math.PI / 2 + i / 6 * Math.PI / 2; p.push(new THREE.Vector2(r - edge + Math.cos(a) * edge, edge + Math.sin(a) * edge)); }
  if (swell) for (let i = 1; i < 10; i++) p.push(new THREE.Vector2(r + swell * Math.sin(i / 10 * Math.PI), edge + (h - 2 * edge) * i / 10));
  for (let i = 0; i <= 6; i++) { const a = i / 6 * Math.PI / 2; p.push(new THREE.Vector2(r - edge + Math.cos(a) * edge, h - edge + Math.sin(a) * edge)); }
  p.push(new THREE.Vector2(0, h)); return new THREE.LatheGeometry(p, around);
}
const ball = (r, w = 40, h = 28) => new THREE.SphereGeometry(r, w, h);
const curve = (points, around = 56) => new THREE.LatheGeometry(new THREE.SplineCurve(points.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(36).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y)), around);
/** Parts on top of each other: [color, radius, height, edge, swell]. */
export function pile(parts, parent = new THREE.Group()) {
  let y = 0; for (const [color, r, h, edge, swell] of parts) { put(drum(r, h, edge, swell), lac(color), 0, y, 0, parent); y += h; }
  parent.userData.top = y; return parent;
}
/** Every point once: a doubled point would tear the soft edge of a slab. */
export function rounded(w, h, r, steps = 14) {
  const p = []; [[1, -1], [1, 1], [-1, 1], [-1, -1]].forEach(([x, y], k) => { for (let i = 0; i <= steps; i++) { const a = (k - 1 + i / steps) * Math.PI / 2; p.push(new THREE.Vector2(x * (w / 2 - r) + Math.cos(a) * r, y * (h / 2 - r) + Math.sin(a) * r)); } }); return new THREE.Shape(p);
}
/** A flat shape with thickness and round edges, centered in depth. */
export function slab(shape, depth, edge = .03, steps = 5) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: depth - edge * 2, bevelEnabled: true, bevelSize: edge, bevelThickness: edge, bevelOffset: -edge, bevelSegments: steps, curveSegments: 14 });
  g.translate(0, 0, -(depth - edge * 2) / 2); return g;
}

// ---------------------------------------------------------------- light
/** A photo studio of soft lamps, seen only as reflections in the lacquer. */
export function studio(renderer) {
  const s = new THREE.Scene(), lamp = (w, h, x, y, z, power) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(power, power, power), side: 2 })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  s.add(new THREE.Mesh(new THREE.SphereGeometry(20, 24, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(.62, .6, .66), side: 1 })));
  lamp(9, 5, -5, 9, 5, 7); lamp(3, 9, -11, 2, 3, 4); lamp(2, 8, 10, 3, 5, 5); lamp(12, 4, 0, 10, -6, 2.4); lamp(14, 5, 0, -9, 4, .9);
  const maker = new THREE.PMREMGenerator(renderer), map = maker.fromScene(s, .025).texture; maker.dispose(); return map;
}
export function light(scene, env, ground, { far = 40, area = 7, map = 2048 } = {}) {
  scene.environment = env; scene.environmentIntensity = .62;
  const fill = new THREE.HemisphereLight('#ffffff', ground, .62), sun = new THREE.DirectionalLight('#fff3e0', 2.35);
  sun.position.set(-5, 11, 8); sun.castShadow = true; sun.shadow.mapSize.set(map, map); sun.shadow.radius = 5; sun.shadow.bias = -.0004; sun.shadow.normalBias = .03;
  Object.assign(sun.shadow.camera, { left: -area, right: area, top: area, bottom: -area, near: .5, far }); scene.add(fill, sun, sun.target); return { fill, sun };
}
export function floor(scene, color, size = 90) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.ShadowMaterial({ color, opacity: .34 })); m.rotation.x = -Math.PI / 2; m.receiveShadow = true; scene.add(m); return m;
}

// ---------------------------------------------------------------- letters
export function letter(char, color) {
  const g = GLYPHS[char], path = new THREE.ShapePath();
  for (const c of g.c) for (const [op, ...a] of c) op === 'M' ? path.moveTo(...a) : op === 'L' ? path.lineTo(...a) : op === 'Q' ? path.quadraticCurveTo(...a) : path.bezierCurveTo(...a);
  const geometry = new THREE.ExtrudeGeometry(path.toShapes(), { depth: .16, bevelEnabled: true, bevelSize: .022, bevelThickness: .045, bevelOffset: -.016, bevelSegments: 6, curveSegments: 7 });
  geometry.computeBoundingBox(); const b = geometry.boundingBox; geometry.translate(-(b.min.x + b.max.x) / 2, 0, -.08);
  const m = put(geometry, lac(color, .3)); m.userData = { wide: b.max.x - b.min.x, top: b.max.y, bottom: b.min.y }; return m;
}

// ---------------------------------------------------------------- phones
export const PHONE = { w: 1, h: 16 / 9, rim: .075, thick: .17 };
export function screenShape() {
  const g = new THREE.ShapeGeometry(rounded(PHONE.w, PHONE.h, .1), 10), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / PHONE.w + .5, p.getY(i) / PHONE.h + .5); return g;
}
/** Many phones in two draw calls. Every screen shows its own place on the wall movie. */
export class Phones {
  constructor(count, wall, parent) {
    const body = slab(rounded(PHONE.w + PHONE.rim * 2, PHONE.h + PHONE.rim * 2, .17), PHONE.thick, .05, 5), face = screenShape();
    face.translate(0, 0, PHONE.thick / 2 + .002); this.tiles = new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2); face.setAttribute('tile', this.tiles);
    this.screen = new THREE.MeshBasicMaterial({ map: wall.texture, toneMapped: false }); wall.users.push(this.screen);
    this.screen.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 tile; varying vec3 vSide;')
        .replace('#include <uv_vertex>', `vMapUv = (tile + mix(vec2(.005), vec2(.995), uv)) / vec2(${COLUMNS}., ${ROWS}.);`)
        .replace('#include <project_vertex>', '#include <project_vertex>\nvSide = normalize((modelViewMatrix * instanceMatrix * vec4(0., 0., 1., 0.)).xyz) + vec3(uv, 0.);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSide;')
        .replace('#include <opaque_fragment>', 'float band = vSide.x * 1.5 + vSide.y * .55; outgoingLight += vec3(.10) * smoothstep(.62, .66, band) * smoothstep(1.02, .98, band);\n#include <opaque_fragment>');  // light on the glass
    };
    this.body = new THREE.InstancedMesh(body, new THREE.MeshPhysicalMaterial({ color: '#fff', roughness: .32, clearcoat: 1, clearcoatRoughness: .1, envMapIntensity: .8 }), count);
    this.face = new THREE.InstancedMesh(face, this.screen, count); this.body.castShadow = this.body.receiveShadow = true;
    for (const m of [this.body, this.face]) { m.frustumCulled = false; m.boundingSphere = new THREE.Sphere(V(), 1e4); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); parent.add(m); }
    this.shows = new Array(count).fill(0); this.dummy = new THREE.Object3D(); this.count = count;
  }
  show(i, sample, color) {
    this.shows[i] = sample; this.tiles.setXY(i, sample % COLUMNS, ROWS - 1 - Math.floor(sample / COLUMNS)); this.tiles.needsUpdate = true;
    this.body.setColorAt(i, new THREE.Color(color || BRIGHT[sample % BRIGHT.length])); this.body.instanceColor.needsUpdate = true;
  }
  place(i, x, y, z, rx = 0, ry = 0, rz = 0, size = 1) {
    const d = this.dummy; d.position.set(x, y, z); d.rotation.set(rx, ry, rz, 'YXZ'); d.scale.setScalar(Math.max(size, 1e-4)); d.updateMatrix();
    this.body.setMatrixAt(i, d.matrix); this.face.setMatrixAt(i, d.matrix); this.body.instanceMatrix.needsUpdate = this.face.instanceMatrix.needsUpdate = true; return d;
  }
}

// ---------------------------------------------------------------- Pip
const LIMB = .6;
export function pip({ apron = true } = {}) {
  const root = new THREE.Group(), up = new THREE.Group(), head = new THREE.Group(), red = lac(C.red), white = lac('#FFF8EC', .3), navy = lac(C.navy), cyan = glow('#6FF3E6');
  root.add(up); up.position.y = .92;
  for (const s of [-1, 1]) {
    const shoe = ball(.3, 32, 20); { const p = shoe.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, Math.max(p.getY(i), -.13)); shoe.computeVertexNormals(); }
    put(shoe, red, s * .29, .13, .1, root).scale.set(.92, .95, 1.32); put(new THREE.CapsuleGeometry(.17, .56, 8, 24), navy, s * .26, .6, 0, root);
  }
  const torso = [[0, -.16], [.3, -.14], [.5, .02], [.55, .26], [.5, .56], [.4, .82], [.2, .94], [0, .96]];
  put(curve(torso), red, 0, 0, 0, up);
  if (apron) {
    const wrap = new THREE.LatheGeometry(new THREE.SplineCurve(torso.slice(1, 7).map(([x, y]) => new THREE.Vector2(x + .03, y))).getPoints(24).filter((p) => p.y > -.1 && p.y < .62), 40, -1.05, 2.1), m = lac(C.gold, .5).clone(); m.side = 2;
    put(wrap, m, 0, 0, 0, up); put(new RoundedBoxGeometry(.34, .2, .1, 5, .05), lac(C.sea), 0, .2, .55, up).rotation.x = .02;
  } else put(new RoundedBoxGeometry(.36, .2, .12, 5, .055), lac('#FF9C97'), 0, .18, .52, up);
  // head
  up.add(head); head.position.y = .98; const face = new THREE.Group(); head.add(face);
  put(new RoundedBoxGeometry(1.56, 1.26, 1.34, 10, .56), white, 0, .58, 0, head);
  put(slab(rounded(1.14, .72, .33), .5, .045, 6), new THREE.MeshPhysicalMaterial({ color: '#12183A', roughness: .2, clearcoat: 1, clearcoatRoughness: .04 }), 0, .56, .5, head);
  const eyes = [-1, 1].map((s) => { const e = put(new THREE.CapsuleGeometry(.075, .09, 6, 18), cyan, s * .25, .6, .752, face); e.scale.z = .25; e.castShadow = false; return e; });
  const smile = put(new THREE.TorusGeometry(.11, .026, 10, 24, Math.PI * .9), cyan, 0, .47, .757, face); smile.rotation.z = Math.PI * 1.05; smile.scale.z = .4; smile.castShadow = false;
  for (const s of [-1, 1]) { const ear = new THREE.Group(); put(drum(.27, .12, .05), white, 0, 0, 0, ear); put(drum(.2, .2, .06), red, 0, 0, 0, ear); ear.rotation.z = -s * Math.PI / 2; ear.position.set(s * .75, .56, 0); head.add(ear); }
  const wire = new THREE.Group(); wire.position.set(0, 1.17, 0); head.add(wire); put(new THREE.CylinderGeometry(.032, .04, .36, 14), navy, 0, .18, 0, wire); put(ball(.125, 28, 20), red, 0, .42, 0, wire);
  // arms: two parts each, bent so that the hand reaches its goal
  const arms = [-1, 1].map((s) => ({ s, shoulder: V(s * .47, .74, .02), hand: V(s * .75, -.05, .15), upper: put(new THREE.CapsuleGeometry(.125, LIMB - .02, 6, 20), red, 0, 0, 0, up), lower: put(new THREE.CapsuleGeometry(.115, LIMB - .1, 6, 20), red, 0, 0, 0, up), palm: put(ball(.18, 28, 20), white, 0, 0, 0, up) }));
  const along = V(), mid = V(), bend = V(), UP = V(0, 1, 0);
  const span = (m, a, b) => { m.position.copy(a).add(b).multiplyScalar(.5); m.quaternion.setFromUnitVectors(UP, along.copy(b).sub(a).normalize()); };
  function reach(arm, goal, elbow) {
    along.copy(goal).sub(arm.shoulder); const far = Math.min(along.length(), LIMB * 1.98); along.normalize(); const hand = arm.hand.copy(arm.shoulder).addScaledVector(along, far);
    bend.copy(elbow).addScaledVector(along, -elbow.dot(along)).normalize(); mid.copy(arm.shoulder).addScaledVector(along, far / 2).addScaledVector(bend, Math.sqrt(Math.max(0, LIMB * LIMB - far * far / 4)));
    const joint = mid.clone(); span(arm.upper, arm.shoulder, joint); span(arm.lower, joint, hand); arm.palm.position.copy(hand);
  }
  let sway = 0, speed = 0, blink = 2, lastLean = 0;
  return { root, up, head, face, arms, eyes, smile, reach,
    /** look: where the eyes go, -1 to 1. squint: 0 to 1. */
    live(dt, t, { lookX = 0, lookY = 0, squint = 0, breathe = 1 } = {}) {
      blink -= dt; if (blink < -.14) blink = 1.6 + Math.random() * 3; const shut = blink < 0 ? .12 : 1;
      face.position.set(lookX * .1, lookY * .07, 0); eyes.forEach((e) => { e.scale.y = Math.min(shut, 1 - squint * .72); e.scale.x = 1 + squint * .35; });
      smile.scale.set(1 + squint * .3, 1 - squint * .3, .4); up.scale.y = 1 + Math.sin(t * 2.6) * .009 * breathe; up.scale.x = up.scale.z = 1 - Math.sin(t * 2.6) * .006 * breathe;
      const lean = up.rotation.x + head.rotation.x; speed += ((lastLean - lean) * 34 - sway * 190 - speed * 6) * dt; lastLean = lean; sway = clamp(sway + speed * dt, -.7, .7); wire.rotation.set(sway * 1.4, 0, Math.sin(t * 1.7) * .05);
    },
    rest(t, lift = 0) { for (const a of arms) reach(a, V(a.s * mix(.74, .95, lift), mix(-.2, 1.5, lift) + Math.sin(t * 2.6 + a.s) * .02, mix(.18, .25, lift)), V(a.s, -.2, -.7)); },
    wave(t) { reach(arms[1], V(-0, 0, 0).set(1.2 + Math.sin(t * 7) * .16, 1.45, .3), V(1, -1, 0)); reach(arms[0], V(-.76, -.18, .2), V(-1, -.2, -.7)); } };
}

// ---------------------------------------------------------------- the forge
export function mallet() {
  const g = new THREE.Group(), head = new THREE.Group(); const stick = put(new THREE.CapsuleGeometry(.07, 1.5, 6, 18), lac(C.green), 0, 0, .62, g); stick.rotation.x = Math.PI / 2;
  put(ball(.1), lac(C.gold), 0, 0, -.18, g); pile([[C.gold, .4, .2, .07], [C.pink, .37, .1, .04], [C.ivory, .39, .1, .04], [C.pink, .37, .28, .05, .02], [C.ivory, .39, .1, .04], [C.pink, .37, .1, .04], [C.gold, .4, .2, .07]], head);
  head.position.set(0, -.54, 1.5); g.add(head); return g;
}
export function anvil() {
  const g = new THREE.Group(), s = new THREE.Shape();
  s.moveTo(-.5, 0); s.lineTo(.5, 0); s.quadraticCurveTo(.54, .16, .34, .2); s.quadraticCurveTo(.2, .3, .3, .46); s.lineTo(.66, .5); s.lineTo(.66, .8); s.lineTo(-.55, .8); s.quadraticCurveTo(-1.0, .8, -1.24, .7); s.quadraticCurveTo(-1.02, .47, -.56, .45); s.lineTo(-.3, .44); s.quadraticCurveTo(-.2, .3, -.34, .2); s.quadraticCurveTo(-.54, .16, -.5, 0);
  put(slab(s, .74, .06, 6), lac(C.blue), 0, 0, 0, g); put(slab(rounded(1.16, .66, .1), .07, .03), lac(C.sea), .05, .81, 0, g).rotation.x = -Math.PI / 2; g.userData.top = .85; return g;
}
export function platform(r = 3) {
  const g = new THREE.Group(); let y = 0;
  for (const [color, k, h, edge, swell] of [[C.red, 1, .26, .1], [C.ivory, .93, .1, .04], [C.sea, .98, .3, .13], [C.gold, .84, .16, .06], [C.pink, .62, .3, .13], [C.blue, .4, .5, .2]]) { put(drum(r * k, h, edge, swell, 96), lac(color), 0, (y -= h), 0, g); }
  for (const [a, b, color] of [[0, .3, C.gold], [.3, .36, C.ivory], [.36, .68, C.orange], [.68, .72, C.ivory], [.72, .965, C.red]]) face(b * r, color, .004, g, a * r);
  const n = 28, beads = new THREE.InstancedMesh(ball(.1, 20, 14), lac(C.gold), n), d = new THREE.Object3D();
  for (let i = 0; i < n; i++) { d.position.set(Math.cos(i / n * 6.2832) * r * .985, -.51, Math.sin(i / n * 6.2832) * r * .985); d.updateMatrix(); beads.setMatrixAt(i, d.matrix); } g.add(beads); g.userData.bottom = y; return g;
}
/** The spindle under the platform, made of beads and discs. */
export function spindle(length) {
  const kinds = [[drum(.62, .5, .2), .5], [drum(.86, .16, .08), .16], [drum(.52, .9, .1, .16), .9], [drum(.8, .3, .15), .3]], order = [1, 2, 1, 3, 0, 3], colors = [C.gold, C.red, C.ivory, C.sea, C.pink, C.ivory, C.orange, C.green, C.gold, C.red];
  const lists = kinds.map(() => []); for (let y = 0, i = 0; y > -length; i++) { const k = order[i % order.length]; y -= kinds[k][1]; lists[k].push([y, colors[i % colors.length]]); }
  const g = new THREE.Group(), d = new THREE.Object3D();
  lists.forEach((list, k) => { const m = new THREE.InstancedMesh(kinds[k][0], lac('#ffffff'), list.length); list.forEach(([y, color], i) => { d.position.set(0, y, 0); d.updateMatrix(); m.setMatrixAt(i, d.matrix); m.setColorAt(i, new THREE.Color(color)); }); m.receiveShadow = true; m.castShadow = false; m.frustumCulled = false; g.add(m); });
  return g;
}

// ---------------------------------------------------------------- scenery
export function tree(kind = 0) {
  return [() => pile([[C.orange, .13, .5, .04], [C.green, .62, .42, .2], [C.ivory, .4, .07, .03], [C.green, .5, .38, .18], [C.ivory, .3, .07, .03], [C.green, .34, .4, .18], [C.red, .13, .22, .11]]),
    () => { const g = pile([[C.gold, .12, .7, .04], [C.ivory, .22, .08, .04]]); put(ball(.6), lac(C.sea), 0, 1.3, 0, g); put(drum(.62, .1, .05), lac(C.ivory), 0, 1.25, 0, g); put(ball(.13), lac(C.gold), 0, 1.98, 0, g); return g; },
    () => { const g = pile([[C.red, .11, .55, .04]]); put(curve([[0, 0], [.42, .05], [.5, .4], [.3, 1.0], [.08, 1.5], [0, 1.56]]), lac(C.pink), 0, .5, 0, g); put(drum(.5, .12, .05), lac(C.ivory), 0, .84, 0, g); return g; }][kind % 3]();
}
export function cloud(seed = 1) {
  const g = new THREE.Group(), m = lac('#FFFFFF', .7); const r = (n) => { const x = Math.sin(seed * 91.7 + n * 47.3) * 9999; return x - Math.floor(x); };
  for (let i = 0; i < 6; i++) { const k = i / 5 - .5; const b = put(ball(.34 + .3 * (1 - Math.abs(k) * 1.6) + r(i) * .12, 28, 20), m, k * 2.1, (r(i + 9) - .4) * .22, (r(i + 20) - .5) * .5, g); b.scale.y = .86; b.receiveShadow = false; } return g;
}
export function gear(r = .5, teeth = 10, depth = .2, color = C.gold) {
  const s = new THREE.Shape(), n = teeth * 4; for (let i = 0; i <= n; i++) { const k = i % 4, rr = k === 1 || k === 2 ? r * 1.0 : r * .8, a = (i + (k === 1 ? .18 : k === 2 ? -.18 : k === 0 ? -.1 : .1)) / n * Math.PI * 2; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rr, Math.sin(a) * rr); }
  const hole = new THREE.Path(); hole.absarc(0, 0, r * .24, 0, Math.PI * 2, true); s.holes.push(hole); return put(slab(s, depth, .03, 4), lac(color));
}

// ---------------------------------------------------------------- sparks
/** Small toys that fly out of a blow and fall down again. */
export class Sparks {
  constructor(parent, count = 72, ground = 0) {
    const star = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 + Math.PI / 2, r = i % 2 ? .055 : .12; star[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
    this.sets = [slab(star, .06, .015, 2), new THREE.SphereGeometry(.06, 14, 10), new THREE.TorusGeometry(.065, .024, 8, 18)].map((g) => { const m = new THREE.InstancedMesh(g, lac('#ffffff', .4), count / 3); m.frustumCulled = false; m.castShadow = true; parent.add(m); return m; });
    this.bits = Array.from({ length: count }, (_, i) => { this.sets[i % 3].setColorAt(Math.floor(i / 3), new THREE.Color(BRIGHT[i % BRIGHT.length])); return { p: V(0, -99, 0), v: V(), r: V(), w: V(), life: 0, size: 1 }; });
    this.next = 0; this.ground = ground; this.d = new THREE.Object3D(); this.update(0);
  }
  burst(at, n = 18, power = 5) {
    for (let i = 0; i < n; i++) { const b = this.bits[this.next = (this.next + 1) % this.bits.length], a = Math.random() * 6.28, s = power * (.45 + Math.random() * .7); b.p.copy(at); b.v.set(Math.cos(a) * s * .62, s * (.7 + Math.random() * .6), Math.sin(a) * s * .62); b.w.set(Math.random() * 14 - 7, Math.random() * 14 - 7, Math.random() * 14 - 7); b.life = 1.7 + Math.random() * .6; b.size = .8 + Math.random() * .9; }
  }
  update(dt) {
    this.bits.forEach((b, i) => { if (b.life > 0) { b.life -= dt; b.v.y -= 12 * dt; b.p.addScaledVector(b.v, dt); b.r.addScaledVector(b.w, dt); if (b.p.y < this.ground + .07 && b.v.y < 0 && Math.hypot(b.p.x, b.p.z) < 2.9) { b.p.y = this.ground + .07; b.v.y *= -.45; b.v.x *= .7; b.v.z *= .7; b.w.multiplyScalar(.6); } }
      const d = this.d; d.position.copy(b.p); d.rotation.set(b.r.x, b.r.y, b.r.z); d.scale.setScalar(b.life > 0 ? b.size * smooth(b.life * 3) : 0.0001); d.updateMatrix(); this.sets[i % 3].setMatrixAt(Math.floor(i / 3), d.matrix); });
    this.sets.forEach((s) => { s.instanceMatrix.needsUpdate = true; });
  }
}

// ---------------------------------------------------------------- the workshop
/** A picture that is drawn again when its words change. */
export function board(w, h, draw) {
  const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h; const c = canvas.getContext('2d'), texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 8;
  const show = (...a) => { c.save(); c.clearRect(0, 0, w, h); draw(c, w, h, ...a); c.restore(); texture.needsUpdate = true; }; return { texture, show };
}
export function block(word, color, size = 1.25) {
  const g = new THREE.Group(); put(new RoundedBoxGeometry(size, size, size, 6, .14), lac(color), 0, size / 2, 0, g);
  const { texture, show } = board(384, 384, (c, w, h) => { c.fillStyle = C.ivory; c.beginPath(); c.roundRect(30, 30, w - 60, h - 60, 50); c.fill(); c.fillStyle = color; let px = 190; c.textAlign = 'center'; c.textBaseline = 'middle'; do c.font = `${px -= 6}px Modak, sans-serif`; while (c.measureText(word).width > w - 110); c.fillText(word, w / 2, h / 2 + px * .06); });
  show(); const m = new THREE.MeshPhysicalMaterial({ map: texture, transparent: true, roughness: .35, clearcoat: 1, clearcoatRoughness: .1 });
  for (let i = 0; i < 4; i++) { const f = new THREE.Mesh(new THREE.PlaneGeometry(size * .9, size * .9), m); f.receiveShadow = true; f.rotation.y = i * Math.PI / 2; f.position.set(Math.sin(f.rotation.y) * (size / 2 + .003), size / 2, Math.cos(f.rotation.y) * (size / 2 + .003)); g.add(f); }
  g.userData.size = size; return g;
}
export function laptop() {
  const g = new THREE.Group(), lid = new THREE.Group(), W = 4.3, D = 2.7, H = 2.75; const base = put(slab(rounded(W, D, .28), .26, .09, 6), lac(C.sea), 0, .13, 0, g); base.rotation.x = -Math.PI / 2;
  const well = put(slab(rounded(W - .5, 1.4, .14), .04, .015), lac(C.ivory), 0, .262, -.38, g); well.rotation.x = -Math.PI / 2; const pad = put(slab(rounded(1.3, .72, .12), .04, .015), lac(C.ivory), 0, .262, .84, g); pad.rotation.x = -Math.PI / 2;
  const keys = new THREE.InstancedMesh(new RoundedBoxGeometry(.27, .13, .25, 3, .05), lac('#ffffff'), 48), d = new THREE.Object3D(), spots = [];
  for (let i = 0; i < 48; i++) { const x = (i % 12 - 5.5) * .305, z = -.87 + Math.floor(i / 12) * .32; spots.push([x, z]); d.position.set(x, .33, z); d.updateMatrix(); keys.setMatrixAt(i, d.matrix); keys.setColorAt(i, new THREE.Color([C.pink, C.gold, C.red, C.blue][(i * 7 + Math.floor(i / 12)) % 4])); } keys.castShadow = keys.receiveShadow = true; g.add(keys);
  lid.position.set(0, .2, -D / 2 + .06); lid.rotation.x = -.2; g.add(lid); put(slab(rounded(W, H, .28), .22, .08, 6), lac(C.red), 0, H / 2, 0, lid);
  const face = new THREE.ShapeGeometry(rounded(W - .4, H - .4, .16), 10), p = face.attributes.position, uv = face.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / (W - .4) + .5, p.getY(i) / (H - .4) + .5);
  const screen = board(1248, 752, (c, w, h, text, done, caret) => {
    c.fillStyle = '#160C3A'; c.fillRect(0, 0, w, h); [['#FF5A9D', 60], ['#FFAE12', 104], ['#10B9B2', 148]].forEach(([f, x]) => { c.fillStyle = f; c.beginPath(); c.arc(x, 58, 14, 0, 7); c.fill(); });
    c.font = '500 52px ui-monospace, Menlo, Consolas, monospace'; c.fillStyle = '#FFF3DC'; let x = 56, y = 164; const cw = c.measureText('0').width, wide = Math.floor((w - 112) / cw); const all = '$ ' + text; let row = 0; for (let i = 0; i < all.length; i += wide) { c.fillStyle = '#FFF3DC'; c.fillText(all.slice(i, i + wide), x, y + row * 72); if (!row) { c.fillStyle = '#FFAE12'; c.fillText('$', x, y); } row++; }
    if (caret) { const k = all.length % wide || (all.length ? wide : 0); c.fillStyle = '#6FF3E6'; c.fillRect(x + k * cw + 4, y + (row - 1) * 72 - 42, 24, 52); }
    if (done) { c.fillStyle = '#6FF3E6'; c.font = '700 58px "Anek Latin", sans-serif'; c.fillText('motionforge: Connected', x, y + row * 72 + 56); }
  });
  const m = new THREE.Mesh(face, new THREE.MeshBasicMaterial({ map: screen.texture, toneMapped: false })); m.position.set(0, H / 2, .112); lid.add(m);
  return { group: g, show: screen.show, press(t, on) { for (let i = 0; i < 48; i++) { const down = on && Math.sin(i * 12.9 + Math.floor(t * 11) * 78.2) > .9 ? .05 : 0; d.position.set(spots[i][0], .33 - down, spots[i][1]); d.updateMatrix(); keys.setMatrixAt(i, d.matrix); } keys.instanceMatrix.needsUpdate = true; } };
}
export function machine() {
  const g = new THREE.Group(), box = new THREE.Group(); g.add(box); put(new RoundedBoxGeometry(2.7, 2.1, 1.7, 8, .3), lac(C.blue), 0, 1.35, 0, box); put(new RoundedBoxGeometry(2.86, .3, 1.86, 6, .14), lac(C.gold), 0, .42, 0, box); put(new RoundedBoxGeometry(2.8, .3, 1.8, 6, .12), lac(C.ivory), 0, 2.32, 0, box);
  for (const x of [-1, 1]) for (const z of [-.55, .55]) put(drum(.2, .34, .08), lac(C.red), x, 0, z, box);
  const rim = put(new THREE.TorusGeometry(.68, .1, 18, 56), lac(C.gold), -.38, 1.36, .84, box); put(new THREE.CircleGeometry(.66, 48), lac('#160C3A', .5), -.38, 1.36, .862, box); rim.scale.z = .8;
  const gears = [gear(.36, 10, .14, C.pink), gear(.27, 8, .14, C.sea), gear(.2, 7, .14, C.gold)]; [[-.58, 1.42], [-.05, 1.25], [-.22, 1.66]].forEach(([x, y], i) => { gears[i].position.set(x, y, .93); gears[i].castShadow = false; box.add(gears[i]); });
  const bulbs = [C.red, C.gold, C.sea].map((color, i) => { const m = new THREE.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: 0, roughness: .2, clearcoat: 1 }); put(ball(.12), m, .52 + i * .28, 1.8, .84, box); return m; });
  put(slab(rounded(.8, .5, .1), .1, .03), lac('#160C3A', .5), .8, 1.24, .82, box);
  const funnel = put(new THREE.LatheGeometry([[.2, 0], [.24, .12], [.26, .3], [.7, .78], [.78, .86], [.76, .92], [.66, .84], [.2, .34]].map(([x, y]) => new THREE.Vector2(x, y)), 48), lac(C.pink), -.55, 2.3, 0, box); funnel.material = funnel.material.clone(); funnel.material.side = 2;
  const pipe = pile([[C.sea, .2, .5, .05], [C.ivory, .24, .1, .05], [C.sea, .2, .24, .05], [C.red, .28, .16, .07]]); pipe.position.set(.78, 2.3, -.3); box.add(pipe);
  // the belt on which the finished phone rides out
  const belt = new THREE.Group(); g.add(belt); put(slab(rounded(3.3, .5, .25), 1.2, .05), lac(C.navy, .5), 2.55, .42, 0, belt); const rollers = [1.2, 2.1, 3.0, 3.9].map((x) => { const r = put(drum(.17, 1.3, .04), lac(C.gold), x, .42, -.65, belt); r.rotation.x = Math.PI / 2; return r; });
  return { group: g, box, gears, bulbs, belt, rollers, mouth: V(-.55, 3.1, 0), chimney: V(.78, 3.4, -.3) };
}
export function bubble(w = 4.4, h = 1.7) {
  const g = new THREE.Group(), s = rounded(w, h, .42); put(slab(s, .26, .1, 6), lac('#FFFFFF', .3), 0, 0, 0, g);
  const tail = new THREE.Shape(); tail.moveTo(-.34, .2); tail.quadraticCurveTo(-.16, -.2, -.4, -.5); tail.quadraticCurveTo(-.46, -.62, -.32, -.6); tail.quadraticCurveTo(.24, -.4, .4, .2); put(slab(tail, .2, .03, 4), lac('#FFFFFF', .3), -w * .27, -h / 2, 0, g);
  const { texture, show } = board(1056, 408, (c, W, H, text) => { c.fillStyle = C.ink; c.textBaseline = 'middle'; let px = 74, rows; do { c.font = `700 ${px -= 3}px "Anek Latin", sans-serif`; rows = ['']; for (const word of text.split(' ')) { const next = (rows.at(-1) + ' ' + word).trim(); if (c.measureText(next).width > W - 90 && rows.at(-1)) rows.push(word); else rows[rows.length - 1] = next; } } while (rows.length * px * 1.16 > H - 60 && px > 24); rows.forEach((r, i) => c.fillText(r, 48, H / 2 + (i - (rows.length - 1) / 2) * px * 1.16 + px * .06)); });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: texture, transparent: true, toneMapped: false })); m.position.z = .135; g.add(m); return { group: g, show };
}
export { V, RoundedBoxGeometry, ball };
