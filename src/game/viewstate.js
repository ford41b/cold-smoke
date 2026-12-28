// What the eye needs to know about a rider, as flat numbers: used to interpolate between
// physics ticks, to record runs for the edit, and to stand a ghost up from a trail of dots.
const LIN = ['px', 'py', 'pz', 'vx', 'vy', 'vz', 'fx', 'fy', 'fz', 'nx', 'ny', 'nz', 'rx', 'ry', 'rz', 'tx', 'ty', 'tz', 'ux', 'uy', 'uz', 'Lx', 'Ly', 'Lz', 'qx', 'qy', 'qz', 'qw', 'psi', 'yawRate', 'edge', 'edgeV', 'load', 'charge', 'lean', 'd', 'an', 'alat', 'slip', 'stress', 'sliding', 'tuck', 'speed', 'flow', 'airT', 'airPred', 'spin', 'flipA', 'crashT', 'sink', 'wind', 'flex', 'rough'];
const STEP = ['mode', 'grab', 'switched', 'tick', 'trick', 'liveN'], SNOW = ['powder', 'groomed', 'crust', 'ice', 'slush', 'tracked', 'depth', 'rock'];
export const VSIZE = LIN.length + STEP.length + SNOW.length; const Q = LIN.indexOf('qx'), PSI = LIN.indexOf('psi'), A = LIN.length, B = A + STEP.length;
export function capture(r, a, o = 0, liveN = 0) {
  for (let i = 0; i < A; i++) a[o + i] = r[LIN[i]] || 0; a[o + A - 1] = r.S ? r.S.rough : 0;
  for (let i = 0; i < STEP.length; i++) a[o + A + i] = r[STEP[i]] || 0; a[o + A + 5] = liveN; for (let i = 0; i < SNOW.length; i++) a[o + B + i] = r.snow[SNOW[i]] || 0; return a;
}
export class ViewState {
  constructor() { this.snow = {}; for (const k of LIN) this[k] = 0; for (const k of STEP) this[k] = 0; for (const k of SNOW) this.snow[k] = 0; this.wyaw = 0; }
  mix(a, ao, b, bo, t) {
    let dot = 0; for (let i = 0; i < 4; i++) dot += a[ao + Q + i] * b[bo + Q + i]; const sg = dot < 0 ? -1 : 1; let l = 0;
    for (let i = 0; i < A; i++) { let u = a[ao + i], v = b[bo + i]; if (i >= Q && i < Q + 4) v *= sg; else if (i === PSI) { v = u + (v - u) - 6.28318530718 * Math.round((v - u) / 6.28318530718); } const x = u + (v - u) * t; this[LIN[i]] = x; if (i >= Q && i < Q + 4) l += x * x; }
    l = 1 / Math.sqrt(l || 1); this.qx *= l; this.qy *= l; this.qz *= l; this.qw *= l; const s = t < 0.5 ? a : b, so = t < 0.5 ? ao : bo; for (let i = 0; i < STEP.length; i++) this[STEP[i]] = s[so + A + i]; for (let i = 0; i < SNOW.length; i++) this.snow[SNOW[i]] = s[so + B + i];
    this.wyaw = this.Lx * this.ux + this.Ly * this.uy + this.Lz * this.uz; this.snowPow = this.snow.powder; return this;
  }
}
/** 30 Hz memory of a whole run. */
export class Tape {
  constructor() { this.a = new Float32Array(VSIZE * 30 * 40); this.n = 0; this.hz = 30; }
  put(r, liveN) { if ((this.n + 1) * VSIZE > this.a.length) { const b = new Float32Array(this.a.length * 2); b.set(this.a); this.a = b; } capture(r, this.a, this.n++ * VSIZE, liveN); }
  get T() { return Math.max(0, (this.n - 1) / this.hz); }
  tickAt(i) { return this.a[i * VSIZE + A + 3]; }
  cut(tick) { while (this.n > 0 && this.tickAt(this.n - 1) > tick) this.n--; }
  at(t, out) { const x = Math.max(0, Math.min(this.n - 1.001, t * this.hz)), i = Math.floor(x), j = Math.min(this.n - 1, i + 1); return out.mix(this.a, i * VSIZE, this.a, j * VSIZE, x - i); }
  col(name) { const k = LIN.indexOf(name); return (i) => this.a[i * VSIZE + (k >= 0 ? k : A + STEP.indexOf(name))]; }
}
