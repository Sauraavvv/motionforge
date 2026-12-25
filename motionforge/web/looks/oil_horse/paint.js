// The brush: every stroke is an instanced ribbon through 4 points; colour and paint height are laid "over" what is already there,
// then a raking light shades the relief. One stroke = 20 floats: p0 p1 | p2 p3 | rgb load | rgb2 seed | width grow taper mask
export const SS = 2,
  W = LOOK.width,
  H = LOOK.height;
const VS = `#version 300 es
layout(location=0) in vec4 A; layout(location=1) in vec4 B; layout(location=2) in vec4 C; layout(location=3) in vec4 D; layout(location=4) in vec4 E;
uniform float N; out vec2 q; flat out vec4 c1; flat out vec4 c2; flat out vec4 e; flat out float asp; out vec2 scr;
vec2 at(float t){ float a=t*3.; return A.xy*(1.-a)*(2.-a)*(3.-a)/6. + A.zw*a*(2.-a)*(3.-a)/2. - B.xy*a*(1.-a)*(3.-a)/2.*1. + B.zw*a*(1.-a)*(2.-a)/6.; }
void main(){ float s=floor(float(gl_VertexID)/2.)/N, side=float(gl_VertexID%2)*2.-1., u=s*E.y;
  vec2 p=at(u), d=at(min(u+.02,1.02))-at(u-.02); float l=length(d); d=l>1e-5?d/l:vec2(1,0);
  float len=distance(A.xy,A.zw)+distance(A.zw,B.xy)+distance(B.xy,B.zw), w=E.x*.5; asp=len/max(E.x,.5);
  float fl=smoothstep(-.05,.22,u)*pow(max(1.-u,0.),.7)*1.15; w*=mix(1.,fl,E.z);
  p+=vec2(-d.y,d.x)*w*side; if(s==0.) p-=d*w*.35; scr=p; q=vec2(u,side); c1=C; c2=D; e=E; gl_Position=vec4(p/vec2(${W}.,${H}.)*vec2(2,-2)+vec2(-1,1),0,1); }`;
const FS = `#version 300 es
precision highp float; in vec2 q; flat in vec4 c1; flat in vec4 c2; flat in vec4 e; flat in float asp; in vec2 scr; uniform sampler2D noise, mask;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
void main(){ float u=q.x, v=q.y, sd=c2.w, load=c1.w, nb=clamp(e.x/9.,1.6,9.);
  vec2 st=vec2(u*asp*.035+sd*7.31, v*nb*.03+sd*3.77); float b=texture(noise,st).r, b2=texture(noise,st*vec2(.6,2.1)+.37).g, lo=texture(noise,vec2(u*asp*.05+sd*1.7,v*.03+sd*5.1)).b;
  float cs=clamp(1.-u*asp*1.6,0.,1.), ce=clamp(1.-(e.y-u)*asp*1.3,0.,1.)*(1.-e.z); float edge=1.-length(vec2(v,max(cs,ce)*.85))-(lo*.30+b*.16); float a=smoothstep(.0,.10+.5/max(e.x,4.),edge);
  float tail=(e.y-u)*asp - (b*1.5+lo*.6)*mix(1.,.35,e.z)*min(1.,asp*.17); a*=smoothstep(.0,.16,tail);
  a*=smoothstep(-.05,.18,u*asp+.12-b2*.22);
  a*=smoothstep(.0,.14,load*1.25-u*.42*(1.-e.z)-b*.62+.18);
  if(e.w>.5){ float m=texture(mask,scr/vec2(${W}.,${H}.)).r; a*=smoothstep(.0,.12,m-.40-(b-.5)*.22); }
  if(a<.004) discard;
  float ridge=smoothstep(.5,.86,abs(v)+lo*.12), h=load*(.18+.62*b+.3*b2)+ridge*.26*load+smoothstep(.55,.1,tail)*.22*load; h*=clamp(e.x/26.,.42,1.25);
  vec3 c=mix(c1.rgb,c2.rgb,smoothstep(.36,.7,b2*.65+lo*.4)); c*=.90+.2*b;
  o0=vec4(c*a,a); o1=vec4(h*a,0.,0.,a); }`;
const QV = `#version 300 es
out vec2 uv; void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); uv=p; gl_Position=vec4(p*2.-1.,0,1); }`;
// toned canvas: sienna wash with rubbed umber, weave in the height
const BG = `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D noise; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
void main(){ vec2 p=vec2(uv.x,1.-uv.y)*vec2(${W}.,${H}.); float n=texture(noise,p*vec2(.00016,.00022)).b, m=texture(noise,p*vec2(.0009,.00012)+.4).r, g=texture(noise,p*.0004+.7).g;
  vec3 c=mix(vec3(.55,.34,.23),vec3(.70,.48,.32),smoothstep(.25,.8,n)); c=mix(c,vec3(.40,.22,.19),smoothstep(.5,.9,m)*.45); c=mix(c,vec3(.80,.60,.42),smoothstep(.55,.9,g)*.22); c*=1.-.28*smoothstep(500.,1150.,length((p/vec2(${W}.,${H}.)-vec2(.518,.5))*vec2(1080.,1920.)));
  vec2 w=p*1.02; float over=step(.5,fract((floor(w.x/5.)+floor(w.y/5.))*.5)); vec2 f=fract(w/5.)-.5; float th=over>.5?(1.-3.4*f.y*f.y):(1.-3.4*f.x*f.x); c*=.86+.16*th;
  o0=vec4(c,1); o1=vec4(th*.17,0,0,1); }`;
const LIT = `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D col, hgt; out vec4 o;
void main(){ vec2 px=1./vec2(textureSize(hgt,0)); float h=texture(hgt,uv).r;
  #define T(x,y) texture(hgt,uv+px*vec2(x,y)).r
  vec2 g=vec2(T(1.5,0)-T(-1.5,0),T(0,1.5)-T(0,-1.5))*.62+vec2(T(4,0)-T(-4,0),T(0,4)-T(0,-4))*.34; g*=1.25;
  vec3 n=normalize(vec3(-g,1.)), L=normalize(vec3(-.52,.62,.66)); float d=dot(n,L)/L.z; vec3 c=texture(col,uv).rgb;
  float s=pow(max(dot(n,normalize(L+vec3(0,0,1))),0.),46.); float s0=pow(normalize(L+vec3(0,0,1)).z,46.);
  float k=clamp(d,.52,1.42); vec3 r=c*mix(vec3(.70,.62,.74)*0.+k,vec3(k),.7); r=mix(r,r*vec3(.93,.86,1.04),clamp(1.-k,0.,1.)*.8); r+=max(s-s0,0.)*vec3(1.,.95,.84)*.30*(.35+c);
  r=mix(vec3(dot(r,vec3(.3,.59,.11))),r,1.0); r=r*r*(3.-2.*r)*.18+r*.82; o=vec4(clamp(r,0.,1.),1); }`;
const OUT = `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D col; out vec4 o; void main(){ o=texture(col,uv); }`;

export function painter(canvas, rand) {
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true, alpha: false });
  if (!g.getExtension('EXT_color_buffer_float')) throw Error('float targets missing');
  const prog = (v, f) => {
    const p = g.createProgram();
    for (const [t, s] of [
      [g.VERTEX_SHADER, v],
      [g.FRAGMENT_SHADER, f],
    ]) {
      const o = g.createShader(t);
      g.shaderSource(o, s);
      g.compileShader(o);
      if (!g.getShaderParameter(o, g.COMPILE_STATUS)) throw Error(g.getShaderInfoLog(o));
      g.attachShader(p, o);
    }
    g.linkProgram(p);
    if (!g.getProgramParameter(p, g.LINK_STATUS)) throw Error(g.getProgramInfoLog(p));
    return p;
  };
  const tex = (w, h, i, f, t, d, fl, wr = g.CLAMP_TO_EDGE) => {
    const x = g.createTexture();
    g.bindTexture(g.TEXTURE_2D, x);
    g.texImage2D(g.TEXTURE_2D, 0, i, w, h, 0, f, t, d);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, fl);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, wr);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, wr);
    return x;
  };
  // tileable value noise, 3 channels, stretched to the full 0..1 range
  const NS = 512,
    nd = new Uint8Array(NS * NS * 4);
  for (let c = 0; c < 3; c++) {
    const o = [16, 32, 64, 128].map((n, i) => ({ n, a: [0.4, 0.3, 0.2, 0.1][i], v: Float32Array.from({ length: n * n }, rand) })),
      v = new Float32Array(NS * NS);
    let lo = 9,
      hi = -9;
    for (let y = 0; y < NS; y++)
      for (let x = 0; x < NS; x++) {
        let s = 0;
        for (const { n, a, v: G } of o) {
          const fx = (x / NS) * n,
            fy = (y / NS) * n,
            i = fx | 0,
            j = fy | 0,
            u = fx - i,
            w = fy - j,
            U = u * u * (3 - 2 * u),
            V = w * w * (3 - 2 * w),
            i1 = (i + 1) % n,
            j1 = (j + 1) % n;
          s += a * ((G[j * n + i] * (1 - U) + G[j * n + i1] * U) * (1 - V) + (G[j1 * n + i] * (1 - U) + G[j1 * n + i1] * U) * V);
        }
        v[y * NS + x] = s;
        if (s < lo) lo = s;
        if (s > hi) hi = s;
      }
    const m = (lo + hi) / 2,
      r = (hi - lo) * 0.36;
    for (let i = 0; i < v.length; i++) nd[i * 4 + c] = Math.max(0, Math.min(255, (((v[i] - m) / r) * 0.5 + 0.5) * 255));
  }
  const noise = tex(NS, NS, g.RGBA8, g.RGBA, g.UNSIGNED_BYTE, nd, g.LINEAR_MIPMAP_LINEAR, g.REPEAT);
  g.generateMipmap(g.TEXTURE_2D);
  const col = tex(W * SS, H * SS, g.RGBA8, g.RGBA, g.UNSIGNED_BYTE, null, g.LINEAR),
    hgt = tex(W * SS, H * SS, g.RGBA16F, g.RGBA, g.HALF_FLOAT, null, g.LINEAR),
    lit = tex(W * SS, H * SS, g.RGBA8, g.RGBA, g.UNSIGNED_BYTE, null, g.LINEAR),
    mask = tex(1, 1, g.RGBA8, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array(4), g.LINEAR);
  const fbo = (...t) => {
      const f = g.createFramebuffer();
      g.bindFramebuffer(g.FRAMEBUFFER, f);
      t.forEach((x, i) => g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0 + i, g.TEXTURE_2D, x, 0));
      g.drawBuffers(t.map((_, i) => g.COLOR_ATTACHMENT0 + i));
      return f;
    },
    F1 = fbo(col, hgt),
    F2 = fbo(lit);
  const P = { s: prog(VS, FS), bg: prog(QV, BG), lit: prog(QV, LIT), out: prog(QV, OUT) },
    SEG = 14,
    vao = g.createVertexArray(),
    empty = g.createVertexArray(),
    buf = g.createBuffer();
  g.bindVertexArray(vao);
  g.bindBuffer(g.ARRAY_BUFFER, buf);
  for (let i = 0; i < 5; i++) {
    g.enableVertexAttribArray(i);
    g.vertexAttribDivisor(i, 1);
  }
  const use = (p, t) => {
      g.useProgram(p);
      Object.entries(t).forEach(([n, x], i) => {
        g.activeTexture(g.TEXTURE0 + i);
        g.bindTexture(g.TEXTURE_2D, x);
        g.uniform1i(g.getUniformLocation(p, n), i);
      });
    },
    quad = () => {
      g.bindVertexArray(empty);
      g.drawArrays(g.TRIANGLES, 0, 3);
    };
  return {
    g,
    draw(data, n, maskCanvas) {
      g.bindTexture(g.TEXTURE_2D, mask);
      g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, g.RGBA, g.UNSIGNED_BYTE, maskCanvas);
      g.bindFramebuffer(g.FRAMEBUFFER, F1);
      g.viewport(0, 0, W * SS, H * SS);
      g.disable(g.BLEND);
      use(P.bg, { noise });
      quad();
      g.enable(g.BLEND);
      g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
      use(P.s, { noise, mask });
      g.uniform1f(g.getUniformLocation(P.s, 'N'), SEG);
      g.bindVertexArray(vao);
      g.bindBuffer(g.ARRAY_BUFFER, buf);
      g.bufferData(g.ARRAY_BUFFER, data.subarray(0, n * 20), g.STREAM_DRAW);
      for (let i = 0; i < n; i += 4000) {
        for (let k = 0; k < 5; k++) g.vertexAttribPointer(k, 4, g.FLOAT, false, 80, i * 80 + k * 16);
        g.drawArraysInstanced(g.TRIANGLE_STRIP, 0, (SEG + 1) * 2, Math.min(4000, n - i));
        g.flush();
      }
      g.disable(g.BLEND);
      g.bindFramebuffer(g.FRAMEBUFFER, F2);
      use(P.lit, { col, hgt });
      quad();
      g.bindFramebuffer(g.FRAMEBUFFER, null);
      g.viewport(0, 0, W, H);
      use(P.out, { col: lit });
      quad();
      g.finish();
      if (g.getError()) throw Error('gl error');
    },
  };
}
