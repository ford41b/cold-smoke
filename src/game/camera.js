import { Vector3, Matrix4, Quaternion } from 'three/webgpu';
const ex = (r, dt) => 1 - Math.exp(-r * dt), cl = (x, a, b) => Math.max(a, Math.min(b, x)), wrap = (a) => a - 6.28318530718 * Math.floor((a + Math.PI) / 6.28318530718);
export class ChaseCam {
  constructor(cam, mtn) { this.c = cam; this.m = mtn; this.p = new Vector3(); this.t = new Vector3(); this.head = 0; this.roll = 0; this.fov = 60; this.dist = 4; this.hgt = 1.5; this.mode = 'chase'; this.calm = false; this.shake = 0; this.ground = 0; this.lead = 0; this.q = new Quaternion(); this.air = 0; this.time = 0; this.sl = 0; this.jolt = 0; }
  snap(s) { const h = s.speed > 1 ? Math.atan2(s.vx, s.vz) : s.psi; this.head = h; this.ground = s.fy; this.t.set(s.px, s.py, s.pz); this.roll = 0; this.lead = 0; this.dist = 3.9; this.first = true; this.air = 0; }
  kick(a) { this.jolt = Math.max(this.jolt || 0, a); }
  update(s, dt, port, pose) {
    this.time += dt; const sp = s.speed, v = cl(sp / 26, 0, 1.2), calm = this.calm;
    const hw = sp > 1.5 ? Math.atan2(s.vx, s.vz) : s.mode === 2 ? this.head : s.psi; this.head += wrap(hw - this.head) * ex(s.mode === 2 ? 0.8 : 3.4 + v * 1.6, dt); this.head = wrap(this.head);
    const air = s.mode === 1 && s.airT > 0.12 ? cl((s.airPred || 0) / 1.6, 0, 1) : 0; this.air += (air - this.air) * ex(air > this.air ? 2.2 : 3.5, dt);
    const fovT = (port ? 63 : 50) + (calm ? 3 : v * 17 + this.air * 4); this.fov += (fovT - this.fov) * ex(2.6, dt);
    const dT = (port ? 3.7 : 4.0) + v * 0.75 + this.air * 1.5 + (s.mode === 2 ? 1.6 : 0) + (s.sliding || 0) * 0.3 + (this.dread || 0) * 1.8; this.dist += (dT - this.dist) * ex(3, dt); const hT = 1.28 - v * 0.20 + this.air * 0.95 + (s.mode === 2 ? 0.9 : 0); this.hgt += (hT - this.hgt) * ex(3, dt);
    const leadT = cl(-(s.yawRate || 0) * 0.35, -0.55, 0.55) * (s.mode === 0 ? 1 : 0); this.lead += (leadT - this.lead) * ex(2.5, dt);
    const fx = Math.sin(this.head), fz = Math.cos(this.head), rx = -fz, rz = fx;
    // the body point it follows is smoothed vertically so bumps are felt, not suffered
    const tx = s.px, tz = s.pz; this.t.x = tx; this.t.z = tz; this.t.y = this.first ? s.py : this.t.y + (s.py - this.t.y) * ex(s.mode === 1 ? 14 : 11, dt); if (Math.abs(this.t.y - s.py) > 1.3) this.t.y = s.py + Math.sign(this.t.y - s.py) * 1.3;
    const slope = cl(-s.vy / Math.max(4, Math.hypot(s.vx, s.vz)), -0.5, 1.2); this.sl = this.first ? slope : this.sl + (slope - this.sl) * ex(2.2, dt);
    let x = tx - fx * this.dist - rx * this.lead * 0.7, z = tz - fz * this.dist - rz * this.lead * 0.7, y = this.t.y + this.hgt - 0.35 + this.sl * this.dist * 0.62; const g = Math.max(this.m.height(x, z), this.m.height((x + tx) / 2, (z + tz) / 2) - 0.1) + 0.55; if (y < g) y = g;
    const k = this.first ? 1 : ex(calm ? 9 : 13, dt); this.p.x += (x - this.p.x) * k; this.p.z += (z - this.p.z) * k; this.p.y += (y - this.p.y) * k; if (!this.first) { /* never fall behind at speed */ const ddx = this.p.x - x, ddz = this.p.z - z, dd = Math.hypot(ddx, ddz); if (dd > 1.1) { this.p.x = x + ddx / dd * 1.1; this.p.z = z + ddz / dd * 1.1; } } const g2 = this.m.height(this.p.x, this.p.z) + 0.42; if (this.p.y < g2) this.p.y = g2; this.first = false;
    const rT = calm ? 0 : cl((s.alat || 0) * 0.0105, -0.19, 0.19) * (s.mode === 0 ? 1 : 0); this.roll += (rT - this.roll) * ex(4.5, dt);
    const rough = calm || s.mode !== 0 ? 0 : Math.min(1, (s.rough || 0) * 10 + s.stress * 0.35 + s.slip * 0.2) * v; this.shake += (rough - this.shake) * ex(9, dt); this.jolt = (this.jolt || 0) * Math.exp(-3.2 * dt); const sh = this.shake * 0.010 + (calm ? 0.15 : 1) * this.jolt * 0.055, T = this.time;
    const C = this.c; if (this.mode === 'helmet' && pose && s.mode !== 2) return this.helmet(s, dt, pose, port);
    C.position.set(this.p.x + sh * Math.sin(T * 47), this.p.y + sh * Math.sin(T * 61 + 1), this.p.z + sh * Math.sin(T * 53 + 2)); const ahead = 2.6 + v * 3.5; C.up.set(0, 1, 0); C.lookAt(tx + fx * ahead + rx * this.lead * 1.6, this.t.y + 0.30 - this.sl * ahead * (0.72 + this.air * 0.2) - this.air * 0.5, tz + fz * ahead + rz * this.lead * 1.6); C.rotateZ(-this.roll); C.fov = this.fov; C.updateProjectionMatrix();
  }
  helmet(s, dt, pose, port) {
    const C = this.c, d = new Vector3(Math.sin(this.head), -this.sl * 0.85, Math.cos(this.head)); d.normalize(); const up = new Vector3(0, 1, 0); if (!this.calm) up.x += -Math.cos(this.head) * this.roll * -1.6 * 0; const eye = pose.headPos, m = new Matrix4().lookAt(new Vector3(), d, up), q = new Quaternion().setFromRotationMatrix(m); if (this.hq === undefined) this.hq = q.clone(); this.hq.slerp(q, ex(this.calm ? 7 : 11, dt)); C.position.copy(eye).addScaledVector(d, 0.13); C.position.y += 0.02; C.quaternion.copy(this.hq); C.rotateZ(-this.roll * (this.calm ? 0 : 1.7)); const sh = this.shake * 0.006; C.rotateX(sh * Math.sin(this.time * 58) - 0.17); C.fov = (port ? 76 : 62) + (this.calm ? 0 : cl(s.speed / 26, 0, 1.2) * 14); C.updateProjectionMatrix();
  }
}
