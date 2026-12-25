import * as THREE from 'three';
import { makeAccum } from 'accum';
import { Builder, lerp, clamp, sstep, smoother, hash, noise } from './util.js';
import { makePrint, gmat } from './print.js';
import { Wave } from './wave.js';
import { makeFringe } from './foam.js';
import { boat, STROKE } from './boat.js';
import { crane, BEAT } from './crane.js';
import { makeSky, makeMountain } from './land.js';
/* STORYBOARD
 0.0-0.8  a flat print: long lens, wave three-quarter on, already rearing; boat digs its oars in at the foot of the face
 0.8-3.0  the lens opens and the camera drops and swings 55 degrees round the wave: the print unfolds into space
 1.6-3.0  the lip throws over, foam claws open one after another; the vermilion sun and the snow mountain slide out from behind the face into the curl
 2.5-3.4  the boat reaches the steep part, bow up; the first claws snap off the lip, fold, become birds
 3.4-4.6  cranes open their wings, beat, bank through the curl toward the sun
 4.6-5.0  hold: curl, sun, mountain, cranes across the disc, boat below; everything still breathing */
const A = makeAccum(document.getElementById('c')),
  S = new THREE.Scene(),
  cam = new THREE.PerspectiveCamera(40, 9 / 16, 0.3, 900);
S.matrixWorldAutoUpdate = true;
const PR = makePrint(A, cam);
const sunEl = 0.19,
  sunAz = 0.25;
const skyU = {
  sun: { value: new THREE.Vector3(Math.sin(sunAz) * Math.cos(sunEl), Math.sin(sunEl), -Math.cos(sunAz) * Math.cos(sunEl)) },
  sunR: { value: 0.135 },
  T: { value: 0 },
};
const sky = makeSky(skyU);
S.add(sky);
const mt = makeMountain();
mt.position.set(27.5, 0, -124);
S.add(mt);
const main = new Wave({
  H: 11,
  z: [46, 11, -13, -240],
  dz: 0.11,
  len: [6.2, 9.5],
  sweep: 0.024,
  sea: 1.6,
  seed: 1,
  id: 10,
  shape: (t) => ({
    rise: 0.8 + 0.2 * smoother(-0.4, 3.0, t) + 0.012 * Math.sin(t * 2.2),
    curl: 0.62 + 0.34 * smoother(-0.5, 3.1, t) + 0.035 * sstep(2.6, 5.2, t),
  }),
});
S.add(main.mesh);
const mainFoam = makeFringe(main, {
  z0: 4.9,
  z1: -8.5,
  step: 0.4,
  id: 1000,
  near: (t) => lerp(2.2, 4.9, sstep(0, 2.4, t)),
  grow: (t, f) =>
    0.62 + 0.38 * smoother(0.1 + 0.16 * Math.abs(f.z), 2.1 + 0.16 * Math.abs(f.z), t) + 0.03 * Math.sin(t * 2.6 - f.z * 0.7),
});
const prop = gmat(
  `in vec4 aInk; in vec4 aMeta; in vec4 aCo; out vec4 vI; flat out vec4 vM; out vec4 vC;`,
  `vI = aInk; vM = aMeta; vC = aCo;`,
  `in vec4 vI; flat in vec4 vM; in vec4 vC;`,
  `ink = vI; id = vM.x; band = vM.y; w = vM.z; bw = vM.w; float kd = vC.z; if (kd > 1.9) brk = 1.;
  if (kd > .5 && kd < 1.5) { brk = step(kd, 1.1); float a = abs(fract(vC.y + .25) - .5)*2.; if (a < .24*smoothstep(1.02, .55, vC.x)*smoothstep(.16,.42,vC.x)) { ink.r = .29; } }`,
);
const B = new Builder(420000, 2400000, prop);
S.add(B.mesh);
let upright = true; // the cranes are aimed with the upright lens, then every frame uses the lens of its own shape
function camera(t) {
  const m = smoother(-0.45, 3.6, t),
    th = lerp(0.98, 0.4, m) + 0.05 * sstep(2.6, 6, t) + 0.012 * Math.sin(t * 1.3),
    fov = lerp(26, 60, smoother(0.0, 2.9, t)),
    tgt = [lerp(-3.2, -9.0, m), lerp(5.2, 5.9, m), lerp(0.5, 0, m)];
  const R = lerp(40, 18.6, smoother(-0.2, 3.1, t)) - 1.5 * sstep(2.6, 6.4, t),
    y = lerp(3.4, 1.7, smoother(0.0, 2.2, t)) + 0.35 * sstep(3, 5, t);
  cam.fov = upright ? fov : LOOK.fov(fov, 0.8);
  cam.position.set(tgt[0] - Math.sin(th) * R, y, tgt[2] + Math.cos(th) * R);
  cam.up.set(0.03 * Math.sin(m * 3.14), 1, 0);
  cam.lookAt(tgt[0], tgt[1], tgt[2]);
  sky.position.copy(cam.position);
  cam.updateMatrixWorld(true);
}
// --- boat: climbs along the profile curve of the face
const boatM = new THREE.Matrix4(),
  BS = 0.72,
  bx = new THREE.Vector3(),
  by = new THREE.Vector3(),
  bz = new THREE.Vector3(),
  bp = new THREE.Vector3();
const boatS = (t) =>
    lerp(-2.12, -1.74, (0.55 * t) / 5 + 0.45 * smoother(0.4, 4.6, t)) + 0.012 * Math.sin((t * 6.283) / STROKE - 0.6),
  boatZ = (t) => lerp(3.1, -0.9, smoother(0.3, 5, t));
function placeBoat(t) {
  const s = boatS(t),
    z = boatZ(t),
    a = main.at(s - 0.19, z).p,
    b = main.at(s + 0.19, z).p,
    c = main.at(s, z).p;
  bx.set(b[0] - a[0], b[1] - a[1], 0).normalize();
  const pit = 0.05 * Math.sin(t * 3.1 + 0.5) + 0.05 * sstep(2, 4, t);
  bx.set(bx.x * Math.cos(pit) - bx.y * Math.sin(pit), bx.y * Math.cos(pit) + bx.x * Math.sin(pit), 0);
  by.set(-bx.y, bx.x, 0);
  bz.set(0, 0, 1);
  const yaw = lerp(0.12, -0.34, smoother(0, 2.6, t)) + 0.05 * Math.sin(t * 1.7),
    roll = 0.07 * Math.sin(t * 2.6 + 1),
    X = bx.clone().multiplyScalar(Math.cos(yaw)).addScaledVector(bz, Math.sin(yaw)),
    Z = bz.clone().multiplyScalar(Math.cos(yaw)).addScaledVector(bx, -Math.sin(yaw)),
    Y = by.clone().multiplyScalar(Math.cos(roll)).addScaledVector(Z, Math.sin(roll));
  Z.multiplyScalar(Math.cos(roll)).addScaledVector(by, -Math.sin(roll));
  bp.set((a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, z).addScaledVector(
    by,
    -0.16 + 0.04 * Math.sin((t * 6.283) / STROKE),
  );
  boatM.makeBasis(X.multiplyScalar(BS), Y.multiplyScalar(BS), Z.multiplyScalar(BS)).setPosition(bp);
  main.mat.uniforms.boat.value.copy(boatM).invert();
  main.mat.uniforms.bOn.value.x = 1;
}
// --- cranes: each leaves one point of the lip and is aimed at a place in the last picture (ndc x, y, distance)
camera(5.35);
cam.aspect = 9 / 16;
cam.updateProjectionMatrix();
const aim = (x, y, d) => {
  const v = new THREE.Vector3(x, y, 0.5).unproject(cam).sub(cam.position).normalize();
  return v.multiplyScalar(d).add(cam.position);
};
// one long spiral from the lip, out over the open sky and down into the sun; every bird joins it from its own claw
const LANE = new THREE.CatmullRomCurve3(
  [
    [-0.02, 0.4, 13.5],
    [0.02, 0.58, 14],
    [-0.14, 0.72, 14.6],
    [-0.38, 0.75, 15.6],
    [-0.6, 0.65, 17.2],
    [-0.73, 0.49, 19.5],
    [-0.76, 0.32, 22.5],
    [-0.73, 0.16, 26],
    [-0.66, 0.035, 30],
    [-0.55, -0.05, 35],
    [-0.42, -0.095, 42],
  ].map((p) => aim(...p)),
  false,
  'centripetal',
);
upright = false;
// [launch, z on the lip, place on the arc at t = 5, size, sideways step, wait over the lip]
export const FLY = [
  [2.1, -2.6, 0.997, 0.779, -0.049, 0.037],
  [2.255, 1.844, 0.91, 0.947, -0.021, 0.329],
  [2.822, 2.547, 0.772, 0.727, 0.005, 0.078],
  [3.231, 1.101, 0.643, 1.005, 0.045, 0.126],
  [3.512, 0.417, 0.563, 0.732, 0.01, 0.38],
  [3.97, 2.143, 0.239, 0.729, -0.078, 0.241],
  [4.197, -0.993, 0.116, 1.213, -0.038, 0.321],
].map(([t0, z, v1, size, side, hold], i) => ({ t0, z, v1, size, side, hold, i, ph: hash(i, 77) }));
const v3 = () => new THREE.Vector3(),
  cM = new THREE.Matrix4(),
  c0 = v3(),
  P1 = v3(),
  P2 = v3(),
  X = v3(),
  Y = v3(),
  Zv = v3(),
  X2 = v3();
const lane = (v) => LANE.getPoint(clamp(v));
const fly = (c, tau, out) => {
  const x = Math.max(0, tau),
    hold = c.hold,
    y = Math.max(0, x - hold),
    n = y / (5 - c.t0 - hold),
    v = c.v1 * n,
    w = smoother(0, 1.0, y);
  out.set(c0.x - 1.2 * x, c0.y + (2.3 - 3 * hold) * x, c0.z + 0.6 * x);
  const L = lane(v),
    T = LANE.getTangent(clamp(v)),
    sd = c.side * (1 + 1.6 * (1 - n));
  L.x += -T.y * sd;
  L.y += T.x * sd + 0.5 * sd * Math.abs(T.z);
  return out.lerp(L, w);
};
function pose(c, t) {
  // -> cM, P1 and the phase values, or null before the bird exists
  const g = sstep(c.t0 - 0.22, c.t0 + 0.1, t);
  if (g <= 0) return null;
  const q = main.at(0.02, c.z);
  c0.set(q.p[0] - 0.15, q.p[1] - 0.3, c.z + 0.1);
  const tau = Math.max(0, t - c.t0),
    f = sstep(0.0, 0.42, tau);
  fly(c, tau, P1);
  fly(c, tau + 0.06, P2);
  X.copy(P2).sub(P1).normalize();
  fly(c, tau + 0.26, P2);
  X2.copy(P2);
  fly(c, tau + 0.2, P2);
  X2.sub(P2).normalize();
  const turn = X.x * X2.z - X.z * X2.x;
  X.y *= 0.8;
  X.normalize();
  Y.set(0, 1, 0);
  Zv.crossVectors(X, Y).normalize();
  Y.crossVectors(Zv, X);
  const bank = clamp(turn * 1.6, -0.65, 0.65) * f + 0.08 * Math.sin(t * 2.3 + c.i);
  Y.multiplyScalar(Math.cos(bank)).addScaledVector(Zv, Math.sin(bank)).normalize();
  Zv.crossVectors(X, Y);
  const sz = c.size * g * lerp(0.75, 1, f);
  cM.makeBasis(X.multiplyScalar(sz), Y.multiplyScalar(sz), Zv.multiplyScalar(sz)).setPosition(P1);
  return { g, f, ph: tau * BEAT * lerp(0.94, 1.06, c.ph) - 0.1, glide: 0.4 * sstep(1.5, 2.2, tau) * c.ph };
}
function cranes(t) {
  for (const c of FLY) {
    const o = pose(c, t);
    if (!o) continue;
    B.M = cM;
    B.ws = clamp(19 / P1.distanceTo(cam.position), 0.34, 1) * lerp(0.55, 1, o.g);
    crane(B, 6000 + c.i, o.ph, o.f, o.glide);
  }
  B.M = null;
}
function update(t) {
  camera(t);
  skyU.T.value = t;
  main.update(t);
  B.reset();
  mainFoam(B, t);
  placeBoat(t);
  B.M = boatM;
  boat(B, t);
  B.M = null;
  cranes(t);
  B.commit();
}
window.draw = (t) =>
  A.frame(t, {
    camera: cam,
    N: Math.max(3, Math.round(24 * LOOK.props.detail)),
    shutter: 0,
    update,
    draw: (tg, i, N, h) => PR.draw(S, tg, i, N, h, t),
    grade: { mode: 0, bloom: 0, vig: 0, grain: 0.004, contrast: 1, sat: 1 },
  });
