// The three places behind the page: the forge on its tower, the workshop, and the fan at the end. The page scrolls normally;
// the camera only follows it. One movie (media/wall.mp4) feeds every screen in here.
import * as THREE from 'three';
import * as T from './toys.js';
import { SAMPLES } from './samples.js';
const { C, V, clamp, mix, smooth, back } = T, $ = (q) => document.querySelector(q), TAU = Math.PI * 2;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const at = (name) => SAMPLES.findIndex((s) => s.file.endsWith(name));
export const SKY = { gold: '#FFB81E', blue: '#2A35DC', pink: '#FF8FC1' };
const DUSK = [[0, SKY.gold], [.3, '#FF8A3C'], [.52, '#F4508C'], [.76, '#7B36E0'], [1, SKY.blue]].map(([k, c]) => [k, new THREE.Color(c)]);
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);

/** A movie for the screens. It is part of the page but not shown. Shown, even tiny, it halves the frame rate in Chrome. */
function reel(settings) { const v = Object.assign(document.createElement('video'), { muted: true, loop: true, playsInline: true, className: 'reel', tabIndex: -1, ...settings }); v.setAttribute('aria-hidden', 'true'); document.body.append(v); return v; }

/** The wall: a still picture first, then the movie. */
export function makeWall(base) {
  const video = reel({ preload: 'auto', src: `${base}${innerWidth * devicePixelRatio > 1500 ? 'wall' : 'wall-small'}.mp4` });
  const texture = new THREE.TextureLoader().load(`${base}wall.jpg`); texture.colorSpace = THREE.SRGBColorSpace; const wall = { video, texture, users: [], live: false };
  const film = () => { if (wall.live) return; wall.live = true; wall.texture = new THREE.VideoTexture(video); wall.texture.colorSpace = THREE.SRGBColorSpace; wall.users.forEach((m) => { m.map = wall.texture; m.needsUpdate = true; }); };
  video.addEventListener('playing', film, { once: true }); const play = () => video.play().catch(() => {});
  if (!calm) { play(); addEventListener('pointerdown', play, { once: true, passive: true }); } return wall;
}

export function start({ wall, base, onFront, onPick }) {
  const canvas = $('#world'), renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.02; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const env = T.studio(renderer); let W = 1, H = 1, tall = false, sharp = Math.min(devicePixelRatio || 1, 2), places = {}, pointer = { x: 0, y: 0, sx: 0, sy: 0, over: false }, ray = new THREE.Raycaster();

  // ================================================================ the forge and its tower
  const forge = (() => {
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(26, 1, .5, 90), lamp = T.light(scene, env, '#FFB070', { area: 6.5, far: 34 });
    const deck = T.platform(3), spin = new THREE.Group(); scene.add(deck);
    const stump = T.pile([[C.pink, .78, .1, .05], [C.ivory, .7, .08, .03]]); stump.position.set(.72, 0, .62); scene.add(stump);
    const anvil = T.anvil(); anvil.position.y = stump.userData.top; stump.add(anvil); anvil.rotation.y = -.42;
    const hero = T.pip(), hammer = T.mallet(); hero.root.position.set(-.86, 0, -.62); hero.root.rotation.y = .905; scene.add(hero.root); hero.root.add(hammer);
    const top = V(.72, .18 + .89, .62), sparks = new T.Sparks(scene, 72);
    const trees = [[0, -2.25, -1.2, .95], [1, 2.1, -1.55, .8], [2, 2.5, .5, .62], [1, -2.45, .55, .5]].map(([k, x, z, s]) => { const g = T.tree(k); g.position.set(x, 0, z); g.scale.setScalar(s); scene.add(g); return g; });
    const clouds = [[-3.1, -1.5, -4, .9], [3.4, -4.4, -3, .8], [4.3, .9, -7, 1.1], [-3.4, -4.6, -3, .75], [3.7, -9, -4, .9], [-1.9, -8.6, -6, 1.0]].map(([x, y, z, s], i) => { const g = T.cloud(i + 1); g.position.set(x, y, z); g.scale.setScalar(s); g.userData.x = x; scene.add(g); return g; });
    // the sun behind the sign: a disc of turned wood
    const sun = new THREE.Group(); [['#FF9D1C', 1], ['#FFE3A6', .87], ['#FFA62B', .82], ['#FFD15C', .52], ['#FF9D1C', .2]].forEach(([c, r], i) => { const m = T.put(T.drum(r, .08, .03, 0, 90), T.lac(c), 0, i * .05, 0, sun); m.castShadow = false; }); sun.rotation.x = Math.PI / 2; const disc = new THREE.Group(); disc.add(sun); scene.add(disc);

    // letters on strings
    const sign = new THREE.Group(); scene.add(sign);
    const letters = ['MOTION', 'FORGE'].flatMap((row, r) => [...row].map((char, i) => { const pivot = new THREE.Group(), m = T.letter(char, [[C.red, C.blue, C.pink, C.green, C.sea, C.red], [C.blue, C.red, C.sea, C.pink, C.green]][r][i]); pivot.add(m); sign.add(pivot);
      const cord = T.put(new THREE.CylinderGeometry(.011, .011, 1, 8), T.lac(C.ivory, .7), 0, 0, 0, pivot), knob = T.put(T.ball(.045, 18, 12), T.lac(C.gold), 0, 0, 0, pivot); cord.castShadow = false; return { char, r, i, pivot, m, cord, knob, a: 0, v: 0, w: 0, wv: 0, wait: 0, push: 0 }; }));

    // phones that come out of the anvil
    const fresh = [at('chai-stall'), at('voxel-island'), at('pose-dance'), at('sabzi-drama'), at('clay-bloom'), at('riso-kites'), at('rickshaw-run'), at('tiny-workers'), at('what-if'), at('marble-art'), at('press-crush'), at('light-peacock')];
    const slots = [[-1.62, 3.5, -1.7, .14], [-.8, 4.98, -1.4, .07], [.75, 5.0, -1.0, -.03], [2.4, 4.35, -1.3, -.14], [2.95, 2.5, -.9, -.2]], flock = new T.Phones(slots.length + 1, wall, scene);
    const flying = Array.from({ length: slots.length + 1 }, (_, i) => ({ slot: i < slots.length ? i : -1, age: 9, gone: i < slots.length ? -1 : 9, hot: 0 })); flying.forEach((p, i) => flock.show(i, fresh[i], T.BRIGHT[(i * 2 + 1) % 7])); let turn = 0, nextFilm = flying.length;

    // the tower
    const STEP = .62, TURN = TAU / 6.6, R = 2.45, N = SAMPLES.length, tower = new T.Phones(N, wall, scene); SAMPLES.forEach((_, i) => tower.show(i, i));
    let pole = null; const pegs = new THREE.InstancedMesh(new THREE.CylinderGeometry(.06, .06, 1, 12), T.lac(C.ivory), N), knots = new THREE.InstancedMesh(T.ball(.15, 20, 14), T.lac(C.gold), N), peg = new THREE.Object3D(); for (const m of [pegs, knots]) { m.frustumCulled = false; scene.add(m); }
    // the phone in front plays its real movie, which is sharper than its place on the wall
    const film = reel({ preload: 'none' }), filmMap = new THREE.VideoTexture(film); filmMap.colorSpace = THREE.SRGBColorSpace;
    const near = new THREE.Mesh(T.screenShape(), new THREE.MeshBasicMaterial({ map: filmMap, toneMapped: false, transparent: true, opacity: 0 })); near.renderOrder = 2; near.visible = false; scene.add(near); let nearIs = -1, still = 0;
    film.addEventListener('playing', () => { film.dataset.on = nearIs; });

    let D = 16, look = 2.1, high = 7, wide = 12, Y0 = -5, cur = 0, seen = -1, blow = -1, did = false, rest = .9, shake = 0, squash = 0, squashV = 0, squint = 0; const spot = V(), a1 = V(), a2 = V();
    const POSE = { rest: [1.46, .82, .98, 0, 0], up: [1.95, .86, 1.72, -.2, -.1], hit: [1.62, .86, -.02, .24, .16], off: [1.72, .84, .42, .06, 0] };
    const pose = (from, to, k) => POSE[from].map((x, i) => mix(x, POSE[to][i], k));
    function swing(s) { return s < 0 ? POSE.rest : s < .34 ? pose('rest', 'up', smooth(s / .34)) : s < .41 ? POSE.up : s < .51 ? pose('up', 'hit', ((s - .41) / .1) ** 2.2) : s < .57 ? POSE.hit : s < .76 ? pose('hit', 'off', smooth((s - .57) / .19)) : pose('off', 'rest', smooth((s - .76) / .5)); }
    function land() {
      sparks.burst(top, calm ? 8 : 22, 5.2); squashV -= 3.4; shake = 1; const slot = turn++ % slots.length, old = flying.find((p) => p.slot === slot && p.gone < 0), i = flying.findIndex((p) => p.gone > .6 || p.slot < 0), p = flying[i];
      if (p) { if (old) old.gone = 0; Object.assign(p, { slot, age: 0, gone: -1 }); const n = fresh[nextFilm++ % fresh.length]; flock.show(i, n, T.BRIGHT[nextFilm % 7]); }
      letters.forEach((l) => { l.wait = .03 + .028 * (letters.length - l.i * 1.4 + l.r); l.push = (Math.random() > .5 ? 1 : -1) * (.32 + Math.random() * .3); });
    }
    const strike = () => { if (blow < 0 || blow > .8) { blow = 0; did = false; } };

    function resize() {
      camera.aspect = W / H; camera.fov = tall ? 30 : 26; D = tall ? clamp(9.6 / (W / H), 18, 23) : clamp(26.5 / (W / H), 15.2, 20); look = tall ? 2.55 : 2.15; high = 2 * D * Math.tan(camera.fov * Math.PI / 360); wide = high * W / H; Y0 = look - high;
      if (pole) scene.remove(pole); pole = T.spindle(high + N * STEP + 9); pole.position.y = deck.userData.bottom; scene.add(pole);
      // the sign hangs in the free part of the first screen
      const gutter = Math.max(W * .05, (W - 1240) / 2, 18), space = tall ? W - gutter * 2 : Math.min(W * .53, 760), Z = -1.2, EM = tall ? 3.98 : 3.62, LINE = .75; let em = space / EM; em = Math.min(em, H * (tall ? .15 : .29)); const headroom = tall ? 98 : clamp(H * .125, 74, 130);
      const cam = camera.clone(); aim(cam, 0, 0, 0); const px = (x, y) => { const d = V(x / W * 2 - 1, 1 - y / H * 2, .5).unproject(cam).sub(cam.position); return cam.position.clone().addScaledVector(d, (Z - cam.position.z) / d.z); };
      const o = px(gutter, headroom), unit = px(gutter + em, headroom).x - o.x, LONG = 1.5; sign.position.copy(o); sign.scale.setScalar(unit);
      let x = 0, r = 0; for (const l of letters) { if (l.r !== r) { r = l.r; x = 0; } const adv = l.m.userData.wide + .075; l.x = x + adv / 2; x += adv; const topY = -r * LINE, L = LONG + r * LINE; l.pivot.position.set(l.x, LONG, r ? -.2 : 0); l.m.position.y = -L - l.m.userData.top; l.cord.scale.y = L; l.cord.position.y = -L / 2; l.knob.position.y = -L; l.h = topY; }
      disc.position.copy(px(tall ? W * .5 : gutter + em * 1.95, headroom + em * .62)).add(V(0, 0, -2.6)); disc.scale.setScalar(unit * (tall ? 1.15 : 1.02));
      document.documentElement.style.setProperty('--sign', `${Math.round(headroom + em * (LINE + .76))}px`); slots.fit = tall ? [.7, .8, .72] : [1, 1, 1];
      camera.updateProjectionMatrix();
    }
    /** down: 0 on the forge, 1 at the top of the tower. far: which phone is in front. */
    function aim(cam, down, far, now) {
      const y = look - high * down - far * STEP, tilt = mix(tall ? .16 : .14, .035, smooth(down)), d = mix(D, tall ? D * .86 : 14.2, smooth(down)); cam.aspect = W / H; cam.fov = camera.fov;
      cam.position.set(pointer.sx * .5 * now, y + Math.sin(tilt) * d + pointer.sy * .25 * now, Math.cos(tilt) * d); cam.rotation.set(-tilt, 0, 0); if (now) cam.rotation.y = pointer.sx * .03;
      const fx = tall ? .5 : mix(.755, .7, down), fy = tall ? mix(.71, .32, down) : mix(.6, .5, down); cam.setViewOffset(W, H, -(fx - .5) * W, -(fy - .5) * H, W, H); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
    }
    let down = 0;
    function update(dt, t, jump) {
      const y = scrollY, goalDown = clamp(y / places.top.h), run = places.tower.h - H, f = clamp((y - places.tower.y) / run) * (N - 1), whole = Math.round(f), part = f - whole, goal = whole + Math.sign(part) * smooth(Math.max(0, Math.abs(part) - .22) / .28) * .5;
      down = jump ? goalDown : mix(down, goalDown, ease(16, dt)); cur = jump ? goal : mix(cur, goal, ease(9, dt)); if (Math.abs(cur - goal) < .0004) cur = goal; aim(camera, down, cur, calm ? 0 : 1);
      const upTop = down < .75, k = smooth(shake); shake = Math.max(0, shake - dt * 5); camera.position.y += Math.sin(t * 70) * .035 * k * (calm ? 0 : 1);
      const c = new THREE.Color(); { let i = 1; while (i < DUSK.length - 1 && DUSK[i][0] < down) i++; c.copy(DUSK[i - 1][1]).lerp(DUSK[i][1], clamp((down - DUSK[i - 1][0]) / (DUSK[i][0] - DUSK[i - 1][0]))); } document.body.style.backgroundColor = `#${c.getHexString()}`; lamp.fill.groundColor.copy(c).lerp(new THREE.Color('#fff'), .25);
      document.documentElement.dataset.tone = down > .42 ? 'light' : 'dark'; lamp.sun.position.set(-5, camera.position.y + 9, 9); lamp.sun.target.position.set(0, camera.position.y - (upTop ? 2 : .4), 0);
      deck.visible = hero.root.visible = stump.visible = sign.visible = disc.visible = flock.body.visible = flock.face.visible = down < .97; trees.forEach((g) => { g.visible = deck.visible; });
      clouds.forEach((g, i) => { g.position.x = g.userData.x + Math.sin(t * .12 + i * 2) * .5; });

      if (deck.visible) {
        if (blow >= 0) { blow += dt; if (!did && blow >= .51) { did = true; land(); } if (blow > 1.3) { blow = -1; rest = .75; } } else if (!calm && down < .5 && (rest -= dt) < 0) strike();
        const [gy, gz, ang, lean, nod] = swing(blow); hammer.position.set(0, gy + (blow < 0 ? Math.sin(t * 2.6) * .025 : 0), gz); hammer.rotation.x = -ang - (blow < 0 ? Math.sin(t * 2.6 + .5) * .03 : 0); hero.up.rotation.x = lean; hero.head.rotation.x = nod - lean * .5;
        squint = mix(squint, blow > .38 && blow < .95 ? 1 : 0, ease(22, dt)); hero.head.rotation.y = mix(hero.head.rotation.y, blow > .2 && blow < 1 ? -.08 : -.42 + pointer.sx * .35, ease(6, dt)); hero.live(dt, t, { lookX: blow < 0 ? pointer.sx : .3, lookY: blow < 0 ? pointer.sy : -.5, squint });
        hero.root.updateMatrixWorld(true); a1.set(0, 0, 0); a2.set(0, 0, .3); hero.up.worldToLocal(hammer.localToWorld(a1)); hero.up.worldToLocal(hammer.localToWorld(a2)); a1.x -= .1; a2.x += .1; hero.reach(hero.arms[1], a2, V(.8, -1, -.1)); hero.reach(hero.arms[0], a1, V(-.8, -1, -.1));
        squashV += (-squash * 420 - squashV * 15) * dt; squash = clamp(squash + squashV * dt, -.3, .3); anvil.scale.set(1 - squash * .5, 1 + squash, 1 - squash * .5); deck.position.y = squash * .08;
        flying.forEach((p, i) => {
          p.age += dt; if (p.gone >= 0) p.gone += dt; if (p.slot < 0) return flock.place(i, 0, -50, 0, 0, 0, 0, 0);
          const [x0, y0, z0, tilt] = slots[p.slot], [sx, sy, sc] = slots.fit, x = x0 * sx, yy = y0 * sy + (calm ? 0 : Math.sin(t * 1.3 + p.slot * 1.9) * .07), q = clamp(p.age / .95), e = 1 - (1 - q) ** 3; p.hot = mix(p.hot, over?.flock === i ? 1 : 0, ease(12, dt)); let size = .74 * sc * (1 + p.hot * .12);
          if (p.gone >= 0) { const g = p.gone / .6; if (g >= 1) { p.slot = -1; return flock.place(i, 0, -50, 0, 0, 0, 0, 0); } return flock.place(i, x + tilt * -4 * g, yy + (tall ? .5 : 3.2) * g * g, z0 - g, 0, g * 5, tilt - g * 1.2, size * (1 - g * g)); }
          const arc = Math.sin(q * Math.PI) * 1.5 * (1 - q * .4); flock.place(i, mix(top.x, x, e), mix(top.y + .4, yy, e) + arc * .55, mix(top.z, z0, e), -.05 + p.hot * .05, (1 - e) * TAU + tilt * -.9 + pointer.sx * .12, tilt * e + Math.sin(t * 1.1 + i) * .02, size * back(q * 1.25));
        });
        for (const l of letters) {
          if (l.wait > 0 && (l.wait -= dt) <= 0) { l.v += l.push * .2; l.wv += l.push * 3.4; } if (over?.letter === l && !l.warm) { l.v += pointer.vx * .5 + .12; l.wv += 2.6; } l.warm = over?.letter === l;
          l.v += (-l.a * 26 - l.v * 1.5) * dt; l.a += l.v * dt; l.wv += (-l.w * 40 - l.wv * 2.1) * dt; l.w += l.wv * dt; const idle = calm ? 0 : Math.sin(t * .9 + l.i * .8 + l.r) * .008; l.pivot.rotation.z = l.a + idle; l.m.rotation.y = l.w * .6 - .1 + idle * 4;
        }
        sun.rotation.y = t * .06; sparks.update(dt);
      }

      if (down > .05) {
        for (let j = 0; j < N; j++) {
          const q = j - cur; if (Math.abs(q) > 9) { tower.place(j, 0, -999, 0, 0, 0, 0, 0); peg.scale.setScalar(.0001); peg.updateMatrix(); pegs.setMatrixAt(j, peg.matrix); knots.setMatrixAt(j, peg.matrix); continue; }
          const w = Math.exp(-q * q * 2.8), ang = q * TURN, r = R + w * 1.15, py = Y0 - j * STEP + (calm ? 0 : Math.sin(t * 1.2 + j * 1.7) * .03 * (1 - w)), px = Math.sin(ang) * r, pz = Math.cos(ang) * r, size = .92 + w * (tall ? .72 : .92);
          tower.place(j, px, py, pz, w * pointer.sy * -.08, ang + w * pointer.sx * .22, 0, size * (over?.tower === j && w < .5 ? 1.07 : 1));
          if (w > .5) { near.position.copy(tower.dummy.position); near.quaternion.copy(tower.dummy.quaternion); near.scale.copy(tower.dummy.scale); near.translateZ((T.PHONE.thick / 2 + .006) * size); }
          peg.scale.set(1, r - .35, 1); peg.position.set(Math.sin(ang) * (r + .3) / 2, py, Math.cos(ang) * (r + .3) / 2); peg.rotation.set(Math.PI / 2, 0, -ang, 'YXZ'); peg.rotation.set(0, 0, 0); peg.quaternion.setFromUnitVectors(V(0, 1, 0), V(Math.sin(ang), 0, Math.cos(ang))); peg.updateMatrix(); pegs.setMatrixAt(j, peg.matrix); peg.scale.set(1, 1, 1); peg.position.set(Math.sin(ang) * .62, py, Math.cos(ang) * .62); peg.updateMatrix(); knots.setMatrixAt(j, peg.matrix);
        } pegs.instanceMatrix.needsUpdate = knots.instanceMatrix.needsUpdate = true;
        const i = Math.round(cur); if (i !== seen) { seen = i; onFront(i); }
        // the sharp movie starts when a phone stays in front for a moment
        still = Math.abs(cur - i) < .03 && down > .96 ? still + dt : 0; if (nearIs !== i || down < .8) { near.material.opacity = 0; near.visible = false; if (nearIs >= 0 && nearIs !== i) { film.pause(); nearIs = -1; film.dataset.on = -1; } }
        if (still > .35 && nearIs !== i && !calm && !document.querySelector('dialog[open]')) { nearIs = i; film.src = `${base}full/${SAMPLES[i].file}.mp4`; film.play().catch(() => {}); }
        if (nearIs === i && +film.dataset.on === i && film.readyState > 2) { near.visible = true; near.material.opacity = Math.min(1, near.material.opacity + dt * 5); }
      } tower.body.visible = tower.face.visible = pegs.visible = knots.visible = down > .05;
      const tag = $('#hit'); if (tag) { spot.copy(top).add(V(.2, -.62, 1)).project(camera); tag.style.transform = `translate(${((spot.x + 1) / 2 * W).toFixed(1)}px, ${((1 - spot.y) / 2 * H + down * 0).toFixed(1)}px)`; tag.style.opacity = down < .12 ? 1 : 0; tag.tabIndex = down < .12 ? 0 : -1; }
    }
    function touch() {
      if (down < .8) { const l = ray.intersectObjects(letters.map((l) => l.m), false)[0]; if (l) return { letter: letters.find((x) => x.m === l.object) }; const p = ray.intersectObject(flock.body)[0]; if (p) return { flock: p.instanceId, hand: true }; if (ray.intersectObjects([anvil, hero.root], true)[0]) return { anvil: true, hand: true }; }
      if (down > .4) { const p = ray.intersectObject(tower.body)[0]; if (p) return { tower: p.instanceId, hand: true }; } return null;
    }
    function tap(o) { if (o.anvil) strike(); else if (o.letter) { o.letter.v += 1.6 * (Math.random() > .5 ? 1 : -1); o.letter.wv += 9; } else if (o.flock >= 0) onPick(flock.shows[o.flock]); else if (o.tower >= 0) o.tower === Math.round(cur) ? onPick(o.tower) : go(o.tower); }
    const go = (i) => scrollTo({ top: places.tower.y + clamp(i, 0, N - 1) / (N - 1) * (places.tower.h - H), behavior: calm ? 'auto' : 'smooth' });
    return { scene, camera, resize, update, touch, tap, go, strike, sleep: () => { film.pause(); nearIs = -1; film.dataset.on = -1; } };
  })();

  // ================================================================ the workshop
  const shop = (() => {
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(26, 1, .5, 90), lamp = T.light(scene, env, '#FF9CC9', { area: 8, far: 40 }), GAP = 15; T.floor(scene, '#A1124F', 140);
    const base = (x, colors, r = 3.5) => { const g = T.pile([[colors[0], r, .2, .08], [colors[1], r * .93, .07, .03], [colors[2], r * .9, .08, .03]]); g.position.x = x; T.face(r * .885, colors[2], .3525, g); scene.add(g); }; const FLOOR = .355;
    base(0, [C.blue, C.ivory, C.gold]); base(GAP, [C.red, C.ivory, C.sea]); base(GAP * 2, [C.green, C.ivory, C.orange], 3.9);
    [[-4.6, -3, 0, 1.3], [4.7, -3.4, 1, 1.25], [6.4, -1.2, 2, 1], [8.9, -4, 0, 1.6], [10.4, .6, 1, .8], [19.8, -3, 2, 1.3], [21.8, -4.4, 1, 1.5], [23.4, -.6, 0, 1], [35, -3.6, 2, 1.5], [36.6, -1, 0, 1.1], [-7, -.8, 1, .9]].forEach(([x, z, k, s]) => { const g = T.tree(k); g.position.set(x, 0, z); g.scale.setScalar(s); scene.add(g); });
    const balls = [[7.5, 1.1, C.gold, .42], [8.3, 1.7, C.blue, .26], [22.6, 1.4, C.red, .46], [21.7, 2, C.gold, .24], [5.5, 1.9, C.red, .3]].map(([x, z, c, r]) => T.put(T.ball(r), T.lac(c), x, r, z, scene));
    const sky = [[-5, 6.6, -7, 1.2], [5, 7.6, -9, 1.5], [13, 6.8, -8, 1.3], [22, 7.4, -9, 1.5], [30, 7.7, -9, 1.3], [38, 6.6, -8, 1.4]].map(([x, y, z, s], i) => { const g = T.cloud(i + 11); g.position.set(x, y, z); g.scale.setScalar(s); scene.add(g); return g; });
    const guy = T.pip(); scene.add(guy.root); const homes = [-2.25, GAP - 2.75, GAP * 2 - 2.95], sparks = new T.Sparks(scene, 54, FLOOR);
    // one: three blocks
    const blocks = [['ffmpeg', C.red, .1, 0, .12], ['git', C.sea, 1.78, 0, -.1], ['uv', C.blue, .98, 1.5, .06]].map(([word, color, x, y, turn], i) => { const g = T.block(word, color, 1.5); g.position.set(x, 20, .2); scene.add(g); return { g, y: FLOOR + y, turn, wait: .15 + i * .28, h: 9, v: 0, down: false, squash: 0, sv: 0 }; });
    // two: a laptop
    const lap = T.laptop(); lap.group.position.set(GAP + .55, FLOOR, .1); lap.group.rotation.y = -.22; scene.add(lap.group);
    // three: the machine
    const mac = T.machine(); mac.group.position.set(GAP * 2 - .3, FLOOR, -.1); mac.group.scale.setScalar(.95); scene.add(mac.group); const say = T.bubble(4.7, 1.6); say.group.position.set(GAP * 2 - .5, 5.5, .2); scene.add(say.group);
    const made = new T.Phones(2, wall, scene); let film = at('chai-stall'), before = -1, ride = 9, words = '', wantText = '', typed = 0, command = '', shownAt = '', s = 0, last = 0, face = .5;
    const tiles = 'चAअBकC'.split('').map((ch, i) => { const g = new THREE.Group(), col = T.BRIGHT[i % 7]; T.put(new T.RoundedBoxGeometry(.34, .34, .34, 4, .06), T.lac(col), 0, 0, 0, g); const b = T.board(96, 96, (c) => { c.fillStyle = '#FFF3DC'; c.font = '700 74px "Anek Latin", "Kohinoor Devanagari", "Nirmala UI", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(ch, 48, 54); }); b.show(); const m = new THREE.Mesh(new THREE.PlaneGeometry(.3, .3), new THREE.MeshBasicMaterial({ map: b.texture, transparent: true })); m.position.z = .175; g.add(m); scene.add(g); return g; });
    const puffs = Array.from({ length: 5 }, () => T.put(T.ball(.2, 20, 14), T.lac('#ffffff', .7), 0, -9, 0, scene));
    let far = 15;
    function resize() { camera.fov = tall ? 30 : 26; far = tall ? clamp(11.8 / (W / H), 21, 27) : clamp(30 / (W / H), 17, 24); }
    function update(dt, t, jump) {
      const mid = scrollY + H / 2, c = places.steps; let goal = mid <= c[0] ? 0 : mid >= c[2] ? 2 : mid < c[1] ? (mid - c[0]) / (c[1] - c[0]) : 1 + (mid - c[1]) / (c[2] - c[1]); const n = Math.floor(goal), g = goal - n; goal = n + smooth((g - .22) / .56); s = jump ? goal : mix(s, goal, ease(8, dt));
      document.body.style.backgroundColor = SKY.pink; document.documentElement.dataset.tone = 'dark';
      const x = s * GAP, tilt = .13, mirror = tall ? 0 : Math.abs(s - 1) < 1 ? smooth(1 - Math.abs(s - 1)) : 0, last3 = smooth(s - 1), fx = tall ? .5 : mix(mix(.71, .74, last3), .29, mirror), fy = tall ? mix(.27, .33, last3) : mix(.57, .62, last3), D = far * (1 + last3 * .1), rise = places.use.y - scrollY > 0 ? (places.use.y - scrollY) / H : 0;
      camera.aspect = W / H; camera.position.set(x + pointer.sx * .5, 2.3 + Math.sin(tilt) * D + pointer.sy * .2, Math.cos(tilt) * D); camera.rotation.set(-tilt, pointer.sx * .025, 0); camera.setViewOffset(W, H, -(fx - .5) * W, -(fy - .5 + rise * .3) * H, W, H); camera.updateProjectionMatrix();
      lamp.sun.position.set(x - 5, 12, 9); lamp.sun.target.position.set(x, 0, 0); sky.forEach((g, i) => { g.position.y += Math.sin(t * .5 + i) * .0012; });
      // Pip hops from place to place
      const i = Math.min(1, Math.floor(s)), f = s - i, hop = smooth(f), px = mix(homes[i], homes[i + 1], hop), going = clamp(Math.abs(s - last) / Math.max(dt, .001) * 2.5), arc = Math.abs(Math.sin(hop * Math.PI * 5)); guy.root.position.set(px, FLOOR * (1 - Math.min(1, Math.sin(hop * Math.PI) * 6)) + arc * .95 * (hop > .001 && hop < .999 ? 1 : 0), .5); face = mix(face, going > .15 ? Math.sign(s - last) * 1.3 : .5, ease(7, dt)); guy.root.rotation.y = face; last = s;
      guy.head.rotation.y = mix(guy.head.rotation.y, going > .15 ? 0 : -.15 + pointer.sx * .3, ease(5, dt)); guy.live(dt, t, { lookX: going > .15 ? .4 : .5 + pointer.sx * .5, lookY: s > 1.6 ? .3 : pointer.sy * .5 }); const lift = Math.max(smooth(arc * 1.2) * (hop > .001 && hop < .999 ? .8 : 0), s < .3 && blocks[2].down && blocks[2].cheer > 0 ? 1 : 0); blocks[2].cheer = (blocks[2].cheer ?? 1.6) - (blocks[2].down ? dt : 0);
      guy.lift = mix(guy.lift || 0, lift, ease(12, dt)); s > 1.75 && going < .15 ? guy.wave(t * .6) : guy.rest(t, guy.lift);
      // the blocks fall when the first step is seen
      const open = scrollY + H * .62 > places.steps[0] - H * .1; blocks.forEach((b) => { if (calm) { b.h = 0; b.down = true; } else if (open && !b.down) { if ((b.wait -= dt) < 0) { b.v -= 26 * dt; b.h += b.v * dt; if (b.h <= 0) { b.h = 0; if (b.v < -4) { sparks.burst(V(b.g.position.x, b.y + .1, .9), 7, 2.6); b.sv = b.v * .22; b.v *= -.26; } else { b.v = 0; b.down = true; } } } } b.sv += (-b.squash * 300 - b.sv * 13) * dt; b.squash += b.sv * dt; b.g.position.y = b.y + b.h; b.g.scale.set(1 - b.squash * .5, 1 + b.squash, 1 - b.squash * .5); b.g.rotation.y = b.turn + b.h * .12; });
      // the laptop types what the page shows
      if (s > .55 && s < 1.5) typed = calm ? command.length : Math.min(command.length + 14, typed + dt * 34); const n1 = Math.min(command.length, Math.floor(typed)), ready = typed >= command.length + 13, caret = calm || Math.floor(t * 2) % 2, key = `${command}|${n1}|${ready}|${caret}`; if (key !== shownAt && Math.abs(s - 1) < .8) { shownAt = key; lap.show(command.slice(0, n1), ready, caret && !ready); } lap.press(t, n1 < command.length && Math.abs(s - 1) < .5);
      // the machine
      if (s > 1.2) {
        ride += dt; const busy = ride < 1.5 ? 1 : .18; mac.gears.forEach((m, k) => { m.rotation.z += dt * (k % 2 ? -1 : 1) * [2, 2.7, 3.4][k] * (calm ? 0 : busy * 2 + .3); }); mac.rollers.forEach((r) => { r.rotation.y += dt * 3 * busy; }); mac.box.scale.set(1 + Math.sin(t * 34) * .008 * (busy > .5), 1 - Math.sin(t * 34) * .012 * (busy > .5) + Math.sin(t * 3) * .004, 1); mac.bulbs.forEach((m, k) => { m.emissiveIntensity = busy > .5 ? (Math.floor(t * 8) % 3 === k ? 1.3 : .1) : k === 2 ? .8 : .1; });
        const place = (i, q, leaving) => { const e = smooth(q), z = 1.12; made.place(i, GAP * 2 + mix(.55, leaving ? 6.4 : 2.62, e), FLOOR + .52 + T.PHONE.h * z * .58 * mix(.55, 1, e), .12, 0, -.24 * e + (1 - e) * .6, leaving ? -q * .4 : Math.sin(e * Math.PI) * -.1, z * mix(.2, 1, smooth(q * 1.5)) * (leaving ? 1 - q * q : 1)); };
        place(0, clamp((ride - .5) / 1.1), false); if (before >= 0 && ride < .7) made.place(1, GAP * 2 + mix(2.62, 6.4, smooth(ride / .7)), FLOOR + 1.68 - ride * ride * 2.4, .12, 0, -.24, -ride * .8, 1.12 * (1 - (ride / .7) ** 3)); else made.place(1, 0, -50, 0, 0, 0, 0, 0); if (ride < .5) made.place(0, 0, -50, 0, 0, 0, 0, 0);
        if (words !== wantText) { words = wantText; say.show(words); } say.group.position.y = 5.42 + Math.sin(t * 1.4) * .06; say.group.rotation.set(0, -.04 + pointer.sx * .1, Math.sin(t * 1.1) * .012);
        const m = V(GAP * 2 - .3 - .52, 0, -.1); tiles.forEach((g, k) => { const q = calm ? k / tiles.length : (t * .42 + k / tiles.length) % 1; g.position.set(m.x + Math.sin(k * 2.4) * .5 * (1 - q), mix(4.55, 2.95, q * q), m.z + .1); g.rotation.set(q * 3 + k, k + q * 2, q * 2); g.rotation.set(Math.sin(k + q * 5) * .5, Math.sin(k * 2 + q * 4) * .6, q * 2 - 1); g.scale.setScalar(smooth(q * 6) * smooth((1 - q) * 5) * .95 + .001); });
        puffs.forEach((p, k) => { const q = (t * .36 + k / 5) % 1; p.position.set(GAP * 2 + .46 + Math.sin(q * 4 + k) * .16 * q, 3.75 + q * 1.5, -.4); p.scale.setScalar(calm ? .001 : (.5 + q * 1.1) * smooth(q * 5) * smooth((1 - q) * 2.4) + .001); });
      } sparks.update(dt); balls.forEach((b, k) => { b.position.y = b.geometry.parameters.radius + Math.max(0, Math.sin(t * 2.2 + k * 1.3)) ** 2 * .5 * (calm ? 0 : 1); });
    }
    made.show(0, film); made.show(1, film);
    return { scene, camera, resize, update, touch: () => (ray.intersectObject(made.body)[0] ? { made: 1, hand: true } : ray.intersectObject(mac.group, true)[0] ? { mac: 1, hand: true } : null), tap: (o) => { if (o.made) onPick(film); else ride = 0; },
      type(text) { command = text; typed = 0; }, ask(sample, text) { wantText = text; if (sample !== film) { before = film; made.show(1, film); film = sample; made.show(0, film); ride = 0; } } };
  })();

  // ================================================================ the fan at the end
  const fan = (() => {
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(26, 1, .5, 90), lamp = T.light(scene, env, '#FFB070', { area: 8, far: 40 }); T.floor(scene, '#B04A00', 60);
    const stand = T.pile([[C.red, 2.1, .3, .12], [C.ivory, 1.95, .08, .03], [C.blue, 1.85, .26, .11], [C.ivory, 1.4, .08, .03], [C.pink, 1.3, .14, .06]]); scene.add(stand); const Y = stand.userData.top, host = T.pip({ apron: false }); host.root.position.y = Y; scene.add(host.root);
    const rows = [[9, 3.6, .82, -1.1, 1.27], [7, 2.3, .64, -.75, 1.12]], cards = new T.Phones(16, wall, scene), order = ['light-peacock', 'chai-stall', 'pose-dance', 'voxel-island', 'sabzi-drama', 'tiny-workers', 'riso-kites', 'neon-drive', 'rangoli', 'ocean-dive', 'puffy-words', 'low-poly', 'clay-bloom', 'train-window', 'toy-globe', 'paper-monsoon'].map(at); order.forEach((n, i) => cards.show(i, n, T.BRIGHT[i % 7]));
    [[-5.4, -1.8, 0, 1.4], [5.5, -2, 1, 1.4], [4.1, .6, 2, .8], [-4, .8, 1, .8]].forEach(([x, z, k, s]) => { const g = T.tree(k); g.position.set(x, 0, z); g.scale.setScalar(s); scene.add(g); }); let D = 18, open = 0;
    return { scene, camera, resize() { camera.fov = tall ? 30 : 26; D = tall ? clamp(11.8 / (W / H), 22, 30) : clamp(33 / (W / H), 19, 27); },
      update(dt, t) {
        document.body.style.backgroundColor = SKY.gold; document.documentElement.dataset.tone = 'dark'; const see = clamp((scrollY + H - places.start.y) / H); open = calm ? 1 : mix(open, see > .42 ? 1 : 0, ease(3.2, dt)); const tilt = .1, fx = tall ? .5 : .73, fy = tall ? .8 : .6;
        camera.aspect = W / H; camera.position.set(pointer.sx * .5, 3.3 + Math.sin(tilt) * D, Math.cos(tilt) * D); camera.rotation.set(-tilt, pointer.sx * .025, 0); camera.setViewOffset(W, H, -(fx - .5) * W, -(fy - .5 + (1 - see) * .9) * H, W, H); camera.updateProjectionMatrix(); lamp.sun.position.set(-5, 12, 9);
        let i = 0; for (const [n, r, size, z, span] of rows) for (let k = 0; k < n; k++, i++) { const u = k / (n - 1) * 2 - 1, q = smooth(open * 1.5 - Math.abs(u) * .4), a = u * span * q, wave = calm ? 0 : Math.sin(t * 1.5 - Math.abs(u) * 3 + (r > 3 ? .6 : 0)) * .09; cards.place(i, Math.sin(a) * (r + wave) * mix(.6, 1, q), Y + 1.25 + Math.cos(a) * (r + wave) * mix(.6, 1, q), z - Math.abs(u) * .25, -.04, -a * .22, -a, size * mix(.3, 1, q) * (over?.card === i ? 1.08 : 1)); }
        host.head.rotation.y = pointer.sx * .3; host.live(dt, t, { lookX: pointer.sx, lookY: pointer.sy }); host.wave(calm ? 0 : t); host.root.rotation.y = pointer.sx * .15;
      }, touch: () => { const p = ray.intersectObject(cards.body)[0]; return p ? { card: p.instanceId, hand: true } : null; }, tap: (o) => onPick(cards.shows[o.card]) };
  })();

  // ================================================================ the clock
  let over = null, stage = null, then = 0, slow = 0, frames = 0, ready = false;
  const box = (el) => { const r = el.getBoundingClientRect(); return { y: r.top + scrollY, h: r.height }; };
  function measure() {
    const w = innerWidth, h = document.documentElement.clientHeight; if (w !== W || Math.abs(h - H) > (matchMedia('(pointer: coarse)').matches ? 130 : 0) || !ready) { W = w; H = h; tall = W / H < .95; renderer.setPixelRatio(sharp); renderer.setSize(W, H, false); canvas.style.height = `${H}px`; for (const s of [forge, shop, fan]) s.resize(); ready = true; }
    places = { top: box($('#top')), tower: box($('#tower')), videos: box($('#videos')), use: box($('#use')), questions: box($('#questions')), start: box($('#start')), steps: [...document.querySelectorAll('.step')].map((e) => { const b = box(e); return b.y + b.h / 2; }) };
  }
  const which = () => (scrollY < places.videos.y ? forge : scrollY + H > places.start.y ? fan : scrollY + H > places.use.y && scrollY < places.questions.y ? shop : null);
  function frame(ms) {
    requestAnimationFrame(frame); if (document.hidden) { then = ms; return; } const dt = Math.min(.05, (ms - then) / 1000 || .016), t = ms / 1000; then = ms; const next = which(), fresh = next !== stage; if (fresh && stage === forge) forge.sleep(); stage = next; if (!stage) { document.documentElement.dataset.tone = scrollY + 40 < places.use.y ? 'light' : 'dark'; return; }
    const was = pointer.sx; pointer.sx = mix(pointer.sx, calm ? 0 : pointer.x, ease(5, dt)); pointer.sy = mix(pointer.sy, calm ? 0 : pointer.y, ease(5, dt)); pointer.vx = clamp((pointer.sx - was) / dt, -2, 2);
    stage.update(dt, t, fresh); if (pointer.over) { ray.setFromCamera(new THREE.Vector2(pointer.x, pointer.y), stage.camera); over = stage.touch(); } else over = null; canvas.style.cursor = over?.hand ? 'pointer' : ''; renderer.render(stage.scene, stage.camera);
    if (dt > .024) slow++; if (++frames === 90) { if (slow > 45 && sharp > 1) { sharp = Math.max(1, sharp - .35); renderer.setPixelRatio(sharp); renderer.setSize(W, H, false); } slow = frames = 0; }  // a slow computer gets fewer pixels
  }
  addEventListener('pointermove', (e) => { pointer.x = e.clientX / W * 2 - 1; pointer.y = 1 - e.clientY / H * 2; pointer.over = e.target === canvas && e.pointerType !== 'touch'; }, { passive: true });
  document.addEventListener('pointerleave', () => { pointer.over = false; });
  canvas.addEventListener('click', (e) => { if (!stage) return; ray.setFromCamera(new THREE.Vector2(e.clientX / W * 2 - 1, 1 - e.clientY / H * 2), stage.camera); const o = stage.touch(); if (o) stage.tap(o); });
  new ResizeObserver(measure).observe(document.body); addEventListener('resize', measure); measure(); renderer.compile(forge.scene, forge.camera); requestAnimationFrame((t) => { then = t; frame(t); });
  return { go: forge.go, strike: forge.strike, type: shop.type, ask: shop.ask, redraw: measure, info: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, sharp }) };
}
