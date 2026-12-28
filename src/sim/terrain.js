// CPU-side heightfield. Catmull-Rom so that the surface passes exactly through the
// stored grid (the GPU mesh uses the same grid) and has a continuous slope.
import { lerp, sat, hash2 } from '../core/dmath.js';

export class HeightField {
  constructor(H, nx, nz, cell = 1, ox = 0, oz = 0) { this.H = H; this.nx = nx; this.nz = nz; this.cell = cell; this.ox = ox; this.oz = oz; this.inv = 1 / cell; }
  sample(x, z, o) {
    const { H, nx, nz, inv } = this;
    let u = (x - this.ox) * inv, v = (z - this.oz) * inv;
    u = u < 1 ? 1 : u > nx - 3 ? nx - 3 : u; v = v < 1 ? 1 : v > nz - 3 ? nz - 3 : v;
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
    const a2 = a * a, a3 = a2 * a, b2 = b * b, b3 = b2 * b;
    const w0 = -0.5 * a3 + a2 - 0.5 * a, w1 = 1.5 * a3 - 2.5 * a2 + 1, w2 = -1.5 * a3 + 2 * a2 + 0.5 * a, w3 = 0.5 * a3 - 0.5 * a2;
    const d0 = -1.5 * a2 + 2 * a - 0.5, d1 = 4.5 * a2 - 5 * a, d2 = -4.5 * a2 + 4 * a + 0.5, d3 = 1.5 * a2 - a;
    const q0 = -0.5 * b3 + b2 - 0.5 * b, q1 = 1.5 * b3 - 2.5 * b2 + 1, q2 = -1.5 * b3 + 2 * b2 + 0.5 * b, q3 = 0.5 * b3 - 0.5 * b2;
    const e0 = -1.5 * b2 + 2 * b - 0.5, e1 = 4.5 * b2 - 5 * b, e2 = -4.5 * b2 + 4 * b + 0.5, e3 = 1.5 * b2 - b;
    let p = (j - 1) * nx + i - 1;
    const r0 = H[p] * w0 + H[p + 1] * w1 + H[p + 2] * w2 + H[p + 3] * w3, s0 = H[p] * d0 + H[p + 1] * d1 + H[p + 2] * d2 + H[p + 3] * d3; p += nx;
    const r1 = H[p] * w0 + H[p + 1] * w1 + H[p + 2] * w2 + H[p + 3] * w3, s1 = H[p] * d0 + H[p + 1] * d1 + H[p + 2] * d2 + H[p + 3] * d3; p += nx;
    const r2 = H[p] * w0 + H[p + 1] * w1 + H[p + 2] * w2 + H[p + 3] * w3, s2 = H[p] * d0 + H[p + 1] * d1 + H[p + 2] * d2 + H[p + 3] * d3; p += nx;
    const r3 = H[p] * w0 + H[p + 1] * w1 + H[p + 2] * w2 + H[p + 3] * w3, s3 = H[p] * d0 + H[p + 1] * d1 + H[p + 2] * d2 + H[p + 3] * d3;
    o.h = r0 * q0 + r1 * q1 + r2 * q2 + r3 * q3;
    o.gx = (s0 * q0 + s1 * q1 + s2 * q2 + s3 * q3) * inv;
    o.gz = (r0 * e0 + r1 * e1 + r2 * e2 + r3 * e3) * inv;
    return o;
  }
  height(x, z) { return this.sample(x, z, TMP).h; }
}
const TMP = { h: 0, gx: 0, gz: 0 };

/** A constant slope for tuning, optionally with rollers or a kicker. */
export class TestSlope {
  constructor({ slope = 20, snow = 'groomed', depth = 1, shape = null } = {}) {
    this.k = Math.tan(slope * Math.PI / 180); this.kind = snow; this.dep = depth; this.shape = shape;
  }
  sample(x, z, o) {
    o.h = -this.k * z; o.gx = 0; o.gz = -this.k;
    if (this.shape) { const e = 0.05, a = this.shape(x, z), b = this.shape(x, z + e), c = this.shape(x + e, z); o.h += a; o.gz += (b - a) / e; o.gx += (c - a) / e; }
    return o;
  }
  height(x, z) { return this.sample(x, z, TMP).h; }
  snowAt(x, z, s) { s.powder = s.groomed = s.crust = s.ice = s.slush = s.tracked = 0; s[this.kind] = 1; s.depth = this.dep; }
}
