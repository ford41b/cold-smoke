// Turns physics into a body: inverse kinematics driven by load, lean, slip and spin,
// springs for follow-through, and a point-and-stick ragdoll for falls.
import { Matrix4, Vector3, Quaternion } from 'three/webgpu';
import { BONES, J, SEGS } from './skeleton.js';
const V = (a = [0, 0, 0]) => new Vector3(...a), { min, max, abs, sin, cos, exp, sqrt, PI, hypot, atan2 } = Math, cl = (x, a, b) => (x < a ? a : x > b ? b : x), mix = (a, b, t) => a + (b - a) * t;
const JV = Object.fromEntries(Object.entries(J).map(([k, a]) => [k, V(a)]));
const L = (a, b) => JV[a].distanceTo(JV[b]);
const LEN = { th: L('hipF', 'knF'), sh: L('knF', 'anF'), ua: L('shF', 'elF'), fa: L('elF', 'wrF'), ha: L('wrF', 'tipF') };
class Spring { constructor(f, z = 0.7, v = 0) { this.w = f * 6.283; this.z = z; this.x = v; this.v = 0; } to(t, dt) { const n = Math.ceil(dt * 120), h = dt / n; for (let i = 0; i < n; i++) { this.v += ((t - this.x) * this.w * this.w - 2 * this.z * this.w * this.v) * h; this.x += this.v * h; } return this.x; } set(x) { this.x = x; this.v = 0; } }
const basis = (dir, pole, m) => { const y = dir.clone().normalize(), z = pole.clone().addScaledVector(y, -pole.dot(y)); if (z.lengthSq() < 1e-6) z.set(y.z, y.x, y.y).addScaledVector(y, -(y.z * y.x + y.x * y.y + y.y * y.z)); z.normalize(); const x = new Vector3().crossVectors(y, z); return m.makeBasis(x, y, z); };
const REST = {}; // rest basis of each bone, with the pole used to resolve twist
const POLE = { thigh: V([-1, 0, 0]), shin: V([-1, 0, 0]), foot: V([0, 1, 0]), uarm: V([-1, 0.2, 0]), farm: V([-1, 0.2, 0]), hand: V([-1, 0.2, 0]), pelvis: V([-1, 0, 0]), chest: V([-1, 0, 0]), head: V([-1, 0, 0]) };
for (const b of BONES) { const [a, e] = SEGS[b], k = b.replace(/[FR]$/, ''); REST[b] = { o: JV[a], inv: basis(JV[e].clone().sub(JV[a]), POLE[k], new Matrix4()).invert(), pole: POLE[k] }; }
const M1 = new Matrix4(), M2 = new Matrix4();
function ik(a, t, l1, l2, pole, mid, end) { // two-bone: a -> mid -> end near t
  const d = t.clone().sub(a); let D = d.length(); const m = (l1 + l2) * 0.997; if (D > m) { d.multiplyScalar(m / D); D = m; } if (D < abs(l1 - l2) + 0.02) { D = abs(l1 - l2) + 0.02; d.setLength(D); }
  const u = d.clone().normalize(), x = (l1 * l1 - l2 * l2 + D * D) / (2 * D), h = sqrt(max(0, l1 * l1 - x * x)), p = pole.clone().addScaledVector(u, -pole.dot(u)).normalize(); mid.copy(a).addScaledVector(u, x).addScaledVector(p, h); end.copy(a).add(d);
}

export class Pose {
  constructor() {
    this.mats = Array.from({ length: 16 }, () => new Matrix4()); this.root = new Matrix4(); this.goofy = false;
    this.sp = {}; const s = (n, f, z, v) => { this.sp[n] = new Spring(f, z, v); }; s('h', 5, 0.8, 0.8); s('lx', 3.2, 0.8, 0); s('lz', 2.8, 0.8, 0); s('hinge', 3, 0.8, 0.3); s('twist', 2.4, 0.7, 0.4); s('look', 3, 0.85, 1); s('armUp', 2.6, 0.55, 0.2); s('grab', 4.2, 0.85, 0); s('sx', 2.2, 0.45, 0); s('sy', 2.5, 0.45, 0); s('sz', 2.2, 0.45, 0); s('open', 2.5, 0.7, 0); s('pitch', 3, 0.8, 0); s('side', 2.8, 0.8, 0);
    this.pt = {}; for (const k of Object.keys(J)) this.pt[k] = V(J[k]); this.pv = V(); this.acc = V(); this.grabId = 1; this.rag = null; this.t = 0; this.headPos = V(); this.eye = new Matrix4(); this.chestM = new Matrix4();
  }
  /** s: interpolated rider state; dt: seconds */
  update(s, dt, look = 0) {
    dt = min(dt, 0.05); this.t += dt; const S = this.sp, P = this.pt, g = this.goofy ? -1 : 1, q = new Quaternion(s.qx, s.qy, s.qz, s.qw), qi = q.clone().invert();
    const sw = s.switched ? -1 : 1, mir = g * sw; // which way the chest faces: +1 toward the rider's right
    this.dropS = mix(this.dropS || 0, s.mode === 0 ? this.drop || 0 : 0, 1 - exp(-dt * 16)); this.root.compose(V([s.fx, s.fy + 0.004 - this.dropS, s.fz]), q, V([1, 1, 1]));
    if (s.mode === 2) { this.ragdoll(s, dt, mir); return; } this.rag = null;
    // world acceleration drives the loose parts
    const v = V([s.vx, s.vy, s.vz]), a = v.clone().sub(this.pv).multiplyScalar(dt > 0 ? 1 / dt : 0); this.pv.copy(v); if (a.length() > 90) a.setLength(90); this.acc.lerp(a, 1 - exp(-dt * 12)); const al = this.acc.clone().applyQuaternion(qi);
    const air = s.mode === 1, grd = s.mode === 0, spd = min(1, s.speed / 18), tuck = air ? s.tuck : 0;
    // ---- where the hips are, in board space (x: + is the rider's left) ----
    const up = V([0, 1, 0]); if (grd) { const n = V([s.nx, s.ny, s.nz]), r = V([s.rx, s.ry, s.rz]); up.copy(n).multiplyScalar(max(5, s.an)).addScaledVector(r, s.alat * 0.9).normalize().applyQuaternion(qi); up.x = cl(up.x, -0.42, 0.42); up.z = cl(up.z, -0.2, 0.2); }
    const chat = (s.rough || 0) * 0; const h = S.h.to(cl((air ? mix(0.86, 0.47, max(tuck, s.load * 0.8)) : s.d * 0.94 - 0.02 + chat), 0.40, 0.92), dt);
    const toe = -s.edge / 1.08 * -1 * mir; // >0: on the toe edge
    const lx = S.lx.to(up.x * 0.85, dt), lz = S.lz.to(cl(-al.z * 0.006, -0.10, 0.10) + (s.lean || 0) * 0.14 - (s.snowPow || 0) * s.load * 0.12 + (air ? 0 : 0.02), dt), crouch = cl((0.90 - h) / 0.45, 0, 1);
    const back = 0.02 + crouch * 0.13 - max(0, toe) * 0.12 + max(0, -toe) * 0.07;        // hips behind the heels when sitting, forward on toe side
    const pel = V([lx * h + back * mir, h, lz]);
    const hinge = S.hinge.to(0.14 + crouch * 0.95 - max(0, toe) * 0.20 - max(0, -toe) * 0.10 + tuck * 0.35, dt), side = S.side.to(cl(-lz * 0.8, -0.2, 0.2) + (air ? 0 : cl(al.z * 0.004, -0.12, 0.12)), dt);
    const twist = S.twist.to(air ? cl(-(s.wyaw || 0) * 0.12 * mir, -0.7, 0.7) + 0.2 : 0.42 + cl(-s.yawRate * mir * 0.16, -0.35, 0.35) + s.sliding * 0.55, dt); // shoulders lead the turn, toward the nose
    const X = V([-mir, 0, 0]), Z = V([0, 0, 1]); // chest direction, nose direction
    const rotBody = (hg, tw, sd) => { const f = X.clone().applyAxisAngle(V([0, 1, 0]), tw * mir * -1 * (-1)), ax = V([0, 1, 0]).cross(f); const u = V([0, 1, 0]).applyAxisAngle(ax, hg); u.applyAxisAngle(X, sd); u.x += lx * 0.5; return { u: u.normalize(), f: f.applyAxisAngle(ax, hg) }; };
    const B0 = rotBody(hinge * 0.45, twist * 0.35, side * 0.5), B1 = rotBody(hinge, twist, side);
    P.pelvis.copy(pel); const cs = sgn => (this.goofy !== !!s.switched ? 1 : 1) * sgn;
    const lat0 = V([0, 0, 0]).crossVectors(B0.f, B0.u).normalize().multiplyScalar(-mir), lat1 = V().crossVectors(B1.f, B1.u).normalize().multiplyScalar(-mir); if (lat0.z < 0) lat0.negate(); if (lat1.z < 0) lat1.negate();
    P.chest.copy(P.pelvis).addScaledVector(B0.u, L('pelvis', 'chest')); P.neck.copy(P.chest).addScaledVector(B1.u, L('chest', 'neck'));
    for (const [e, k] of [['F', 1], ['R', -1]]) { P['hip' + e].copy(P.pelvis).addScaledVector(B0.u, -0.025).addScaledVector(lat0, 0.10 * k); P['sh' + e].copy(P.chest).addScaledVector(B1.u, 0.275).addScaledVector(lat1, 0.185 * k); }
    // ---- legs ----
    for (const [e, k] of [['F', 1], ['R', -1]]) { const an = V(J['an' + e]); an.x *= mir; const pole = V([-mir * (1 - max(0, -toe) * 0.25), 0.1, k * (0.42 - crouch * 0.12)]); ik(P['hip' + e], an, LEN.th, LEN.sh, pole, P['kn' + e], P['an' + e]); P['an' + e].copy(an); P['to' + e].set(J['to' + e][0] * mir, J['to' + e][1], J['to' + e][2]); }
    // ---- head: always finding the line ----
    const lk = S.look.to(air ? mix(1.15, 0.8, tuck) : 1.22 + cl(-s.yawRate * mir * 0.12, -0.3, 0.3) + look, dt), hf = X.clone().applyAxisAngle(V([0, 1, 0]), lk * mir), hu = B1.u.clone().lerp(V([lx * 0.2, 1, 0]), 0.72).normalize(); P.head.copy(P.neck).addScaledVector(B1.u, 0.055).addScaledVector(hf, 0.012); P.crown.copy(P.head).addScaledVector(hu, 0.26);
    this.headF = hf;
    // ---- arms: balance, inertia, grabs ----
    const wob = grd ? min(1, s.slip * 1.3 + s.stress * 0.5 + s.sliding * 0.5) : 0, bal = S.armUp.to(0.16 + wob * 0.75 + abs(toe) * 0.22 + (air ? (1 - tuck) * 0.85 : 0) + (grd ? max(0, -al.y - 4) * 0.03 : 0), dt), gr = S.grab.to(air && s.tuck > 0.15 ? 1 : 0, dt), ix = S.sx.to(cl(-al.x * 0.010, -0.18, 0.18), dt), iy = S.sy.to(cl(-al.y * 0.007, -0.16, 0.16), dt), iz = S.sz.to(cl(-al.z * 0.010, -0.18, 0.18), dt), op = S.open.to(air ? 1 : spd * 0.4, dt); if (s.grab) this.grabId = s.grab;
    const n1 = sin(this.t * 1.9) * 0.012, n2 = sin(this.t * 2.6 + 1) * 0.012, tk = grd ? s.load * spd : 0, fl = V().crossVectors(lat1, V([0, 1, 0]));
    for (const [e, k] of [['F', 1], ['R', -1]]) {
      const sh = P['sh' + e], out = 0.36 + bal * 0.13 - tk * 0.18, t = sh.clone().addScaledVector(lat1, k * out).addScaledVector(B1.f, 0.16 + tk * 0.14 - (k < 0 ? 0.10 * (1 - tk) : 0)).add(V([ix, -0.37 + bal * 0.40 + iy + (k > 0 ? n1 : n2) + (k * -toe * mir * 0) + (toe < 0 && k < 0 ? 0.12 * -toe : 0), iz])); if (toe > 0.55 && k > 0 && grd) t.y -= (toe - 0.55) * 0.35;
      const id = this.grabId, hand = id === 2 || id === 4 ? 1 : -1; let G = null; if (k === hand && gr > 0.01) { G = V(id === 1 ? [-0.135 * mir, 0.03, -0.02] : id === 2 ? [-0.135 * mir, 0.03, 0.10] : id === 3 ? [0.135 * mir, 0.03, -0.12] : id === 4 ? [-0.02, 0.13, 0.70] : [0.02, 0.13, -0.70]); t.lerp(G, cl(gr * 1.1, 0, 1)); } else if (gr > 0) t.add(V([0.1 * mir * gr, 0.30 * gr, 0.10 * k * gr]));
      const pole = V([mir * 0.35, -0.6, -k * 0.1]).addScaledVector(lat1, k * 0.35), wr = P['wr' + e]; ik(sh, t, LEN.ua, LEN.fa, pole, P['el' + e], wr); const hd = wr.clone().sub(P['el' + e]).normalize().lerp(G ? G.clone().sub(wr).normalize() : B1.f.clone().add(V([0, -0.5, 0])), 0.25).normalize(); P['tip' + e].copy(wr).addScaledVector(hd, LEN.ha);
    }
    this.finish(B0.f, B1.f, hf, mir); this.B1 = B1;
  }
  finish(f0, f1, hf, mir) {
    const P = this.pt, pole = { pelvis: f0, chest: f1, head: hf };
    // mirrored stance: the mesh is modelled regular, so goofy or switch reflects it front to back
    const flip = mir < 0; this.flip = flip;
    for (let i = 0; i < 15; i++) {
      let b = BONES[i], src = b; const [a, e] = SEGS[b], R = REST[src]; let pa = P[a], pe = P[e]; const k = b.replace(/[FR]$/, '');
      let po = pole[b]; if (!po) { if (k === 'thigh' || k === 'shin') { const s = b.slice(-1); po = P['kn' + s].clone().sub(P['hip' + s].clone().lerp(P['an' + s], 0.5)); if (po.lengthSq() < 1e-4) po = V([-mir, 0, 0]); } else if (k === 'foot') po = V([0, 1, 0]); else po = f1.clone().add(V([0, 0.2, 0])); }
      const d = pe.clone().sub(pa); if (flip) { d.x *= -1; po = po.clone(); po.x *= -1; }
      basis(d, po, M1); M1.multiply(R.inv); const o = flip ? V([-pa.x, pa.y, pa.z]) : pa; M2.makeTranslation(-R.o.x, -R.o.y, -R.o.z); M1.setPosition(o).multiply(M2); if (flip) { M2.makeScale(-1, 1, 1); M1.premultiply(M2); }
      this.mats[i].multiplyMatrices(this.root, M1);
    }
    this.mats[15].copy(this.root); if (flip) this.mats[15].multiply(M2.makeScale(-1, 1, 1));
    this.headPos.copy(P.head).lerp(P.crown, 0.55).applyMatrix4(this.root);
  }
  // ---- falling ------------------------------------------------------------------
  ragdoll(s, dt, mir) {
    const names = ['pelvis', 'chest', 'neck', 'crown', 'shF', 'elF', 'wrF', 'shR', 'elR', 'wrR', 'hipF', 'knF', 'anF', 'hipR', 'knR', 'anR'];
    if (!this.rag) {
      const m = this.root, pts = {}, w = V([s.Lx, s.Ly, s.Lz]).multiplyScalar(0.55), c = V([s.px, s.py, s.pz]); for (const n of names) { const p = this.pt[n].clone().applyMatrix4(m), r = p.clone().sub(c), v = V([s.vx, s.vy, s.vz]).add(w.clone().cross(r)); pts[n] = { p, o: p.clone().addScaledVector(v, -1 / 120) }; }
      const lk = [], K = (a, b, k = 1, mn = 0) => lk.push([a, b, pts[a].p.distanceTo(pts[b].p), k, mn]); for (const [a, b] of [['pelvis', 'chest'], ['chest', 'neck'], ['neck', 'crown'], ['shF', 'elF'], ['elF', 'wrF'], ['shR', 'elR'], ['elR', 'wrR'], ['hipF', 'knF'], ['knF', 'anF'], ['hipR', 'knR'], ['knR', 'anR'], ['shF', 'shR'], ['hipF', 'hipR'], ['chest', 'shF'], ['chest', 'shR'], ['neck', 'shF'], ['neck', 'shR'], ['pelvis', 'hipF'], ['pelvis', 'hipR'], ['chest', 'hipF'], ['chest', 'hipR'], ['anF', 'anR']]) K(a, b); K('pelvis', 'neck', 0.25); K('chest', 'crown', 0.3); lk.push(['hipF', 'anF', 0.42, 1, 1], ['hipR', 'anR', 0.42, 1, 1], ['shF', 'wrF', 0.25, 1, 1], ['shR', 'wrR', 0.25, 1, 1], ['crown', 'pelvis', 0.55, 1, 1], ['knF', 'chest', 0.28, 1, 1], ['knR', 'chest', 0.28, 1, 1]);
      this.rag = { pts, lk, acc: 0, up: V([0, 1, 0]).applyQuaternion(new Quaternion(s.qx, s.qy, s.qz, s.qw)) };
    }
    const R = this.rag, T = this.terrain; R.acc += dt; while (R.acc > 1 / 120) {
      R.acc -= 1 / 120; const cen = V(); for (const n of names) { const a = R.pts[n], v = a.p.clone().sub(a.o).multiplyScalar(0.997); a.o.copy(a.p); a.p.add(v); a.p.y -= 9.81 / 14400; cen.add(a.p); } cen.multiplyScalar(1 / names.length);
      const pull = V([s.px, s.py + 0.05, s.pz]).sub(cen).multiplyScalar(0.07); for (const n of names) R.pts[n].p.add(pull);
      for (let it = 0; it < 7; it++) for (const [a, b, l, k, mn] of R.lk) { const A = R.pts[a].p, B = R.pts[b].p, d = B.clone().sub(A), D = d.length() || 1e-3; if (mn && D > l) continue; d.multiplyScalar((D - l) / D * 0.5 * k); A.add(d); B.sub(d); }
      if (T) for (const n of names) { const a = R.pts[n], r = n === 'crown' ? 0.13 : n === 'pelvis' || n === 'chest' ? 0.13 : 0.07, h = T.height(a.p.x, a.p.z) + r - 0.04; if (a.p.y < h) { a.p.y = h; a.o.lerp(a.p, 0.16); } }
    }
    const P = this.pt, r = R.pts, inv = new Matrix4(), I = new Quaternion(); const aF = r.anF.p, aR = r.anR.p, z = aF.clone().sub(aR).normalize(), kn = r.knF.p.clone().add(r.knR.p).multiplyScalar(0.5), u0 = kn.sub(aF.clone().add(aR).multiplyScalar(0.5)); u0.addScaledVector(z, -u0.dot(z)).normalize(); R.up.lerp(u0, 0.12); const u = R.up.clone().addScaledVector(z, -R.up.dot(z)).normalize(), x = V().crossVectors(u, z);
    const mid = aF.clone().add(aR).multiplyScalar(0.5).addScaledVector(u, -0.115); this.root.makeBasis(x, u, z).setPosition(mid); inv.copy(this.root).invert(); for (const n of names) P[n].copy(r[n].p).applyMatrix4(inv);
    P.head.copy(P.neck).lerp(P.crown, 0.22); for (const e of ['F', 'R']) { P['tip' + e].copy(P['wr' + e]).addScaledVector(P['wr' + e].clone().sub(P['el' + e]).normalize(), LEN.ha); P['to' + e].set(J['to' + e][0] * mir, J['to' + e][1], J['to' + e][2]); P['an' + e].set(J['an' + e][0] * mir, J['an' + e][1], J['an' + e][2]); }
    const lat = P.shF.clone().sub(P.shR).normalize(), f1 = V().crossVectors(P.neck.clone().sub(P.chest).normalize(), lat).multiplyScalar(-1 * -1), l0 = P.hipF.clone().sub(P.hipR).normalize(), f0 = V().crossVectors(P.chest.clone().sub(P.pelvis).normalize(), l0); f1.multiplyScalar(-mir); f0.multiplyScalar(-mir); this.finish(f0, f1, f1.clone().lerp(lat, 0.4), mir);
  }
}
