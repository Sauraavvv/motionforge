/* The look of the first 3D consoles: few lines, corners that snap to whole points, textures that slide, light by the corner and 32 steps of
   each color. Used for low-poly stories. glass() also has their way of seeing into a thing: every second point is left out. */
import * as THREE from 'three';
import { TALL, dice } from './film.js';
export { THREE };
export function lowpoly(o = {}) {
  const set = { lines: 480, fov: 50, ...o }, W = TALL ? Math.round(set.lines * 9 / 16) : Math.round(set.lines * .5625 * 16 / 9), H = TALL ? set.lines : Math.round(set.lines * .5625), canvas = document.getElementById('c');
  const r = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true }); r.setPixelRatio(1); r.setSize(W, H, false); r.outputColorSpace = THREE.LinearSRGBColorSpace;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(set.fov, W / H, .2, 200), v3 = () => new THREE.Vector3(), col = () => new THREE.Color();
  const U = { sun: { value: v3() }, sunC: { value: col() }, amb: { value: col() }, fogC: { value: col() }, fogR: { value: new THREE.Vector2(50, 200) }, lampP: { value: [v3(), v3(), v3()] }, lampC: { value: [col(), col(), col()] } };
  const tex = (n, draw) => { const c = document.createElement('canvas'); c.width = c.height = n; draw(c.getContext('2d', { willReadFrequently: true }), n); const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }, white = tex(2, (x) => { x.fillStyle = '#fff'; x.fillRect(0, 0, 2, 2); });
  const grain = (a, b, seed = 1, n = 32, long = 1) => tex(n, (x) => { const d = dice(seed); x.fillStyle = a; x.fillRect(0, 0, n, n); for (let i = 0; i < n * 7; i++) { x.globalAlpha = .2 + d() * .45; x.fillStyle = d() < .65 ? b : '#000'; x.fillRect(d() * n | 0, d() * n | 0, 1 + (d() * 3 * long | 0), 1); } }), raw = (c) => new THREE.Color(c).convertLinearToSRGB();
  const stuff = (map, c = '#fff', q = {}) => new THREE.ShaderMaterial({ side: q.side ?? THREE.FrontSide, uniforms: { ...U, map: { value: map ?? white }, tint: { value: raw(c) }, glow: { value: q.glow ?? 0 }, rep: { value: new THREE.Vector2(...(q.rep ?? [1, 1])) }, thin: { value: q.thin ?? 0 }, cut: { value: q.cut ?? new THREE.Vector4(0, 0, 0, 1e9) } },
    vertexShader: `uniform vec3 sun,sunC,amb; uniform vec3 lampP[3],lampC[3]; uniform vec2 fogR,rep; uniform float glow; uniform vec4 cut; varying vec3 lit,uvw; varying float fog,off;
      void main(){ vec4 l0=vec4(position,1.); vec3 n0=normal;
      #ifdef USE_INSTANCING
      l0=instanceMatrix*l0; n0=mat3(instanceMatrix)*n0;
      #endif
      vec4 w=modelMatrix*l0; vec3 n=normalize(mat3(modelMatrix)*n0); vec3 l=amb*(.8+.2*n.y)+sunC*max(dot(n,sun),0.); for(int i=0;i<3;i++){ vec3 d=lampP[i]-w.xyz; float k=length(d); l+=lampC[i]*max(dot(n,d/k)*.7+.3,0.)/(1.+k*k*.10); } lit=mix(l,vec3(1.),glow); off=cut.w-dot(w.xyz,cut.xyz);
      vec4 p=viewMatrix*w; fog=clamp((-p.z-fogR.x)/(fogR.y-fogR.x),0.,1.)*(1.-glow*.6); p=projectionMatrix*p; vec2 g=vec2(${W / 2}.,${H / 2}.); if(p.w>.0) p.xy=floor(p.xy/p.w*g+.5)/g*p.w; gl_Position=p; float k=max(p.w,.2); uvw=vec3(uv*rep*k,k); }`,
    fragmentShader: `uniform sampler2D map; uniform vec3 tint,fogC; uniform float thin; varying vec3 lit,uvw; varying float fog,off;
      float bayer(vec2 p){ ivec2 q=ivec2(mod(p,4.)); int m[16]=int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5); return float(m[q.x+q.y*4])/16.-.47; }
      void main(){ if(off<0.||bayer(gl_FragCoord.xy)+.47<thin-.01) discard; vec4 t=texture2D(map,uvw.xy/uvw.z); if(t.a<.5) discard; vec3 c=mix(t.rgb*tint*lit,fogC,fog); c=floor(clamp(c,0.,1.)*31.+.5+bayer(gl_FragCoord.xy))/31.; gl_FragColor=vec4(c,1.); }` });
  return { scene, cam, U, W, H, tex, white, grain, stuff, raw,
    put(g, m, at = [0, 0, 0], into = scene, flat = true) { if (flat && g.index) { g = g.toNonIndexed(); g.computeVertexNormals(); } const q = new THREE.Mesh(g, m); q.position.set(...at); q.frustumCulled = false; into.add(q); return q; }, set(at = [0, 0, 0], into = scene) { const g = new THREE.Group(); g.position.set(...at); into.add(g); return g; },
    swarm(g, m, n, into = scene) { const q = new THREE.InstancedMesh(g, m, n), node = new THREE.Object3D(); q.frustumCulled = false; into.add(q); q.place = (each) => { for (let i = 0; i < n; i++) { node.position.set(0, 0, 0); node.rotation.set(0, 0, 0); node.scale.set(1, 1, 1); each(i, node); node.updateMatrix(); q.setMatrixAt(i, node.matrix); } q.instanceMatrix.needsUpdate = true; }; return q; },
    light(sun, sunC, amb, fogC, near = 50, far = 200) { U.sun.value.set(...sun).normalize(); U.sunC.value.copy(raw(sunC[0])).multiplyScalar(sunC[1]); U.amb.value.copy(raw(amb[0])).multiplyScalar(amb[1]); U.fogC.value.copy(raw(fogC)); U.fogR.value.set(near, far); }, lamp(i, at, c, k) { U.lampP.value[i].set(...at); U.lampC.value[i].copy(raw(c)).multiplyScalar(k); },
    look(from, to, fov) { if (fov) { cam.fov = fov; cam.updateProjectionMatrix(); } cam.position.set(...from); cam.lookAt(...to); cam.updateMatrixWorld(); }, draw() { r.setClearColor(U.fogC.value, 1); r.render(scene, cam); const bad = r.getContext().getError(); if (bad) throw Error('The graphics card refused the picture: ' + bad); }, spot(p) { const v = new THREE.Vector3(...p).project(cam); return [(v.x * .5 + .5) * LOOK.width, (.5 - v.y * .5) * LOOK.height]; } };
}
