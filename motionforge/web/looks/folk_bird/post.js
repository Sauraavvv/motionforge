// paint and paper: edges redrawn on threes, pooled pigment, grain, a raised lip of paint. One fragment shader over the 2D canvas
export function makePost(canvas, src) {
  const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false }),
    sh = (ty, s) => {
      const o = gl.createShader(ty);
      gl.shaderSource(o, s);
      gl.compileShader(o);
      if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o));
      return o;
    },
    p = gl.createProgram();
  gl.attachShader(
    p,
    sh(
      gl.VERTEX_SHADER,
      `#version 300 es
  void main(){ vec2 v = vec2(gl_VertexID==1?3.:-1., gl_VertexID==2?3.:-1.); gl_Position = vec4(v,0.,1.); }`,
    ),
  );
  gl.attachShader(
    p,
    sh(
      gl.FRAGMENT_SHADER,
      `#version 300 es
  precision highp float; uniform sampler2D s; uniform vec4 cam; uniform float k; out vec4 o; const vec2 R = vec2(${canvas.width}.,${canvas.height}.);
  float h2(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q, q.yzx+33.33); return fract((q.x+q.y)*q.z); }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y)*2.-1.; }
  float fbm(vec2 p){ return (vn(p)+.5*vn(p*2.03+7.1)+.25*vn(p*4.1+3.7))/1.75; }
  vec3 T(vec2 p){ return texture(s, p/R).rgb; } float L(vec3 c){ return dot(c, vec3(.3,.59,.11)); }
  vec3 A(vec2 p){ return (T(p+vec2(.3,.1))+T(p+vec2(-.1,.3))+T(p+vec2(-.3,-.1))+T(p+vec2(.1,-.3)))*.25; }
  void main(){ vec2 px = vec2(gl_FragCoord.x, R.y-gl_FragCoord.y), w = (px-R*.5)/cam.z + cam.xy; float z = sqrt(cam.z);
    vec2 d = vec2(vn(w*.055+k*17.3), vn(w*.055+50.+k*9.1))*.85*z + vec2(vn(w*.27+k*5.), vn(w*.27+9.+k*3.))*.38*z; vec2 q = px + d;
    vec3 c = A(q), a = vec3(0.); float r = 3.2*z; for (int i=0;i<8;i++){ float g = float(i)*.7854; a += T(q+vec2(cos(g),sin(g))*r); } a /= 8.;
    float e = smoothstep(.03,.30,length(c-a)), l = L(c); c *= 1. - .20*e*smoothstep(.05,.3,l); // pigment pools at the rim
    float lip = L(T(q+vec2(1.5,1.7)*z)) - L(T(q-vec2(1.5,1.7)*z)); c += c*clamp(lip,-.4,.4)*.16; // lip of thick paint, light from top left
    float wash = fbm(w*.016+3.), gr = vn(w*.42)*.5+vn(w*.95)*.5, tooth = smoothstep(.35,.95,vn(w*.55+20.)+.4*vn(w*.19)); // gouache dries uneven
    c *= 1. + .10*wash + .055*gr; c = mix(c, c*.80+.012, tooth*.30*smoothstep(.08,.4,l)); c += (.010*gr+.006*wash)*vec3(1.,.8,1.1);
    vec2 u = px/R-.5; c *= 1.-.32*smoothstep(.30,.80,length(u*vec2(1.,1.05))); c += (h2(px+k)-.5)*.010; o = vec4(c,1.); }`,
    ),
  );
  gl.linkProgram(p);
  gl.useProgram(p);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const [a, b] of [
    [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
    [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
  ])
    gl.texParameteri(gl.TEXTURE_2D, a, b);
  return (cam, t) => {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.uniform4f(gl.getUniformLocation(p, 'cam'), cam.x, cam.y, cam.s, 0);
    gl.uniform1f(gl.getUniformLocation(p, 'k'), Math.floor(t * 10 + 1e-4));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.finish();
  };
}
