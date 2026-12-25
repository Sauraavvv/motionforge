/* The camera of MotionForge's own 3D styles. One picture is the mean of many quick ones. Each of them stands a hair beside the last inside
   the pixel, takes another point of the lamp, another piece of the sky, another spot in the lens and another moment of the open shutter.
   Smooth edges, soft shadows, dark corners, blur of depth and blur of motion all come out of that one idea, and none of it needs a random number. */
import * as THREE from 'three';
export { THREE };
export const W = LOOK.width, H = LOOK.height, TALL = LOOK.tall;

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a, b, k) => a + (b - a) * k;
export const span = (t, a, b) => clamp((t - a) / (b - a));
export const soft = (x) => x * x * (3 - 2 * x);
export const glide = (t, a, b) => soft(span(t, a, b));
export const rush = (x, p = 3) => x ** p;
export const land = (x, p = 3) => 1 - (1 - x) ** p;
export const swing = (x, p = 3) => x < .5 ? (2 * x) ** p / 2 : 1 - (2 - 2 * x) ** p / 2;
/* Shoots past its goal and settles. t is in seconds since the start. */
export const spring = (t, speed = 15, damp = 6.5) => t <= 0 ? 0 : 1 - Math.exp(-damp * t) * (Math.cos(speed * t) + damp / speed * Math.sin(speed * t));
export const dice = (seed) => () => { seed = seed + 0x6D2B79F5 | 0; let x = Math.imul(seed ^ seed >>> 15, 1 | seed); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };
const cell = (n, s) => dice(Math.imul(n, 7919) + s * 104729 | 0)();
export const drift = (x, s = 0) => { const i = Math.floor(x); return mix(cell(i, s), cell(i + 1, s), soft(x - i)) * 2 - 1; };
export const radical = (i, b) => { let f = 1, r = 0; for (i++; i > 0; i = Math.floor(i / b)) { f /= b; r += f * (i % b); } return r; };
/* A moment in steps, for everything that is animated by hand. */
export const twos = (t, rate = 12) => Math.floor(t * rate + 1e-6) / rate;

/* The sky lamp lights but leaves no highlight, or a polished thing would show one dot for every quick picture. */
const chunk = THREE.ShaderChunk;
chunk.lights_physical_pars_fragment = 'float gloss = 1.0;\n' + chunk.lights_physical_pars_fragment
  .replace('reflectedLight.directSpecular += irradiance * BRDF_GGX(', 'reflectedLight.directSpecular += gloss * irradiance * BRDF_GGX(')
  .replace('clearcoatSpecularDirect += ccIrradiance', 'clearcoatSpecularDirect += gloss * ccIrradiance');
chunk.lights_fragment_begin = chunk.lights_fragment_begin.replace(/(vDirectionalShadowCoord\[ i \] \) : 1\.0;\s*#endif\s*)RE_Direct\(/, '$1gloss = UNROLLED_LOOP_INDEX == 1 ? 0.0 : 1.0;\n\t\tRE_Direct(');
if (!chunk.lights_fragment_begin.includes('gloss')) throw Error('This version of three.js lights in another way');

const color = (c) => c instanceof THREE.Color ? c : new THREE.Color(c);
const target = (w, h, type, depth = false) => new THREE.WebGLRenderTarget(w, h, { type, depthBuffer: depth, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });

export function film(o = {}) {
  const set = { fov: 30, near: .1, far: 200, passes: 32, shutter: .5, lens: 0, focus: 10, glow: .25, glowFrom: 1, exposure: 1, contrast: 1, saturation: 1, vignette: .22, grain: .018, lift: '#000000', reach: 9, map: 2048, ...o };
  const canvas = document.getElementById('c');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1); renderer.setSize(W, H, false);
  renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(set.fov, W / H, set.near, set.far);
  const lamp = (size) => { const l = new THREE.DirectionalLight('#fff', 1); l.castShadow = true; l.shadow.mapSize.set(size, size); l.shadow.bias = -.0006; l.shadow.normalBias = .025; scene.add(l, l.target); return l; };
  const sun = lamp(set.map), dome = lamp(set.map / 2), fill = new THREE.HemisphereLight('#fff', '#888', 0); scene.add(fill);
  /* What a style changes from frame to frame. power is light on a surface that faces the lamp, sky.power that of an even bright sky. */
  const light = { from: [5, 8, 6], power: 2.6, color: '#fff2dd', size: .09, sky: '#bcd6ff', skyLow: '#ffe9d2', skyPower: 1, ground: '#b08d6a', bounce: .35, at: [0, 0, 0], ...o.light };
  const aim = (l, d) => {
    const r = set.reach, s = l.shadow.camera; l.target.position.set(...light.at); l.position.copy(d).multiplyScalar(r * 3).add(l.target.position);
    if (s.right !== r) { s.left = s.bottom = -r; s.right = s.top = r; s.near = .1; s.far = r * 6; s.updateProjectionMatrix(); } l.target.updateMatrixWorld();
  };
  const pass = target(W, H, THREE.HalfFloatType, true), sum = target(W, H, THREE.FloatType);
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), wall = new THREE.Scene(); sheet.frustumCulled = false; wall.add(sheet);
  const ink = (code, uniforms, more) => new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])),
    vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: 'varying vec2 v;\n' + code, ...more });
  const print = (mat, to, values = {}) => { for (const k in values) mat.uniforms[k].value = values[k]; sheet.material = mat; renderer.setRenderTarget(to); renderer.render(wall, flat); };
  const add = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true };
  const pour = ink('uniform sampler2D a; uniform float k; void main(){ vec3 c=texture2D(a,v).rgb; c=(c.r<1e4&&c.g<1e4&&c.b<1e4)?max(c,vec3(0.)):vec3(0.); gl_FragColor=vec4(min(c,vec3(40.))*k,1.); }', { a: null, k: 1 }, add);
  const small = Array.from({ length: 6 }, (_, i) => target(W >> i + 1, H >> i + 1, THREE.HalfFloatType));
  const sift = ink('uniform sampler2D a; uniform vec2 p; uniform float from; void main(){ vec3 c=vec3(0.); for(int i=0;i<4;i++) c+=min(texture2D(a,v+p*(vec2(i&1,i>>1)*2.-1.)).rgb,vec3(12.)); c*=.25; float m=max(c.r,max(c.g,c.b)); gl_FragColor=vec4(c*smoothstep(from*.75,from*1.6,m),1.); }', { a: null, p: new THREE.Vector2(), from: 1 });
  const shrink = ink('uniform sampler2D a; uniform vec2 p; void main(){ vec3 c=texture2D(a,v).rgb*4.; for(int i=0;i<4;i++) c+=texture2D(a,v+p*(vec2(i&1,i>>1)*2.-1.)).rgb; gl_FragColor=vec4(c/8.,1.); }', { a: null, p: new THREE.Vector2() });
  const spread = ink('uniform sampler2D a; uniform vec2 p; uniform float k; void main(){ vec3 c=vec3(0.); float n=0.; for(int y=-1;y<2;y++) for(int x=-1;x<2;x++){ float w=float((2-abs(x))*(2-abs(y))); c+=w*texture2D(a,v+p*vec2(x,y)).rgb; n+=w; } gl_FragColor=vec4(c/n*k,1.); }', { a: null, p: new THREE.Vector2(), k: 1 }, add);
  const develop = ink(`uniform sampler2D a,b; uniform vec3 lift; uniform float glow,exposure,contrast,saturation,vignette,grain,shot,fade;
    float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
    void main(){ vec3 c=(texture2D(a,v).rgb+texture2D(b,v).rgb*glow)*exposure; vec2 q=(v-.5)*vec2(${(W / Math.max(W, H)).toFixed(4)},${(H / Math.max(W, H)).toFixed(4)})*2.; c*=1.-vignette*dot(q,q);
      float l=dot(c,vec3(.2126,.7152,.0722)); c=max(mix(vec3(l),c,saturation),0.); c=pow(c/.18,vec3(contrast))*.18+lift;
      /* Colors stay as they were mixed up to a point. Only what is brighter bends toward white. */
      float m=max(c.r,max(c.g,c.b)); if(m>.72){ float n=1.-.0784/(m-.44); c*=n/m; c=mix(c,vec3(n),1.-1./(.16*(m-n)+1.)); }
      c=mix(c*12.92,1.055*pow(max(c,vec3(.0031308)),vec3(1./2.4))-.055,step(.0031308,c)); c+=(h(gl_FragCoord.xy+shot*17.31)+h(gl_FragCoord.xy+shot*7.7+91.)-1.)*grain*(1.-.5*c.g); gl_FragColor=vec4(c*fade,1.); }`,
    { a: sum.texture, b: small[0].texture, lift: new THREE.Color(), glow: 0, exposure: 1, contrast: 1, saturation: 1, vignette: 0, grain: 0, shot: 0, fade: 1 });
  const x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3(), d = new THREE.Vector3(), eye = new THREE.Vector3();
  const low = new THREE.Color(), high = new THREE.Color();
  const self = {
    scene, camera, renderer, light, set, sun, dome, fill,
    look(from, to, roll = 0) { camera.position.set(...from); camera.up.set(Math.sin(roll), Math.cos(roll), 0); camera.lookAt(...to); },
    /* move(t) sets everything for one moment. It runs once for every quick picture while the shutter is open. */
    shoot(t, move) {
      const n = set.passes; renderer.setRenderTarget(sum); renderer.setClearColor('#000', 0); renderer.clear();
      for (let i = 0; i < n; i++) {
        self.now = t; self.first = !i; if (!i || set.shutter) move(Math.max(0, t + ((i + .5) / n - .5) * set.shutter / 24));
        const a = radical(i, 2), b = radical(i, 3), u = radical(i, 5), w = radical(i, 7), r = Math.sqrt(u), q = w * Math.PI * 2;
        d.set(...light.from).normalize(); x.set(0, 1, 0).cross(d); if (x.lengthSq() < 1e-6) x.set(1, 0, 0); x.normalize(); y.copy(d).cross(x);
        d.addScaledVector(x, r * Math.cos(q) * light.size).addScaledVector(y, r * Math.sin(q) * light.size).normalize(); aim(sun, d); sun.color.set(light.color); sun.intensity = light.power;
        const up = (i + .5) / n * .94 + .06, turn = i * 2.399963, side = Math.sqrt(1 - up * up); d.set(Math.cos(turn) * side, up, Math.sin(turn) * side); aim(dome, d);
        dome.color.copy(low.set(light.skyLow)).lerp(high.set(light.sky), Math.min(1, up * 1.5)); dome.intensity = light.skyPower * Math.PI * 2 * .94;
        fill.color.set(light.sky); fill.groundColor.set(light.ground); fill.intensity = light.bounce * Math.PI;
        camera.fov = set.fov; camera.updateProjectionMatrix(); camera.updateMatrixWorld(); const e = camera.projectionMatrix.elements; eye.copy(camera.position);
        if (set.lens) {
          const lr = Math.sqrt(radical(i, 11)) * set.lens, la = radical(i, 13) * Math.PI * 2, dx = Math.cos(la) * lr, dy = Math.sin(la) * lr; camera.matrixWorld.extractBasis(x, y, z);
          camera.position.addScaledVector(x, dx).addScaledVector(y, dy); e[8] -= e[0] * dx / set.focus; e[9] -= e[5] * dy / set.focus;
        }
        e[8] += (a - .5) * 2 / W; e[9] += (b - .5) * 2 / H; camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
        renderer.shadowMap.needsUpdate = true; renderer.autoClear = true; renderer.setRenderTarget(pass); renderer.render(scene, camera); camera.position.copy(eye);
        renderer.autoClear = false; print(pour, sum, { a: pass.texture, k: 1 / n });
      }
      const step = (s) => new THREE.Vector2(1 / s.width, 1 / s.height);
      print(sift, small[0], { a: sum.texture, p: step(sum), from: set.glowFrom });
      for (let i = 1; i < 6; i++) print(shrink, small[i], { a: small[i - 1].texture, p: step(small[i - 1]) });
      for (let i = 5; i > 0; i--) print(spread, small[i - 1], { a: small[i].texture, p: step(small[i]), k: .85 });
      print(develop, null, { glow: set.glow, exposure: set.exposure, contrast: set.contrast, saturation: set.saturation, vignette: set.vignette, grain: set.grain, shot: Math.round(t * 24) % 97, lift: color(set.lift), fade: set.fade ?? 1 });
      const fault = renderer.getContext().getError(); if (fault) throw Error('The graphics card refused the picture: ' + fault);
    },
    /* Where a point of the scene lies on the page, in CSS pixels. */
    spot(p) { camera.updateMatrixWorld(); x.set(...(p.isVector3 ? p.toArray() : p)).project(camera); return [(x.x * .5 + .5) * W, (.5 - x.y * .5) * H, x.z]; },
    /* Reflections of a studio: lamps are [direction, width, height, color, power] on the inside of a ball that fades from top to bottom. */
    mirror(lamps, top = '#8a93a0', bottom = '#2b2d33', power = 1) {
      const room = new THREE.Scene(), a = color(top).clone(), b = color(bottom).clone();
      room.add(new THREE.Mesh(new THREE.SphereGeometry(20, 32, 24), ink('uniform vec3 a,b; varying vec3 p; void main(){ gl_FragColor=vec4(mix(b,a,smoothstep(-.7,.7,normalize(p).y)),1.); }', { a, b }, { side: THREE.BackSide, vertexShader: 'varying vec2 v; varying vec3 p; void main(){ p=position; v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }' })));
      for (const [at, w, h, c, k] of lamps) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: color(c).clone().multiplyScalar(k), side: THREE.DoubleSide, toneMapped: false })); m.position.set(...at).normalize().multiplyScalar(12); m.lookAt(0, 0, 0); m.renderOrder = 1; room.add(m); }
      const maker = new THREE.PMREMGenerator(renderer), made = maker.fromScene(room, .015, .1, 60); scene.environment = made.texture; scene.environmentIntensity = power; maker.dispose();
    },
  };
  return self;
}

/* Things to build with. */
export const matte = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: .82, metalness: 0, envMapIntensity: .5, ...o });
export const shiny = (c, o = {}) => new THREE.MeshPhysicalMaterial({ color: c, roughness: .32, metalness: 0, clearcoat: .6, clearcoatRoughness: .2, ...o });
export const metal = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: .28, metalness: 1, ...o });
export const lit = (c, power = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(power), toneMapped: false });
export function mesh(shape, stuff, at = [0, 0, 0], into) { const m = new THREE.Mesh(shape, stuff); m.castShadow = !(stuff.isMeshBasicMaterial || stuff.transparent); m.receiveShadow = !stuff.isMeshBasicMaterial; m.position.set(...at); if (into) into.add(m); return m; }
export function group(at = [0, 0, 0], into) { const g = new THREE.Group(); g.position.set(...at); if (into) into.add(g); return g; }
/* A box with round edges, made from a ball that is pulled apart at its middle. */
export function pill(w, h, d, r = .08, n = 5) {
  r = Math.min(r, w / 2, h / 2, d / 2); const s = 2 * n + 1, g = new THREE.BoxGeometry(1, 1, 1, s, s, s), p = g.attributes.position, q = g.attributes.normal, a = new THREE.Vector3(), core = [w / 2 - r, h / 2 - r, d / 2 - r];
  for (let i = 0; i < p.count; i++) {
    const v = [p.getX(i), p.getY(i), p.getZ(i)], dir = v.map((k) => { const j = Math.round((k + .5) * s); return j <= n ? j / n - 1 : (j - n - 1) / n; });
    const c = v.map((k, m) => Math.round((k + .5) * s) <= n ? -core[m] : core[m]); a.set(...dir.map((k) => Math.tan(k * Math.PI / 4))).normalize();
    p.setXYZ(i, c[0] + a.x * r, c[1] + a.y * r, c[2] + a.z * r); q.setXYZ(i, a.x, a.y, a.z);
  }
  return g;
}
export const ball = (r, n = 32) => new THREE.SphereGeometry(r, n, Math.round(n * .7));
export const rod = (a, b, h, n = 32) => new THREE.CylinderGeometry(a, b, h, n);
export const turned = (points, n = 48) => new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), n);
export const pipe = (points, r, n = 64, sides = 10) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), n, r, sides);
export const cut = (shape, depth, bevel = 0, o = {}) => { const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 24, ...o }); g.translate(0, 0, -depth / 2); return g; };
export const outline = (points) => new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
export function paper(w, h, draw, o = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d', { willReadFrequently: true }), w, h);
  const x = new THREE.CanvasTexture(c); x.colorSpace = THREE.SRGBColorSpace; x.anisotropy = 8; Object.assign(x, o); return x;
}
/* Many copies of one thing. place(i, node) sets position, rotation and scale of number i. */
export function crowd(shape, stuff, count, into) {
  const m = new THREE.InstancedMesh(shape, stuff, count), node = new THREE.Object3D(); m.castShadow = !(stuff.isMeshBasicMaterial || stuff.transparent); m.receiveShadow = !stuff.isMeshBasicMaterial; m.frustumCulled = false; if (into) into.add(m);
  m.place = (each) => { for (let i = 0; i < count; i++) { node.position.set(0, 0, 0); node.rotation.set(0, 0, 0); node.scale.set(1, 1, 1); each(i, node); node.updateMatrix(); m.setMatrixAt(i, node.matrix); } m.instanceMatrix.needsUpdate = true; return m; };
  m.paint = (each) => { const c = new THREE.Color(); for (let i = 0; i < count; i++) { c.set(each(i)); m.setColorAt(i, c); } m.instanceColor.needsUpdate = true; return m; };
  return m;
}
export const SPECKLE = `float sp1(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float speckle(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(sp1(i),sp1(i+vec3(1,0,0)),f.x),mix(sp1(i+vec3(0,1,0)),sp1(i+vec3(1,1,0)),f.x),f.y),mix(mix(sp1(i+vec3(0,0,1)),sp1(i+vec3(1,0,1)),f.x),mix(sp1(i+vec3(0,1,1)),sp1(i+vec3(1,1,1)),f.x),f.y),f.z); }`;
/* A surface that hands have touched. code may change diffuseColor.rgb and the vec3 bump, and knows the place on the thing as at. */
export function touched(stuff, code, shared = {}) {
  stuff.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 at;').replace('#include <begin_vertex>', '#include <begin_vertex>\nat=position;\n#ifdef USE_INSTANCING\nat+=instanceMatrix[3].xyz*3.7;\n#endif');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 at;\n${Object.keys(shared).map((k) => `uniform float ${k};`).join('\n')}\n${SPECKLE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\nvec3 bump=vec3(0.);\n{${code}}`).replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal=normalize(normal+(viewMatrix*vec4(bump,0.)).xyz);');
  };
  stuff.customProgramCacheKey = () => code + Object.keys(shared); return stuff;
}
export const clay = (c, shared, o = {}) => touched(matte(c, { roughness: .74, ...o }), `vec3 q=at*2.2+floor(boil)*.37; bump=(vec3(speckle(q*2.),speckle(q*2.+9.),speckle(q*2.+19.))-.5)*.34+(vec3(speckle(q*7.),speckle(q*7.+9.),speckle(q*7.+19.))-.5)*.20;
  float whorl=speckle(at*1.7+3.)*6.; bump+=vec3(1.,.6,-1.)*sin(length(at.xy-vec2(whorl*.1))*150.+whorl)*.045*smoothstep(.55,.8,speckle(at*3.+40.)); diffuseColor.rgb*=.93+.14*speckle(at*5.+floor(boil)*.2);`, shared);
/* Everything in a group that does not move by itself becomes one mesh that remembers its colors. A whole street then costs as much as one box. */
export function bake(from, stuff = {}) {
  from.updateMatrixWorld(true); const back = from.matrixWorld.clone().invert(), pos = [], nor = [], col = [], gone = [], m4 = new THREE.Matrix4(), n3 = new THREE.Matrix3(), one = new THREE.Matrix4(), v = new THREE.Vector3(), tint = new THREE.Color();
  from.traverse((m) => {
    if (!m.isMesh || m.material.map || m.material.isMeshBasicMaterial || m.material.transparent || m.userData.apart) return; gone.push(m);
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry, p = g.attributes.position, n = g.attributes.normal;
    for (let k = 0; k < (m.isInstancedMesh ? m.count : 1); k++) {
      m4.copy(back).multiply(m.matrixWorld); if (m.isInstancedMesh) { m.getMatrixAt(k, one); m4.multiply(one); } n3.getNormalMatrix(m4); tint.copy(m.material.color); if (m.instanceColor) tint.multiply(new THREE.Color().fromArray(m.instanceColor.array, k * 3));
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m4); pos.push(v.x, v.y, v.z); v.fromBufferAttribute(n, i).applyMatrix3(n3).normalize(); nor.push(v.x, v.y, v.z); col.push(tint.r, tint.g, tint.b); }
    }
  });
  for (const m of gone) m.removeFromParent(); const g = new THREE.BufferGeometry(); for (const [k, a] of [['position', pos], ['normal', nor], ['color', col]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, 3));
  return mesh(g, matte('#fff', { vertexColors: true, ...stuff }), [0, 0, 0], from);
}
