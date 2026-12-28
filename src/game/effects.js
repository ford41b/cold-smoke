// Moving snow bigger than a board: slab cracks, avalanches, landing craters.
import * as THREE from 'three/webgpu';
import { Fn, attribute, varying, positionGeometry, normalGeometry, vec3, vec4, saturate, dot, normalize, cos, sin, float } from 'three/tsl';
import { env, ambient, air } from '../world/env.js';
import { ball } from '../world/props.js';
const R = Math.random;
export class Effects {
  constructor(game) {
    this.g = game; this.lx = []; this.max = 420; const src = ball(1), p = src.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.22 * Math.sin(x * 5 + y * 3) * Math.sin(z * 4 + 1); p.setXYZ(i, x * k, y * k * 0.8, z * k); } src.computeVertexNormals();
    const geo = new THREE.InstancedBufferGeometry(); geo.setAttribute('position', p); geo.setAttribute('normal', src.attributes.normal); geo.setIndex(src.index); this.a = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4); this.a.setUsage(THREE.DynamicDrawUsage); this.b.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('ia', this.a); geo.setAttribute('ib', this.b); geo.instanceCount = 0; this.geo = geo;
    const m = new THREE.MeshBasicNodeMaterial(), ia = attribute('ia', 'vec4'), ib = attribute('ib', 'vec4'), rot = (v) => { const c = cos(ib.x), s = sin(ib.x), c2 = cos(ib.y), s2 = sin(ib.y), q = vec3(v.x, v.y.mul(c).sub(v.z.mul(s)), v.y.mul(s).add(v.z.mul(c))); return vec3(q.x.mul(c2).add(q.z.mul(s2)), q.y, q.z.mul(c2).sub(q.x.mul(s2))); }, pos = rot(positionGeometry.mul(ia.w)).add(ia.xyz); m.positionNode = pos; const wp = varying(pos), n = varying(rot(normalGeometry)); m.colorNode = Fn(() => { const N = normalize(n); return vec4(air(vec3(0.88, 0.9, 0.93).mul(env.sunCol.mul(saturate(dot(N, env.sunDir).add(0.10).div(1.10))).mul(0.82).div(Math.PI).add(ambient(N).mul(saturate(N.y.mul(0.4).add(0.6))))), wp), 1); })();
    this.mesh = new THREE.Mesh(geo, m); this.mesh.frustumCulled = false; this.mesh.visible = false; this.chunks = Array.from({ length: this.max }, () => ({ on: 0, node: 0, o: 0, l: 0, s: 1, r: 0, w: 0, h: 0 })); this.nd = {};
  }
  /** Fracture lines racing away from the board. */
  cracks(e, n, len) {
    const g = this.g, m = g.M, s = m.sample(e.x, e.z, { h: 0, gx: 0, gz: 0 }), l = Math.hypot(s.gx, s.gz) || 1, ax = -s.gz / l, az = s.gx / l;
    for (let k = 0; k < n; k++) { const sg = k & 1 ? 1 : -1; let x = e.x + (R() - .5) * 1.4, z = e.z + (R() - .5) * 1.4, a = (R() - .5) * 0.7; for (let i = 0; i < len; i++) { a += (R() - .5) * 0.8; a *= 0.86; const c = Math.cos(a), si = Math.sin(a), d = 0.7 + R() * 1.1, nx = x + (ax * c - az * si) * d * sg, nz = z + (az * c + ax * si) * d * sg; const X = x, Z = z; g.later(0.018 * i, () => g.seg(X, Z, nx, nz, 0.035 + R() * .03, 1.6, 0.1, 0)); x = nx; z = nz; } }
  }
  reset() { for (const c of this.chunks) c.on = 0; this.lx.length = 0; this.geo.instanceCount = 0; this.mesh.visible = false; }
  update(slab, dt, spray, ride) {
    const ph = slab.phase; if (ph !== 2) { if (this.mesh.visible && ph !== 3) this.reset(); return; } this.mesh.visible = true; const M = this.g.M, nd = this.nd; let n = 0;
    for (let i = 0; i < slab.count; i++) { slab.node(i, nd); if (!nd.on) continue; const v = Math.hypot(nd.vx, nd.vz); if (v < 1 || !ride) continue; const L = this.lx[i] || (this.lx[i] = [nd.x, nd.z]), dx = nd.x - L[0], dz = nd.z - L[1], ux = nd.vx / v, uz = nd.vz / v, h = M.height(nd.x, nd.z);
      if (dx * dx + dz * dz > 5) { this.g.seg(L[0], L[1], nd.x, nd.z, 2.5, 0.75 + R() * .4, 1, (R() - .5)); this.lx[i] = [nd.x, nd.z]; }
      const k = Math.min(1, v / 14); for (let q = spray.cnt(k * 44 * dt * spray.amt); q--;) { const b = R() * 9, o = (R() - .5) * 5; spray.add(nd.x - ux * b - uz * o, h + .4 + R() * 1.6, nd.z - uz * b + ux * o, nd.vx * (.5 + R() * .4), 2 + R() * 7 * k, nd.vz * (.5 + R() * .4), .9 + R() * 1.3, 1.8 + R() * 2.4, 1.5 + R() * 2.2, .58, .8, -.7, 1); } }
    for (const c of this.chunks) {
      if (!c.on) { if (!ride) continue; c.node = (R() * slab.count) | 0; slab.node(c.node, nd); if (!nd.on) continue; c.on = 1; c.o = (R() - .5) * 5; c.l = R() * 26 * Math.min(1, slab.time / 3); c.s = .12 + R() * R() * .62; c.r = R() * 6; c.w = (R() - .5) * 9; c.h = R() * 6; c.y = R() * 6; }
      slab.node(c.node, nd); const v = Math.hypot(nd.vx, nd.vz) || 1, ux = nd.vx / v, uz = nd.vz / v; c.l += dt * v * (.08 + (c.h % 1) * .1); if (c.l > 32) { c.on = 0; continue; } c.r += c.w * dt * Math.min(1, v / 8); const x = nd.x - ux * c.l - uz * c.o, z = nd.z - uz * c.l + ux * c.o, y = M.height(x, z) + Math.abs(Math.sin(c.h + slab.time * 3.1)) * .5 * Math.min(1, v / 12) + c.s * .3; this.a.array.set([x, y, z, c.s], n * 4); this.b.array.set([c.r, c.y, 0, 0], n * 4); n++;
    }
    this.geo.instanceCount = n; this.a.needsUpdate = this.b.needsUpdate = true;
  }
}
