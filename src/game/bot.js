// A scripted rider: links turns down a line, dodges trees, checks speed, pops lips.
// Drives the attract mode and every automated test.
import { dsin, dcos, datan2, wrapPi, clamp, sat } from '../core/dmath.js';
export class Bot {
  constructor(mtn, path, o = {}) { this.m = mtn; this.path = path; this.i = 0; this.o = { period: 2.6, amp: 0.62, vmax: 17, trick: 0, lean: 0.88, ...o }; this.t = 0; this.s = { h: 0, gx: 0, gz: 0 }; this.sl = 0; }
  drive(r, c) {
    const o = this.o; this.t += 1 / 120; c.pop = 0; c.slide = 0; c.hold = 0; c.load = 0; c.steer = 0; c.grab = 0;
    const P = this.path; while (this.i < P.length - 1 && (r.fz > P[this.i][1] - 4 || Math.hypot(P[this.i][0] - r.fx, P[this.i][1] - r.fz) < 10)) this.i++;
    if (r.mode === 1) { if (o.trick && r.airPred > 0.8) { c.hold = r.airT < r.airPred * o.trick ? 1 : 0; c.grab = this.i % 5; } return; }
    if (r.mode !== 0) return; c.hold = 1;
    const [tx, tz] = P[this.i], dx = tx - r.fx, dz = tz - r.fz, want = datan2(dx, dz), dist = Math.sqrt(dx * dx + dz * dz);
    // rhythm of turns around the bearing to the next point
    const swing = o.amp * dsin(this.t * 6.28318 / o.period) * sat(r.speed / 7);
    let head = want + swing * (dist < 25 ? 0.5 : 1);
    // look ahead for trunks and rock
    if (this.t * 120 % 6 < 1) { let best = 1e9, bh = 0; for (let k = -6; k <= 6; k++) { const a = k * 0.14, h = r.velHeading() + a, sx = dsin(h), sz = dcos(h); let cost = Math.abs(a) * 0.8 + Math.max(0, Math.abs(wrapPi(h - want)) - 1.1) * 14; for (let d = 3; d < 8 + r.speed * 1.5; d += 1.5) { const x = r.fx + sx * d, z = r.fz + sz * d, l = this.m.near && this.m.near(x, z); if (l) for (const q of l) { const e = (q.x - x) ** 2 + (q.z - z) ** 2, R = q.r + 1.15; if (e < R * R) cost += 40 / d; } if (this.m.rockAt && this.m.rockAt(x, z) > 0.4) cost += 5 / d; } if (cost < best) { best = cost; bh = a; } } this.dodge = bh; }
    if (r.speed < 3.5 && Math.abs(wrapPi(r.velHeading() - want)) > 1) this.dodge = 0; if (this.dodge) head = r.velHeading() + this.dodge * 1.6;
    const err = wrapPi(head - r.velHeading());
    c.steer = clamp(-err * 1.7, -o.lean, o.lean); if (r.speed < 6) c.steer *= 0.7;
    if (r.speed > o.vmax && !this.dodge) { if (this.sl <= 0 && r.speed > o.vmax + 3) this.sl = 0.55; }
    if (this.sl > 0) { this.sl -= 1 / 120; c.slide = swing < 0 ? 1 : -1; }
    if (o.pop) { const lip = r.lipAhead(); c.load = 0.4; if (lip > 0.6 && r.speed > 6 && !this.popCd) { c.pop = 1; this.popCd = 60; } if (this.popCd) this.popCd--; }
  }
}
export const BOT_PATHS = {
  bowlGully: [[-55, 200], [-50, 300], [-35, 420], [30, 560], [-60, 700], [20, 860], [0, 1000], [8, 1100], [-28, 1250], [36, 1400], [92, 1550], [38, 1680], [30, 1730], [-38, 1850], [0, 2000], [68, 2150], [60, 2300], [105, 2480], [190, 2700], [300, 2880], [345, 2990]],
  teeth: [[507, 330], [512, 380], [512, 452], [512, 520], [520, 620], [540, 700], [600, 860], [610, 1050], [600, 1180], [545, 1350], [515, 1550], [500, 1800], [470, 1960], [455, 2060], [455, 2160], [440, 2300], [420, 2550], [375, 2800], [350, 2990]],
  glades: [[-300, 330], [-330, 600], [-340, 850], [-300, 1080], [-345, 1300], [-410, 1520], [-350, 1680], [-260, 1880], [-330, 2080], [-395, 2220], [-300, 2430], [-180, 2620], [40, 2800], [250, 2930], [330, 2995]],
  west: [[-560, 320], [-600, 700], [-600, 1100], [-560, 1330], [-520, 1600], [-545, 1790], [-610, 1950], [-480, 2050], [-430, 2300], [-300, 2430], [-180, 2620], [40, 2800], [250, 2930], [330, 2995]],
  cave: [[140, 260], [160, 540], [200, 800], [238, 1080], [176, 1150], [225, 1350], [260, 1600], [240, 1900], [200, 2200], [150, 2560], [240, 2760], [320, 2950]],
};
