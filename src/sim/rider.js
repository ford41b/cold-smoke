// The rider. Pure state + fixed 120 Hz step, no rendering, no wall clock, no
// Math.random: identical controls on identical terrain give an identical run.
//
// Conventions: +y up, the mountain falls toward +z. Heading psi points the nose
// at (sin psi, 0, cos psi). The rider's right is forward x up, so turning right
// makes psi smaller. Edge angle is positive when leaning right.
import { TUNE as T, SNOWS } from './tuning.js';
import { clamp, sat, lerp, smooth, ease, dsin, dcos, dtan, datan, datan2, dacos, dpow, wrapPi, hash2, vnoise, PI } from '../core/dmath.js';

export const GROUND = 0, AIR = 1, CRASH = 2, GRIND = 3;
export const GRABS = ['Indy', 'Mute', 'Stalefish', 'Nose', 'Tail'];
const DT = 1 / T.hz;
const NUM = [
  'px', 'py', 'pz', 'vx', 'vy', 'vz', 'psi', 'yawRate', 'edge', 'edgeV', 'load', 'charge', 'grip', 'flex', 'turnT', 'turnSign', 'turnClean',
  'mode', 'tick', 'airT', 'airPred', 'noLeg', 'sink', 'd', 'an', 'alat', 'slip', 'stress', 'nx', 'ny', 'nz', 'fx', 'fy', 'fz',
  'qx', 'qy', 'qz', 'qw', 'Lx', 'Ly', 'Lz', 'tuck', 'grab', 'grabT', 'spin', 'flipA', 'trick', 'takeY', 'takeX', 'takeZ', 'switched', 'wind', 'lean',
  'crashT', 'impact', 'sliding', 'speed', 'flow', 'dist', 'railId', 'railT', 'railV', 'railYaw', 'brk', 'graceT', 'lastPop', 'rough', 'topSpeed', 'offT', 'treeCd', 'prevLoad',
];

export class Rider {
  constructor(terrain, opts = {}) {
    this.terrain = terrain;
    this.assist = opts.assist ?? 1; // 1 default, 0 raw
    this.setBoard(opts.board ?? 'allmtn');
    this.events = [];
    this.snow = { powder: 0, groomed: 1, crust: 0, ice: 0, slush: 0, tracked: 0, depth: 0 };
    this.S = { mu: 0, hold: 0, skid: 0, edgeDrag: 0, sink: 0, plane: 0, rough: 0, forgive: 0 };
    this._s = { h: 0, gx: 0, gz: 0 };
    this.reset(0, 0, 0);
  }
  setBoard(id) { this.boardId = id; this.B = T.boards[id]; }

  reset(x, z, psi = 0, speed = 0) {
    for (const k of NUM) this[k] = 0;
    const s = this.terrain.sample(x, z, this._s), il = 1 / Math.sqrt(1 + s.gx * s.gx + s.gz * s.gz);
    this.nx = -s.gx * il; this.ny = il; this.nz = -s.gz * il;
    this.d = T.leg.stand - 0.06;
    this.px = x + this.nx * this.d; this.py = s.h + this.ny * this.d; this.pz = z + this.nz * this.d;
    this.fx = x; this.fy = s.h; this.fz = z;
    this.psi = psi; this.grip = 1; this.qw = 1; this.an = T.g; this.railId = -1; this.turnClean = 1; this.graceT = 0.5;
    this.basis();
    this.vx = this.tx * speed; this.vy = this.ty * speed; this.vz = this.tz * speed;
    this.events.length = 0;
    this.boardQuat();
  }
  save(out, o = 0) { for (let i = 0; i < NUM.length; i++) out[o + i] = this[NUM[i]]; return out; }
  load_(inp, o = 0) { for (let i = 0; i < NUM.length; i++) this[NUM[i]] = inp[o + i]; this.basis(); this.events.length = 0; }
  static get stateSize() { return NUM.length; }
  emit(type, a = 0, b = 0, c = 0) { this.events.push({ type, a, b, c, x: this.fx, y: this.fy, z: this.fz, tick: this.tick }); }

  /** Board forward (t) and right (r) in the snow plane. */
  basis() {
    const sx = dsin(this.psi), sz = dcos(this.psi), nd = sx * this.nx + sz * this.nz;
    let x = sx - this.nx * nd, y = -this.ny * nd, z = sz - this.nz * nd;
    const l = 1 / Math.sqrt(x * x + y * y + z * z || 1);
    x *= l; y *= l; z *= l;
    this.tx = x; this.ty = y; this.tz = z;
    this.rx = y * this.nz - z * this.ny; this.ry = z * this.nx - x * this.nz; this.rz = x * this.ny - y * this.nx;
  }

  mixSnow() {
    const t = this.terrain, s = this.snow, S = this.S;
    t.snowAt(this.fx, this.fz, s);
    for (const k in S) S[k] = 0;
    for (let i = 0; i < 6; i++) {
      const w = s[SNOWS[i]]; if (!w) continue;
      const p = T.snow[SNOWS[i]];
      for (const k in S) S[k] += w * p[k];
    }
    // Wind crust: plates that hold, then plates that do not. Position decides, not chance.
    if (s.crust > 0.05) {
      const c = T.crustCell, h = hash2(Math.floor(this.fx / c), Math.floor(this.fz / c), 77);
      const broken = h > 0.56 ? 1 : 0;
      if (broken !== this.brk) { if (broken && this.mode === GROUND && this.speed > 4) this.emit('crust', s.crust); this.brk = broken; }
      if (broken) { S.hold *= 1 - 0.42 * s.crust; S.mu += 0.055 * s.crust; S.sink += 0.14 * s.crust; S.rough += 0.02 * s.crust; }
      else S.hold *= 1 + 0.18 * s.crust;
    } else this.brk = 0;
    if (s.rock > 0.35 && this.mode === GROUND) { const k = sat((s.rock - 0.35) * 2); S.mu += 0.34 * k; S.hold *= 1 - 0.5 * k; S.rough += 0.05 * k; if (this.tick % 12 === 0 && this.speed > 2) this.emit('rock', k); }
    S.hold *= this.B.hold; S.skid *= this.B.skid; S.mu *= this.B.glide; S.sink *= this.B.sink * lerp(0.6, 1, s.depth);
    S.rough *= this.boardId === 'park' ? 1.35 : 1;
    return S;
  }

  /** Terrain under the board: bridged over the board's length, plus small-scale chatter. */
  ground(x, z) {
    const t = this.terrain, s = this._s, L = 0.62, sx = dsin(this.psi) * L, sz = dcos(this.psi) * L;
    const a = t.sample(x + sx, z + sz, s), ha = a.h, ax = a.gx, az = a.gz;
    const b = t.sample(x - sx, z - sz, s), hb = b.h, bx = b.gx, bz = b.gz;
    const c = t.sample(x, z, s);
    s.gx = (c.gx * 2 + ax + bx) * 0.25; s.gz = (c.gz * 2 + az + bz) * 0.25;
    const bridge = (ha + hb) * 0.5;
    s.h = c.h > bridge ? c.h : lerp(c.h, bridge, 0.75);
    const r = this.S.rough;
    if (r > 0) s.h += r * (vnoise(x * 1.05, z * 1.05, 5) + 0.5 * vnoise(x * 2.6, z * 2.6, 9));
    return s;
  }

  step(c) {
    this.tick++;
    if (this.graceT > 0) this.graceT -= DT;
    if (this.treeCd > 0) this.treeCd -= DT;
    const px = this.px, pz = this.pz;
    if (this.mode === GROUND) this.stepGround(c);
    else if (this.mode === AIR) this.stepAir(c);
    else if (this.mode === GRIND) this.stepGrind(c);
    else this.stepCrash(c);
    if (this.mode !== CRASH) this.obstacles();
    this.speed = Math.sqrt(this.vx * this.vx + this.vy * this.vy + this.vz * this.vz);
    if (this.speed > this.topSpeed) this.topSpeed = this.speed;
    const dx = this.px - px, dz = this.pz - pz; this.dist += Math.sqrt(dx * dx + dz * dz);
    this.stepFlow();
  }

  stepGround(c) {
    const S = this.mixSnow(), g = T.g, C = T.carve, B = this.B;
    // ---- contact ---------------------------------------------------------
    this.fx = this.px - this.nx * this.d; this.fz = this.pz - this.nz * this.d;
    const s = this.ground(this.fx, this.fz);
    const il = 1 / Math.sqrt(1 + s.gx * s.gx + s.gz * s.gz);
    this.nx = -s.gx * il; this.ny = il; this.nz = -s.gz * il;
    const nx = this.nx, ny = this.ny, nz = this.nz;
    let vn = this.vx * nx + this.vy * ny + this.vz * nz;
    const vt = Math.sqrt(Math.max(0, this.vx * this.vx + this.vy * this.vy + this.vz * this.vz - vn * vn));

    // powder float: speed lifts the board, sitting back lifts the nose
    const back = sat(this.load / 0.5) * 0.55 + this.assist * 0.3;
    const planing = sat(vt / (S.plane * (1.35 - 0.5 * back) || 1));
    const sinkT = S.sink * (1 - 0.86 * planing * planing) * (1 + 0.25 * sat(this.an / g - 1));
    this.sink += (sinkT - this.sink) * ease(6, DT);
    this.fy = s.h - this.sink;
    let d = (this.px - this.fx) * nx + (this.py - this.fy) * ny + (this.pz - this.fz) * nz;

    // ---- legs ------------------------------------------------------------
    const want = sat(c.load) * (c.slide ? 0.7 : 1);
    this.load += (want - this.load) * ease(T.leg.crouchRate, DT);
    this.lean += (sat(-c.load) - this.lean) * ease(8, DT);
    if (this.load > 0.35) this.charge = Math.min(1, this.charge + DT / T.pop.charge * this.load);
    else this.charge = Math.max(0, this.charge - DT * 2.2);
    let an = 0;
    if (this.noLeg > 0) this.noLeg -= DT;
    else {
      const L0 = lerp(T.leg.stand, T.leg.crouch, Math.max(this.load * 0.95, c.slide ? 0.35 : 0, sat(Math.abs(this.edge) / C.maxEdge) * 0.32));
      an = clamp(T.leg.k * (L0 - d) - T.leg.c * vn + g * ny * 0.92, 0, T.leg.maxAcc);
      if (d > T.leg.reach - 0.02) an = 0;
    }
    if (d < T.leg.min) {
      const f = T.leg.min - d; this.px += nx * f; this.py += ny * f; this.pz += nz * f; d = T.leg.min;
      if (vn < 0) { if (vn < -3) this.emit('bottom', -vn); this.vx -= nx * vn; this.vy -= ny * vn; this.vz -= nz * vn; vn = 0; }
    }
    this.d = d; this.an = an;
    this.basis();
    const vf = this.vx * this.tx + this.vy * this.ty + this.vz * this.tz;
    const vs = this.vx * this.rx + this.vy * this.ry + this.vz * this.rz;
    const beta = vt > 0.4 ? datan2(vs, vf < 0.01 ? 0.01 : vf) : 0; // + : sliding to the rider's right

    // ---- edge angle ------------------------------------------------------
    const st = clamp(c.steer, -1, 1), as = Math.abs(st);
    let edgeT = datan(dtan(C.maxEdge) * dpow(as, C.curve)) * (st < 0 ? -1 : 1);
    edgeT *= smooth(0.4, 5, vt) * 0.75 + 0.25;
    if (c.slide) edgeT = c.slide * T.slide.edge;
    const w = C.edgeFreq * B.edgeFreq * lerp(1, 0.78, this.snow.powder) * lerp(0.75, 1, sat(an / g));
    const acc = (edgeT - this.edge) * w * w - 2 * 0.92 * w * this.edgeV;
    this.edgeV = clamp(this.edgeV + acc * DT, -C.edgeRate, C.edgeRate);
    const prevEdge = this.edge;
    this.edge += this.edgeV * DT;
    const ae = Math.abs(this.edge), es = this.edge < 0 ? -1 : 1;

    // ---- what the edge asks for ------------------------------------------
    // The same lean pulls a little harder as speed rises; the sidecut sets the tightest arc.
    let dem = g * dtan(Math.min(ae, 1.2)) * dpow(vt / C.vRef, C.vPow);
    const Rmin = C.sidecut * B.sidecut * Math.max(0.35, dcos(ae));
    const v2 = vt * vt;
    if (vt > 0.5) { const m = v2 / (Rmin * lerp(2.2, 1, smooth(0.1, 0.7, ae))); if (dem > m) dem = m; }
    const loadF = dpow(Math.max(0, an) / g, C.loadPow);
    const flat = C.flatHold + (1 - C.flatHold) * smooth(0.02, C.fullHold, ae);
    const cap = g * S.hold * flat * loadF;
    if (this.assist && !c.slide) { const lim = cap * lerp(C.assistHold, C.assistOver, smooth(0.90, 1, as)); if (dem > lim) dem = lim; } // full lean at speed rides the limit instead of blowing through it
    let wT = vt > 0.5 ? -es * dem / vt : 0;
    const slow = 1 - smooth(1.2, 4.5, vt);
    if (slow > 0) wT = lerp(wT, -st * C.pivot, slow);

    // ---- grip ------------------------------------------------------------
    const capSkid = g * S.skid * (0.45 + 0.55 * smooth(0, 0.35, ae)) * loadF;
    const need = -vs / C.slipTau;
    const aneed = Math.abs(need);
    // Past the limit when the turn itself asks too much, or once properly sideways.
    const gl = Math.abs(-g * this.ry), ask = (dem + gl * 0.5) / (cap + 0.01), side = smooth(0.06, 0.30, Math.abs(beta));
    const over = Math.max(ask, Math.min(aneed / (cap + 0.01), 1.6) * side);
    if (c.slide) this.grip = Math.max(0, this.grip - DT * 9);
    else if (over > 1) this.grip = Math.max(0, this.grip - DT * C.breakRate * Math.min(2, over - 0.75));
    else if (over < 0.97) this.grip = Math.min(1, this.grip + DT * C.recover * (1.25 - over));
    const capNow = lerp(Math.min(capSkid, cap), cap, this.grip * this.grip * (3 - 2 * this.grip));
    const alat = clamp(need, -capNow, capNow);
    this.alat = alat;
    this.stress += (sat((over - C.warn) / (1.15 - C.warn)) * sat(vt / 5) * (ae > 0.06 ? 1 : 0.3) - this.stress) * ease(14, DT);
    const slipT = sat((Math.abs(beta) - 0.045) / 0.6) * sat(vt / 3);
    this.slip += (slipT - this.slip) * ease(16, DT);

    // ---- heading ---------------------------------------------------------
    if (c.slide) {
      const velPsi = vt > 0.5 ? this.velHeading() : this.psi;
      const e = wrapPi(velPsi - c.slide * T.slide.angle - this.psi);
      wT = clamp(e * T.slide.rate, -7.5, 7.5);
      this.sliding += (1 - this.sliding) * ease(10, DT);
    } else {
      this.sliding -= this.sliding * ease(7, DT);
      wT -= es * (1 - this.grip) * C.washout * sat((ask - 0.85) * 4) * sat(vt / 8) * (Math.abs(beta) < 1 ? 1 : 0);
      wT -= beta * C.align * lerp(3 + vt * 0.55, 1.2, this.grip) * (1 - slow);
      if (slow > 0 && this.assist && as < 0.12) { // stopped across the hill: the nose drifts downhill
        const down = datan2(-s.gx, -s.gz), e = wrapPi(down - this.psi), sl = Math.sqrt(s.gx * s.gx + s.gz * s.gz);
        wT += clamp(e, -1, 1) * 1.7 * slow * sat(sl * 6);
      }
      if (vt < 1.6) { // stalled facing uphill: hop the nose round, whatever the thumb says
        const e = wrapPi(datan2(-s.gx, -s.gz) - this.psi), sl = Math.sqrt(s.gx * s.gx + s.gz * s.gz);
        if (Math.abs(e) > 1.45) wT = clamp(e, -1, 1) * 2.4 * (1 - vt / 1.6) * sat(sl * 6) + wT * vt / 1.6;
      }
    }
    const follow = lerp(C.yawSkid, C.yawFollow, this.grip) * lerp(0.35, 1, sat(an / g * 1.4));
    this.yawRate += (wT - this.yawRate) * ease(c.slide ? 16 : follow, DT);
    this.psi = wrapPi(this.psi + this.yawRate * DT);

    // ---- along the board -------------------------------------------------
    const iv = vt > 0.05 ? 1 / vt : 0;
    const tuckAmt = sat(this.load * 1.15) * (1 - this.slip);
    const kAir = lerp(T.drag.stand, T.drag.tuck, tuckAmt);
    let drag = S.mu * an + kAir * v2 + S.edgeDrag * Math.abs(alat);
    const depth = S.sink > 0 ? sat(this.sink / (S.sink + 0.001)) * sat(S.sink * 2.6) : 0;
    drag += T.powderDrag * g * depth * depth * sat(vt / 3);
    drag += T.slide.plow * an * this.sliding * sat(ae / 0.4) * sat(Math.abs(beta) / 0.7) * lerp(1, 0.35, this.snow.ice);
    drag = Math.min(drag, vt / DT * 0.5);

    let ax = -g * 0 + nx * an + this.rx * alat - (this.vx - nx * vn) * iv * drag;
    let ay = -g + ny * an + this.ry * alat - (this.vy - ny * vn) * iv * drag;
    let az = nz * an + this.rz * alat - (this.vz - nz * vn) * iv * drag;

    // nearly stopped with a thumb down: scoot, so flats never strand anyone
    if (vt < 3 && c.hold && !c.slide && this.load < 0.5) { const p = T.scoot * (1 - vt / 3) * (1 - sat(this.ty * 5)); ax += this.tx * p; ay += this.ty * p; az += this.tz * p; }

    // pumping: standing up against extra weight turns into speed
    const rise = this.prevLoad === undefined ? 0 : (this.prevLoad - this.load) / DT; this.prevLoad = this.load;
    if (an > 1.15 * g && Math.abs(rise) > 0.5) { const p = clamp(rise, -4, 4) * (an / g - 1.1) * T.leg.pump; ax += this.tx * p; ay += this.ty * p; az += this.tz * p; }

    // ---- board flex: load it in the turn, spend it on the edge change ------
    const F = T.flex, held = this.grip > 0.7 && !c.slide;
    if (ae > 0.14 && held) {
      if (es !== this.turnSign) { this.turnSign = es; this.turnT = 0; this.turnClean = 1; }
      this.turnT += DT;
      const leak = this.turnT > F.hold ? F.leak * (this.turnT - F.hold) : 0;
      this.flex = clamp(this.flex + DT * (F.charge * Math.abs(alat) / g * (1 - this.flex * 0.35) - leak), 0, 1);
      if (this.stress > 0.8) this.turnClean = Math.min(this.turnClean, 0.6);
    } else this.flex = Math.max(0, this.flex - this.flex * DT / F.window);
    if (this.slip > 0.35) { this.turnClean = 0; this.flex *= 1 - 4 * DT; }
    if (prevEdge * this.edge < 0 && Math.abs(this.edgeV) > 1.4 && this.flex > 0.08 && an > 0) {
      const e = this.flex * B.flex, k = e * sat(vt / 7);
      this.vx += this.tx * F.boost * k + nx * F.lift * k; this.vy += this.ty * F.boost * k + ny * F.lift * k; this.vz += this.tz * F.boost * k + nz * F.lift * k;
      this.emit('carve', this.flex, this.turnClean, this.turnT);
      this.flex = 0;
    }
    // windup: a carve held into the lip becomes rotation
    this.wind += (this.edge / C.maxEdge - this.wind) * ease(9, DT);

    // ---- integrate -------------------------------------------------------
    this.vx += ax * DT; this.vy += ay * DT; this.vz += az * DT;
    this.px += this.vx * DT; this.py += this.vy * DT; this.pz += this.vz * DT;

    // ---- edge catch: sliding sideways onto the wrong edge -------------------
    const K = T.catch;
    if (this.graceT <= 0 && vs * this.edge > 0 && Math.abs(vs) > K.slip * lerp(1, 2.1, this.assist) && ae > K.edge * lerp(1, 2.2, this.assist) && an > 3 && this.snow.powder < 0.6) {
      if (this.assist) { this.emit('catchSave', Math.abs(vs)); this.edge *= 0.25; this.edgeV = 0; this.vx *= 0.94; this.vz *= 0.94; this.graceT = 0.6; }
      else return this.crash('catch', Math.abs(vs));
    }

    // ---- leaving the snow --------------------------------------------------
    if (c.pop > 0 && this.noLeg <= 0) return this.pop(c.pop);
    if (d > T.leg.reach + 0.03 && this.noLeg <= 0) this.takeoff(0);
    this.boardQuat();
  }

  velHeading() { return datan2(this.vx, this.vz); }

  /** 0..1: how sharply the ground falls away just ahead. */
  lipAhead() {
    const t = this.terrain, s = this._s, look = T.pop.lipLook; let m = 0;
    for (let i = 1; i <= 4; i++) {
      const k = look * i / 4;
      const h = t.sample(this.fx + this.vx * k, this.fz + this.vz * k, s).h;
      const gap = (this.fy + this.vy * k - 4.9 * k * k * 0.5) - h;
      if (gap > m) m = gap;
    }
    return smooth(0.08, 0.7, m);
  }
  pop(strength) {
    const P = T.pop, lip = this.lipAhead();
    const v = (P.base + P.load * this.charge + P.flex * this.flex + P.lip * lip) * lerp(0.7, 1, strength) * this.B.pop * lerp(1, 0.8, this.snow.powder * (1 - sat(this.speed / 14)));
    // leave along a blend of the slope's normal and straight up
    let ux = this.nx * 0.6, uy = this.ny * 0.6 + 0.4, uz = this.nz * 0.6; const l = 1 / Math.sqrt(ux * ux + uy * uy + uz * uz);
    const vn = this.vx * this.nx + this.vy * this.ny + this.vz * this.nz;
    if (vn < 0) { this.vx -= this.nx * vn; this.vy -= this.ny * vn; this.vz -= this.nz * vn; }
    this.vx += ux * l * v; this.vy += uy * l * v; this.vz += uz * l * v;
    this.lastPop = v; this.emit('pop', v, lip, this.charge);
    this.takeoff(1);
  }

  /** Seconds until the snow, flying from here. */
  predictAir() {
    let x = this.px, y = this.py, z = this.pz, vx = this.vx, vy = this.vy, vz = this.vz, t = 0; const h = 1 / 30, s = this._s;
    for (let i = 0; i < 200; i++) {
      vy -= T.g * h; x += vx * h; y += vy * h; z += vz * h; t += h;
      this.terrain.sample(x, z, s);
      if (y - T.leg.stand * 0.8 < s.h) { this.lgx = s.gx; this.lgz = s.gz; this.lvx = vx; this.lvy = vy; this.lvz = vz; return t; }
    }
    return t;
  }

  takeoff(popped) {
    const A = T.air, wasLoad = this.load, lean = this.lean;
    if (!popped && this.charge > 0.25) { const v = T.pop.auto * (T.pop.base + T.pop.load * this.charge) * this.B.pop; this.vx += this.nx * v * 0.5; this.vy += (this.ny * 0.5 + 0.5) * v; this.vz += this.nz * v * 0.5; }
    this.edge *= 0.22; this.boardQuat(); this.axes();
    this.mode = AIR; this.airT = 0; this.airPred = this.predictAir();
    this.takeX = this.fx; this.takeY = this.fy; this.takeZ = this.fz;
    this.spin = 0; this.flipA = 0; this.grab = 0; this.grabT = 0; this.tuck = 0; this.trick = 0;
    this.Lx = this.Ly = this.Lz = 0; this.an = 0; this.alat = 0; this.slip = 0; this.stress = 0;
    const big = smooth(A.minSpinAir, A.minSpinAir + 0.45, this.airPred);
    const aw = Math.abs(this.wind), wd = aw < 0.26 ? 0 : (this.wind < 0 ? -1 : 1) * smooth(0.18, 0.92, aw);
    let yaw = -wd * A.spin * big * this.B.spin + (wd ? this.yawRate * A.spinYaw * big : 0);
    let flip = 0;
    if (this.airPred > A.minFlipAir) {
      if (!popped && wasLoad > 0.72) flip = 1; else if (lean > 0.55) flip = -1;
    }
    if (yaw || flip) {
      this.trick = 1;
      // yaw about the board's own up, flip about its right axis; both fixed in the world after this
      const f = flip * A.flip * this.B.spin;
      this.Lx = this.ux * yaw + this.rx * f; this.Ly = this.uy * yaw + this.ry * f; this.Lz = this.uz * yaw + this.rz * f;
    }
    if (this.airPred > 0.3) this.emit('takeoff', this.airPred, popped, this.speed);
    this.edgeV = 0;
  }

  // ---- quaternion helpers (board: +z nose, +y up, +x = rider's left) ---------
  boardQuat() {
    this.basis();
    // roll the board onto its edge about its forward axis
    const c = dcos(this.edge), s = dsin(this.edge);
    const ux = this.nx * c + this.rx * s, uy = this.ny * c + this.ry * s, uz = this.nz * c + this.rz * s;
    this.fromAxes(ux, uy, uz, this.tx, this.ty, this.tz);
  }
  fromAxes(ux, uy, uz, fx, fy, fz) {
    const lx = uy * fz - uz * fy, ly = uz * fx - ux * fz, lz = ux * fy - uy * fx; // left = up x forward
    const m00 = lx, m10 = ly, m20 = lz, m01 = ux, m11 = uy, m21 = uz, m02 = fx, m12 = fy, m22 = fz, tr = m00 + m11 + m22;
    let x, y, z, w;
    if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; w = s / 4; x = (m21 - m12) / s; y = (m02 - m20) / s; z = (m10 - m01) / s; }
    else if (m00 > m11 && m00 > m22) { const s = Math.sqrt(1 + m00 - m11 - m22) * 2; w = (m21 - m12) / s; x = s / 4; y = (m01 + m10) / s; z = (m02 + m20) / s; }
    else if (m11 > m22) { const s = Math.sqrt(1 + m11 - m00 - m22) * 2; w = (m02 - m20) / s; x = (m01 + m10) / s; y = s / 4; z = (m12 + m21) / s; }
    else { const s = Math.sqrt(1 + m22 - m00 - m11) * 2; w = (m10 - m01) / s; x = (m02 + m20) / s; y = (m12 + m21) / s; z = s / 4; }
    const l = 1 / Math.sqrt(x * x + y * y + z * z + w * w);
    this.qx = x * l; this.qy = y * l; this.qz = z * l; this.qw = w * l;
  }
  axes() { // from q: up (u*) and forward (t*)
    const { qx: x, qy: y, qz: z, qw: w } = this;
    this.ux = 2 * (x * y - z * w); this.uy = 1 - 2 * (x * x + z * z); this.uz = 2 * (y * z + x * w);
    this.tx = 2 * (x * z + y * w); this.ty = 2 * (y * z - x * w); this.tz = 1 - 2 * (x * x + y * y);
    this.rx = this.ty * this.uz - this.tz * this.uy; this.ry = this.tz * this.ux - this.tx * this.uz; this.rz = this.tx * this.uy - this.ty * this.ux;
  }
  rotate(wx, wy, wz) {
    const { qx: x, qy: y, qz: z, qw: w } = this, h = 0.5 * DT;
    this.qx += h * (wx * w + wy * z - wz * y); this.qy += h * (wy * w + wz * x - wx * z); this.qz += h * (wz * w + wx * y - wy * x); this.qw += h * (-wx * x - wy * y - wz * z);
    const l = 1 / Math.sqrt(this.qx * this.qx + this.qy * this.qy + this.qz * this.qz + this.qw * this.qw);
    this.qx *= l; this.qy *= l; this.qz *= l; this.qw *= l;
  }

  stepAir(c) {
    const A = T.air, g = T.g;
    this.airT += DT;
    const v = Math.sqrt(this.vx * this.vx + this.vy * this.vy + this.vz * this.vz), k = T.drag.air * v * DT;
    this.vx -= this.vx * k; this.vy -= this.vy * k + g * DT; this.vz -= this.vz * k;
    this.px += this.vx * DT; this.py += this.vy * DT; this.pz += this.vz * DT;
    if (this.tick % 8 === 0) this.airPred = this.airT + this.predictAir();
    const left = this.airPred - this.airT;

    // hold to grab: tuck in, spin faster. Let go: open up, slow down, see the snow.
    const grabbing = c.hold && this.airT > 0.12 && this.airPred > 0.55 ? 1 : 0;
    this.tuck += (grabbing - this.tuck) * ease(A.tuckRate, DT);
    if (grabbing) { if (!this.grab) { this.grab = 1 + (c.grab | 0); this.emit('grab', this.grab); } else if (c.grab && this.grab !== 1 + c.grab) this.grab = 1 + c.grab; this.grabT += DT; }
    this.load += ((grabbing ? 0.8 : left < 0.3 ? 0.05 : 0.35) - this.load) * ease(7, DT);
    const inv = 1 / lerp(A.inertiaOpen, A.inertiaTuck, this.tuck);
    let wx = this.Lx * inv, wy = this.Ly * inv, wz = this.Lz * inv;

    this.axes();
    // where we would like to be when the snow arrives
    if (this.lgx !== undefined && (this.assist || !this.trick)) {
      const il = 1 / Math.sqrt(1 + this.lgx * this.lgx + this.lgz * this.lgz), nx = -this.lgx * il, ny = il, nz = -this.lgz * il;
      const near = this.trick ? (1 - this.tuck) * smooth(A.assistTime, A.assistTime * 0.35, left) : smooth(0, 0.25, this.airT) * 0.8;
      if (near > 0) {
        // tilt toward the landing slope
        let ex = this.uy * nz - this.uz * ny, ey = this.uz * nx - this.ux * nz, ez = this.ux * ny - this.uy * nx;
        const up = this.ux * nx + this.uy * ny + this.uz * nz;
        const okTilt = this.trick ? smooth(0.05, 0.55, up) : 1;
        const kt = A.assistTilt * near * okTilt;
        // yaw toward the direction of travel, whichever end is closer
        const vd = this.vx * nx + this.vy * ny + this.vz * nz, dx = this.vx - nx * vd, dy = this.vy - ny * vd, dz = this.vz - nz * vd;
        const td = this.tx * dx + this.ty * dy + this.tz * dz, sg = td < 0 ? -1 : 1;
        const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
        const cy = ((this.ty * dz - this.tz * dy) * nx + (this.tz * dx - this.tx * dz) * ny + (this.tx * dy - this.ty * dx) * nz) * sg / l;
        const aligned = Math.abs(td) / l;
        const okYaw = this.trick ? smooth(0.45, 0.8, aligned) * okTilt : 1;
        const ky = A.assistYaw * near * okYaw * clamp(cy, -0.8, 0.8);
        wx += ex * kt + nx * ky; wy += ey * kt + ny * ky; wz += ez * kt + nz * ky;
        if (this.trick) { const damp = 1 - ease(9, DT) * near * okYaw * smooth(0.6, 0.9, aligned); this.Lx *= damp; this.Ly *= damp; this.Lz *= damp; }
      }
    }
    this.rotate(wx, wy, wz);
    this.spin += (wx * this.ux + wy * this.uy + wz * this.uz) * DT;
    this.flipA += (wx * this.rx + wy * this.ry + wz * this.rz) * DT;

    // ---- rails ------------------------------------------------------------
    if (this.terrain.rails && this.airT > 0.08) this.findRail();
    if (this.mode !== AIR) return;

    // ---- touching down ----------------------------------------------------
    this.fx = this.px - this.ux * this.d; this.fz = this.pz - this.uz * this.d;
    const s = this.terrain.sample(this.px, this.pz, this._s);
    const il = 1 / Math.sqrt(1 + s.gx * s.gx + s.gz * s.gz), nx = -s.gx * il, ny = il, nz = -s.gz * il;
    const h = (this.py - s.h) * ny;
    this.d += (lerp(T.leg.stand, T.leg.crouch, this.load) - this.d) * ease(9, DT);
    this.fy = this.py - this.uy * this.d;
    const vn = this.vx * nx + this.vy * ny + this.vz * nz;
    if (h < Math.min(0.92, this.d + 0.02) && (vn < 0 && this.airT > 0.05 || h < T.leg.min)) this.land(nx, ny, nz, vn, h);
  }

  land(nx, ny, nz, vn, h) {
    const L = T.land;
    this.axes(); this.fx = this.px - nx * h; this.fz = this.pz - nz * h;
    this.mixSnow();
    const imp = Math.max(0, -vn), forgive = 1 + L.powder * this.S.forgive * this.snow.depth + (this.S.forgive < 0 ? this.S.forgive : 0);
    const tilt = dacos(clamp(this.ux * nx + this.uy * ny + this.uz * nz, -1, 1));
    const vx = this.vx - nx * vn, vy = this.vy - ny * vn, vz = this.vz - nz * vn, vt = Math.sqrt(vx * vx + vy * vy + vz * vz);
    const td = this.tx * nx + this.ty * ny + this.tz * nz;
    let fx = this.tx - nx * td, fy = this.ty - ny * td, fz = this.tz - nz * td; const fl = Math.sqrt(fx * fx + fy * fy + fz * fz) || 1;
    const al = vt > 1.5 ? (fx * vx + fy * vy + fz * vz) / (fl * vt) : 1;
    const back = al < 0, yawErr = dacos(Math.min(1, Math.abs(al)));
    const hop = this.airT < 0.32 || (this.airPred < 0.4 && imp < 3);
    const ez = this.assist ? 1 : 0.72, wide = this.trick ? 1 : 1.2;
    const a = imp / (L.crash * forgive * ez), b = yawErr / (L.yawCrash * ez * wide), t = tilt / (L.tiltCrash * ez * wide) * (1 - 0.25 * this.snow.powder);
    const a0 = imp / (L.clean * forgive), b0 = yawErr / L.yawClean, t0 = tilt / L.tiltClean;
    const spinDeg = Math.round(Math.abs(this.spin) / PI) * 180, flips = Math.round(Math.abs(this.flipA) / (2 * PI));
    const air = { type: 'land', airT: this.airT, impact: imp, yawErr, tilt, spin: spinDeg, dir: this.spin > 0 ? 1 : -1, flips, flipDir: this.flipA > 0 ? 1 : -1, grab: this.grab, grabT: this.grabT, back,
      drop: this.takeY - this.fy, len: Math.sqrt((this.fx - this.takeX) * (this.fx - this.takeX) + (this.fz - this.takeZ) * (this.fz - this.takeZ)), quality: 1, x: this.fx, y: this.py - h, z: this.fz, tick: this.tick };
    this.nx = nx; this.ny = ny; this.nz = nz; this.impact = imp;
    if (!hop && this.graceT <= 0 && (a > 1 || b > 1 || t > 1)) {
      air.quality = -1; this.events.push(air);
      return this.crash(a > 1 ? 'impact' : 'angle', imp);
    }
    air.quality = hop ? 1 : 1 - sat(Math.max(a0 - 1, b0 - 1, t0 - 1, 0) * 0.8);
    // carry on riding whichever end is leading
    if (back) { fx = -fx; fy = -fy; fz = -fz; this.switched = this.switched ? 0 : 1; }
    this.psi = datan2(fx, fz);
    if (hop) this.psi = wrapPi(this.psi + wrapPi(this.velHeading() - this.psi) * 0.6);
    this.mode = GROUND; this.d = Math.min(h, T.leg.reach - 0.03); this.edge = 0; this.edgeV = 0; this.yawRate = 0; this.wind = 0; this.noLeg = 0; this.turnT = 0;
    this.grip = yawErr > 0.35 ? 0.2 : 1; this.load = 0.3; this.charge = 0; this.sink = 0;
    // a hard hit costs speed; a landing that matches the slope costs almost nothing
    const loss = 1 - 0.30 * sat((imp - L.clean) / (L.crash - L.clean)) - 0.12 * sat(yawErr / L.yawCrash);
    this.vx = vx * loss + nx * vn * 0.85; this.vy = vy * loss + ny * vn * 0.85; this.vz = vz * loss + nz * vn * 0.85;
    this.events.push(air);
    this.boardQuat();
  }

  // ---- rails and boxes -------------------------------------------------------
  findRail() {
    const rails = this.terrain.rails;
    for (let i = 0; i < rails.length; i++) {
      const r = rails[i], dx = r.bx - r.ax, dz = r.bz - r.az, L2 = dx * dx + dz * dz;
      const t = ((this.px - r.ax) * dx + (this.pz - r.az) * dz) / L2; if (t < 0 || t > 0.985) continue;
      const cx = r.ax + dx * t, cz = r.az + dz * t, cy = r.ay + (r.by - r.ay) * t;
      const ox = this.px - cx, oz = this.pz - cz, lat = Math.sqrt(ox * ox + oz * oz);
      const h = this.py - this.d - cy;
      if (lat < (r.w || 0.12) + 0.28 + 0.25 * this.assist && h < 0.12 && h > -0.45 && this.vy < 3) {
        const len = Math.sqrt(L2 + (r.by - r.ay) * (r.by - r.ay)), ux = dx / len, uy = (r.by - r.ay) / len, uz = dz / len;
        const s = this.vx * ux + this.vy * uy + this.vz * uz; if (Math.abs(s) < 2) continue;
        this.axes();
        this.mode = GRIND; this.railId = i; this.railT = t; this.railV = s; this.railYaw = wrapPi(datan2(this.tx, this.tz) - datan2(ux * (s < 0 ? -1 : 1), uz * (s < 0 ? -1 : 1)));
        this.graceT = 0.25; this.emit('grind', s);
        return;
      }
    }
  }
  stepGrind(c) {
    const r = this.terrain.rails[this.railId], dx = r.bx - r.ax, dy = r.by - r.ay, dz = r.bz - r.az, len = Math.sqrt(dx * dx + dy * dy + dz * dz), sg = this.railV < 0 ? -1 : 1;
    this.railV += (-T.g * dy / len - 0.35 * sg - 0.001 * this.railV * Math.abs(this.railV)) * DT;
    this.railT += this.railV * DT / len; this.airT += DT;
    const yawT = clamp(c.steer, -1, 1) * -1.5, base = Math.abs(this.railYaw) > 1.6 ? PI * (this.railYaw < 0 ? -1 : 1) : 0;
    this.railYaw += (base + yawT - this.railYaw) * ease(6, DT);
    this.load += (sat(0.3 + c.load * 0.7) - this.load) * ease(8, DT);
    if (this.load > 0.35) this.charge = Math.min(1, this.charge + DT / T.pop.charge * this.load);
    this.d += (lerp(T.leg.stand, T.leg.crouch, this.load) - this.d) * ease(9, DT);
    this.fx = r.ax + dx * this.railT; this.fy = r.ay + dy * this.railT; this.fz = r.az + dz * this.railT;
    const vx = dx / len * this.railV, vy = dy / len * this.railV, vz = dz / len * this.railV;
    this.vx = vx; this.vy = vy; this.vz = vz; this.px = this.fx; this.py = this.fy + this.d; this.pz = this.fz;
    this.nx = 0; this.ny = 1; this.nz = 0; this.edge = 0; this.wind = clamp(c.steer, -1, 1) * 0.8;
    this.psi = wrapPi(datan2(dx * sg, dz * sg) + this.railYaw);
    this.boardQuat(); this.an = T.g;
    const end = this.railT < 0 || this.railT > 1;
    if (end || c.pop > 0) {
      if (c.pop > 0) { this.vy += (T.pop.base + T.pop.load * this.charge) * this.B.pop; this.emit('pop', 2, 0, this.charge); } else this.vy += 0.6;
      const t = this.airT, y = this.railYaw; this.railId = -1; this.emit('grindEnd', t);
      this.takeoff(1); this.airT = 0.09;
      if (!this.trick && Math.abs(y) > 0.3) this.trick = 0;
    }
  }

  // ---- trees, rocks, towers ----------------------------------------------------
  obstacles() {
    const list = this.terrain.near && this.terrain.near(this.px, this.pz); if (!list) return;
    for (let i = 0; i < list.length; i++) {
      const o = list[i], dx = this.px - o.x, dz = this.pz - o.z, R = o.r + T.bodyRadius, q = dx * dx + dz * dz;
      if (this.py - this.d > o.top) continue;
      if (q > (R + 1.5) * (R + 1.5)) continue;
      const l = Math.sqrt(q) || 0.001, nx = dx / l, nz = dz / l, into = -(this.vx * nx + this.vz * nz);
      if (l < R) {
        if (into > (this.assist ? 6.2 : 4.4) && this.graceT <= 0) return this.crash('tree', into);
        this.px += nx * (R - l); this.pz += nz * (R - l);
        if (into > 0) {
          this.vx += nx * into * 1.25; this.vz += nz * into * 1.25; const k = 1 - sat(into / 12) * 0.5; this.vx *= k; this.vz *= k;
          if (this.mode === GROUND) this.psi = wrapPi(this.psi + wrapPi(this.velHeading() - this.psi) * 0.6);
          this.emit('bump', into);
        }
      } else if (this.treeCd <= 0 && this.speed > 8 && into < 1) { this.treeCd = 0.22; this.emit('nearMiss', l - R, nx * this.rx + nz * this.rz, o.kind || 0); }
    }
  }

  // ---- crash -------------------------------------------------------------------
  crash(why, force) {
    if (this.mode === CRASH) return;
    this.axes(); this.mode = CRASH; this.crashT = 0; this.flex = 0; this.edge = 0; this.grab = 0; this.stress = 0; this.yawRate = 0;
    // angular velocity for the tumble comes from travel over the ground
    this.Lx = this.vz * 1.1; this.Lz = -this.vx * 1.1; this.Ly = this.yawRate + (this.spin > 0 ? 1.5 : -1.5);
    this.events.push({ type: 'crash', why, a: force, x: this.px, y: this.py, z: this.pz, tick: this.tick });
  }
  /** Back on your feet where you lie. */
  recover() {
    const s = this.terrain.sample(this.px, this.pz, this._s), l = Math.sqrt(s.gx * s.gx + s.gz * s.gz), psi = l > 0.03 ? datan2(-s.gx, -s.gz) : this.psi, keep = [this.tick, this.dist, this.topSpeed, this.switched];
    this.reset(this.px, this.pz, psi, 1.2); [this.tick, this.dist, this.topSpeed, this.switched] = keep; this.graceT = 1.2; this.emit('recover');
  }
  stepCrash(c) {
    if (this.offT && c && c.pop > 0) return this.recover();
    const g = T.g, K = T.crash; this.crashT += DT;
    this.vy -= g * DT; this.px += this.vx * DT; this.py += this.vy * DT; this.pz += this.vz * DT;
    const s = this.terrain.sample(this.px, this.pz, this._s), il = 1 / Math.sqrt(1 + s.gx * s.gx + s.gz * s.gz);
    this.nx = -s.gx * il; this.ny = il; this.nz = -s.gz * il;
    const h = (this.py - s.h) * il, R = 0.3;
    this.fx = this.px; this.fy = s.h; this.fz = this.pz;
    const list = this.terrain.near && this.terrain.near(this.px, this.pz);
    if (list) for (const o of list) { const dx = this.px - o.x, dz = this.pz - o.z, q = dx * dx + dz * dz, rr = o.r + 0.3; if (q < rr * rr && this.py < o.top) { const l = Math.sqrt(q) || 0.01, nx = dx / l, nz = dz / l, into = this.vx * nx + this.vz * nz; this.px = o.x + nx * rr; this.pz = o.z + nz * rr; if (into < 0) { this.vx -= nx * into * 1.4; this.vz -= nz * into * 1.4; } } }
    if (h < R) {
      this.px += this.nx * (R - h); this.py += this.ny * (R - h); this.pz += this.nz * (R - h);
      const vn = this.vx * this.nx + this.vy * this.ny + this.vz * this.nz;
      if (vn < 0) {
        const b = vn < -2.5 ? 1.32 : 1; this.vx -= this.nx * vn * b; this.vy -= this.ny * vn * b; this.vz -= this.nz * vn * b;
        if (vn < -2) this.emit('tumble', -vn);
      }
      const v = Math.sqrt(this.vx * this.vx + this.vy * this.vy + this.vz * this.vz);
      const slope = Math.sqrt(1 - il * il), mu = Math.max(K.mu, slope * 1.35 + 0.1), f = Math.min(v, mu * g * DT) / (v || 1);
      this.vx -= this.vx * f; this.vy -= this.vy * f; this.vz -= this.vz * f;
      const e = ease(6, DT); // rolling: spin follows ground speed
      this.Lx += (this.vz * 1.7 - this.Lx) * e; this.Lz += (-this.vx * 1.7 - this.Lz) * e; this.Ly += (0 - this.Ly) * e * 0.5;
      if (v < 1.2) { this.Lx *= 0.95; this.Ly *= 0.95; this.Lz *= 0.95; }
    }
    this.rotate(this.Lx, this.Ly, this.Lz);
    if (this.crashT > K.minTime && (this.speed < 0.8 || this.crashT > K.maxTime) && !this.offT) { this.offT = 1; this.vx = this.vy = this.vz = 0; this.emit('crashEnd'); }
  }

  // ---- flow: how well you are riding, 0..1 ----------------------------------------
  stepFlow() {
    let f = this.flow;
    if (this.mode === CRASH) f = Math.max(0, f - DT * 2.5);
    else {
      if (this.slip > 0.3 && !this.sliding) f -= DT * 0.55 * this.slip; else if (this.sliding > 0.4) f -= DT * 0.22;
      if (this.speed < 5) f -= DT * 0.12;
      f -= DT * 0.012;
      if (this.mode === GROUND && this.grip > 0.8 && Math.abs(this.alat) > 3) f += DT * 0.020;
      for (let i = 0; i < this.events.length; i++) { const e = this.events[i]; if (e.tick !== this.tick) continue;
        if (e.type === 'carve') f += 0.085 * e.a * e.b; else if (e.type === 'land' && e.airT > 0.5) f += (e.quality - 0.35) * 0.12 * Math.min(2, e.airT) + (e.spin + e.flips * 360) / 360 * 0.05 * e.quality;
        else if (e.type === 'nearMiss') f += 0.012; else if (e.type === 'bump' || e.type === 'catchSave') f -= 0.2; }
    }
    this.flow = sat(f);
  }
}
