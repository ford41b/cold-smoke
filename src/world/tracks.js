// The mountain remembers. Every stretch of riding is a short segment with a depth,
// width and churn. Near the camera segments are redrawn each frame into a small
// top-down relief map that displaces and shades the snow; far away they accumulate
// into one map of the whole mountain.
import * as THREE from 'three/webgpu';
import { Fn, attribute, varying, texture, vec2, vec3, vec4, float, uniform, positionGeometry, mix, saturate, smoothstep, abs, max, min, length, pow, sin, fract, exp } from 'three/tsl';
import { hash21, cloudTex } from './env.js';
import { MAP } from '../sim/layout.js';

const WIN = 56, NEAR = 1024, TILE = 32, TX = MAP.nx / TILE, TZ = MAP.nz / TILE, FW = 1024, FH = 1536;
export const SEG = 8; // floats per segment: x0 z0 x1 z1 | half width, depth, churn, lean

export class Tracks {
  constructor() {
    this.rtN = new THREE.RenderTarget(NEAR, NEAR, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.rtF = new THREE.RenderTarget(FW, FH, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.org = uniform(new THREE.Vector2()); this.fill = uniform(1); this.win = WIN;
    this.cap = 40000; this.buf = new Float32Array(this.cap * SEG); this.n = 0; this.head = 0; // ring of persistent segments
    this.tiles = Array.from({ length: TX * TZ }, () => []); this.pendingFar = []; this.redrawFar = true; this.clearedFar = false;
    const mk = (cap, near) => {
      const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]), 3)); g.setIndex([0, 1, 2, 2, 1, 3]);
      const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4), b = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); a.setUsage(THREE.DynamicDrawUsage); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute('sa', a); g.setAttribute('sb', b); g.instanceCount = 0;
      const m = new THREE.MeshBasicNodeMaterial({ depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide }); m.blending = THREE.CustomBlending; m.blendEquation = THREE.MaxEquation; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneFactor; m.blendEquationAlpha = THREE.MaxEquation; m.blendSrcAlpha = THREE.OneFactor; m.blendDstAlpha = THREE.OneFactor;
      const sa = attribute('sa', 'vec4'), sb = attribute('sb', 'vec4'), d = sa.zw.sub(sa.xy), len = max(length(d), 0.001), t = d.div(len), n = vec2(t.y, t.x.negate());
      const pad = near ? sb.x.mul(2.3).add(0.12) : max(sb.x.mul(1.4), 1.3), q = positionGeometry, along = mix(pad.negate(), len.add(pad), q.y), w = sa.xy.add(t.mul(along)).add(n.mul(q.x.mul(pad)));
      const ox = near ? this.org.x : float(MAP.ox), oz = near ? this.org.y : float(0), sx = near ? WIN : MAP.nx, sz = near ? WIN : MAP.nz;
      m.positionNode = vec3(w.x.sub(ox).div(sx).mul(2).sub(1), float(1).sub(w.y.sub(oz).div(sz).mul(2)), 0);
      const wv = varying(w), u = varying(q.x.mul(pad)), prm = varying(sb), av = varying(along), ln = varying(len), ua = length(vec2(u, max(max(av.negate(), av.sub(ln)), 0)));
      m.colorNode = Fn(() => {
        if (!near) { const k = saturate(float(1).sub(ua.sub(prm.x).div(1.2))).mul(saturate(prm.x.mul(1.6))).mul(prm.y.mul(0.8).add(0.2)); return vec4(k, k, k, k); }
        const rag = texture(cloudTex, wv.mul(0.9)).b.sub(0.5).mul(0.07).add(texture(cloudTex, wv.mul(0.37)).b.sub(0.5).mul(0.13)).mul(prm.z.mul(1.5).add(0.25));
        const x = ua.add(rag), hw = prm.x, in_ = float(1).sub(smoothstep(hw.mul(0.55).sub(0.02), hw.mul(1.05).add(0.03), x));
        const lean = prm.w.mul(u.div(hw.add(0.05))).mul(0.45);                                 // deeper on the loaded edge
        const dep = in_.mul(prm.y).mul(saturate(lean.add(0.85)));
        const side = saturate(prm.w.mul(u.sign()).mul(-0.6).add(0.55));                       // snow is thrown to the outside
        const ov = abs(u).mul(0.34).add(0.05), mid = smoothstep(ov.negate(), ov.mul(-0.4), av).mul(smoothstep(ov.negate(), ov.mul(-0.4), ln.sub(av))); const berm = mid.mul(smoothstep(hw.mul(0.8).sub(0.02), hw.mul(1.05).add(0.06), x).mul(exp(x.sub(hw.mul(1.05).add(0.03)).max(0).div(hw.mul(0.42).add(0.09)).negate().mul(1.6))).mul(prm.y).mul(side).mul(float(1).add(rag.mul(2.5))));
        return vec4(dep, saturate(berm), in_.mul(prm.z), 1);
      })();
      const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; const s = new THREE.Scene(); s.add(mesh); return { g, a, b, max: cap, s, mesh };
    };
    this.near = mk(6000, true); this.far = mk(4000, false); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);
    this.live = new Float32Array(20000 * SEG); this.liveN = 0; this.show = Infinity;  // this run, not yet settled into the mountain
    this.extra = null; // drawn-line overlay etc.
  }
  // ---- shader side ------------------------------------------------------------
  uvN(p) { const u = p.sub(this.org).div(WIN); return vec2(u.x, u.y); }
  tN(p) { return texture(this.rtN.texture, this.uvN(p)); }
  inside(p) { const e = abs(this.uvN(p).sub(0.5)); return float(1).sub(smoothstep(0.44, 0.495, max(e.x, e.y))); }
  /** Height change at a mesh vertex, prefiltered to the mesh spacing s so a thin crumbled edge cannot alias into teeth. */
  deform(p, s) { const o = s.mul(0.55).add(0.02), f = (x, y) => { const t = this.tN(p.add(vec2(o.mul(x), o.mul(y)))).level(0); return t.y.mul(0.15).sub(t.x.mul(0.30)); }; return f(1, .4).add(f(-.4, 1)).add(f(-1, -.4)).add(f(.4, -1)).mul(0.25).mul(this.inside(p)).mul(this.fill); }
  sample(p, dist) {
    return Fn(() => { const e = 0.07, h = (o) => { const t = this.tN(p.add(o)); return t.y.mul(0.15).sub(t.x.mul(0.30)); }, c = this.tN(p), k = this.inside(p).mul(this.fill);
      const sx = h(vec2(e, 0)).sub(h(vec2(-e, 0))).div(2 * e), sz = h(vec2(0, e)).sub(h(vec2(0, -e))).div(2 * e);
      return vec4(sx.mul(k), sz.mul(k), c.x.mul(k), c.z.mul(k)); })();
  }
  selfShadow(p, L, dist) { return Fn(() => { const h = (q) => { const t = this.tN(q); return t.y.mul(0.15).sub(t.x.mul(0.30)); }, h0 = h(p), l = max(length(L.xz), 0.05), dir = L.xz.div(l), tan = L.y.div(l), o = float(0).toVar(); for (const s of [0.07, 0.13, 0.20, 0.28, 0.37, 0.48]) o.assign(max(o, smoothstep(0.0, 0.035 + s * 0.13, h(p.add(dir.mul(s))).sub(h0).sub(tan.mul(s))))); return o.mul(this.inside(p)).mul(this.fill).mul(0.85); })(); }
  sampleFar(p) { return texture(this.rtF.texture, vec2(p.x.sub(MAP.ox).div(MAP.nx), p.y.div(MAP.nz))).r.mul(this.fill); }

  // ---- data --------------------------------------------------------------------
  tileOf(x, z) { const i = Math.floor((x - MAP.ox) / TILE), j = Math.floor(z / TILE); return i < 0 || j < 0 || i >= TX || j >= TZ ? -1 : j * TX + i; }
  addLive(x0, z0, x1, z1, hw, dep, churn, lean) { if (this.liveN >= 20000) return; const o = this.liveN++ * SEG, a = this.live; a[o] = x0; a[o + 1] = z0; a[o + 2] = x1; a[o + 3] = z1; a[o + 4] = hw; a[o + 5] = dep; a[o + 6] = churn; a[o + 7] = lean; this.pendingFar.push(x0, z0, x1, z1, hw, dep, churn, lean); }
  truncateLive(n) { if (n < this.liveN) { this.liveN = n; this.pendingFar.length = 0; this.redrawFar = true; } }
  store(a, o) { const p = this.head, q = p * SEG, b = this.buf; if (this.n === this.cap) { const t = this.tileOf(b[q], b[q + 1]); if (t >= 0) { const l = this.tiles[t], i = l.indexOf(p); if (i >= 0) l.splice(i, 1); } } for (let k = 0; k < SEG; k++) b[q + k] = a[o + k]; const t = this.tileOf(b[q], b[q + 1]); if (t >= 0) this.tiles[t].push(p); this.head = (p + 1) % this.cap; this.n = Math.min(this.cap, this.n + 1); }
  settle() { for (let i = 0; i < this.liveN; i++) this.store(this.live, i * SEG); const n = this.liveN; this.liveN = 0; return n; }
  wipe() { this.n = this.head = 0; for (const t of this.tiles) t.length = 0; this.liveN = 0; this.pendingFar.length = 0; this.redrawFar = true; }
  put(L, n, src, o) { const a = L.a.array, b = L.b.array, q = n * 4; a[q] = src[o]; a[q + 1] = src[o + 1]; a[q + 2] = src[o + 2]; a[q + 3] = src[o + 3]; b[q] = src[o + 4]; b[q + 1] = src[o + 5]; b[q + 2] = src[o + 6]; b[q + 3] = src[o + 7]; }
  draw(r, L, n, rt, clear) { L.g.instanceCount = n; L.a.needsUpdate = L.b.needsUpdate = true; const pr = r.getRenderTarget(), ac = r.autoClear, cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha(); r.setRenderTarget(rt); r.setClearColor(0, 0); r.autoClear = false; if (clear) r.clear(true, false, false); if (n) r.render(L.s, this.cam); r.setRenderTarget(pr); r.autoClear = ac; r.setClearColor(cc, ca); }
  update(r, cx, cz) {
    const px = WIN / NEAR, ox = Math.floor((cx - WIN / 2) / px) * px, oz = Math.floor((cz - WIN / 2) / px) * px; this.org.value.set(ox, oz);
    let n = 0; const L = this.near, i0 = Math.max(0, Math.floor((ox - 2 - MAP.ox) / TILE)), i1 = Math.min(TX - 1, Math.floor((ox + WIN + 2 - MAP.ox) / TILE)), j0 = Math.max(0, Math.floor((oz - 2) / TILE)), j1 = Math.min(TZ - 1, Math.floor((oz + WIN + 2) / TILE)), inb = (a, o) => a[o] > ox - 3 && a[o] < ox + WIN + 3 && a[o + 1] > oz - 3 && a[o + 1] < oz + WIN + 3;
    for (let i = Math.min(this.show, this.liveN) - 1; i >= 0 && n < L.max; i--) if (inb(this.live, i * SEG)) this.put(L, n++, this.live, i * SEG);
    if (!this.hidden) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) for (const s of this.tiles[j * TX + i]) if (n < L.max && inb(this.buf, s * SEG)) this.put(L, n++, this.buf, s * SEG);
    this.draw(r, L, n, this.rtN, true); this.nearCount = n;
    const F = this.far;
    if (this.redrawFar) { this.redrawFar = false; let first = true, k = 0; const flush = () => { this.draw(r, F, k, this.rtF, first); first = false; k = 0; }; for (let i = 0; i < (this.hidden ? 0 : this.n); i++) { this.put(F, k++, this.buf, i * SEG); if (k === F.max) flush(); } for (let i = 0; i < this.liveN; i++) { this.put(F, k++, this.live, i * SEG); if (k === F.max) flush(); } flush(); this.pendingFar.length = 0; }
    else if (this.pendingFar.length >= SEG * 12) { const k = Math.min(F.max, this.pendingFar.length / SEG); for (let i = 0; i < k; i++) this.put(F, i, this.pendingFar, i * SEG); this.draw(r, F, k, this.rtF, false); this.pendingFar.length = 0; }
  }
}
