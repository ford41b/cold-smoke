// Cold smoke. Two kinds of particle: heavy grains that fly ballistically and streak, and
// billows that burst out, stop dead in the air, then hang and drift.
import * as THREE from 'three/webgpu';
import { Fn, attribute, varying, texture, vec2, vec3, vec4, float, uniform, positionGeometry, cameraPosition, mix, saturate, smoothstep, max, min, length, dot, normalize, pow, fract, exp, sin, abs, select, floor, step } from 'three/tsl';
import { env, ambient, air, cloudTex, hg, hash21, lamp } from './env.js';
const rnd = Math.random;
export class Spray {
  constructor(shadows, view, amount = 1) {
    this.max = Math.round(5200 * amount); this.amt = amount; const n = this.max; this.P = new Float32Array(n * 14); this.n = 0; this.view = view; this.hang = 1; this.floor = null;
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3)); g.setIndex([0, 1, 2, 2, 1, 3]);
    const mk = (k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; }; this.a = mk('pa'); this.b = mk('pb'); g.instanceCount = 0; this.g = g;
    this.right = uniform(new THREE.Vector3(1, 0, 0)); this.up = uniform(new THREE.Vector3(0, 1, 0)); this.fwd = uniform(new THREE.Vector3(0, 0, 1)); this.sunV = uniform(1);
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }), pa = attribute('pa', 'vec4'), pb = attribute('pb', 'vec4'); // pa: xyz size | pb: vel on screen xy (streak), alpha, seed (>=1: billow)
    const isP = step(1, pb.w), sv = pb.xy, sl = length(sv), dir = select(sl.greaterThan(0.001), sv.div(max(sl, 0.001)), vec2(1, 0)), q = positionGeometry.xy, st = mix(sl.mul(0.60).add(1).min(10), sl.mul(0.10).add(1).min(1.9), isP), e = vec2(dir.x.mul(q.x).mul(st).sub(dir.y.mul(q.y)), dir.y.mul(q.x).mul(st).add(dir.x.mul(q.y))).mul(pa.w), pos = pa.xyz.add(this.right.mul(e.x)).add(this.up.mul(e.y)); m.positionNode = pos;
    const vq = varying(q), vb = varying(pb), vc = varying(pa), wp = varying(pos);
    m.colorNode = Fn(() => {
      const r = length(vq), sd = fract(vb.w), puff = step(1, vb.w), n1 = texture(cloudTex, vq.mul(0.085).add(vec2(sd, sd.mul(7.3)))).b, n2 = texture(cloudTex, vq.mul(0.19).add(vec2(sd.mul(3.1), sd))).r, l2 = vec2(dot(env.sunDir, this.right), dot(env.sunDir, this.up)), n3 = texture(cloudTex, vq.add(l2.mul(0.42)).mul(0.085).add(vec2(sd, sd.mul(7.3)))).b;
      const body = smoothstep(1.0, 0.05, r.add(n1.sub(0.5).mul(1.5)).add(n2.sub(0.5).mul(0.5))), gr = smoothstep(1, 0.35, r), al = mix(gr, body.mul(body), puff).mul(vb.z).mul(smoothstep(mix(float(0.7), float(1.0), puff), mix(float(3.0), float(5.4), puff), length(wp.sub(cameraPosition))));
      const V = normalize(wp.sub(cameraPosition)), mu = dot(V, env.sunDir), z = float(1).sub(r.mul(r)).max(0).sqrt(), N = normalize(this.right.mul(vq.x).add(this.up.mul(vq.y)).sub(this.fwd.mul(z.add(0.25))));
      const dif = saturate(dot(N, env.sunDir).mul(0.5).add(0.5)), ph = hg(mu, float(0.62)).mul(3.4).add(dif.mul(0.92)).add(0.30), thick = mix(float(1.1), mix(1.30, 0.74, body).mul(saturate(n1.sub(n3).mul(3.2).add(0.86)).mul(0.62).add(0.48)), puff); // thin edges light up when the sun is behind
      const c = env.sunCol.mul(this.sunV).mul(ph).mul(thick).div(Math.PI).add(ambient(mix(vec3(0, 1, 0), N, 0.5)).mul(1.12)).mul(0.96);
      return vec4(air(c.add(lamp(wp, vec3(0, 1, 0)).mul(0.8)), wp), al);
    })();
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 20;
    this.flakes = this.weather(Math.round(2600 * amount)); this.V = new THREE.Vector3();
  }
  weather(n) { // falling and blowing snow around the eye, entirely on the GPU
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3)); g.setIndex([0, 1, 2, 2, 1, 3]); const s = new Float32Array(n * 4); for (let i = 0; i < s.length; i++) s[i] = rnd(); g.setAttribute('sd', new THREE.InstancedBufferAttribute(s, 4)); g.instanceCount = n; this.fall = uniform(0); this.vel = uniform(new THREE.Vector3());
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }), sd = attribute('sd', 'vec4'), B = vec3(22, 13, 22), t = env.time, w = vec3(env.wind.x, 0, env.wind.y).mul(env.windK.mul(9)), drift = w.mul(t).add(vec3(sin(t.mul(0.9).add(sd.w.mul(40))).mul(0.6), t.mul(sd.w.mul(0.9).add(1)).negate(), sin(t.mul(0.7).add(sd.x.mul(50))).mul(0.6)));
    const p = fract(sd.xyz.add(drift.div(B)).sub(cameraPosition.div(B))).sub(0.5).mul(B), wp0 = p.add(cameraPosition), rel = w.add(vec3(0, -1.4, 0)).sub(this.vel), sv = vec2(dot(rel, this.right), dot(rel, this.up)), sl = length(sv), dir = sv.div(max(sl, 0.01)), q = positionGeometry.xy, st = sl.mul(0.42).add(1).min(7), size = sd.w.mul(0.013).add(0.008), e = vec2(dir.x.mul(q.x).mul(st).sub(dir.y.mul(q.y)), dir.y.mul(q.x).mul(st).add(dir.x.mul(q.y))).mul(size), pos = wp0.add(this.right.mul(e.x)).add(this.up.mul(e.y)); m.positionNode = pos;
    const vq = varying(q), d = varying(length(p)), on = varying(step(sd.x.mul(0.999), this.fall)), wp = varying(pos); m.colorNode = Fn(() => { const mu = dot(normalize(wp.sub(cameraPosition)), env.sunDir); return vec4(env.sunCol.mul(this.sunV).mul(hg(mu, float(0.6)).mul(3).add(0.35)).div(Math.PI).add(ambient(vec3(0, 1, 0))).mul(1.45).add(lamp(wp, vec3(0, 1, 0))), smoothstep(1, 0.2, length(vq)).mul(0.92).mul(smoothstep(1.0, 2.4, d)).mul(smoothstep(11, 7, d)).mul(on)); })();
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 21; mesh.visible = false; return mesh;
  }
  add(x, y, z, vx, vy, vz, size, grow, life, alpha, drag, grav, puff) { let i; if (this.n < this.max) i = this.n++; else i = (rnd() * this.max) | 0; const o = i * 14, P = this.P; P[o] = x; P[o + 1] = y; P[o + 2] = z; P[o + 3] = vx; P[o + 4] = vy; P[o + 5] = vz; P[o + 6] = size; P[o + 7] = grow; P[o + 8] = 0; P[o + 9] = life; P[o + 10] = alpha; P[o + 11] = drag; P[o + 12] = grav; P[o + 13] = (puff ? 1 : 0) + rnd() * 0.98; }
  /** Throw snow from the rider for this frame. */
  emit(s, dt) {
    if (s.mode === 2) { if (s.speed > 2 && s.py - s.fy < 0.6) { const k = s.speed / 12 * this.amt; for (let i = this.cnt(k * 170 * dt); i--;) this.add(s.px + (rnd() - .5) * .8, s.fy + .1, s.pz + (rnd() - .5) * .8, s.vx * (.2 + rnd() * .5) + (rnd() - .5) * 3, 1 + rnd() * 3.2, s.vz * (.2 + rnd() * .5) + (rnd() - .5) * 3, .10 + rnd() * .12, .9, .8 + rnd() * .9, .5, 2.6, -1.2, 1); } return; }
    if (s.mode !== 0 || s.speed < 1.5) return;
    const sn = s.snow, dry = sn.powder * (0.45 + 0.55 * sn.depth) + sn.crust * .3 + sn.groomed * .42 + sn.tracked * .45 + sn.slush * .4 + sn.ice * .05, wet = sn.slush, v = s.speed, sg = s.edge < 0 ? -1 : 1, load = Math.abs(s.alat) / 12, sl = Math.max(s.slip, s.sliding);
    // outside of the turn: away from the centre the board is arcing around
    const ox = -s.rx * sg, oy = -s.ry * sg, oz = -s.rz * sg, e = sg * 0.13, slide = sl > 0.25;
    const A = this.amt * dry * Math.min(1, v / 9) * (load * 0.85 + sl * 1.25 * Math.min(1, v / 8));
    if (A > 0.01) for (let i = this.cnt(A * 2100 * dt); i--;) { // the sheet
      const u = -0.72 + rnd() * (slide ? 1.44 : 0.95), out = (1.0 + rnd() * 2.6) * (0.5 + load * 0.7) + sl * v * (0.25 + rnd() * 0.35), upv = (0.7 + rnd() * 2.3) * (0.40 + load * 0.85 + sl * 0.7) + sl * v * 0.10, c = 0.42 + rnd() * 0.4;
      this.add(s.fx + s.tx * u + s.rx * e, s.fy + s.ty * u + .03, s.fz + s.tz * u + s.rz * e, s.vx * c + ox * out + (rnd() - .5) * .8, s.vy * c + oy * out + upv, s.vz * c + oz * out + (rnd() - .5) * .8, .006 + rnd() * rnd() * .017 + wet * .008, 0, .40 + rnd() * .70, .95, .7, -9.8, 0); }
    if (A > 0.02) for (let i = this.cnt(A * 430 * dt); i--;) { // clods and curtains that give the sheet its body
      const u = -0.72 + rnd() * (slide ? 1.44 : 1.0), out = (1.3 + rnd() * 2.7) * (0.45 + load * 0.75) + sl * v * (0.2 + rnd() * 0.35), upv = (0.9 + rnd() * 2.4) * (0.40 + load * 0.9 + sl * 0.7) + sl * v * 0.09, c = 0.40 + rnd() * 0.38;
      this.add(s.fx + s.tx * u + s.rx * e, s.fy + s.ty * u + .03, s.fz + s.tz * u + s.rz * e, s.vx * c + ox * out, s.vy * c + oy * out + upv, s.vz * c + oz * out, .035 + rnd() * .05, .55 + rnd() * .55, .32 + rnd() * .42, .70, 1.1, -6.5, 1); }
    const B = this.amt * (dry - wet * .3) * Math.min(1, v / 8) * (load * 0.7 + sl * 0.65);
    if (B > 0.01) for (let i = this.cnt(B * 270 * dt); i--;) { // the billow behind the sheet
      const u = -0.8 + rnd() * (slide ? 1.5 : 0.8), out = (0.6 + rnd() * 1.8) * (0.4 + load * 0.7) + sl * v * (0.15 + rnd() * 0.3), c = 0.30 + rnd() * 0.45;
      this.add(s.fx + s.tx * u + s.rx * e, s.fy + s.ty * u + .06, s.fz + s.tz * u + s.rz * e, s.vx * c + ox * out, s.vy * c + oy * out + .5 + rnd() * 1.7 * (.5 + load * .5 + sl * .6), s.vz * c + oz * out, .07 + rnd() * .13, .75 + rnd() * .85 + sl * .5, (.7 + rnd() * 1.4) * this.hang, .30 + .24 * Math.min(1, load + sl), 2.9, -.55, 1); }
    // deep snow: a bow wave that folds up over the board and hits you in the chest
    const deep = sn.powder * sn.depth * Math.min(1, Math.max(0, v - 4) / 9);
    if (deep > 0.1) { for (let i = this.cnt(deep * this.amt * 120 * dt); i--;) { const sd = rnd() < .5 ? -1 : 1, u = .15 + rnd() * .7; this.add(s.fx + s.tx * u + s.rx * sd * .13, s.fy + s.ty * u + .08 + rnd() * .1, s.fz + s.tz * u + s.rz * sd * .13, s.vx * (.55 + rnd() * .3) + s.rx * sd * (.4 + rnd() * 1.2), s.vy * .6 + 1.0 + rnd() * 2.2 * deep, s.vz * (.55 + rnd() * .3) + s.rz * sd * (.4 + rnd() * 1.2), .06 + rnd() * .09, .6 + rnd() * .5, (.45 + rnd() * .8) * this.hang, (.24 * deep + .06), 2.2, -1.6, 1); }
      for (let i = this.cnt(deep * this.amt * 60 * dt); i--;) this.add(s.fx - s.tx * .8 + (rnd() - .5) * .4, s.fy + .12, s.fz - s.tz * .8 + (rnd() - .5) * .4, s.vx * .2, .35 + rnd() * .7, s.vz * .2, .14 + rnd() * .12, .85 + rnd() * .6, (1.2 + rnd() * 1.8) * this.hang, .24, 3, -.18, 1); }
  }
  cnt(x) { const f = Math.floor(x); return f + (rnd() < x - f ? 1 : 0); }
  burst(x, y, z, vx, vy, vz, k, dry = 1) { const n = Math.min(150, k * 70 * dry) * this.amt; for (let i = 0; i < n; i++) { const a = rnd() * 6.283, r = 1 + rnd() * 3.4 * k, p = rnd() < .5; this.add(x + Math.cos(a) * .3, y + .06, z + Math.sin(a) * .3, vx * (.25 + rnd() * .45) + Math.cos(a) * r, Math.max(0, vy) * .2 + .6 + rnd() * 2.6 * k, vz * (.25 + rnd() * .45) + Math.sin(a) * r, p ? .08 + rnd() * .12 : .008 + rnd() * .02, p ? .9 : 0, p ? (.8 + rnd() * 1.3) * this.hang : .5 + rnd() * .6, p ? .30 : .9, p ? 3 : .7, p ? -.7 : -9.8, p); } }
  update(dt, cam) {
    const e = cam.matrixWorld.elements, R = this.right.value.set(e[0], e[1], e[2]), U = this.up.value.set(e[4], e[5], e[6]); this.fwd.value.set(-e[8], -e[9], -e[10]); const P = this.P, a = this.a.array, b = this.b.array, wx = env.wind.value.x * env.windK.value * 2.2, wz = env.wind.value.y * env.windK.value * 2.2, V = this.vel.value; let n = this.n;
    for (let i = 0; i < n; i++) { const o = i * 14; P[o + 8] += dt; if (P[o + 8] > P[o + 9]) { n--; if (i < n) { P.copyWithin(o, n * 14, n * 14 + 14); i--; } continue; } const k = Math.exp(-P[o + 11] * dt), puff = P[o + 13] >= 1; P[o + 3] = (P[o + 3] - (puff ? wx : 0)) * k + (puff ? wx : 0); P[o + 4] = P[o + 4] * k + P[o + 12] * dt; P[o + 5] = (P[o + 5] - (puff ? wz : 0)) * k + (puff ? wz : 0); P[o] += P[o + 3] * dt; P[o + 1] += P[o + 4] * dt; P[o + 2] += P[o + 5] * dt; const t = P[o + 8] / P[o + 9]; P[o + 6] += P[o + 7] * dt * (1 - t * .6);
      if (!puff && this.floor && (i + this.tick & 3) === 0) { if (P[o + 1] < this.floor(P[o], P[o + 2])) P[o + 8] = P[o + 9]; }
      const q = i * 4; a[q] = P[o]; a[q + 1] = P[o + 1]; a[q + 2] = P[o + 2]; a[q + 3] = P[o + 6]; const rx = P[o + 3] - V.x, ry = P[o + 4] - V.y, rz = P[o + 5] - V.z; b[q] = rx * R.x + ry * R.y + rz * R.z; b[q + 1] = rx * U.x + ry * U.y + rz * U.z; b[q + 2] = P[o + 10] * Math.min(1, t * 9) * (puff ? (1 - t) * (1 - t) * 1.25 : Math.min(1, (1 - t) * 4)); b[q + 3] = P[o + 13]; }
    this.n = n; this.tick = (this.tick | 0) + 1; this.g.instanceCount = n; this.a.needsUpdate = this.b.needsUpdate = true; this.mesh.visible = n > 0; this.flakes.visible = this.fall.value > 0.01;
  }
  clear() { this.n = 0; }
}
