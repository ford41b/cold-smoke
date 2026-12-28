// Trees and rocks: real branches up close, captured billboards further out.
import * as THREE from 'three/webgpu';
import { Fn, attribute, varying, texture, vec2, vec3, vec4, float, uniform, positionGeometry, normalGeometry, positionWorld, cameraPosition, uv, mix, saturate, smoothstep, abs, max, min, length, pow, sin, cos, fract, floor, normalize, dot, cross, atan, step, select, Discard, exp, sqrt } from 'three/tsl';
import { env, ambient, air, cloudShade, lamp, loadTex, ign, hash21, hg } from './env.js';
import { tex, pixelAngle } from './terrain.js';
import { rng } from '../core/dmath.js';
import { MAP } from '../sim/layout.js';

export const ptex = { branch: new THREE.Texture(), bark: new THREE.Texture() };
export const loadPropTextures = (b) => Promise.all([loadTex(ptex.branch, b + 'tex/branch.webp', true, 4), loadTex(ptex.bark, b + 'tex/bark.webp', true)]);
export const treeSnow = uniform(0.75);
const TREE_H = 13, VAR = 3;

function treeGeo(seed, o = {}) { // unit tree: height 1 = 13 m
  const r = rng(seed), P = [], N = [], T = [], K = [], I = [], { whorls = 27, per = 6.6, girth = 0.20, top = 1 } = o; // K: kind, sway, ao
  const vert = (x, y, z, nx, ny, nz, u, v, k, s, a) => { P.push(x * TREE_H, y * TREE_H, z * TREE_H); N.push(nx, ny, nz); T.push(u, v); K.push(k, s, a); return P.length / 3 - 1; };
  const S = 7, rings = [0, 0.25, 0.6, 1]; for (let q = 0; q < rings.length; q++) for (let i = 0; i <= S; i++) { const a = i / S * 6.2832, f = rings[q], R = 0.0135 * (1 - f * 0.93) + (q === 0 ? 0.004 : 0); vert(Math.cos(a) * R, f * 0.97 - (q ? 0 : 0.03), Math.sin(a) * R, Math.cos(a), 0, Math.sin(a), i / S * 2, f * 9, 0, 0, 0.55); }
  for (let q = 0; q < rings.length - 1; q++) for (let i = 0; i < S; i++) { const a = q * (S + 1) + i, b = a + S + 1; I.push(a, b, a + 1, a + 1, b, b + 1); }
  let az0 = 0;
  for (let w = 0; w < whorls; w++) {
    const f = 0.07 + 0.91 * Math.pow(w / (whorls - 1), 0.88), n = Math.max(3, Math.round(per * (1 - f * 0.45) + (r() - 0.5) * 1.6)); az0 += 0.9 + r();
    for (let b = 0; b < n; b++) {
      const az = az0 + b / n * 6.2832 + (r() - 0.5) * 0.5, L = (girth * Math.pow(1 - f, 0.74) + 0.020) * (0.78 + 0.44 * r()) * (f < 0.16 ? 0.72 + f * 1.7 : 1), W = L * (0.44 + 0.14 * r()) + 0.012, y0 = f * top + (r() - 0.5) * 0.02;
      const pitch = 0.42 * Math.pow(f, 1.4) - 0.20 - 0.16 * (1 - f) + (r() - 0.5) * 0.16, droop = (0.30 + 0.45 * (1 - f)) * (0.7 + 0.6 * r()), roll = 0.62 + r() * 0.25, tile = r() < 0.5 ? 0 : 0.5, ca = Math.cos(az), sa = Math.sin(az);
      const rows = 4, mk = (layer) => { const base = P.length / 3; for (let j = 0; j < rows; j++) { const t = j / (rows - 1), out = L * t, up = Math.sin(pitch) * out - droop * L * t * t * 0.8 + (layer ? 0.0042 + 0.002 * (1 - t) : 0); for (let i = 0; i < 3; i++) { const sd = i - 1, x = out, zz = sd * W * (layer ? 0.96 : 1), yy = up - Math.abs(sd) * W * roll * (0.35 + 0.65 * t); const nx = 0.25 * t + 0.15, ny = 0.85, nz = sd * 0.65; const X = ca * x - sa * zz, Z = sa * x + ca * zz, NX = ca * nx - sa * nz, NZ = sa * nx + ca * nz, l = Math.hypot(NX, ny, NZ); vert(X, y0 + yy, Z, NX / l, ny / l, NZ / l, (layer ? 0.5 : 0) + 0.004 + (i / 2) * 0.492, tile + 0.5 - 0.004 - t * 0.49, 1 + layer, t * L * 6, 0.30 + 0.70 * Math.pow(t, 0.8) * (0.65 + 0.35 * f)); } }
        for (let j = 0; j < rows - 1; j++) for (let i = 0; i < 2; i++) { const a = base + j * 3 + i; I.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); } }; mk(0); mk(1);
    }
  }
  return { P: new Float32Array(P), N: new Float32Array(N), T: new Float32Array(T), K: new Float32Array(K), I: P.length / 3 > 65535 ? new Uint32Array(I) : new Uint16Array(I) };
}
const geoOf = (d, inst) => { const g = inst ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(d.P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(d.N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(d.T, 2)); g.setAttribute('kind', new THREE.BufferAttribute(d.K, 3)); g.setIndex(new THREE.BufferAttribute(d.I, 1)); return g; };
const instBuf = (g, name, max) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };

/** albedo+alpha for a tree surface point */
const treeSurf = Fn(([uvN, kind]) => { const b = texture(ptex.branch, uvN), bark = texture(ptex.bark, uvN).rgb; const a = select(kind.lessThan(0.5), float(1), select(kind.lessThan(1.5), b.a, b.a.mul(smoothstep(0.02, 0.5, treeSnow)))); return vec4(select(kind.lessThan(0.5), bark.mul(1.25), select(kind.lessThan(1.5), b.rgb.mul(vec3(0.60, 0.66, 0.66)), b.rgb.mul(0.93))), a); });
export const foliageLight = Fn(([alb, N, wp, vis, ao, snowy]) => {
  const L = env.sunDir, V = normalize(cameraPosition.sub(wp)), nl = dot(N, L), wrap = mix(float(0.35), 0.18, snowy), dif = saturate(nl.add(wrap).div(wrap.add(1)));
  const back = pow(saturate(dot(V.negate(), L)), 5).mul(0.55).mul(saturate(nl.negate().mul(0.6).add(0.55)));
  const s = env.sunCol.mul(vis).div(Math.PI).mul(dif.add(back.mul(mix(float(0.8), 0.5, snowy)))), a = ambient(N).mul(ao);
  return alb.mul(s.add(a)).add(lamp(wp, N).mul(alb));
});

export class Trees {
  constructor(mtn, view, shadows, q) {
    this.mtn = mtn; this.T = mtn.data.trees; this.view = view; this.q = q; const T = this.T;
    this.cell = 32; this.gw = MAP.nx / 32; this.gh = MAP.nz / 32; this.grid = Array.from({ length: this.gw * this.gh }, () => []); for (let i = 0; i < T.n; i++) { const a = Math.floor((T.x[i] - MAP.ox) / 32), b = Math.floor(T.z[i] / 32); this.grid[b * this.gw + a].push(i); }
    this.data = [treeGeo(11), treeGeo(27, { whorls: 25, per: 6, girth: 0.16 }), treeGeo(43, { whorls: 22, per: 6.8, girth: 0.235 })];
    this.near = []; this.max = q.nearTrees ?? 130; this.range = uniform(q.treeRange ?? 42); this.group = new THREE.Group(); this.lastX = 1e9; this.lastZ = 0;
    const mat = this.nearMat(shadows), dm = this.depthMat(shadows.trees);
    for (let v = 0; v < VAR; v++) { const g = geoOf(this.data[v], true), a = instBuf(g, 'inst', this.max), b = instBuf(g, 'inst2', this.max); g.instanceCount = 0; const m = new THREE.Mesh(g, mat); m.frustumCulled = false; this.group.add(m); const s = new THREE.Mesh(g, dm); s.frustumCulled = false; shadows.trees.scene.add(s); this.near.push({ g, a, b, m }); }
  }
  xform() { const i = attribute('inst', 'vec4'), j = attribute('inst2', 'vec4'), c = cos(j.x), s = sin(j.x), k = attribute('kind', 'vec3'); const sway = sin(env.time.mul(1.7).add(i.x).add(positionGeometry.y.mul(0.35))).mul(0.02).add(sin(env.time.mul(3.9).add(i.z).add(positionGeometry.x)).mul(0.012)).mul(env.windK.add(0.15)).mul(k.y.add(positionGeometry.y.mul(0.05))).mul(j.y); const p = positionGeometry.mul(i.w), q = vec3(p.x.mul(c).sub(p.z.mul(s)), p.y, p.x.mul(s).add(p.z.mul(c))).add(vec3(sway, sway.mul(-0.4), sway.mul(0.6))); return { pos: q.add(i.xyz), n: vec3(normalGeometry.x.mul(c).sub(normalGeometry.z.mul(s)), normalGeometry.y, normalGeometry.x.mul(s).add(normalGeometry.z.mul(c))), k, i, j }; }
  nearMat(shadows) {
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }), x = this.xform(); m.positionNode = x.pos; const wp = varying(x.pos), n = varying(x.n), k = varying(x.k), fade = varying(x.j.z), sh = varying(x.j.w); m.alphaToCoverage = true;
    m.colorNode = Fn(() => { const s = treeSurf(uv(), k.x).toVar(); const a = s.a.sub(0.5).mul(1.6).add(0.5); Discard(a.lessThan(0.42)); Discard(ign.greaterThan(fade)); Discard(ign.greaterThan(smoothstep(0.7, 2.6, length(cameraPosition.sub(positionWorld))).add(0.02))); const snowy = step(1.5, k.x), N = normalize(n), vis = sh.mul(cloudShade(wp)).mul(mix(float(0.55), 1, k.z)).mul(shadows.trees.sample(wp.add(env.sunDir.mul(0.9)), [[0, 0]]).mul(0.7).add(0.3)); return vec4(air(foliageLight(s.rgb, N, wp, vis, k.z, snowy), wp), saturate(a)); })();
    return m;
  }
  depthMat(map) { const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }), x = this.xform(); m.positionNode = x.pos; const z = varying(dot(x.pos.sub(map.c), env.sunDir)), k = varying(x.k); m.colorNode = Fn(() => { const s = treeSurf(uv(), k.x); Discard(s.a.lessThan(0.45)); return vec4(z, 0, 0, 1); })(); return m; }

  /** Photograph each tree from eight sides, once. */
  capture(ren) {
    const V = 8, W = 128, H = 256, mkRT = () => new THREE.RenderTarget(W * V, H * VAR, { type: THREE.UnsignedByteType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, depthBuffer: true });
    this.atA = mkRT(); this.atN = mkRT(); const span = 8.4, cam = new THREE.OrthographicCamera(-span / 2, span / 2, 13.6, -0.6, -20, 20);
    const pr = ren.getRenderTarget(), cc = ren.getClearColor(new THREE.Color()), ca = ren.getClearAlpha(), ac = ren.autoClear; ren.autoClear = false;
    for (const [rt, mode] of [[this.atA, 0], [this.atN, 1]]) {
      const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }), k = attribute('kind', 'vec3'), kv = varying(k), n = varying(normalGeometry);
      m.colorNode = Fn(() => { const s = treeSurf(uv(), kv.x); Discard(s.a.lessThan(0.45)); return mode ? vec4(normalize(n).mul(0.5).add(0.5).xy, normalize(n).z.mul(0.5).add(0.5), 1) : vec4(sqrt(s.rgb), kv.z.mul(0.6).add(0.4)); })();
      ren.setRenderTarget(rt); ren.setClearColor(mode ? 0x80ff80 : 0x46503f, 0); ren.clear();
      for (let v = 0; v < VAR; v++) { const g = geoOf(this.data[v], false), mesh = new THREE.Mesh(g, m), sc = new THREE.Scene(); sc.add(mesh); mesh.frustumCulled = false; for (let a = 0; a < V; a++) { const an = a / V * 6.2832; cam.position.set(Math.sin(an) * 10, 0, Math.cos(an) * 10); cam.up.set(0, 1, 0); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(); rt.viewport.set(a * W, v * H, W, H); rt.scissor.set(a * W, v * H, W, H); rt.scissorTest = true; ren.setRenderTarget(rt); ren.render(sc, cam); } }
    }
    ren.autoClear = ac; ren.setRenderTarget(pr); ren.setClearColor(cc, ca); this.buildFar(span, V);
  }
  buildFar(span, V) {
    const T = this.T, C = 256, cw = MAP.nx / C, ch = MAP.nz / C, tiles = Array.from({ length: cw * ch }, () => []); for (let i = 0; i < T.n; i++) tiles[Math.floor(T.z[i] / C) * cw + Math.floor((T.x[i] - MAP.ox) / C)].push(i);
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }), i = attribute('inst', 'vec4'), j = attribute('inst2', 'vec4'); m.alphaToCoverage = true;
    const to = cameraPosition.sub(i.xyz), hd = normalize(vec2(to.x, to.z)), right = vec3(hd.y, 0, hd.x.negate()), lp = positionGeometry, el = saturate(to.y.div(length(to))).mul(0.5);
    const pos = i.xyz.add(right.mul(lp.x.mul(span).mul(i.w))).add(vec3(0, 1, 0).mul(lp.y.mul(14.2).sub(0.6).mul(i.w).mul(float(1).sub(el.mul(0.35))))); m.positionNode = pos; const wp = varying(pos), base = varying(i.xyz), prm = varying(j), sc = varying(i.w);
    const ang = varying(atan(hd.x, hd.y).add(j.x).div(6.28318).mul(V)), luv = varying(vec2(lp.x.add(0.5), lp.y)); const range = this.range, A = this.atA.texture, N = this.atN.texture;
    m.colorNode = Fn(() => {
      const dist = length(cameraPosition.sub(base)); Discard(dist.lessThan(range.sub(7)).or(saturate(dist.sub(range.sub(7)).div(7)).lessThan(ign)));
      const fr = floor(ang.add(ign.sub(0.5).mul(0.9)).add(0.5)), col = fr.sub(floor(fr.div(V)).mul(V)), q = vec2(col.add(luv.x.clamp(0.01, 0.99)).div(V), prm.y.add(float(1).sub(luv.y).clamp(0.005, 0.995)).div(VAR));
      const lod = max(float(0), dist.mul(pixelAngle).mul(256 / 14.2).div(sc).log2().sub(0.35)), s = texture(A, q).level(lod), al = smoothstep(0.16, 0.42, s.a.add(smoothstep(80, 700, dist).mul(0.10))); Discard(al.lessThan(0.4)); const c = s.rgb.mul(s.rgb), n0 = texture(N, q).level(lod).rgb.mul(2).sub(1), cs = cos(prm.x), sn = sin(prm.x), Nw = normalize(vec3(n0.x.mul(cs).sub(n0.z.mul(sn)), n0.y, n0.x.mul(sn).add(n0.z.mul(cs))).add(vec3(0, 0.05, 0)));
      const sv = smoothstep(0.32, 0.62, dot(c, vec3(0.33))), hue = prm.z.sub(0.5).mul(0.35).add(1), ao = s.a.sub(0.4).div(0.6).clamp(0.25, 1).mul(luv.y.mul(0.35).add(0.65)), fd = smoothstep(60, 420, dist);
      return vec4(air(foliageLight(mix(c.mul(mix(vec3(hue, 1, 1), vec3(1), sv)), mix(vec3(0.045, 0.060, 0.062), vec3(0.50, 0.53, 0.57), smoothstep(0.45, 1.0, luv.y.mul(0.55).add(sv.mul(0.55))).mul(0.42).mul(treeSnow)), fd.mul(0.85)), normalize(mix(Nw, vec3(0, 1, 0), fd.mul(0.5))), wp, prm.w.mul(cloudShade(base)).mul(ao.mul(0.6).add(0.4)), ao, sv), wp), al);
    })();
    const quad = new Float32Array([-0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0]); this.farG = [];
    for (let t = 0; t < tiles.length; t++) { const l = tiles[t]; if (!l.length) continue; const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(quad, 3)); g.setIndex([0, 1, 2, 2, 1, 3]); const a = instBuf(g, 'inst', l.length), b = instBuf(g, 'inst2', l.length); let mn = 1e9, mx = -1e9; l.forEach((k, n) => { a.array.set([T.x[k], T.y[k] - 0.15, T.z[k], T.s[k]], n * 4); b.array.set([T.r[k] * 6.2832, k % VAR, T.r[(k * 7) % T.n], 1], n * 4); mn = Math.min(mn, T.y[k]); mx = Math.max(mx, T.y[k] + 14); }); g.instanceCount = l.length; const mesh = new THREE.Mesh(g, m); const cx = MAP.ox + (t % cw + 0.5) * C, cz = (Math.floor(t / cw) + 0.5) * C; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, (mn + mx) / 2, cz), Math.hypot(C * 0.72, (mx - mn) / 2 + 6)); mesh.matrixAutoUpdate = false; this.group.add(mesh); this.farG.push({ l, b }); }
  }
  relight() { const T = this.T; this.lit = this.lit || new Float32Array(T.n); const s = env.sunDir.value; for (let i = 0; i < T.n; i++) { const h = 6 * T.s[i]; this.lit[i] = this.view.shadeTerr(T.x[i] + s.x * 3, T.z[i] + s.z * 3) * 0.95 + 0.05; } for (const f of this.farG || []) { f.l.forEach((k, n) => { f.b.array[n * 4 + 3] = this.lit[k]; }); f.b.needsUpdate = true; } this.lastX = 1e9; }
  update(cx, cz, force) {
    if (!force && Math.hypot(cx - this.lastX, cz - this.lastZ) < 2.5) return false; this.lastX = cx; this.lastZ = cz;
    const T = this.T, R = this.range.value, cnt = [0, 0, 0], c0 = Math.max(0, Math.floor((cx - R - MAP.ox) / 32)), c1 = Math.min(this.gw - 1, Math.floor((cx + R - MAP.ox) / 32)), r0 = Math.max(0, Math.floor((cz - R) / 32)), r1 = Math.min(this.gh - 1, Math.floor((cz + R) / 32));
    for (let b = r0; b <= r1; b++) for (let a = c0; a <= c1; a++) for (const i of this.grid[b * this.gw + a]) { const dx = T.x[i] - cx, dz = T.z[i] - cz, d = Math.sqrt(dx * dx + dz * dz); if (d > R) continue; const v = i % VAR, L = this.near[v], n = cnt[v]; if (n >= this.max) continue; cnt[v]++; L.a.array.set([T.x[i], T.y[i] - 0.15, T.z[i], T.s[i]], n * 4); L.b.array.set([T.r[i] * 6.2832, 1, Math.min(1, Math.max(0, (R - d) / 5)), this.lit ? this.lit[i] : 1], n * 4); }
    for (let v = 0; v < VAR; v++) { const L = this.near[v]; L.g.instanceCount = cnt[v]; L.a.needsUpdate = L.b.needsUpdate = true; } this.nearCount = cnt[0] + cnt[1] + cnt[2]; return true;
  }
}

// ---- rocks -------------------------------------------------------------------------
/** Icosahedron with shared corners, so its shading is smooth. */
export function ball(detail) { const a = new THREE.IcosahedronGeometry(1, detail).attributes.position, m = new Map(), P = [], I = []; for (let i = 0; i < a.count; i++) { const k = `${Math.round(a.getX(i) * 1e4)},${Math.round(a.getY(i) * 1e4)},${Math.round(a.getZ(i) * 1e4)}`; let j = m.get(k); if (j === undefined) { j = P.length / 3; m.set(k, j); P.push(a.getX(i), a.getY(i), a.getZ(i)); } I.push(j); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); return g; }
function rockGeo(seed) { const g = ball(5), p = g.attributes.position, r = rng(seed), planes = []; for (let i = 0; i < 14; i++) { const a = r() * 6.28, y = r() * 1.6 - 0.6, l = Math.sqrt(Math.max(0, 1 - Math.min(1, y * y))); planes.push([Math.cos(a) * l, y, Math.sin(a) * l, 0.74 + r() * 0.24]); } const n = (x, y, z) => Math.sin(x * 3.1 + seed) * Math.sin(y * 2.7 + 1.3) * Math.sin(z * 3.3 + 2.1); for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i), s = 1 + 0.24 * n(x, y, z) + 0.12 * n(x * 2.7 + 1, y * 2.7, z * 2.7) + 0.05 * n(x * 6, y * 6, z * 6) + 0.02 * n(x * 13, y * 13, z * 13); for (const q of planes) { const d = x * q[0] + y * q[1] + z * q[2]; if (d * s > q[3]) s = q[3] / d + (s - q[3] / d) * 0.22; } p.setXYZ(i, x * s, y * s * 0.78, z * s); } g.computeVertexNormals(); return g; }
/** Shared rock look: scanned stone, snow on whatever faces up. */
export const rockShade = Fn(([wp, N, vis, snowAmt]) => {
  const an = pow(abs(N), vec3(4)), w = an.div(an.x.add(an.y).add(an.z)), S = 1 / 3.2, c = texture(tex.rock, wp.zy.mul(S)).rgb.mul(w.x).add(texture(tex.rock, wp.xz.mul(S)).rgb.mul(w.y)).add(texture(tex.rock, wp.xy.mul(S)).rgb.mul(w.z)).mul(1.5), t = texture(tex.rockN, wp.zy.mul(S)).rgb.mul(w.x).add(texture(tex.rockN, wp.xz.mul(S)).rgb.mul(w.y)).add(texture(tex.rockN, wp.xy.mul(S)).rgb.mul(w.z)).mul(2).sub(1), g = texture(tex.grain, wp.xz.mul(0.8));
  const Nr = normalize(N.add(vec3(t.x, t.y, t.x.negate()).mul(0.6))), k = smoothstep(0.38, 0.62, N.y.add(t.y.mul(0.18)).add(g.b.sub(0.45).mul(0.5)).add(snowAmt)), Ns = normalize(N.add(vec3(g.r.sub(0.5), 0.6, g.g.sub(0.5)).mul(0.6)));
  const L = env.sunDir, a = c.mul(env.sunCol.mul(saturate(dot(Nr, L))).mul(vis).div(Math.PI).add(ambient(Nr).mul(0.8))), b = vec3(0.88, 0.9, 0.93).mul(env.sunCol.mul(saturate(dot(Ns, L).add(0.15).div(1.15))).mul(0.94).mul(vis).div(Math.PI).add(ambient(Ns).mul(vis.mul(0.26).add(0.66))));
  return mix(a, b, k).add(lamp(wp, N).mul(mix(c, vec3(0.9), k)));
});
export class Rocks {
  constructor(mtn, view, shadows, q) {
    this.R = mtn.data.rocks; const R = this.R; this.cell = 64; this.gw = MAP.nx / 64; this.gh = MAP.nz / 64; this.grid = Array.from({ length: this.gw * this.gh }, () => []); for (let i = 0; i < R.n; i++) this.grid[Math.floor(R.z[i] / 64) * this.gw + Math.floor((R.x[i] - MAP.ox) / 64)].push(i);
    this.view = view; this.group = new THREE.Group(); this.lists = []; this.max = q.rocks ?? 260; this.range = q.rockRange ?? 260; this.lastX = 1e9; this.lastZ = 0;
    const m = new THREE.MeshBasicNodeMaterial(), i = attribute('inst', 'vec4'), j = attribute('inst2', 'vec4'), c = cos(j.x), s = sin(j.x), p = positionGeometry.mul(i.w).mul(vec3(1, j.y, j.z)), n = normalGeometry.div(vec3(1, j.y, j.z)), pos = vec3(p.x.mul(c).sub(p.z.mul(s)), p.y, p.x.mul(s).add(p.z.mul(c))).add(i.xyz), nn = vec3(n.x.mul(c).sub(n.z.mul(s)), n.y, n.x.mul(s).add(n.z.mul(c)));
    m.positionNode = pos; const wp = varying(pos), N = varying(nn), v = varying(j.w); m.colorNode = Fn(() => vec4(air(rockShade(wp, normalize(N), v.mul(cloudShade(wp)), float(0.06)), wp), 1))();
    const dm = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }); dm.positionNode = pos; dm.colorNode = vec4(varying(dot(pos.sub(shadows.trees.c), env.sunDir)), 0, 0, 1);
    for (let k = 0; k < 3; k++) { const src = rockGeo(k * 13 + 5), g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', src.attributes.position); g.setAttribute('normal', src.attributes.normal); if (src.index) g.setIndex(src.index); const a = instBuf(g, 'inst', this.max), b = instBuf(g, 'inst2', this.max); g.instanceCount = 0; const me = new THREE.Mesh(g, m); me.frustumCulled = false; this.group.add(me); const sm = new THREE.Mesh(g, dm); sm.frustumCulled = false; shadows.trees.scene.add(sm); this.lists.push({ g, a, b }); }
  }
  update(cx, cz, force) {
    if (!force && Math.hypot(cx - this.lastX, cz - this.lastZ) < 10) return; this.lastX = cx; this.lastZ = cz; const R = this.R, cnt = [0, 0, 0], D = this.range, c0 = Math.max(0, Math.floor((cx - D - MAP.ox) / 64)), c1 = Math.min(this.gw - 1, Math.floor((cx + D - MAP.ox) / 64)), r0 = Math.max(0, Math.floor((cz - D) / 64)), r1 = Math.min(this.gh - 1, Math.floor((cz + D) / 64)), cand = [];
    for (let b = r0; b <= r1; b++) for (let a = c0; a <= c1; a++) for (const i of this.grid[b * this.gw + a]) { const d = Math.hypot(R.x[i] - cx, R.z[i] - cz); if (d < D * Math.min(1, 0.25 + R.s[i] * 0.4)) cand.push([d / R.s[i], i]); } cand.sort((a, b) => a[0] - b[0]);
    for (const [, i] of cand) { const v = i % 3, L = this.lists[v], n = cnt[v]; if (n >= this.max) continue; cnt[v]++; const e = R.r[i]; L.a.array.set([R.x[i], R.y[i] - R.s[i] * 0.12, R.z[i], R.s[i]], n * 4); L.b.array.set([e * 6.28, 0.7 + (e * 37 % 1) * 0.5, 0.7 + (e * 91 % 1) * 0.6, this.view.shadeTerr(R.x[i], R.z[i])], n * 4); }
    for (let v = 0; v < 3; v++) { const L = this.lists[v]; L.g.instanceCount = cnt[v]; L.a.needsUpdate = L.b.needsUpdate = true; }
  }
}
