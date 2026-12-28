// The ride itself: fixed-step physics, everything that reacts to it, and the states around it.
import { Vector3 } from 'three/webgpu';
import { Run, REWIND_S } from '../sim/run.js'; import { newCtrl } from '../sim/ctrl.js'; import { SPAWNS, SPOTS, ZONES } from '../sim/layout.js'; import { hash2 } from '../core/dmath.js';
import { capture, ViewState, Tape, VSIZE } from './viewstate.js'; import { ChaseCam } from './camera.js'; import { Effects } from './effects.js'; import { trickName, weight } from './tricks.js'; import { GhostPlayer, encodeGhost, decodeGhost } from './ghost.js'; import { Ribbon, Drawer, LineRun, nerve } from './line.js'; import { planEdit, Replay, recorder } from './replay.js'; import { dailyFor, scoreDaily, today } from './daily.js';
import { Spray } from '../world/spray.js'; import { env } from '../world/env.js'; import { grade } from '../world/world.js'; import { RiderView } from '../rider/view.js';
const record0 = (g) => { const r = !!g.size0; g.size0 = null; return r; };
const H = 1 / 120, ex = (r, dt) => 1 - Math.exp(-r * dt), cl = (x, a, b) => Math.max(a, Math.min(b, x)), FIN = 2930;

export class Game {
  constructor({ world, mtn, input, audio, ui, settings, progress }) {
    Object.assign(this, { W: world, M: mtn, input, audio, ui, S: settings, P: progress }); this.mode = 'boot'; this.t = 0; this.ts = 1; this.acc = 0; this.timers = []; this.trail0 = [0, 0]; this.segTick = new Int32Array(20000);
    this.A = new Float32Array(VSIZE); this.B = new Float32Array(VSIZE); this.v = new ViewState(); this.zero = newCtrl(); this.focus = new Vector3(); this.sun = 1; this.look = 0; this.ghosts = []; this.anim = []; this.sched = [];
    this.rv = new RiderView(world.shadows); this.rv.pose.terrain = mtn; world.scene.add(this.rv.mesh); this.gv = new RiderView(world.shadows, { ghost: true }); this.gv.pose.terrain = mtn; this.gv.mesh.visible = false; world.scene.add(this.gv.mesh);
    this.spray = new Spray(world.shadows, null, world.q.spray); this.spray.floor = (x, z) => mtn.height(x, z) - 0.03; world.scene.add(this.spray.mesh, this.spray.flakes); this.fx = new Effects(this); world.scene.add(this.fx.mesh); this.cam = new ChaseCam(world.camera, mtn); this.ribbon = new Ribbon(); world.scene.add(this.ribbon.mesh); this.draw = new Drawer(this, input.el);
    input.onScrub = (k, f) => this.onScrub(k, f); input.onTap = () => this.tap(); input.onTap2 = () => this.pause(); input.onTouch = () => this.touch();
  }
  later(s, f) { this.timers.push({ t: s, f }); }
  // ---- starting ------------------------------------------------------------------------
  /** o: {x,z,psi,speed,spawn,kind:'free'|'line'|'daily'|'ghost',ghost,line,daily,seed} */
  prepare(o = {}) {
    if (this.run) this.settle(); const S = this.S, sp = SPAWNS.find((s) => s.id === (o.spawn ?? this.P.spawn)) || SPAWNS[0], x = o.x ?? sp.x, z = o.z ?? sp.z, n = this.P.d.runs;
    this.o = { kind: 'free', spawn: sp.id, ...o, x, z }; const seed = o.seed ?? (n * 7919 + this.P.d.born) | 0;
    this.run = new Run(this.M, { x, z, psi: o.psi ?? sp.yaw, speed: 0, board: this.P.board, assist: S.raw ? 0 : 1, seed, slab: o.slab ?? (n < 2 ? false : undefined) });
    this.tape = new Tape(); this.tape.put(this.run.r, 0); this.trail0 = [x, z]; this.timers.length = 0; this.acc = 0; this.ts = 1; this.scare = 0; this.marker = null; this.done = false; this.overlay = ''; this.zoneT = {}; this.best = null; this.found = []; this.flowSum = 0; this.maxAir = 0; this.W.tracks.show = Infinity;
    this.line = o.line ? new LineRun(o.line, this.M, this) : null; if (this.line) { this.ribbon.a.value = .8; this.ribbon.set(o.line, this.M, () => .26, .05); } this.ribbon.mesh.visible = !!this.line;
    this.rv.setKit(this.P.board); this.rv.pose.goofy = S.goofy; this.rv.pose.rag = null; this.spray.clear(); this.fx.reset(); capture(this.run.r, this.A); this.B.set(this.A); this.v.mix(this.A, 0, this.B, 0, 1); this.rv.snow.value = 0.12;
    const g = o.ghost ?? (this.o.kind === 'free' && S.ghost ? this.P.bestFor(sp.id) : null); this.ghost = g ? new GhostPlayer(g, this.M) : null; this.gv.mesh.visible = false;
  }
  menu(o) { if (this.trk0) this.leaveDaily(); this.settle(); this.prepare(o); this.mode = 'menu'; this.menuT = this.t; this.input.enabled = true; this.input.gesture = 'ride'; this.cam.snap(this.v); this.placeMenuCam(1); this.ui.menu(); }
  go() { // from standing on the ridge to riding, with no cut
    this.mode = 'ride'; this.rideT = 0; this.cam.first = false; const c = this.W.camera; this.cam.p.copy(c.position); this.cam.t.set(this.v.px, this.v.py, this.v.pz); this.cam.head = this.v.psi; this.cam.dist = 3.9; this.blend = 1; this.c0 = { p: c.position.clone(), q: c.quaternion.clone(), f: c.fov }; this.P.d.rode = 1; this.ui.ride(); this.audio.begin?.();
  }
  restart() { const o = { ...this.o }; if (o.kind !== 'line') delete o.ghost; this.run.unwear(); this.W.tracks.truncateLive(0); this.run = null; this.prepare({ ...o, ghost: this.o.ghost }); this.cam.snap(this.v); this.input.enabled = true; this.input.gesture = 'ride'; this.input.rebase(); this.mode = 'ride'; this.rideT = 0; this.blend = 0; this.ui.ride(); }
  /** Keep this run's marks on the mountain for good. */
  settle() { if (!this.run) return; this.W.tracks.show = Infinity; const live = this.W.tracks.liveN; if (this.o.kind === 'daily') { this.run.unwear(); this.W.tracks.truncateLive(0); } else { this.run.finishWear(); this.W.tracks.settle(); if (live) this.P.markDirty(); } this.run = null; }

  // ---- marks ---------------------------------------------------------------------------
  seg(x0, z0, x1, z1, hw, dep, churn, lean) { const T = this.W.tracks; if (T.liveN < 20000) this.segTick[T.liveN] = this.run ? this.run.r.tick : 0; T.addLive(x0, z0, x1, z1, hw, dep, churn, lean); }
  trail(r) {
    const a = this.trail0, dx = r.fx - a[0], dz = r.fz - a[1], d2 = dx * dx + dz * dz, s = r.snow; if (r.mode === 1 || r.mode === 3 || d2 > 16) { a[0] = r.fx; a[1] = r.fz; return; }
    const L = 0.20 + r.speed * 0.011; if (d2 < L * L) return; const dp = s.powder * (0.30 + 0.45 * s.depth) + s.groomed * 0.17 + s.crust * 0.30 + s.ice * 0.05 + s.slush * 0.38 + s.tracked * 0.26, e = Math.abs(r.edge);
    if (r.mode === 2) { if (r.py - r.fy < 0.55) this.seg(a[0], a[1], r.fx, r.fz, 0.34 + 0.12 * Math.sin(r.tick * 0.2), dp * 1.1, 1, 0); }
    else { const sl = Math.max(r.slip, r.sliding * 0.9), w = (0.135 - 0.055 * Math.min(1, e / 1.05)) * (1 + 0.25 * s.powder) + 0.40 * sl * sl + 0.10 * sl; this.seg(a[0], a[1], r.fx, r.fz, w, this.dep = Math.min(1.1, dp * (0.62 + 0.55 * e) * (1 - 0.35 * sl)), Math.min(1, 0.10 + sl + 0.25 * s.powder), -r.edge); }
    a[0] = r.fx; a[1] = r.fz;
  }
  // ---- input side ----------------------------------------------------------------------
  touch() { this.audio.unlock(); if (this.mode === 'menu' && this.t - this.menuT > 0.35) this.go(); else if (this.mode === 'hold') { this.mode = 'ride'; this.ts = 0.35; this.ui.ride(); this.later(0, () => this.input.rebase()); } else if (this.mode === 'replay') this.replayTap(); }
  tap() { const r = this.run?.r; if (r && this.mode === 'ride' && r.mode === 2 && r.offT) { this.getUp = true; } }
  onScrub(k, f) {
    const run = this.run; if (k === 'start') { if (this.mode !== 'ride' || this.done || run.n - run.back < 20) return; this.mode = 'scrub'; this.sFrom = this.sAt = run.n; this.ui.scrub(true); this.audio.scrub(true); this.spray.clear(); }
    else if (this.mode !== 'scrub') return; else if (k === 'move') { this.sWant = cl(run.n - Math.max(0, f) * 1.15 * REWIND_S * 120, run.back, run.n); }
    else { this.ui.scrub(false); this.audio.scrub(false); const t = Math.round(this.sAt); if (run.n - t < 14) { run.resume(run.n); this.mode = 'ride'; this.ui.ride(); return; } this.rewind(t); }
  }
  rewind(t) { const run = this.run; t = run.resume(t); this.after(t); this.done = false; this.mode = this.input.down ? 'ride' : 'hold'; this.ts = 0.35; this.input.rebase(); if (this.mode === 'hold') this.ui.hold(); else this.ui.ride(); }
  after(t) { this.line?.back(this.run.r); this.tape.cut(t); const T = this.W.tracks; let n = T.liveN; while (n > 0 && this.segTick[n - 1] > t) n--; T.truncateLive(n); this.timers.length = 0; this.fx.reset(); const r = this.run.r; this.trail0 = [r.fx, r.fz]; capture(r, this.A); this.B.set(this.A); this.v.mix(this.A, 0, this.B, 0, 1); this.rv.pose.rag = null; this.overlay = ''; this.cam.snap(this.v); }
  setMarker() { this.marker = this.run.marker(); }
  toMarker() { if (!this.marker) return; this.run.toMarker(this.marker); this.after(this.run.n); this.done = false; this.mode = 'hold'; this.ui.hold(); }
  pause() { if (this.mode === 'ride' || this.mode === 'hold') { this.was = this.mode; this.mode = 'pause'; this.input.release(); this.input.enabled = false; this.audio.pause(true); this.ui.pause(); } }
  unpause() { if (this.mode !== 'pause') return; this.mode = 'hold'; this.input.enabled = true; this.audio.pause(false); this.ui.hold(); }
  hide() { if (this.mode === 'scrub') this.onScrub('end'); this.pause(); this.input.release(); this.P.flush(); }

  control() {
    const r = this.run.r; if (this.auto) return this.auto(r); const c = this.input.read(r.mode === 1);
    if (this.done) { c.pop = c.steer = c.load = c.hold = c.grab = 0; c.slide = r.speed > 1.2 && r.mode === 0 ? (this.side ??= r.edge < 0 ? -1 : 1) : 0; }
    if (r.mode === 2) { c.pop = 0; if (this.getUp) { c.pop = 1; this.getUp = false; } } return c;
  }
  // ---- things that happen --------------------------------------------------------------
  event(e) {
    const r = this.run.r, A = this.audio; A.event(e, r);
    switch (e.type) {
      case 'land': {
        const s = r.snow, dry = s.powder * .9 + s.groomed * .3 + s.crust * .4 + s.slush * .5 + s.tracked * .5; if (e.airT > .25) { this.spray.burst(r.fx, r.fy, r.fz, r.vx, r.vy, r.vz, cl(e.impact / 7, .15, 2.2), dry); this.seg(r.fx - r.tx * .5, r.fz - r.tz * .5, r.fx + r.tx * .7, r.fz + r.tz * .7, .22 + .02 * e.impact, .35 * dry + .05 * e.impact * dry, .8, 0); }
        if (e.quality < 0) break; const g = r.switched ? 1 : 0, nm = trickName(e, this.S.goofy, g ^ (e.back ? 1 : 0)); const w = weight(e); if (e.len > this.maxAir) this.maxAir = e.len; if (nm && e.airT > .6) { this.ui.trick(nm, e.quality > .85 ? '' : e.quality > .4 ? 'sketchy' : 'saved it', e.len); if (w > 2.4) A.swell?.(w); }
        if (w > (this.best?.w ?? 0)) this.best = { w, name: nm || 'Air', e }; if (e.impact > 5) this.haptic(e.impact > 9 ? 40 : 18); break; }
      case 'crash': this.spray.burst(r.fx, r.fy, r.fz, r.vx, r.vy, r.vz, 1.6, .7 + r.snow.powder * .5); this.ts = .30; this.crashAt = this.t; this.haptic([30, 40, 60]); this.ui.crash(false); break;
      case 'tumble': this.spray.burst(r.fx, r.fy, r.fz, r.vx, r.vy, r.vz, cl(e.a / 6, .3, 1.2), .6); break;
      case 'recover': this.ui.ride(); this.input.rebase(); break;
      case 'crashEnd': this.ui.crash(true); break;
      case 'whumpf': this.fx.cracks(e, e.a > .8 ? 5 : 3, e.a > .8 ? 11 : 7); this.cam.kick(e.a * .5); this.haptic(25); break;
      case 'crack': this.fx.cracks(e, 12, 26); this.cam.kick(1.4); this.ts = .55; this.haptic([20, 30, 90]); break;
      case 'slide': this.cam.kick(1); break;
      case 'settled': if (r.mode !== 2 && this.crashAt === undefined) this.ui.toast('Outran it'); this.P.note('slide'); break;
      case 'pop': if (e.a > 2.4) this.spray.burst(r.fx, r.fy, r.fz, r.vx * .5, 0, r.vz * .5, .25, r.snow.powder); break;
      case 'carve': if (e.a > .5 && e.b === 1) this.haptic(8); break;
      case 'catchSave': this.cam.kick(.6); break;
      case 'grind': this.ui.trick('On the rail', '', 0); break;
    }
  }
  haptic(p) { if (this.S.haptics) try { navigator.vibrate?.(p); } catch { /* not on this phone */ } }
  tick() {
    const run = this.run, r = run.r, c = this.control(), ev = run.step(c); this.trail(r); for (const e of ev) this.event(e);
    if (r.tick % 4 === 0) this.tape.put(r, this.W.tracks.liveN); this.flowSum += r.flow * H;
    if (r.tick % 12 === 0) {
      const z = this.M.zone(r.fx, r.fz); this.zoneT[z] = (this.zoneT[z] || 0) + .1; if (this.zoneT[z] > 1.5 && this.zoneT[z] < 1.65) { const u = this.P.zone(ZONES[z].id); if (u) this.ui.toast(ZONES[z].name, u); }
      for (const s of SPOTS) if (!this.P.d.spots[s.id] && Math.hypot(r.px - s.x, r.pz - s.z) < s.r && r.mode !== 2) { this.found.push(s.id); const u = this.P.spot(s.id); this.audio.found(); this.ui.toast(s.name, u || `Hidden place ${Object.keys(this.P.d.spots).length} of ${SPOTS.length}`); }
      const LP = this.line?.p, end = LP ? Math.min(FIN, LP[LP.length - 1][1] + 4) : this.o.end ?? FIN; if (!this.done && (r.fz > end || Math.abs(r.fx) > 1012) && r.mode !== 2) this.finish(); this.line?.track(r);
    }
  }
  finish() { this.done = true; this.side = undefined; this.endTick = this.run.n; this.later(1.1, () => { if (!this.done) return; this.mode = 'finish'; this.input.enabled = false; this.input.release(); this.complete(this.summary()); }); }
  summary() {
    const run = this.run, L = run.log, t = this.endTick / 120, turns = L.filter((e) => e.type === 'carve' && e.a > .15 && e.b === 1).length; const airs = L.filter((e) => e.type === 'land' && e.quality >= 0 && e.airT > .6);
    return { t, turns, airs: airs.length, maxAir: Math.max(0, ...airs.map((e) => e.len)), airT: airs.reduce((a, e) => a + e.airT, 0), best: airs.reduce((b, e) => (weight(e) > (b ? weight(b) : 0) ? e : b), null), crashes: run.crashes, rewound: run.rewound, flow: this.flowSum / Math.max(1, t), top: run.r.topSpeed * 3.6, dist: run.r.dist, found: this.found, slide: L.some((e) => e.type === 'settled'), kind: this.o.kind, spawn: this.o.spawn, log: L };
  }

  /** Everything a finished run changes, and the reasons to go again. */
  async complete(s) {
    const P = this.P, o = this.o, clean = !s.rewound && !s.crashes, out = { ...s, opened: P.finished(s), lines: [] }; const free = o.kind === 'free' || o.kind === 'ghost';
    if (o.kind === 'line') out.score = this.line.score(s); if (o.kind === 'daily') { out.daily = scoreDaily(o.daily, s); const d = P.d.day[o.daily.date] || { best: 0 }; if (!s.rewound && out.daily.score > d.best) { d.best = out.daily.score; d.done = out.daily.done; out.dayBest = true; } P.d.day = { [o.daily.date]: d }; out.day = d; }
    if (this.ghost) out.gap = s.t - this.ghost.g.meta.t; const full = this.run.first === 0;
    if (free && full) { const k = o.spawn, b = P.d.best[k]; if (!s.rewound && (!b || s.t < b.t)) { out.record = b ? b.t - s.t : 0; P.d.best[k] = { t: s.t, air: s.maxAir }; } out.prev = b; }
    const meta = { t: +s.t.toFixed(2), s: o.spawn, n: P.d.name || '', b: P.board, f: +s.flow.toFixed(2), ...(o.kind === 'daily' ? { d: o.daily.date } : {}), ...(this.S.goofy ? { g: 1 } : {}) }; this.edit = s.t > 12 ? planEdit(this.tape, this.run.log) : null; out.edit = !!this.edit; P.save(); this.last = out; this.ui.finish(out);
    if (o.kind !== 'line' && full) { try { this.code = await encodeGhost(this.tape, meta); if (out.record !== undefined && !s.rewound) P.setBest(o.spawn, await decodeGhost(this.code)); } catch (e) { console.warn(e); this.code = null; } } else this.code = null; void clean;
  }
  // ---- the edit -------------------------------------------------------------------------
  watch(record) { if (!this.edit) return; this.mode = 'replay'; this.replay = new Replay(this, this.edit); this.rec = null; this.gv.mesh.visible = false; this.ribbon.mesh.visible = false; this.audio.pause(false); if (record) { this.size0 = [this.W.w, this.W.h]; this.W.film?.(true); this.rec = recorder(this.W.canvas, this.audio); } this.ui.replay(!!this.rec, this.edit);
    this.replay.onEnd = async () => { const rec = this.rec; this.rec = null; let f = null; if (rec) f = await rec.stop(); this.endReplay(); this.ui.edited(f, record); }; }
  replayTap() { if (this.rec) return; this.ui.replayTap(); } endReplay() { if (this.rec) { const r = this.rec; this.rec = null; r.stop(); } if (record0(this)) this.W.film?.(false); this.W.tracks.show = Infinity; this.replay = null; this.mode = 'finish'; this.oa = undefined; this.ribbon.mesh.visible = !!this.line; grade.flash.value = 0; }
  // ---- draw your line ----------------------------------------------------------------------
  openDraw() { this.settle(); this.prepare({}); this.input.enabled = false; this.mode = 'draw'; this.draw.open(); this.ui.draw(); }
  rideLine(pts = this.draw.line()) { this.draw.close(); const [a, b] = [pts[0], pts[Math.min(4, pts.length - 1)]]; this.prepare({ kind: 'line', line: pts, x: a[0], z: a[1], psi: Math.atan2(b[0] - a[0], b[1] - a[1]) }); this.toStart(); }
  leaveDraw() { this.draw.close(); this.menu(); }
  /** Stand at the top of a prepared run and wait for a thumb. */
  toStart() { this.mode = 'menu'; this.menuT = this.t; this.cam.snap(this.v); this.placeMenuCam(1); this.input.enabled = true; this.input.gesture = 'ride'; this.ui.ready(this.o); }
  // ---- the daily drop -------------------------------------------------------------------------
  openDaily() { const d = dailyFor(today()); this.settle(); this.trk0 = this.trk0 || this.M.trk; this.M.trk = this.M.trk0 = new Uint8Array(this.trk0.length); this.W.tracks.hidden = true; this.W.tracks.redrawFar = true; this.light(d.sky, d.cond); this.prepare({ kind: 'daily', daily: d, x: d.start.x, z: d.start.z, psi: d.start.p, end: d.start.end, seed: d.seed, slab: d.slab, spawn: 'day' }); this.toStart(); }
  leaveDaily() { if (this.run) this.settle(); if (this.trk0) { this.M.trk = this.trk0; this.trk0 = null; this.W.tracks.hidden = false; this.W.tracks.redrawFar = true; } this.light(this.P.sky, this.P.cond()); }
  light(sky, cond) { this.W.setConditions(cond); if (this.lit !== sky) { this.W.setPreset(sky); this.lit = sky; } this.spray.fall.value = sky === 'dawnstorm' || sky === 'storm' ? 1 : 0; this.W.tracks.fill.value = 1; }
  // ---- a storm: the mountain forgets ---------------------------------------------------------------
  storm() {
    this.settle(); this.prepare({}); this.input.enabled = false; this.mode = 'menu'; this.menuT = -9; this.placeMenuCam(1); this.ui.storm(0); const ease = (from, to, sec, f) => { const t0 = this.t; const k = () => { const x = cl((this.t - t0) / sec, 0, 1); f(from + (to - from) * x * x * (3 - 2 * x)); if (x < 1) this.anim.push(k); }; this.anim.push(k); }; this.anim = [];
    ease(1, 0, 1.0, (x) => { grade.fade.value = x; }); this.at(1.05, () => { this.light('storm', { fresh: 1, warm: 0, icy: 0 }); this.spray.fall.value = 0; env.windK.value = 1.5; ease(0, 1, 1.0, (x) => { grade.fade.value = x; }); ease(0, 1, 2.2, (x) => { this.spray.fall.value = x; }); ease(1, 0, 4.6, (x) => { this.W.tracks.fill.value = x; }); this.ui.storm(1); });
    this.at(6.6, () => ease(1, 0, 1.0, (x) => { grade.fade.value = x; })); this.at(7.7, () => { const n = this.P.storm(); this.W.tracks.fill.value = 1; this.P.d.sky = 'dawn'; this.lit = null; this.light('dawn', this.P.cond('dawn')); this.prepare({}); ease(0, 1, 1.6, (x) => { grade.fade.value = x; }); this.ui.storm(2, 38 + (hash2(this.P.d.storms, 4, 9) * 46 | 0), n); }); this.at(10.6, () => { this.menu(); });
  }
  at(s, f) { this.sched.push({ t: this.t + s, f }); }

  // ---- every frame ------------------------------------------------------------------------
  frame(dt) {
    dt = Math.min(dt, 0.1); this.t += dt; for (const a of this.anim.splice(0)) a(); for (let i = this.sched.length; i--;) if (this.t >= this.sched[i].t) { const [k] = this.sched.splice(i, 1); k.f(); } if (this.mode === 'menu' && this.input.enabled && this.input.down && this.t - this.menuT > .35) this.touch(); const m = this.mode, run = this.run; if (m === 'boot') return; let sim = 0;
    if (m === 'ride' || m === 'finish') {
      this.rideT += dt; this.ts += (1 - this.ts) * ex(this.ts < .5 ? 1.5 : 3.2, dt); sim = dt * this.ts; this.acc += sim; let n = 0; while (this.acc >= H && n++ < 16) { this.acc -= H; const s = this.A; this.A = this.B; this.B = s; this.tick(); capture(run.r, this.B, 0, this.W.tracks.liveN); } if (this.acc > H) this.acc = 0; this.v.mix(this.A, 0, this.B, 0, this.acc / H);
      this.input.gesture = run.r.mode === 2 && run.r.crashT > .25 ? 'crash' : 'ride';
    } else if (m === 'scrub') { const w = this.sWant ?? run.n; this.sAt += (w - this.sAt) * ex(14, dt); run.peek(Math.round(this.sAt)); capture(run.r, this.A); this.v.mix(this.A, 0, this.A, 0, 0); this.ui.scrubAt((run.n - this.sAt) / 120, (this.sAt - run.back) / (REWIND_S * 120)); }
    else if (m === 'replay') { this.replay.frame(dt); if (!this.replay) return; }
    else if (m === 'draw') { this.draw.frame(dt); }
    for (let i = this.timers.length; i--;) { const k = this.timers[i]; k.t -= sim || (m === 'finish' || m === 'menu' ? dt : 0); if (k.t <= 0) { this.timers.splice(i, 1); k.f(); } }
    this.show(dt, sim, m);
  }
  show(dt, sim, m) {
    const v = m === 'replay' ? this.replay.v : this.v, W = this.W, live = m === 'ride' || m === 'finish' || m === 'replay', S = this.S, port = W.w < W.h; if (m === 'replay') sim = this.replay.sim;
    this.rv.mesh.visible = m !== 'draw'; this.rv.pose.drop = Math.max(0, (this.dep || 0) * .22 - (v.sink || 0)); if (m !== 'pause') this.rv.update(v, m === 'scrub' ? dt * .001 + 1 / 60 : live ? Math.max(sim, 1e-4) : dt, this.look); if (m === 'scrub' && v.mode !== 2) this.rv.pose.rag = null;
    const sh = W.terrain.shadeAt(v.px, v.pz); this.sun += (sh - this.sun) * ex(9, dt); this.rv.sunVis.value = this.sun; this.spray.sunV.value = this.sun * .92 + .08; const fl = live ? v.flow : 0; this.spray.hang = 1 + fl * .9;
    if (live && m !== 'finish' || m === 'finish') { this.spray.emit(v, sim); const bury = v.mode === 2 ? .5 : v.mode === 0 ? v.snow.powder * v.snow.depth * Math.min(1, v.speed / 14) * .06 : -.02; this.rv.snow.value = cl(this.rv.snow.value + bury * sim + env.storm.value * .02 * sim, .05, .55); }
    if (m === 'ride') { const S = this.run.slab, q = S.phase === 2 ? cl(1 - S.near(this.run.r) / 70, 0, 1) : S.phase === 1 ? .3 : 0; if (q > .02) this.cam.kick(q * .7); this.cam.dread = q; this.rideCam(dt, v, port); } else if (m === 'menu') this.placeMenuCam(ex(1.2, dt)); else if (m === 'finish') this.orbitCam(dt); else if (m === 'hold' || m === 'scrub') { if (m === 'scrub') { this.cam.first = true; this.cam.dist = 4.2; } this.cam.update(v, dt, port, this.rv.pose); }
    this.rv.hideHead.value = m === 'ride' && S.helmet && v.mode !== 2 || m === 'replay' && this.replay.helmet ? 1 : 0;
    if (this.run && m !== 'draw') this.fx.update(this.run.slab, sim, this.spray, m === 'ride' || m === 'finish'); this.spray.vel.value.set(v.vx, v.vy, v.vz).multiplyScalar(live ? 1 : 0); this.spray.update(m === 'scrub' || m === 'pause' ? 0 : live ? sim : dt, W.camera);
    if (this.ghost && (m === 'ride' || m === 'hold' || m === 'finish')) { const t = this.run.r.tick / 120, on = t < this.ghost.T + 1; this.gv.mesh.visible = on; if (on) { this.gv.update(this.ghost.at(t), Math.max(1e-3, sim), 0); const d = Math.hypot(this.ghost.v.px - v.px, this.ghost.v.pz - v.pz); this.gv.opacity.value = cl((d - 1.5) / 5, .12, .85); } } else this.gv.mesh.visible = false;
    // how well it is going, without a number
    const k = ex(1.6, dt), G = grade, set = (u, x, r = k) => { u.value += (x - u.value) * r; }; set(G.warm, live ? fl * .85 : .1); set(G.sat, m === 'scrub' ? .35 : 1 + fl * .05, ex(6, dt)); set(G.vignette, .26 + (live ? Math.min(1, v.speed / 30) * .22 : 0) - fl * .06); set(env.flow, fl);
    const hp = this.rv.pose.headPos, hd = v.speed > 2 ? Math.atan2(v.vx, v.vz) : v.psi; env.lampPos.value.copy(hp).y += .08; env.lampDir.value.set(Math.sin(hd), -.30 - cl(-v.vy / Math.max(4, v.speed), -.3, .8) * .8, Math.cos(hd)).normalize();
    if (m === 'draw') this.focus.copy(W.camera.position); else this.focus.set(v.px, v.py, v.pz);
    this.audio.update(v, { dt, mode: m, live, near: this.run ? this.run.slab.near(this.run.r) : 1e9, slab: this.run ? this.run.slab.phase : 0, hollow: this.run ? this.run.slab.hollow : 0, z: this.M.zone(v.px, v.pz), trees: live ? (this.M.near(v.px, v.pz)?.length || 0) : 0, ts: this.ts, storm: env.storm.value });
    W.update(m === 'pause' ? 0 : sim && m === 'replay' ? sim : dt, this.focus);
  }
  rideCam(dt, v, port) {
    this.cam.calm = this.S.calm; this.cam.mode = this.S.helmet ? 'helmet' : 'chase'; this.cam.update(v, dt * Math.max(.3, this.ts), port, this.rv.pose);
    if (this.blend > 0) { this.blend = Math.max(0, this.blend - dt / 1.5); const e = this.blend * this.blend * (3 - 2 * this.blend), c = this.W.camera; c.position.lerp(this.c0.p, e); c.quaternion.slerp(this.c0.q, e); c.fov += (this.c0.f - c.fov) * e; c.updateProjectionMatrix(); }
  }
  placeMenuCam(k) { // over the shoulder, looking where the run goes
    const v = this.v, c = this.W.camera, port = this.W.w < this.W.h, a = v.psi + .42 + Math.sin((this.t - (this.menuT || 0)) * .09) * .22, d = port ? 4.6 : 4.4, x = v.px - Math.sin(a) * d, z = v.pz - Math.cos(a) * d, y = Math.max(v.py + .75, this.M.height(x, z) + .7), sl = .16; const T = this.mc || (this.mc = new Vector3()); if (k === 1) { c.position.set(x, y, z); } else { c.position.x += (x - c.position.x) * k; c.position.y += (y - c.position.y) * k; c.position.z += (z - c.position.z) * k; }
    c.up.set(0, 1, 0); const la = port ? 2.2 : 5, sx = port ? 0 : 2.6; c.lookAt(v.px + Math.sin(v.psi) * la + Math.cos(v.psi) * sx * (this.S.left ? -1 : 1), v.py + (port ? .35 : .1) - sl * la, v.pz + Math.cos(v.psi) * la - Math.sin(v.psi) * sx * (this.S.left ? -1 : 1)); c.fov = port ? 58 : 46; c.updateProjectionMatrix();
  }
  orbitCam(dt) { const v = this.v, c = this.W.camera; this.oa = (this.oa ?? this.cam.head) + dt * .16; const a = this.oa, d = 5.4, x = v.px - Math.sin(a) * d, z = v.pz - Math.cos(a) * d, y = Math.max(v.py + 1.0, this.M.height(x, z) + .6), k = ex(1.4, dt); c.position.x += (x - c.position.x) * k; c.position.y += (y - c.position.y) * k; c.position.z += (z - c.position.z) * k; const L = this.lk || (this.lk = new Vector3()); L.set(v.px, v.py + .55, v.pz); c.up.set(0, 1, 0); const q = c.quaternion.clone(); c.lookAt(L); const q2 = c.quaternion.clone(); c.quaternion.copy(q).slerp(q2, ex(3, dt)); c.fov += (52 - c.fov) * k; c.updateProjectionMatrix(); }
}
