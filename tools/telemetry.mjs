// Scripted riders on plain slopes: is the carve believable?
import { Rider, GROUND, AIR, CRASH } from '../src/sim/rider.js';
import { TestSlope } from '../src/sim/terrain.js';
import { newCtrl, quantise } from '../src/sim/ctrl.js';
const f = (x, n = 1) => x.toFixed(n).padStart(6);
export function run(slope, script, secs, opts = {}) {
  const r = new Rider(slope, opts); r.reset(0, 0, 0, opts.v0 ?? 0);
  const c = newCtrl(), log = [], ev = [];
  for (let i = 0; i < secs * 120; i++) {
    c.pop = 0; c.slide = 0; c.hold = 0; c.load = 0; c.steer = 0; script(i / 120, c, r); quantise(c); r.step(c);
    for (const e of r.events) ev.push(e); r.events.length = 0;
    log.push({ t: i / 120, v: r.speed, x: r.fx, z: r.fz, edge: r.edge, slip: r.slip, grip: r.grip, stress: r.stress, flex: r.flex, alat: r.alat, an: r.an, mode: r.mode, yr: r.yawRate, flow: r.flow, d: r.d });
  }
  return { r, log, ev };
}
const kmh = (v) => v * 3.6, avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
if (process.argv[1].endsWith('telemetry.mjs')) {
  console.log('== straight line (km/h at 5,10,20,40 s)');
  for (const sl of [12, 20, 30]) for (const [n, l] of [['stand', 0], ['tuck', 1]]) { const { log } = run(new TestSlope({ slope: sl }), (t, c) => { c.load = l; }, 40); console.log(sl, n, ...[5, 10, 20, 39.9].map(t => f(kmh(log[Math.floor(t * 120)].v)))); }
  console.log('== constant lean from 14 m/s, 20deg groomed: settled radius, g, slip, speed');
  for (const st of [.1, .25, .4, .55, .7, .85, 1]) for (const v0 of [8, 14, 22]) { const { log } = run(new TestSlope({ slope: 5 }), (t, c) => { c.steer = st; }, 1.2, { v0 }); const l = log[110]; console.log('steer', st, 'v0', v0, 'edge', f(l.edge * 57.3), 'R', f(l.v / Math.abs(l.yr || 1e-9)), 'g', f(Math.abs(l.alat) / 9.81, 2), 'slip', f(l.slip, 2), 'grip', f(l.grip, 2), 'v', f(l.v)); }
  console.log('== linked turns, period/amp by snow (20 deg): cruise km/h, lateral swing m, max slip, boosts, flow');
  for (const snow of ['groomed', 'powder', 'crust', 'ice', 'slush', 'tracked']) for (const [amp, per] of [[.45, 4], [.75, 3], [1, 2.4]]) {
    const { log, ev, r } = run(new TestSlope({ slope: 20, snow }), (t, c) => { c.steer = amp * Math.sign(Math.sin(t * 2 * Math.PI / per)) * Math.min(1, 3 * Math.abs(Math.sin(t * 2 * Math.PI / per))); }, 40, { v0: 8 });
    const b = log.slice(15 * 120), xs = b.map(l => l.x); const crash = ev.filter(e => e.type === 'crash').map(e => e.why);
    console.log(snow.padEnd(8), amp, per, f(kmh(avg(b.map(l => l.v)))), 'min', f(kmh(Math.min(...b.map(l => l.v)))), 'max', f(kmh(Math.max(...b.map(l => l.v)))), 'g', f(Math.max(...b.map(l => Math.abs(l.alat) / 9.81)), 2), 'slip', f(Math.max(...b.map(l => l.slip)), 2), 'carves', ev.filter(e => e.type === 'carve').length, 'E', f(avg(ev.filter(e => e.type === 'carve').map(e => e.a).concat(0)), 2), 'flow', f(r.flow, 2), 'air%', f(100 * b.filter(l => l.mode === 1).length / b.length), crash.join());
  }
  console.log('== overcook and save at 24 m/s: slip over time, easing at 0.9 s');
  { const { log } = run(new TestSlope({ slope: 18 }), (t, c) => { c.steer = t < .9 ? 1 : .35; }, 2.6, { v0: 25 }); console.log(log.filter((_, i) => i % 18 === 0).map(l => `${l.t.toFixed(2)}:${l.slip.toFixed(2)}/${l.stress.toFixed(2)}/${l.grip.toFixed(2)}`).join('  ')); }
  console.log('== speed check from 16 m/s on 20deg'); { const { log } = run(new TestSlope({ slope: 20 }), (t, c) => { c.slide = t < 1 ? 1 : 0; }, 2.5, { v0: 16 }); console.log(log.filter((_, i) => i % 24 === 0).map(l => `${l.t.toFixed(1)}:${l.v.toFixed(1)}/${l.slip.toFixed(2)}`).join('  ')); }
}
if (process.argv[2] === 'air') {
  const show = (n, o) => { const L = o.ev.filter(e => ['land', 'crash', 'pop', 'takeoff', 'bottom'].includes(e.type)).filter(e => e.type !== 'land' || e.airT > .3); console.log(n, '\n   ', L.slice(0, 5).map(e => e.type === 'land' ? `LAND air ${e.airT.toFixed(2)}s len ${e.len.toFixed(1)} imp ${e.impact.toFixed(1)} q ${e.quality.toFixed(2)} spin ${e.spin} flips ${e.flips * e.flipDir} yawErr ${(e.yawErr * 57).toFixed(0)} tilt ${(e.tilt * 57).toFixed(0)}` : `${e.type} ${e.why || ''} ${(+e.a).toFixed(2)}`).join('\n    ')); };
  const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const kick = (z0, len, h, land = 0) => (x, z) => z < z0 || z > z0 + len + 0.4 ? 0 : z <= z0 + len ? h * ((z - z0) / len) ** 2 : h * (1 - (z - z0 - len) / 0.4);
  const at = (z0, w = 1) => (t, c, r) => r.fz > z0 - w && r.mode === 0;
  show('flat pop, no load', run(new TestSlope({ slope: 15 }), (t, c) => { c.pop = Math.abs(t - 1) < .004 ? 1 : 0; }, 4, { v0: 10 }));
  show('flat pop, loaded', run(new TestSlope({ slope: 15 }), (t, c) => { c.load = t < 1 ? 1 : 0; c.pop = Math.abs(t - 1) < .004 ? 1 : 0; }, 4, { v0: 10 }));
  for (const [n, len, h, sl] of [['small', 5, .9, 20], ['mid', 9, 2.2, 22], ['big', 18, 6, 25]]) {
    const S = () => new TestSlope({ slope: sl, shape: kick(60, len, h) }), lip = 60 + len;
    show(n + ' ride off', run(S(), () => {}, 9, { v0: 12 }));
    show(n + ' pop at lip', run(S(), (t, c, r) => { c.load = r.fz > lip - 12 && r.fz < lip - 1 ? 1 : 0; if (r.fz > lip - 1 && r.mode === 0 && !r._p) { c.pop = 1; r._p = 1; } }, 9, { v0: 12 }));
    for (const hold of [0, .5, .8, 9]) show(n + ' carve in, hold ' + hold, run(S(), (t, c, r) => { if (r.mode === 0 && r.fz > lip - 6) c.steer = .8; if (r.mode === 1) c.hold = r.airT < hold * r.airPred ? 1 : 0; }, 9, { v0: 13 }));
    for (const hold of [0, .6, .85]) show(n + ' backflip, hold ' + hold, run(S(), (t, c, r) => { if (r.mode === 0 && r.fz > lip - 12) c.load = 1; if (r.mode === 1) c.hold = r.airT < hold * r.airPred ? 1 : 0; }, 9, { v0: 13 }));
  }
  const drop = (z0, h, after) => (x, z) => z < z0 ? 0 : -Math.min(h, (z - z0) * h / 0.6) - (z > z0 + .6 ? after * Math.min(12, z - z0 - .6) - after * 0 : 0);
  for (const h of [2, 4, 7, 12]) { show(h + 'm drop to steep powder', run(new TestSlope({ slope: 30, snow: 'powder', shape: drop(40, h, .3) }), () => {}, 6, { v0: 8 })); show(h + 'm drop to flat hardpack', run(new TestSlope({ slope: 8, shape: drop(20, h, 0) }), () => {}, 6, { v0: 8 })); }
  // pumping a rolling track
  const rol = (x, z) => 0.55 * Math.sin(z / 2.6);
  for (const m of ['none', 'pump', 'anti']) { const { log } = run(new TestSlope({ slope: 3, shape: rol }), (t, c, r) => { const s = Math.cos(r.fz / 2.6 ); const crest = Math.sin(r.fz / 2.6 + .35); c.load = m === 'none' ? .5 : (m === 'pump' ? crest : -crest) > 0 ? 1 : 0; }, 14, { v0: 8 }); console.log('rollers', m, log.filter((_, i) => i % 240 === 0).map(l => l.v.toFixed(1)).join(' ')); }
}
