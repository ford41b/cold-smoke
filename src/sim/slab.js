// Living snowpack. Wind loads the lee slopes; weight on them builds tension; tension
// speaks before it breaks. Deterministic: position, weather and the run's seed decide.
import { TUNE as T } from './tuning.js';
import { smooth, sat, gnoise, hash2 } from '../core/dmath.js';
const DT = 1 / T.hz, N = 19, HEAD = 9;
export const IDLE = 0, CRACK = 1, SLIDE = 2, SPENT = 3;
export class Slab {
  constructor(mtn, seed = 1, armed) { this.m = mtn; this.seed = seed | 0; this.armed = armed ?? (hash2(this.seed, 71, 5) < T.slab.every ? 1 : 0); this.s = { h: 0, gx: 0, gz: 0 }; this.a = new Float64Array(HEAD + N * 5); this.events = []; }
  static get stateSize() { return HEAD + N * 5; }
  // a: phase, time, tension, hollow, spoke, cx, cz, front, size | per node x z vx vz alive
  get phase() { return this.a[0]; } get tension() { return this.a[2]; } get hollow() { return this.a[3]; } get time() { return this.a[1]; } get count() { return N; }
  node(i, o) { const k = HEAD + i * 5, a = this.a; o.x = a[k]; o.z = a[k + 1]; o.vx = a[k + 2]; o.vz = a[k + 3]; o.on = a[k + 4]; return o; }
  save(out, o) { out.set(this.a, o); } load(inp, o) { this.a.set(inp.subarray(o, o + this.a.length)); this.events.length = 0; }
  /** 0..1: how wind-loaded and steep this spot is. */
  loaded(x, z) {
    if (!this.m.zone || z < 130 || z > 1500) return 0; const s = this.m.sample(x, z, this.s), k = Math.sqrt(s.gx * s.gx + s.gz * s.gz); if (k < 0.5) return 0;
    return smooth(0.52, 0.70, k) * (1 - smooth(1.15, 1.5, k)) * smooth(0.02, 0.26, gnoise(x / 105 + 3.7, z / 80, 91)) * (s.gz < 0 ? 1 : 0.4);
  }
  emit(type, a, r) { this.events.push({ type, a, x: r.fx, y: r.fy, z: r.fz, tick: r.tick }); }
  step(r) {
    const a = this.a, K = T.slab, C = this.m.cond; if (!C || !this.m.zone) return; const ph = a[0]; a[1] += DT;
    if (ph === IDLE) {
      if (r.tick % 6 === 0) { const sn = r.snow, w = r.mode === 0 ? sat((sn.powder + sn.crust * 0.8) * 1.2) * (1 - sat(sn.tracked * 1.5)) * sat(C.fresh * 1.3 + 0.12) * (1 - C.warm * 0.6) : 0, L = this.loaded(r.fx, r.fz) * w; a[3] = L; const cap = this.armed ? 1.5 : 0.86; if (L > 0.2) a[2] = Math.min(cap, a[2] + 6 * DT * L * (K.build + K.turn * Math.abs(r.alat))); else if (r.mode !== 1) a[2] = Math.max(0, a[2] - 6 * DT * 0.05); }
      for (const e of r.events) if (e.type === 'land' && e.tick === r.tick && e.airT > 0.5 && a[3] > 0) a[2] += K.hit * e.impact * a[3];
      if (r.mode === 0 && r.speed > 5) { if (a[4] < 1 && a[2] > K.warn) { a[4] = 1; a[7] = a[1]; this.emit('whumpf', 0.6, r); } else if (a[4] < 2 && a[2] > 0.78) { a[4] = 2; this.emit('whumpf', 1, r); } }
      if (a[4] > 0 && a[2] < 0.12) a[4] = 0;
      if (this.armed && a[4] > 0 && a[1] - a[7] > K.speak && a[2] >= 1 && a[3] > 0.32 && r.mode === 0) this.release(r);
    } else if (ph === CRACK) { if (a[1] > K.grace) { a[0] = SLIDE; a[1] = 0; this.emit('slide', 1, r); } }
    else if (ph === SLIDE) this.flow(r);
  }
  release(r) {
    const a = this.a, s = this.m.sample(r.fx, r.fz, this.s), l = Math.sqrt(s.gx * s.gx + s.gz * s.gz) || 1, ux = s.gx / l, uz = s.gz / l; a[0] = CRACK; a[1] = 0; a[5] = r.fx + ux * 24; a[6] = r.fz + uz * 24; a[8] = 1;
    for (let i = 0; i < N; i++) { const k = HEAD + i * 5, d = (i - (N - 1) / 2) * 4.4, bow = Math.abs(d) * 0.22; a[k] = a[5] - uz * d - ux * bow; a[k + 1] = a[6] + ux * d - uz * bow; a[k + 2] = a[k + 3] = 0; a[k + 4] = 1; } this.emit('crack', 1, r);
  }
  flow(r) {
    const a = this.a, K = T.slab; let live = 0; const fade = 1 - smooth(K.life - 4, K.life, a[1]);
    for (let i = 0; i < N; i++) {
      const k = HEAD + i * 5; if (!a[k + 4]) continue; const s = this.m.sample(a[k], a[k + 1], this.s), g2 = s.gx * s.gx + s.gz * s.gz, il = 1 / Math.sqrt(1 + g2), sin = Math.sqrt(g2) * il; let vx = a[k + 2], vz = a[k + 3]; const v = Math.sqrt(vx * vx + vz * vz);
      const acc = T.g * il * il; vx -= s.gx * acc * DT; vz -= s.gz * acc * DT; const mu = 0.24 + (1 - fade) * 0.6 + v * v * 0.00095, br = Math.min(v, mu * T.g * il * DT) / (v || 1); vx -= vx * br; vz -= vz * br; const cap = K.vmax * (0.9 + 0.1 * a[8]), v2 = Math.sqrt(vx * vx + vz * vz); if (v2 > cap) { vx *= cap / v2; vz *= cap / v2; }
      a[k + 2] = vx; a[k + 3] = vz; a[k] += vx * DT; a[k + 1] += vz * DT; if (a[1] > 3 && v2 < 0.8) a[k + 4] = 0; else live++;
      if (v2 < 2 || r.py - r.fy > 40) continue;
      const dx = r.px - a[k], dz = r.pz - a[k + 1], al = (dx * vx + dz * vz) / v2, la = Math.abs(dx * vz - dz * vx) / v2, tail = Math.min(34, v2 * a[1] * 0.6);
      if (la < 3.6 && al < 0.8 && al > -tail) {
        const h = r.py - this.m.sample(r.px, r.pz, this.s).h; if (h > 3.2) continue;
        if (r.mode !== 2) { if (r.graceT <= 0) { r.crash('slide', v2); this.emit('engulf', v2, r); } } else { const f = 2.6 * DT; r.vx += (vx * 0.92 - r.vx) * f; r.vz += (vz * 0.92 - r.vz) * f; }
      }
    }
    if (!live || a[1] > K.life) { a[0] = SPENT; this.emit('settled', 1, r); }
  }
  /** Distance from the rider to the nearest moving snow, for sound and fear. */
  near(r) { if (this.a[0] !== SLIDE) return 1e9; let m = 1e9; for (let i = 0; i < N; i++) { const k = HEAD + i * 5; if (!this.a[k + 4]) continue; const d = Math.hypot(this.a[k] - r.px, this.a[k + 1] - r.pz); if (d < m) m = d; } return m; }
}
