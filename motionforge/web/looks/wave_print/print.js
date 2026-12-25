// The print shop: G-buffer materials (ink densities per plate, ids, depth) and the composite that carves the key block and prints on washi.
import * as THREE from 'three';
export const GN = `
float h2(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q, q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y)*2.-1.; }
float fbm(vec2 p){ return (vn(p)+.5*vn(p*2.03+7.1)+.25*vn(p*4.1+3.7))/1.5; }
`;
const VS = `out vec3 vV; out vec3 vW; out float vD;`;
export const gmat = (vsHead, vsBody, fsHead, fsBody, uniforms = {}) =>
  new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    side: THREE.DoubleSide,
    uniforms,
    vertexShader: `precision highp float; ${VS} ${vsHead} void main(){ vec3 P = position; ${vsBody} vec4 w = modelMatrix*vec4(P,1.); vW = w.xyz; vec4 v = viewMatrix*w; vV = v.xyz; vD = -v.z; gl_Position = projectionMatrix*v; }`,
    // ink = (blue 0..1 through three steps, vermilion, ochre, grey-pink); id, band = what the carver sees as separate shapes; w = outline px, bw = inner line px; brk = may break out of the frame
    fragmentShader: `precision highp float; in vec3 vV; in vec3 vW; in float vD; layout(location=0) out vec4 oInk; layout(location=1) out vec4 oId; layout(location=2) out vec4 oN; ${GN} ${fsHead}
  void main(){ vec4 ink = vec4(0.); float id = 1., band = 0., w = 2., bw = 1.5, brk = 0.; ${fsBody}
    vec3 n = normalize(cross(dFdx(vV), dFdy(vV))); if (dot(n, vV) > 0.) n = -n; bw *= mix(.2, 1., smoothstep(.04, .32, abs(dot(n, normalize(vV))))); oInk = ink; oId = vec4(id, band, vD, w); oN = vec4(n.xy, bw, brk); }`,
  });
export function makePrint(A, cam) {
  const { W, H } = A,
    rt = new THREE.WebGLRenderTarget(W, H, {
      count: 3,
      type: THREE.FloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: true,
    });
  // washi: long fibres drawn once
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const x = cv.getContext('2d');
  x.fillStyle = 'rgb(128,128,128)';
  x.fillRect(0, 0, W, H);
  let s = 7;
  const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 5200; i++) {
    const big = i % 26 === 0,
      l = big ? 60 + R() * 170 : 14 + R() * 60,
      a = R() * 6.283,
      px = R() * W,
      py = R() * H,
      b = (R() - 0.5) * 1.7;
    x.strokeStyle = R() < 0.55 ? `rgba(255,255,255,${big ? 0.3 : 0.16})` : `rgba(40,30,10,${big ? 0.2 : 0.1})`;
    x.lineWidth = big ? 1.1 + R() * 1.1 : 0.5 + R() * 0.7;
    x.beginPath();
    x.moveTo(px, py);
    x.bezierCurveTo(
      px + Math.cos(a) * l * 0.33,
      py + Math.sin(a) * l * 0.33,
      px + Math.cos(a + b) * l * 0.66,
      py + Math.sin(a + b) * l * 0.66,
      px + Math.cos(a + b * 0.6) * l,
      py + Math.sin(a + b * 0.6) * l,
    );
    x.stroke();
  }
  const fib = new THREE.CanvasTexture(cv);
  fib.colorSpace = THREE.NoColorSpace;
  fib.generateMipmaps = false;
  fib.minFilter = THREE.LinearFilter;
  const U = {
    tI: { value: rt.textures[0] },
    tD: { value: rt.textures[1] },
    tN: { value: rt.textures[2] },
    fib: { value: fib },
    rot: { value: 0 },
    step3: { value: 0 },
    tan: { value: new THREE.Vector2() },
    frameA: { value: 1 },
    jit: { value: new THREE.Vector2() },
    dbg: { value: 0 },
  };
  const mat = A.mk(
    `uniform sampler2D tI, tD, tN, fib; uniform float rot, step3, frameA, dbg; uniform vec2 tan, jit; ${GN}
    const vec2 R = vec2(${W}., ${H}.);
    vec3 S(float r, float g, float b){ vec3 c = vec3(r,g,b)/255.; return pow((c+.055)/1.055, vec3(2.4)); }
    vec3 blue(float d){ vec3 a = vec3(1.), l = S(163.,190.,194.)/S(240.,228.,203.), m = S(62.,110.,148.)/S(240.,228.,203.), k = S(20.,46.,88.)/S(240.,228.,203.); d *= 3.; return d < 1. ? mix(a, l, d) : d < 2. ? mix(l, m, d-1.) : mix(m, k, min(d-2., 1.)); }
    vec3 pos(vec2 uv, float d){ return vec3((uv*2.-1.)*tan*d, -d); }
    void main(){ vec2 px = gl_FragCoord.xy, p = px - jit, uv = vUv;
      // the knife is not a laser: outlines wander about a pixel, redrawn on threes
      vec2 wob = vec2(vn(p*.021+step3*3.7), vn(p*.021+40.+step3*5.1))*.7 + vec2(vn(p*.09+step3*9.), vn(p*.09+9.+step3*2.))*.35;
      vec2 kuv = uv + wob/R; vec4 D = texture2D(tD, kuv), N = texture2D(tN, kuv); vec3 n = vec3(N.xy, sqrt(max(0., 1.-dot(N.xy,N.xy)))), P = pos(kuv, D.z);
      float press = 1. + .28*vn(p*.013+3.) + .22*vn(p*.05), line = 0.;
      for (int i = 0; i < 26; i++){ float fi = float(i)+.5, r = sqrt(fi/26.)*6.4, a = fi*2.39996 + rot; vec2 q = kuv + vec2(cos(a), sin(a))*r/R; vec4 d = texture2D(tD, q); 
        if (d.x == D.x && d.y == D.y && d.z > D.z*.985) continue;
        vec4 m = texture2D(tN, q); float hit = 0., wd;
        bool other = d.x != D.x; vec3 Q = pos(q, d.z); float lift = dot(n, Q-P);
        bool fuse = (d.x == 1000. && D.x == 10. && D.y >= 10. && D.y < 13.5) || (D.x == 1000. && d.x == 10. && d.y >= 10. && d.y < 13.5); // the fringe and the white cap are one mass of foam
        if (fuse) { if (d.z < D.z && lift > 1.1) { wd = d.w; hit = 1.; } }
        else if (other) { if (d.z < D.z) { wd = d.w; hit = 1.; } else { wd = min(D.w, 1.2); hit = 1.; } }
        else if (d.z < D.z && lift > (d.x > 999.5 && d.x < 1000.5 ? .05 + .0035*D.z : .10 + .006*D.z)) { wd = d.w; hit = 1.; }
        else if (d.y != D.y && !(d.x == 10. && max(d.y, D.y) == 13. && min(d.y, D.y) >= 10.)) { wd = .5*max(m.z, N.z); hit = 1.; }
        if (hit > 0.) { wd *= press; line = max(line, clamp(wd - r + .8, 0., 1.)*min(1., wd*1.2)); } }
      // plates, each pulled with its own small register error
      vec2 e = vec2(vn(vec2(step3*.37, 1.)), vn(vec2(step3*.41, 9.)))*.25;
      float lft = step(p.x, R.x*.5), br = step(.5, texture2D(tN, uv).w)*lft; // only the left side is broken through
      float b = texture2D(tI, uv + (vec2(1.5,-1.)+e)/R).r + .55*pow(smoothstep(.80, 1.0, p.y/R.y + .012*vn(vec2(p.x*.006, 2.))), 1.3)*step(D.x, .5)*(1.-D.y), v = texture2D(tI, uv + (vec2(-2.4,1.7)-e)/R).g, o = texture2D(tI, uv + (vec2(2.,2.)+e.yx)/R).b, g = texture2D(tI, uv + vec2(-1.2,-2.)/R).a;
      // wood grain and baren pressure live in the paper plane
      vec2 gp = p/R.y; float ring = gp.x*64. + 9.*vn(vec2(gp.x*2.6+3., gp.y*1.9)) + 2.*vn(vec2(gp.x*6., gp.y*5.)); float grain = .5+.5*sin(ring*6.283); grain = pow(grain, 5.)*1.3*(.45+.55*vn(vec2(ring*.7, gp.y*5.))); float streak = vn(vec2(p.x*.42, p.y*.012));
      float f = texture2D(fib, p/R).r - .5, baren = fbm(p*.0065 + 11.)*.6 + fbm(p*.02 + step3*1.9)*.18, speck = smoothstep(.60, .95, vn(p*.55)+.35*vn(p*.21));
      float thin = 1. - .034*grain - .008*streak - .07*baren - .10*speck; b *= thin; v *= 1.-.04*grain-.09*baren-.13*speck; o *= thin; g *= thin;
      vec3 paper = S(240.,228.,203.)*(1. + .30*f + .035*fbm(p*.004) + .006*streak);
      vec3 col = paper*blue(clamp(b,0.,1.))*mix(vec3(1.), S(214.,62.,36.)/S(240.,228.,203.), clamp(v,0.,1.))*mix(vec3(1.), S(219.,176.,98.)/S(240.,228.,203.), clamp(o,0.,1.))*mix(vec3(1.), S(208.,176.,164.)/S(240.,228.,203.), clamp(g,0.,1.));
      vec3 key = S(17.,28.,54.)*(1.+.5*f); float dry = 1. - .22*smoothstep(.2,.9,vn(p*.16)+grain*.5-.2) - .3*speck; col = mix(col, key, line*dry);
      // uncut margin with the block edge; foam, cranes may cross it
      vec2 q = p - vec2(vn(p*.012), vn(p.yx*.012+4.))*1.6; float mg = 46., in1 = min(min(q.x, R.x-q.x), min(q.y, R.y-q.y)); float outside = smoothstep(mg+.5, mg-.5, in1)*frameA; 
      if (dbg < .5) { vec3 bare = paper*1.015; float bl = smoothstep(4.2, 3., abs(in1-mg))*frameA; float isLine = line*dry; 
        float brk2 = br; if (brk2 < .5 && lft > .5) { for (int i = 0; i < 8; i++){ float a = float(i)*.785+rot; if (texture2D(tN, kuv+vec2(cos(a),sin(a))*3.4/R).w > .5 && texture2D(tD, kuv+vec2(cos(a),sin(a))*3.4/R).z < D.z) brk2 = max(brk2, line); } }
        col = mix(col, mix(bare, key, bl*(1.-.25*speck)), clamp(max(outside, bl)*(1.-brk2), 0., 1.)); }
      gl_FragColor = vec4(col, 1.); }`,
    U,
  );
  return {
    U,
    draw(scene, target, i, N, h, t) {
      const r = A.renderer;
      r.setRenderTarget(rt);
      r.setClearColor(0, 1);
      r.render(scene, cam);
      U.rot.value = (i * 2.39996) / 3;
      U.jit.value.set(h[0] - 0.5, h[1] - 0.5);
      U.step3.value = Math.floor(t * 10 + 1e-4);
      const f = Math.tan((cam.fov * Math.PI) / 360);
      U.tan.value.set((f * W) / H, f);
      A.blit(mat, target);
    },
  };
}
