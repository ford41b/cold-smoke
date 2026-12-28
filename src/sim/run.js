// One descent: rider, snowpack, the marks they leave, and eight seconds of memory.
// Everything here is deterministic; nothing here knows about the screen.
import { Rider } from './rider.js'; import { Slab } from './slab.js'; import { pack, unpack, newCtrl } from './ctrl.js'; import { MAP } from './layout.js';
export const REWIND_S = 8; const RING = REWIND_S * 120 + 1, WEAR = 78, LATE = 60;
export class Run {
  constructor(mtn, o = {}) {
    this.m = mtn; this.o = { x: -58, z: 128, psi: 0, speed: 0, board: 'allmtn', assist: 1, seed: 1, slab: true, ...o };
    this.r = new Rider(mtn, { board: this.o.board, assist: this.o.assist }); this.r.reset(this.o.x, this.o.z, this.o.psi, this.o.speed); this.slab = new Slab(mtn, this.o.seed, this.o.slab === true ? undefined : this.o.slab ? 1 : 0);
    this.size = Rider.stateSize + Slab.stateSize; this.ring = new Float64Array(RING * this.size); this.inp = new Uint8Array(120 * 60 * 3); this.n = 0; this.first = 0; this.rewound = 0; this.crashes = 0; this.log = []; this.ev = []; this.c = newCtrl();
    this.wx = this.r.fx; this.wz = this.r.fz; this.W = []; this.Wn = 0; this.segs = []; this.sx = this.r.fx; this.sz = this.r.fz; this.snap();
  }
  get tick() { return this.r.tick; }
  snap() { const o = (this.r.tick % RING) * this.size; this.r.save(this.ring, o); this.slab.save(this.ring, o + Rider.stateSize); }
  step(c) {
    const r = this.r, i = r.tick; if ((i + 1) * 3 > this.inp.length) { const b = new Uint8Array(this.inp.length * 2); b.set(this.inp); this.inp = b; }
    pack(c, this.inp, i * 3); r.events.length = 0; this.ev.length = 0; r.step(c); if (this.o.slab) { this.slab.events.length = 0; this.slab.step(r); }
    for (const e of r.events) { this.ev.push(e); if (e.type === 'crash') this.crashes++; if (e.type === 'land' || e.type === 'crash' || e.type === 'carve' || e.type === 'nearMiss' || e.type === 'grindEnd') this.log.push({ ...e, flow: r.flow, speed: r.speed, zone: this.m.zone ? this.m.zone(r.fx, r.fz) : 0 }); } if (this.o.slab) for (const e of this.slab.events) { this.ev.push(e); this.log.push(e); }
    this.mark(); this.n = r.tick; this.snap(); return this.ev;
  }
  mark() { // skied-out cells, applied once the rider has left them so nobody rides their own wake
    const r = this.r, m = this.m, t = r.tick;
    if (r.mode === 0 || r.mode === 2 && r.py - r.fy < 0.5) { const dx = r.fx - this.wx, dz = r.fz - this.wz; if (dx * dx + dz * dz > 1) { this.wx = r.fx; this.wz = r.fz; this.cell(r.fx, r.fz, WEAR * (0.8 + 0.5 * r.slip)); } }
    if (m.trk) while (this.Wn < this.W.length && this.W[this.Wn].t + LATE <= t) { const w = this.W[this.Wn++]; w.old = m.trk[w.p]; m.trk[w.p] = Math.min(255, w.old + w.a); }
  }
  cell(x, z, a) { const m = this.m; if (!m.trk) return; const i = Math.floor((x - MAP.ox) / 2), j = Math.floor(z / 2); if (i < 0 || j < 0 || i >= m.TN || j >= m.TM) return; this.W.push({ t: this.r.tick, p: j * m.TN + i, a: Math.round(a), old: 0 }); }
  /** Oldest tick we can go back to. */
  get back() { return Math.max(this.first, this.n - RING + 1); }
  /** Look at a remembered moment without committing to it. */
  peek(t) { t = Math.max(this.back, Math.min(this.n, Math.round(t))); const o = (t % RING) * this.size; this.r.load_(this.ring, o); this.slab.load(this.ring, o + Rider.stateSize); return t; }
  /** Take it from here instead. */
  resume(t) {
    t = this.peek(t); if (t < this.n) { this.rewound++; this.n = t; const m = this.m;
      while (this.Wn > 0 && this.W[this.Wn - 1].t + LATE > t) { const w = this.W[--this.Wn]; m.trk[w.p] = w.old; } while (this.W.length && this.W[this.W.length - 1].t > t) this.W.pop(); if (this.Wn > this.W.length) this.Wn = this.W.length;
      while (this.log.length && this.log[this.log.length - 1].tick > t) this.log.pop(); this.crashes = this.log.filter((e) => e.type === 'crash').length; }
    this.r.graceT = Math.max(this.r.graceT, 0.15); this.wx = this.r.fx; this.wz = this.r.fz; this.snap(); return t;
  }
  /** Undo this run's effect on the mountain (abandoned daily or replay checks). */
  unwear() { while (this.Wn > 0) { const w = this.W[--this.Wn]; this.m.trk[w.p] = w.old; } this.W.length = 0; }
  finishWear() { if (this.m.trk) while (this.Wn < this.W.length) { const w = this.W[this.Wn++]; w.old = this.m.trk[w.p]; this.m.trk[w.p] = Math.min(255, w.old + w.a); } }
  marker() { return { s: this.ring.slice((this.n % RING) * this.size, (this.n % RING + 1) * this.size), tick: this.n }; }
  toMarker(k) { // session a feature: same spot, same speed, as often as you like
    const t = this.n + 1; this.r.load_(k.s, 0); this.slab.load(k.s, Rider.stateSize); this.r.tick = t; this.n = this.first = t; this.rewound++; this.r.graceT = 0.3; this.wx = this.r.fx; this.wz = this.r.fz; this.snap();
  }
  inputs() { return this.inp.slice(0, this.n * 3); }
  /** Ride a recorded input stream again. */
  static replay(mtn, o, inp) { const run = new Run(mtn, o), c = newCtrl(); for (let i = 0; i < inp.length; i += 3) run.step(unpack(inp, i, c)); return run; }
}
