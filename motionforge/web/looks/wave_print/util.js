// deterministic noise, easing, and the growing mesh every drawn prop goes into
import * as THREE from 'three';
export const hash = (a, b = 0, c = 0) => {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 2147483647 ^ 0x5bd1e995);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
};
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)),
  lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => {
  x = clamp((x - a) / (b - a));
  return x * x * (3 - 2 * x);
};
export const smoother = (a, b, x) => {
  x = clamp((x - a) / (b - a));
  return x * x * x * (x * (6 * x - 15) + 10);
};
export function noise(x, y, z = 0) {
  // value noise, -1..1
  const xi = Math.floor(x),
    yi = Math.floor(y),
    zi = Math.floor(z);
  x -= xi;
  y -= yi;
  z -= zi;
  const u = x * x * (3 - 2 * x),
    v = y * y * (3 - 2 * y),
    w = z * z * (3 - 2 * z);
  const f = (i, j, k) => hash(xi + i, yi + j, zi + k),
    g = (k) => lerp(lerp(f(0, 0, k), f(1, 0, k), u), lerp(f(0, 1, k), f(1, 1, k), u), v);
  return lerp(g(0), g(1), w) * 2 - 1;
}
export class Builder {
  constructor(maxV, maxI, mat) {
    this.p = new Float32Array(maxV * 3);
    this.k = new Float32Array(maxV * 4);
    this.m = new Float32Array(maxV * 4);
    this.q = new Float32Array(maxV * 4);
    this.ix = new Uint32Array(maxI);
    const g = (this.geo = new THREE.BufferGeometry()),
      at = (n, a, s) => {
        const b = new THREE.BufferAttribute(a, s);
        b.setUsage(THREE.DynamicDrawUsage);
        g.setAttribute(n, b);
      };
    at('position', this.p, 3);
    at('aInk', this.k, 4);
    at('aMeta', this.m, 4);
    at('aCo', this.q, 4);
    const ib = new THREE.BufferAttribute(this.ix, 1);
    ib.setUsage(THREE.DynamicDrawUsage);
    g.setIndex(ib);
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.ink = [0, 0, 0, 0];
    this.id = 1;
    this.band = 0;
    this.w = 2;
    this.bw = 1.5;
    this.kind = 0;
    this.maxV = maxV;
    this.maxI = maxI;
    this.reset();
  }
  reset() {
    this.n = 0;
    this.i = 0;
    this.M = null;
  }
  v(x, y, z, u = 0, vv = 0) {
    // M: optional THREE.Matrix4 applied on the way in
    const n = this.n++;
    if (n >= this.maxV) throw new Error('vertex budget');
    if (this.M) {
      const e = this.M.elements,
        a = x,
        b = y,
        c = z;
      x = e[0] * a + e[4] * b + e[8] * c + e[12];
      y = e[1] * a + e[5] * b + e[9] * c + e[13];
      z = e[2] * a + e[6] * b + e[10] * c + e[14];
    }
    this.p[n * 3] = x;
    this.p[n * 3 + 1] = y;
    this.p[n * 3 + 2] = z;
    const o = n * 4;
    this.k.set(this.ink, o);
    this.m[o] = this.id;
    this.m[o + 1] = this.band;
    this.m[o + 2] = this.w;
    this.m[o + 3] = this.bw;
    this.q[o] = u;
    this.q[o + 1] = vv;
    this.q[o + 2] = this.kind;
    return n;
  }
  tri(a, b, c) {
    if (this.i + 3 > this.maxI) throw new Error('index budget');
    this.ix[this.i++] = a;
    this.ix[this.i++] = b;
    this.ix[this.i++] = c;
  }
  grid(base, rows, cols, wrap = false) {
    for (let r = 0; r < rows - 1; r++)
      for (let c = 0; c < cols - (wrap ? 0 : 1); c++) {
        const d = (c + 1) % cols,
          a = base + r * cols + c,
          b = base + r * cols + d,
          e = a + cols,
          f = b + cols;
        this.tri(a, b, e);
        this.tri(b, f, e);
      }
  }
  // tube through points [x,y,z,r]; flat = thickness ratio along `up`
  tube(pts, sides = 8, up = [0, 1, 0], flat = 1) {
    const base = this.n,
      n = pts.length;
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)],
        b = pts[Math.min(n - 1, i + 1)],
        p = pts[i];
      let tx = b[0] - a[0],
        ty = b[1] - a[1],
        tz = b[2] - a[2],
        l = Math.hypot(tx, ty, tz) || 1;
      tx /= l;
      ty /= l;
      tz /= l;
      let sx = ty * up[2] - tz * up[1],
        sy = tz * up[0] - tx * up[2],
        sz = tx * up[1] - ty * up[0];
      l = Math.hypot(sx, sy, sz) || 1;
      sx /= l;
      sy /= l;
      sz /= l;
      const nx = sy * tz - sz * ty,
        ny = sz * tx - sx * tz,
        nz = sx * ty - sy * tx;
      for (let j = 0; j < sides; j++) {
        const an = (j / sides) * 6.28318,
          c = Math.cos(an) * p[3],
          s = Math.sin(an) * p[3] * flat;
        this.v(p[0] + sx * c + nx * s, p[1] + sy * c + ny * s, p[2] + sz * c + nz * s, i / (n - 1), j / sides);
      }
    }
    this.grid(base, n, sides, true);
    for (const e of [0, n - 1]) {
      const c = this.v(pts[e][0], pts[e][1], pts[e][2], e ? 1 : 0, 0);
      for (let j = 0; j < sides; j++) this.tri(c, base + e * sides + j, base + e * sides + ((j + 1) % sides));
    }
  }
  commit() {
    const g = this.geo,
      c = { position: this.n * 3, aInk: this.n * 4, aMeta: this.n * 4, aCo: this.n * 4 };
    for (const k in c) {
      const a = g.attributes[k];
      a.clearUpdateRanges();
      a.addUpdateRange(0, c[k]);
      a.needsUpdate = true;
    }
    g.index.clearUpdateRanges();
    g.index.addUpdateRange(0, this.i);
    g.index.needsUpdate = true;
    g.setDrawRange(0, this.i);
  }
}
