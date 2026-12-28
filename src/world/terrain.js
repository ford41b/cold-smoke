// The mountain on the GPU: one instanced grid patch, distance-based detail down to
// 6 cm under the board, and the snow shader.
import * as THREE from 'three/webgpu';
import { Fn, attribute, varying, texture, textureLoad, ivec2, vec2, vec3, vec4, float, int, uniform, If, mix, floor, fract, saturate, smoothstep, max, min, abs, dot, normalize, length, sqrt, exp, exp2, log2, pow, cameraPosition, positionGeometry, sin, cos, clamp, reflect, step, Discard } from 'three/tsl';
import { env, ambient, air, cloudShade, cloudTex, skyAt, lamp, hash21, loadTex, hg } from './env.js';
import { MAP } from '../sim/layout.js';

export const tex = { grain: new THREE.Texture(), windy: new THREE.Texture(), rock: new THREE.Texture(), rockN: new THREE.Texture() };
export const pixelAngle = uniform(0.0015); // radians per pixel, set by the camera

export class TerrainView {
  constructor(mtn, tracks, shadows) {
    this.mtn = mtn; const { nx, nz } = MAP, H = mtn.H;
    const ht = this.heightTex = new THREE.DataTexture(H, nx, nz, THREE.RedFormat, THREE.FloatType); ht.minFilter = ht.magFilter = THREE.NearestFilter; ht.needsUpdate = true;
    // normals + rock + openness, 1 m, mipmapped
    const S4 = mtn.data.SN, M4 = mtn.data.SM, low = new Float32Array(S4 * M4), tmp = new Float32Array(S4 * M4);
    for (let j = 0; j < M4; j++) for (let i = 0; i < S4; i++) low[j * S4 + i] = H[(j * 4 + 2) * nx + i * 4 + 2];
    for (let k = 0; k < 2; k++) { for (let j = 0; j < M4; j++) for (let i = 0; i < S4; i++) { let s = 0; for (let q = -3; q <= 3; q++) s += low[j * S4 + Math.min(S4 - 1, Math.max(0, i + q))]; tmp[j * S4 + i] = s / 7; } for (let j = 0; j < M4; j++) for (let i = 0; i < S4; i++) { let s = 0; for (let q = -3; q <= 3; q++) s += tmp[Math.min(M4 - 1, Math.max(0, j + q)) * S4 + i]; low[j * S4 + i] = s / 7; } }
    const N = new Uint8Array(nx * nz * 4), rock = mtn.data.rock;
    for (let j = 0, p = 0; j < nz; j++) for (let i = 0; i < nx; i++, p++) {
      const l = i ? H[p - 1] : H[p], r = i < nx - 1 ? H[p + 1] : H[p], u = j ? H[p - nx] : H[p], d = j < nz - 1 ? H[p + nx] : H[p], gx = (r - l) * 0.5, gz = (d - u) * 0.5, il = 1 / Math.sqrt(1 + gx * gx + gz * gz), o = p * 4;
      const w = low[Math.min(M4 - 1, j >> 2) * S4 + Math.min(S4 - 1, i >> 2)] - H[p], loc = (l + r + u + d) * 0.25 - H[p];
      N[o] = (-gx * il * 0.5 + 0.5) * 255 + 0.5; N[o + 1] = (-gz * il * 0.5 + 0.5) * 255 + 0.5; N[o + 2] = rock[p] * 17; N[o + 3] = 255 * Math.min(1, Math.max(0.25, 0.94 - w * 0.045 - loc * 0.9));
    }
    const nt = this.normalTex = new THREE.DataTexture(N, nx, nz, THREE.RGBAFormat); nt.minFilter = THREE.LinearMipmapLinearFilter; nt.magFilter = THREE.LinearFilter; nt.generateMipmaps = true; nt.anisotropy = 4; nt.needsUpdate = true;
    const st = this.snowTex = new THREE.DataTexture(mtn.data.snow, S4, M4, THREE.RGBAFormat); st.minFilter = st.magFilter = THREE.LinearFilter; st.needsUpdate = true;
    this.shadeW = nx / 2; this.shadeH = nz / 2; this.shade = new Uint8Array(this.shadeW * this.shadeH * 4).fill(255);
    const sh = this.shadeTex = new THREE.DataTexture(this.shade, this.shadeW, this.shadeH, THREE.RGBAFormat); sh.minFilter = sh.magFilter = THREE.LinearFilter; sh.needsUpdate = true;
    this.cond = { fresh: uniform(0.6), warm: uniform(0), icy: uniform(0) };

    // min/max height pyramid for culling, from 32 m cells up
    this.mm = []; { let w = nx / 32, h = nz / 32, a = new Float32Array(w * h * 2); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { let mn = 1e9, mx = -1e9; for (let z = j * 32; z <= Math.min(nz - 1, j * 32 + 32); z += 2) for (let x = i * 32; x <= Math.min(nx - 1, i * 32 + 32); x += 2) { const v = H[z * nx + x]; if (v < mn) mn = v; if (v > mx) mx = v; } a[(j * w + i) * 2] = mn; a[(j * w + i) * 2 + 1] = mx; } this.mm.push({ w, h, a }); while (w > 2) { const W = w / 2, HH = h / 2, b = new Float32Array(W * HH * 2); for (let j = 0; j < HH; j++) for (let i = 0; i < W; i++) { let mn = 1e9, mx = -1e9; for (const [q, r] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const o = ((j * 2 + r) * w + i * 2 + q) * 2; mn = Math.min(mn, a[o]); mx = Math.max(mx, a[o + 1]); } b[(j * W + i) * 2] = mn; b[(j * W + i) * 2 + 1] = mx; } this.mm.push({ w: W, h: HH, a: b }); w = W; h = HH; a = b; } }

    const Q = 32, g = new THREE.InstancedBufferGeometry(), pos = new Float32Array((Q + 1) * (Q + 1) * 3), idx = [];
    for (let j = 0, p = 0; j <= Q; j++) for (let i = 0; i <= Q; i++) { pos[p++] = i; pos[p++] = 0; pos[p++] = j; }
    for (let j = 0; j < Q; j++) for (let i = 0; i < Q; i++) { const a = j * (Q + 1) + i, b = a + 1, c = a + Q + 1, d = c + 1; if ((i + j) & 1) idx.push(a, c, b, b, c, d); else idx.push(a, c, d, a, d, b); }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); this.maxTiles = 420;
    this.tiles = new THREE.InstancedBufferAttribute(new Float32Array(this.maxTiles * 4), 4); this.tiles.setUsage(THREE.DynamicDrawUsage); g.setAttribute('tile', this.tiles); g.instanceCount = 0;
    this.K = 1.75; this.kU = uniform(this.K); this.minSize = 2;
    this.mesh = new THREE.Mesh(g, this.material(tracks, shadows)); this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false;
    this.fr = new THREE.Frustum(); this.pm = new THREE.Matrix4(); this.box = new THREE.Box3();
  }

  material(tracks, shadows) {
    const m = new THREE.MeshBasicNodeMaterial(), ht = this.heightTex, { nx, nz, ox } = MAP, kU = this.kU;
    const H = (i, j) => textureLoad(ht, ivec2(clamp(i, 0, nx - 1), clamp(j, 0, nz - 1))).r;
    const height = Fn(([p, fine]) => {
      const u = p.x.sub(ox), v = p.y, fi = floor(u), fj = floor(v), a = u.sub(fi), b = v.sub(fj), i = int(fi), j = int(fj), out = float(0).toVar();
      If(fine.greaterThan(0.5), () => {
        const w = (t) => { const t2 = t.mul(t), t3 = t2.mul(t); return [t3.mul(-0.5).add(t2).sub(t.mul(0.5)), t3.mul(1.5).sub(t2.mul(2.5)).add(1), t3.mul(-1.5).add(t2.mul(2)).add(t.mul(0.5)), t3.mul(0.5).sub(t2.mul(0.5))]; };
        const wx = w(a), wz = w(b); let s = null; for (let q = 0; q < 4; q++) { let r = null; for (let k = 0; k < 4; k++) { const e = H(i.add(k - 1), j.add(q - 1)).mul(wx[k]); r = r ? r.add(e) : e; } const e = r.mul(wz[q]); s = s ? s.add(e) : e; } out.assign(s);
      }).Else(() => { out.assign(mix(mix(H(i, j), H(i.add(1), j), a), mix(H(i, j.add(1)), H(i.add(1), j.add(1)), a), b)); });
      return out;
    });
    const tile = attribute('tile', 'vec4');
    const world = Fn(() => {
      const g = positionGeometry.xz, s = tile.z.div(32), p0 = tile.xy.add(g.mul(s)), y0 = tile.w;
      const d = length(vec3(p0.x, y0, p0.y).sub(cameraPosition)), R = tile.z.mul(kU).mul(2), mo = saturate(d.sub(R.mul(0.62)).div(R.mul(0.30)));
      const p = p0.sub(fract(g.mul(0.5)).mul(2).mul(s).mul(mo)), h = height(p, step(s, 0.75)).toVar();
      If(s.lessThan(0.3), () => { h.addAssign(tracks.deform(p, s)); });
      return vec3(p.x, h, p.y);
    })();
    m.positionNode = world; const wp = varying(world, 'vTerrain');
    m.colorNode = this.snow(wp, tracks, shadows);
    return m;
  }

  snow(wp, tracks, shadows) {
    const { nx, nz, ox } = MAP, nT = this.normalTex, sT = this.snowTex, shT = this.shadeTex, C = this.cond;
    return Fn(() => {
      const p = wp.xz, uv = vec2(p.x.sub(ox).add(0.5).div(nx), p.y.add(0.5).div(nz)), V0 = cameraPosition.sub(wp), dist = length(V0).toVar(), V = V0.div(dist);
      const nm = texture(nT, uv), sm = texture(sT, uv), sh = texture(shT, uv);
      const nxz = nm.rg.mul(2).sub(1.0039), ny = sqrt(max(0.02, float(1).sub(dot(nxz, nxz)))), slope = nxz.div(ny).negate().toVar(); // dh/dx, dh/dz
      const steep = float(1).sub(ny);
      const bury = saturate(C.fresh.mul(1.5).sub(0.65));
      const powder = saturate(sm.r.add(bury.mul(0.8))), groom = sm.g.mul(float(1).sub(bury)), crust = sm.b.mul(float(1).sub(bury)), ice = saturate(sm.a.mul(C.icy.add(1)).mul(float(1).sub(bury.mul(0.85)))).toVar();
      const slush = smoothstep(1500, 2500, p.y.add(C.warm.mul(500))).mul(C.warm);

      // ---- surface detail, as slopes ----
      const wd = env.wind, along = vec2(dot(p, wd), dot(p, vec2(wd.y.negate(), wd.x)));
      const wA = texture(tex.windy, along.mul(1 / 11)), wB = texture(tex.windy, along.mul(1 / 2.9).add(0.37)), gA = texture(tex.grain, p.mul(1 / 1.45)), gB = texture(tex.grain, p.mul(1 / 0.31).add(0.21));
      const toW = (s) => vec2(s.x.mul(wd.x).sub(s.y.mul(wd.y)), s.x.mul(wd.y).add(s.y.mul(wd.x)));
      const windAmt = crust.mul(0.95).add(powder.mul(0.34)).add(0.12).mul(float(1).sub(groom.mul(0.85))).mul(float(1).sub(slush.mul(0.6)));
      const s1 = toW(wA.rg.mul(2).sub(1)).mul(0.30).add(toW(wB.rg.mul(2).sub(1)).mul(0.20)).mul(windAmt);
      const near1 = float(1).sub(smoothstep(14, 60, dist)), near0 = float(1).sub(smoothstep(3, 14, dist));
      const s2 = gA.rg.mul(2).sub(1).mul(float(0.34).add(slush.mul(0.35))).mul(near1).add(gB.rg.mul(2).sub(1).mul(0.42).mul(near0));
      const cord = sin(p.x.add(slope.x.mul(p.y).mul(0.02)).mul(6.28318 / 0.24)).mul(groom).mul(float(1).sub(smoothstep(5, 15, dist))).mul(0.10).mul(float(1).sub(C.fresh.mul(0.6)));
      const detail = s1.add(s2).mul(float(1).sub(ice.mul(0.75))).add(vec2(cord, 0));
      // ---- tracks ----
      const tk = tracks.sample(p, dist).toVar(); // xy slope, z depth 0..1, w churn
      const tkFar = tracks.sampleFar(p);
      const churn = tk.w; const dd = detail.mul(float(1).sub(tk.z.mul(0.55))).add(gA.rg.mul(2).sub(1).mul(churn.mul(1.1)));
      slope.addAssign(dd.mul(float(1).add(0)));
      slope.addAssign(tk.xy);
      const N = normalize(vec3(slope.x.negate(), 1, slope.y.negate())), L = env.sunDir;

      // ---- light ----
      const ao = nm.a.mul(mix(1, gA.b.mul(0.5).add(0.72), near1.mul(0.5))).mul(float(1).sub(tk.z.mul(0.30)));
      const nearT = shadows.treeFade(wp), vis = sh.r.mul(mix(sh.g, 1, nearT)).toVar(); const cs = cloudShade(wp); vis.mulAssign(cs);
      vis.mulAssign(shadows.sample(wp)); vis.mulAssign(float(1).sub(tracks.selfShadow(p, L, dist)));
      const ndl = dot(N, L), nf = ny.mul(L.y).add(nxz.x.mul(L.x)).add(nxz.y.mul(L.z));
      const dif = pow(saturate(ndl.add(0.16).div(1.16)), 1.15).mul(smoothstep(-0.05, 0.12, nf));
      const sun = env.sunCol.mul(dif).mul(vis).div(Math.PI);
      const amb = ambient(N).mul(ao);
      const alb = vec3(0.90, 0.915, 0.935).toVar();
      alb.mulAssign(mix(vec3(1), vec3(0.90, 0.935, 0.975), tk.z.mul(0.7)));             // packed snow is a touch darker and bluer
      alb.mulAssign(mix(vec3(1), vec3(0.95, 0.965, 0.985), tkFar.mul(0.9)));
      alb.mulAssign(mix(vec3(1), vec3(0.955, 0.965, 0.98), groom.mul(0.8))); alb.mulAssign(mix(vec3(1), vec3(0.86, 0.90, 0.93), slush.mul(0.8)));
      alb.mulAssign(gA.b.sub(0.45).mul(0.16).mul(near1).add(wA.b.sub(0.5).mul(0.05)).add(1));
      // light that went into the snow and came back out blue
      const scat = vec3(0.10, 0.34, 0.95).mul(exp(abs(ndl.sub(0.02)).mul(-7)).mul(0.055).add(tk.z.mul(0.035))).mul(env.sunCol).mul(sh.r.mul(cs)).div(Math.PI);
      const col = alb.mul(sun.add(amb.mul(vec3(0.93, 0.985, 1.06)))).add(scat).toVar();

      // ---- shine: broad on snow, tight on crust and ice ----
      const HV = normalize(L.add(V)), ndv = max(dot(N, V), 0.03), ndh = saturate(dot(N, HV)), rough = mix(mix(float(0.62), 0.40, crust.mul(0.8).add(slush.mul(0.8)).add(tk.z.mul(0.3)).min(1)), 0.13, ice);
      const a2 = pow(rough, 4), dn = ndh.mul(ndh).mul(a2.sub(1)).add(1), ggx = a2.div(dn.mul(dn).mul(Math.PI)), fr = pow(float(1).sub(saturate(dot(V, HV))), 5).mul(0.96).add(0.04);
      col.addAssign(env.sunCol.mul(ggx.mul(fr).mul(0.25).div(ndv.mul(0.6).add(0.4)).mul(saturate(ndl.mul(4))).mul(vis)).mul(mix(0.75, 1.2, ice)));
      // crystal glints: cells sized to the pixel, each with its own facet, flashing as the eye moves
      const gl = Fn(() => {
        const fw = max(dist.mul(pixelAngle).mul(1.5), 0.004), lv = log2(fw.div(0.004)), l0 = floor(lv), f = fract(lv);
        const one = (l) => { const s = exp2(l).mul(0.004), q = p.div(s), c = floor(q), r = hash21(c), r2 = hash21(c.add(17.3)), o = fract(q).sub(vec2(r, r2).mul(0.5).add(0.25)); const ph = fract(r.mul(7.13).add(dot(V.add(L.mul(0.4)), vec3(r.sub(0.5), r2.sub(0.5), fract(r.mul(9.7)).sub(0.5))).mul(16))); return smoothstep(0.985, 1, ph).mul(smoothstep(0.34, 0.12, length(o))).mul(step(0.55, r2)); };
        const lobe = pow(saturate(dot(normalize(mix(N, vec3(0, 1, 0), 0.4)), HV)), 6).add(0.12);
        return mix(one(l0), one(l0.add(1)), f).mul(lobe).mul(float(1).sub(smoothstep(35, 130, dist)));
      })();
      col.addAssign(env.sunCol.mul(gl.mul(vis).mul(env.sparkle).mul(float(1).sub(slush.mul(0.7))).mul(2.3)));

      // ---- ice ----
      const R = reflect(V.negate(), N), sky = skyAt(normalize(vec3(R.x, max(R.y, 0.02), R.z))), fI = pow(float(1).sub(ndv), 4).mul(0.65).add(0.06);
      const iceC = vec3(0.30, 0.50, 0.60).mul(sun.mul(0.75).add(amb)).mul(gA.b.mul(0.5).add(0.75)).add(sky.mul(fI)).add(env.sunCol.mul(ggx.mul(fr).mul(vis).mul(0.18)));
      col.assign(mix(col, iceC, smoothstep(0.25, 0.8, ice.add(wA.b.sub(0.5).mul(0.7))).mul(0.82)));

      // ---- rock ----
      const rk = nm.b.toVar();
      If(rk.greaterThan(0.02), () => {
        const an = abs(nxz), wx = pow(an.x, 3), wz = pow(an.y, 3), ws = wx.add(wz).add(0.0001), uA = vec2(wp.z, wp.y).mul(1 / 8.5), uB = vec2(wp.x, wp.y).mul(1 / 8.5);
        const cA = texture(tex.rock, uA).rgb, cB = texture(tex.rock, uB).rgb, mA = texture(tex.rock, uA.mul(0.21).add(0.3)).rgb, mB = texture(tex.rock, uB.mul(0.21).add(0.3)).rgb;
        const c = cA.mul(mA).mul(wx).add(cB.mul(mB).mul(wz)).div(ws).mul(3.1), tn = texture(tex.rockN, uA).rg.mul(wx).add(texture(tex.rockN, uB).rg.mul(wz)).div(ws).mul(2).sub(1);
        const Nr = normalize(vec3(nxz.x, ny, nxz.y).add(vec3(tn.x.mul(an.y), tn.y, tn.x.mul(an.x)).mul(0.85)));
        const lum = dot(c, vec3(0.33)), hold = smoothstep(0.42, 0.72, Nr.y.add(wA.b.sub(0.5).mul(0.5)).add(gA.b.sub(0.5).mul(0.25))); // snow caught on ledges
        const lr = c.mul(env.sunCol.mul(saturate(dot(Nr, L))).mul(vis).div(Math.PI).add(ambient(Nr).mul(ao).mul(0.85)));
        const k = smoothstep(0.30, 0.55, rk.add(lum.sub(0.25).mul(0.35)).sub(wB.b.sub(0.5).mul(0.35))).mul(float(1).sub(hold.mul(0.93))).mul(float(1).sub(bury.mul(0.25)));
        col.assign(mix(col, lr, k));
      });

      // ---- spindrift skating over the surface ----
      const sd = texture(cloudTex, vec2(along.x.mul(0.013).sub(env.time.mul(env.windK).mul(0.22)), along.y.mul(0.075))).g.mul(0.65).add(texture(cloudTex, vec2(along.x.mul(0.041).sub(env.time.mul(env.windK).mul(0.55)), along.y.mul(0.21))).g.mul(0.35));
      const drift = smoothstep(0.53, 0.80, sd).mul(env.windK).mul(smoothstep(1750, 2380, wp.y).mul(0.85).add(env.mist.mul(0.6))).mul(saturate(float(1).sub(ndv).mul(1.2))).mul(smoothstep(2, 16, dist)).mul(0.62);
      col.assign(mix(col, env.sunCol.mul(vis.mul(0.30)).mul(hg(dot(V.negate(), L), float(0.35)).mul(5).add(0.45)).add(ambient(vec3(0, 1, 0)).mul(0.95)), drift));

      col.addAssign(lamp(wp, N).mul(alb));
      return vec4(air(col, wp), 1);
    })();
  }

  /** Pick tiles for this view. */
  update(cam) {
    this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.fr.setFromProjectionMatrix(this.pm, cam.coordinateSystem ?? THREE.WebGLCoordinateSystem);
    const a = this.tiles.array, c = cam.position; let n = 0; const K = this.K, minS = this.minSize, H = this.mtn.H, nx = MAP.nx;
    const visit = (x, z, S) => {
      if (n >= this.maxTiles) return; let mn, mx;
      if (S >= 32) { const l = this.mm[Math.min(this.mm.length - 1, Math.log2(S / 32))], i = Math.min(l.w - 1, (x - MAP.ox) / S), j = Math.min(l.h - 1, z / S); mn = l.a[(j * l.w + i) * 2]; mx = l.a[(j * l.w + i) * 2 + 1]; }
      else { const l = this.mm[0], i = Math.floor((x - MAP.ox) / 32), j = Math.floor(z / 32); mn = l.a[(j * l.w + i) * 2]; mx = l.a[(j * l.w + i) * 2 + 1]; if (S <= 8) { const h = H[Math.min(MAP.nz - 1, Math.floor(z + S / 2)) * nx + Math.min(nx - 1, Math.floor(x - MAP.ox + S / 2))]; mn = Math.max(mn, h - S * 1.6); mx = Math.min(mx, h + S * 1.6); } }
      this.box.min.set(x, mn - 1, z); this.box.max.set(x + S, mx + 1, z + S);
      if (!this.fr.intersectsBox(this.box)) return;
      const dx = Math.max(x - c.x, 0, c.x - x - S), dy = Math.max(mn - c.y, 0, c.y - mx), dz = Math.max(z - c.z, 0, c.z - z - S), d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (S > minS && d < S * K) { const h = S / 2; visit(x, z, h); visit(x + h, z, h); visit(x, z + h, h); visit(x + h, z + h, h); return; }
      const o = n++ * 4; a[o] = x; a[o + 1] = z; a[o + 2] = S; a[o + 3] = (mn + mx) / 2;
    };
    for (let j = 0; j < 3; j++) for (let i = 0; i < 2; i++) visit(MAP.ox + i * 1024, j * 1024, 1024);
    this.mesh.geometry.instanceCount = n; this.tiles.needsUpdate = true; this.count = n;
  }

  /** Long mountain and tree shadows for a fixed sun, at 2 m. */
  bakeShade(sun) {
    const { nx, nz } = MAP, H = this.mtn.H, W = this.shadeW, HH = this.shadeH, out = this.shade, hl = Math.hypot(sun.x, sun.z) || 1e-3, dx = sun.x / hl, dz = sun.z / hl, tan = sun.y / hl;
    const LW = nx / 4, LH = nz / 4, low = new Float32Array(LW * LH), steps = []; for (let s = 5; s < 1100; s *= 1.17) steps.push(s);
    for (let j = 0; j < LH; j++) for (let i = 0; i < LW; i++) { const x = i * 4 + 2, z = j * 4 + 2, h = H[z * nx + x] + 0.6; let m = -1; for (let k = 0; k < steps.length; k++) { const s = steps[k], X = x + dx * s, Z = z + dz * s; if (X < 0 || Z < 0 || X >= nx || Z >= nz) break; const q = (H[(Z | 0) * nx + (X | 0)] - h) / s - tan; if (q > m) m = q; } const v = (0.022 - m) / 0.05; low[j * LW + i] = v < 0 ? 0 : v > 1 ? 1 : v; }
    for (let j = 0, p = 0; j < HH; j++) for (let i = 0; i < W; i++, p++) { const u = Math.min(LW - 1.01, Math.max(0, i / 2 - 0.25)), v = Math.min(LH - 1.01, Math.max(0, j / 2 - 0.25)), a = u | 0, b = v | 0, s = u - a, t = v - b, o = b * LW + a; out[p * 4] = 255 * ((low[o] * (1 - s) + low[o + 1] * s) * (1 - t) + (low[o + LW] * (1 - s) + low[o + LW + 1] * s) * t); out[p * 4 + 1] = 255; }
    const T = this.mtn.data.trees, tl = Math.max(tan, 0.09);
    for (let k = 0; k < T.n; k++) { const ht = 13 * T.s[k], len = Math.min(90, ht / tl), rad = 2.0 * T.s[k]; for (let s = 0; s < len; s += 1.2) { const f = s / len, w = rad * (1 - f) + 0.35, cx = (T.x[k] - MAP.ox - dx * s) / 2, cz = (T.z[k] - dz * s) / 2, r = w / 2 + 0.6, gy = T.y[k] + ht * f; const hx = Math.round(cx * 2), hz = Math.round(cz * 2); if (hx < 0 || hz < 0 || hx >= nx || hz >= nz) break; if (Math.abs(H[hz * nx + hx] - (T.y[k] + 0) - 0) > 60) break; for (let z = Math.floor(cz - r); z <= cz + r; z++) for (let x = Math.floor(cx - r); x <= cx + r; x++) { if (x < 0 || z < 0 || x >= W || z >= HH) continue; const d = Math.hypot(x + 0.5 - cx, z + 0.5 - cz); const c = Math.min(1, Math.max(0, r - d)) * 0.62 * (1 - f * 0.35), o = (z * W + x) * 4 + 1; out[o] *= 1 - c * 0.55; } } }
    this.shadeTex.needsUpdate = true;
  }
  shadeTerr(x, z) { const i = Math.min(this.shadeW - 1, Math.max(0, Math.floor((x - MAP.ox) / 2))), j = Math.min(this.shadeH - 1, Math.max(0, Math.floor(z / 2))); return this.shade[(j * this.shadeW + i) * 4] / 255; }
  shadeAt(x, z) { const i = Math.floor((x - MAP.ox) / 2), j = Math.floor(z / 2); if (i < 0 || j < 0 || i >= this.shadeW || j >= this.shadeH) return 1; const o = (j * this.shadeW + i) * 4; return this.shade[o] * this.shade[o + 1] / 65025; }
}

/** Everything beyond the playable map. */
export function farMesh(mtn) {
  const F = mtn.meta.far, n = F.n, h = mtn.data.far, N = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const p = j * n + i, gx = (h[j * n + Math.min(n - 1, i + 1)] - h[j * n + Math.max(0, i - 1)]) / 64, gz = (h[Math.min(n - 1, j + 1) * n + i] - h[Math.max(0, j - 1) * n + i]) / 64, il = 1 / Math.sqrt(1 + gx * gx + gz * gz), w = (h[j * n + Math.max(0, i - 3)] + h[j * n + Math.min(n - 1, i + 3)] + h[Math.max(0, j - 3) * n + i] + h[Math.min(n - 1, j + 3) * n + i]) / 4 - h[p]; N[p * 4] = (-gx * il * 0.5 + 0.5) * 255; N[p * 4 + 1] = (-gz * il * 0.5 + 0.5) * 255; N[p * 4 + 2] = Math.min(255, h[p] / 14); N[p * 4 + 3] = 255 * Math.min(1, Math.max(0.35, 0.9 - w * 0.004)); }
  const t = new THREE.DataTexture(N, n, n, THREE.RGBAFormat); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  const S = 2, m = n / S, pos = new Float32Array(m * m * 3), idx = [], inside = (x, z) => x > -1000 && x < 1000 && z > 30 && z < 3040;
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const x = F.ox + i * S * F.cell, z = F.oz + j * S * F.cell, p = (j * m + i) * 3; pos[p] = x; pos[p + 1] = h[j * S * n + i * S] - (x > -1090 && x < 1090 && z > -66 && z < 3138 ? 24 : 0); pos[p + 2] = z; }
  for (let j = 0; j < m - 1; j++) for (let i = 0; i < m - 1; i++) { const a = j * m + i, x = F.ox + i * 64, z = F.oz + j * 64; if (inside(x, z) && inside(x + 64, z + 64)) continue; idx.push(a, a + m, a + 1, a + 1, a + m, a + m + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
  const mat = new THREE.MeshBasicNodeMaterial(), wp = varying(positionGeometry, 'vFar');
  mat.colorNode = Fn(() => {
    const uv = wp.xz.sub(vec2(F.ox, F.oz)).div(F.cell).add(0.5).div(n), nm = texture(t, uv), d1 = texture(tex.windy, wp.xz.mul(1 / 900)), d2 = texture(tex.windy, wp.zx.mul(1 / 260)), d3 = texture(tex.rockN, wp.xz.mul(1 / 420));
    const nxz = nm.rg.mul(2).sub(1.0039), ny = sqrt(max(0.05, float(1).sub(dot(nxz, nxz)))), sl = float(1).sub(ny);
    const k = smoothstep(0.03, 0.3, sl).mul(0.90), N1 = normalize(vec3(nxz.x, ny, nxz.y).add(vec3(d1.r.sub(0.5).add(d3.r.sub(0.5)), 0, d1.g.sub(0.5).add(d3.g.sub(0.5))).mul(k)).add(vec3(d2.r.sub(0.5), 0, d2.g.sub(0.5)).mul(k.mul(0.7))));
    const L = env.sunDir, dif = saturate(dot(N1, L).add(0.1).div(1.1)).mul(smoothstep(-0.1, 0.15, dot(vec3(nxz.x, ny, nxz.y), L))), vis = cloudShade(wp);
    const light = env.sunCol.mul(dif).mul(vis).div(Math.PI).add(ambient(N1).mul(nm.a));
    const rock = smoothstep(0.24, 0.40, sl.add(d2.b.sub(0.5).mul(0.55)).add(d1.b.sub(0.5).mul(0.3)));
    const c1 = texture(cloudTex, wp.xz.mul(1 / 6100)), c2 = texture(cloudTex, vec2(wp.x.mul(0.8).sub(wp.z.mul(0.6)), wp.x.mul(0.6).add(wp.z.mul(0.8))).mul(1 / 1450)), patchy = c1.r.mul(0.55).add(c2.b.mul(0.45));
    const wood = float(1).sub(smoothstep(1560, 1980, wp.y.add(c2.r.sub(0.5).mul(500)))).mul(smoothstep(0.40, 0.50, patchy)).mul(smoothstep(0.55, 0.30, sl));
    const alb = mix(mix(vec3(0.88, 0.90, 0.93), texture(tex.rock, wp.xz.mul(1 / 170)).rgb.mul(1.2), rock), vec3(0.050, 0.068, 0.070).mul(d3.b.mul(0.5).add(0.7)), wood.mul(0.90));
    return vec4(air(alb.mul(light), wp), 1);
  })();
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; return mesh;
}
export const loadTerrainTextures = (base) => Promise.all([loadTex(tex.grain, base + 'tex/snow_grain.webp', false, 4), loadTex(tex.windy, base + 'tex/snow_wind.webp', false, 4), loadTex(tex.rock, base + 'tex/rock.webp', true, 4), loadTex(tex.rockN, base + 'tex/rock_n.webp', false, 2), loadTex(cloudTex, base + 'tex/cloud.webp')]);
