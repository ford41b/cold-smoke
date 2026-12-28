// Two small shadow maps: a sharp one that follows the rider, a wider one for nearby trees
// and buildings that only redraws when it has to. Mountain-scale shadows are baked (terrain.js).
import * as THREE from 'three/webgpu';
import { Fn, uniform, texture, vec2, vec3, vec4, float, positionWorld, saturate, abs, max, smoothstep, dot, varying } from 'three/tsl';
import { env } from './env.js';

class Map1 {
  constructor(size, span, range, soft, bias) {
    this.span = span; this.range = range; this.size = size; this.bias = bias; this.soft = soft;
    this.rt = new THREE.RenderTarget(size, size, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true });
    this.cam = new THREE.OrthographicCamera(-span / 2, span / 2, span / 2, -span / 2, -range, range); this.scene = new THREE.Scene();
    this.c = uniform(new THREE.Vector3()); this.r = uniform(new THREE.Vector3(1, 0, 0)); this.u = uniform(new THREE.Vector3(0, 1, 0)); this.on = uniform(1);
  }
  place(target, sun) { // axes across the light
    const r = this.r.value.set(sun.z, 0, -sun.x).normalize(), u = this.u.value.crossVectors(sun, r).normalize(), px = this.span / this.size;
    const a = Math.round(target.dot(r) / px) * px, b = Math.round(target.dot(u) / px) * px, d = target.dot(sun); this.c.value.set(0, 0, 0).addScaledVector(r, a).addScaledVector(u, b).addScaledVector(sun, d);
    const m = new THREE.Matrix4().makeBasis(r, u, sun); m.setPosition(this.c.value); this.cam.matrixAutoUpdate = false; this.cam.matrix.copy(m); this.cam.matrixWorld.copy(m); this.cam.matrixWorldInverse.copy(m).invert();
  }
  render(ren) { const pr = ren.getRenderTarget(), cc = ren.getClearColor(new THREE.Color()), ca = ren.getClearAlpha(); ren.setRenderTarget(this.rt); ren.setClearColor(0x000000, 0); ren.clear(); const ac = ren.autoClear; ren.autoClear = false; ren.render(this.scene, this.cam); ren.autoClear = ac; ren.setRenderTarget(pr); ren.setClearColor(cc, ca); }
  sample(wp, taps) { // returns visibility
    return Fn(() => {
      const v = wp.sub(this.c), x = dot(v, this.r), y = dot(v, this.u), z = dot(v, env.sunDir), uv = vec2(x, y.negate()).div(this.span).add(0.5), e = abs(uv.sub(0.5)), k = float(1).sub(smoothstep(this.fadeA ?? 0.44, this.fadeB ?? 0.49, max(e.x, e.y))).mul(this.on);
      let occ = null; for (const [ox, oy] of taps) { const t = texture(this.rt.texture, uv.add(vec2(ox, oy).mul(this.soft / this.span))).level(0), o = saturate(t.x.sub(z).sub(this.bias).mul(12)).mul(t.w); occ = occ ? occ.add(o) : o; }
      return float(1).sub(occ.div(taps.length).mul(k));
    })();
  }
}
const T4 = [[-0.7, -0.35], [0.35, -0.7], [0.7, 0.35], [-0.35, 0.7]], T5 = [...T4, [0, 0]];
export class Shadows {
  constructor(q) { this.rider = new Map1(q.riderShadow ?? 512, 9, 24, 0.05, 0.05); this.trees = new Map1(q.treeShadow ?? 1024, 84, 140, 0.16, 0.35); this.trees.fadeA = 0.30; this.trees.fadeB = 0.42; this.last = new THREE.Vector3(1e9, 0, 0); this.dirty = true; }
  depthMat(map, opts = {}) { const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, ...opts }), z = varying(dot(positionWorld.sub(map.c), env.sunDir)); m.colorNode = vec4(z, 0, 0, 1); return m; }
  sample(wp) { return Fn(() => this.rider.sample(wp, T5).mul(this.trees.sample(wp, T4)))(); }
  /** 1 where the live tree shadow map covers, 0 where only the baked shadows do. */
  treeFade(wp) { const m = this.trees; return Fn(() => { const v = wp.sub(m.c), x = dot(v, m.r), y = dot(v, m.u); return float(1).sub(smoothstep(m.span * 0.28, m.span * 0.40, max(abs(x), abs(y)))); })(); }
  update(ren, target, sun) {
    if (sun.y < 0.02) return; this.rider.place(target, sun); this.rider.render(ren);
    if (this.dirty || this.last.distanceToSquared(target) > 90) { this.dirty = false; this.last.copy(target); this.trees.place(target, sun); this.trees.render(ren); }
  }
}
