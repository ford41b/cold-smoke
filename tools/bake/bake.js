// Sculpts the mountain offline and writes public/mtn/*.  Run: npm run bake
import fs from 'node:fs'; import zlib from 'node:zlib'; import path from 'node:path';
import { MAP, RIDGES as RIDGES0, LINES as LINES0, GULLY as GULLY0, FALL, LODGE, CABIN, KICKER, CAVE, LIFT, HITS, ROADS as ROADS0, PISTES as PISTES0, LANES as LANES0, PILLOWS, RAILS, ARCH, SPOTS, CLIFFS, FINS } from '../../src/sim/layout.js';
import { fbm, gnoise as vnoise, smooth, sat, lerp, rng, clamp } from '../../src/core/dmath.js';
import { HeightField } from '../../src/sim/terrain.js';
const OUT = path.resolve('public/mtn'); fs.mkdirSync(OUT, { recursive: true });
const NX = MAP.nx, NZ = MAP.nz, t0 = Date.now(), say = (m) => console.log(((Date.now() - t0) / 1000).toFixed(1) + 's', m);

// round the corners off every hand-placed line
const spline = (l, n = 6) => { const o = []; for (let i = 0; i < l.length - 1; i++) { const a = l[Math.max(0, i - 1)], b = l[i], c = l[i + 1], d = l[Math.min(l.length - 1, i + 2)]; for (let k = 0; k < n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t; o.push(b.map((_, q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t3))); } } o.push(l[l.length - 1]); return o; };
const [RIDGES, LINES, ROADS, PISTES, LANES] = [RIDGES0, LINES0, ROADS0, PISTES0, LANES0].map((s) => s.map((l) => spline(l, 5))), GULLY = spline(GULLY0, 8);
// ---- grids -----------------------------------------------------------------
class Grid { constructor(nx, nz, cell, ox, oz) { Object.assign(this, { nx, nz, cell, ox, oz }); this.d = new Float32Array(nx * nz); }
  at(x, z) { // smooth lookup
    let u = (x - this.ox) / this.cell, v = (z - this.oz) / this.cell; u = clamp(u, 0, this.nx - 1.001); v = clamp(v, 0, this.nz - 1.001);
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, p = j * this.nx + i, d = this.d;
    return (d[p] * (1 - a) + d[p + 1] * a) * (1 - b) + (d[p + this.nx] * (1 - a) + d[p + this.nx + 1] * a) * b; } }
function blur(src, nx, nz, r, passes = 2) { // box blur, repeated
  let a = src.slice(), b = new Float32Array(src.length); r = Math.max(1, Math.round(r));
  for (let k = 0; k < passes; k++) {
    for (let z = 0; z < nz; z++) { let s = 0, o = z * nx; for (let i = -r; i <= r; i++) s += a[o + clamp(i, 0, nx - 1)]; for (let x = 0; x < nx; x++) { b[o + x] = s / (2 * r + 1); s += a[o + Math.min(nx - 1, x + r + 1)] - a[o + Math.max(0, x - r)]; } }
    for (let x = 0; x < nx; x++) { let s = 0; for (let i = -r; i <= r; i++) s += b[clamp(i, 0, nz - 1) * nx + x]; for (let z = 0; z < nz; z++) { a[z * nx + x] = s / (2 * r + 1); s += b[Math.min(nz - 1, z + r + 1) * nx + x] - b[Math.max(0, z - r) * nx + x]; } }
  }
  return a;
}
function segDist(line, x, z) { let best = 1e18, bt = 0, bw = 0, side = 0; for (let i = 0; i < line.length - 1; i++) { const a = line[i], b = line[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], t = sat(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)), ex = x - a[0] - dx * t, ez = z - a[1] - dz * t, d = ex * ex + ez * ez; if (d < best) { best = d; bt = i + t; bw = lerp(a[2] || 0, b[2] || 0, t); side = ex * dz - ez * dx > 0 ? 1 : -1; } } return { d: Math.sqrt(best), t: bt, w: bw, side }; }

// ---- 1. surrounding range (coarse, 16 km) and the massif from its skeleton -----
const FN = 512, FC = 32, FO = -8192, FZ = -6656; // far map origin: z from -6656 to 9728
function farBase(x, z) {
  const wx = x + 700 * fbm(x / 3000, z / 3000, 3, 91), wz = z + 700 * fbm(x / 3000 + 9, z / 3000, 3, 92);
  let r = 0, a = 1, n = 0, f = 1 / 3600; for (let i = 0; i < 7; i++) { const v = 1 - Math.abs(vnoise(wx * f + i * 7.3, wz * f, 40 + i)); r += a * v * v * (i ? 0.35 + 0.65 * sat(r / n * 1.3) : 1); n += a; a *= 0.47; f *= 2.07; }
  r /= n;
  const valley = smooth(500, 4200, Math.abs(z - 4900 - 600 * Math.sin(x / 2300)));       // the long valley below
  const h = lerp(980, 1150 + 1750 * Math.pow(r, 1.5) * (0.75 + 0.5 * fbm(x / 6000, z / 6000, 2, 93)), valley) + 1150 * smooth(0.45, 0.9, r) * valley * 0.55;
  return h;
}
const CS = 8, CX = 256 + 64, CZ = 384 + 64, cg = new Grid(CX, CZ, CS, -1024 - 256, -256), fixed = new Uint8Array(CX * CZ);
{
  const put = (x, z, h) => { const i = Math.round((x - cg.ox) / CS), j = Math.round((z - cg.oz) / CS); if (i < 0 || j < 0 || i >= CX || j >= CZ) return; cg.d[j * CX + i] = h; fixed[j * CX + i] = 1; };
  for (let j = 0; j < CZ; j++) for (let i = 0; i < CX; i++) { const x = cg.ox + i * CS, z = cg.oz + j * CS; cg.d[j * CX + i] = 1900 - 0.4 * z; if (i === 0 || j === 0 || i === CX - 1 || j === CZ - 1) { put(x, z, lerp(farBase(x, z), 2215 - z * 0.27, z < 0 ? 0.6 : 0.9)); } }
  for (const l of [...LINES, ...RIDGES]) for (let k = 0; k < l.length - 1; k++) { const a = l[k], b = l[k + 1], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4); for (let s = 0; s <= n; s++) put(lerp(a[0], b[0], s / n), lerp(a[1], b[1], s / n), lerp(a[2], b[2], s / n)); }
  for (let it = 0; it < 2600; it++) { const w = 1.92; for (let c = 0; c < 2; c++) for (let j = 1; j < CZ - 1; j++) for (let i = 1 + ((j + c) & 1), p = j * CX + i; i < CX - 1; i += 2, p += 2) if (!fixed[p]) cg.d[p] += w * ((cg.d[p - 1] + cg.d[p + 1] + cg.d[p - CX] + cg.d[p + CX]) * 0.25 - cg.d[p]); }
  cg.d = blur(cg.d, CX, CZ, 2, 2);
}
say('skeleton');

// ---- 2. rock: fins, bands, ridged detail at 4 m, then rain -------------------
const EN = NX / 4, EM = NZ / 4, R4 = new Float32Array(EN * EM), base4 = new Float32Array(EN * EM);
const cgH = new HeightField(cg.d, CX, CZ, CS, cg.ox, cg.oz), T0 = { h: 0, gx: 0, gz: 0 };
const teethMask = (x, z) => smooth(300, 370, x) * (1 - smooth(840, 930, x)) * smooth(225, 275, z) * (1 - smooth(560, 700, z + 40 * vnoise(x / 60, 3, 4)));
function rockDetail(x, z, h, slope) {
  const wx = x + 14 * fbm(x / 70, z / 70, 3, 11), wz = z + 14 * fbm(x / 70 + 5, z / 70, 3, 12);
  let r = 0, a = 1, f = 1 / 150; for (let i = 0; i < 5; i++) { r += a * (1 - 2 * Math.abs(vnoise(wx * f, wz * f * 0.7, 20 + i))); a *= 0.5; f *= 2.1; }
  const steep = smooth(0.45, 1.0, slope);
  let o = r * lerp(2.2, 13, steep) + 5.5 * fbm(x / 160, z / 160, 3, 31) * (1 - steep);
  // benches and breakovers down the fall line, draws and spurs across it
  const quiet = smooth(40, 150, Math.abs(x + 45)) * smooth(300, 420, z) + (z > 420 ? 0.45 : 0), body = Math.min(1, quiet) * smooth(330, 480, z) * (1 - smooth(2750, 2950, z));
  o += body * (15 * vnoise(x / 430 + 3, z / 235, 33) + 13 * vnoise(x / 175 + 0.25 * vnoise(z / 200, 3, 36), z / 560, 34) + 4 * vnoise(x / 75, z / 130, 35));
  const tm = teethMask(x, z);
  if (tm > 0) {
    const w = x + 15 * vnoise(z / 95, x / 300, 51) + 7 * vnoise(z / 31, x / 90, 52); let fin = 0;
    for (const [fx, fw, fh, z0, z1] of FINS) { const u = Math.abs(w - fx) / (fw * (1 + 0.35 * vnoise(z / 40, fx, 57))); if (u < 1.6) { const e = smooth(z0 - 26, z0 + 22, z) * (1 - smooth(z1 - 120, z1 + 20, z)); const notch = 1 - 0.55 * smooth(0.25, 0.6, vnoise(z / 52, fx, 58)); fin = Math.max(fin, fh * e * notch * Math.pow(Math.max(0, 1 - u / 1.6), 1.15) * 1.25); } }
    o += tm * (fin - 7);
    const band = 11; const q = (h + o + 7 * vnoise(x / 45, z / 45, 55)) / 58, bq = q - Math.floor(q); o += tm * band * (smooth(0.38, 0.52, bq) - bq) * smooth(0.15, 0.5, vnoise(x / 80, z / 200, 56) + 0.35);
  }
  return o;
}
for (let j = 0; j < EM; j++) for (let i = 0; i < EN; i++) { const x = MAP.ox + i * 4, z = j * 4; cgH.sample(x, z, T0); base4[j * EN + i] = T0.h; const s = Math.hypot(T0.gx, T0.gz); R4[j * EN + i] = T0.h + rockDetail(x, z, T0.h, s); }
say('rock');
{ // rain on an 8 m copy: broad gullies and spurs, not rills
  const W = NX / 8, M = NZ / 8, E = new Float32Array(W * M); for (let j = 0; j < M; j++) for (let i = 0; i < W; i++) E[j * W + i] = (R4[j * 2 * EN + i * 2] + R4[j * 2 * EN + i * 2 + 1] + R4[(j * 2 + 1) * EN + i * 2] + R4[(j * 2 + 1) * EN + i * 2 + 1]) / 4;
  const E0 = E.slice(), r = rng(4242), bil = (x, y) => { const i = x | 0, j = y | 0, a = x - i, b = y - j, p = j * W + i; return [E[p] * (1 - a) * (1 - b) + E[p + 1] * a * (1 - b) + E[p + W] * (1 - a) * b + E[p + W + 1] * a * b, (E[p + 1] - E[p]) * (1 - b) + (E[p + W + 1] - E[p + W]) * b, (E[p + W] - E[p]) * (1 - a) + (E[p + W + 1] - E[p + 1]) * a]; };
  for (let n = 0; n < 46000; n++) {
    let x = 1 + r() * (W - 3), y = 1 + r() * (M - 3), dx = 0, dy = 0, v = 1, w = 1, sed = 0;
    for (let k = 0; k < 60; k++) {
      const [h, gx, gy] = bil(x, y); dx = dx * 0.35 - gx * 0.65; dy = dy * 0.35 - gy * 0.65; const l = Math.hypot(dx, dy); if (l < 1e-5) break; dx /= l; dy /= l;
      const nx = x + dx, ny = y + dy; if (nx < 1 || ny < 1 || nx > W - 3 || ny > M - 3) break;
      const dh = bil(nx, ny)[0] - h, cap = Math.max(-dh, 0.05) * v * w * 1.6, i = x | 0, j = y | 0, a = x - i, b = y - j, p = j * W + i;
      let q; if (dh > 0 || sed > cap) { q = dh > 0 ? Math.min(dh, sed) : (sed - cap) * 0.3; sed -= q; } else { q = -Math.min((cap - sed) * 0.10, -dh * 0.5); sed -= q; }
      E[p] += q * (1 - a) * (1 - b); E[p + 1] += q * a * (1 - b); E[p + W] += q * (1 - a) * b; E[p + W + 1] += q * a * b; v = Math.min(3, v * 0.96 - dh * 0.03); if (v < 0.1) v = 0.1; w *= 0.985; x = nx; y = ny;
    }
  }
  const D = new Float32Array(W * M); for (let p = 0; p < D.length; p++) D[p] = clamp(E[p] - E0[p], -9, 6); const Db = blur(D, W, M, 1, 2), dh = new HeightField(Db, W, M, 8, MAP.ox, 0);
  for (let j = 0, p = 0; j < EM; j++) for (let i = 0; i < EN; i++, p++) R4[p] += dh.height(MAP.ox + i * 4, j * 4) * 1.15;
}
say('erosion');

// ---- 3. full resolution: rock, then snow lying on it ----------------------------
const N = NX * NZ, rock = new Float32Array(N), r4h = new HeightField(R4, EN, EM, 4, MAP.ox, 0), b4h = new HeightField(base4, EN, EM, 4, MAP.ox, 0);
for (let j = 0, p = 0; j < NZ; j++) for (let i = 0; i < NX; i++, p++) {
  const x = MAP.ox + i, z = j; r4h.sample(x, z, T0); const s = Math.hypot(T0.gx, T0.gz), st = smooth(0.7, 1.4, s);
  rock[p] = T0.h + (st > 0 ? st * (2.6 * (1 - 2 * Math.abs(vnoise(x / 11 + z / 40, z / 9, 61))) + 1.1 * vnoise(x / 3.7, z / 3.1, 62)) : 0) + 0.25 * vnoise(x / 6, z / 6, 63);
}
const fine = blur(rock, NX, NZ, 3, 3), soft = blur(rock, NX, NZ, 9, 3); let H = new Float32Array(N);
for (let j = 1; j < NZ - 1; j++) for (let i = 0, p = j * NX; i < NX; i++, p++) { const gx = (soft[p + 1] - soft[p - 1]) * 0.5, gz = (soft[p + NX] - soft[p - NX]) * 0.5; H[p] = lerp(soft[p], fine[p], smooth(0.62, 0.95, Math.sqrt(gx * gx + gz * gz))) + 0.22 * vnoise(i / 17, j / 23, 65) + 0.10 * vnoise(i / 7, j / 9, 66); }
H.copyWithin(0, NX, NX * 2); H.copyWithin(N - NX, N - NX * 2, N - NX); const wide = blur(rock, NX, NZ, 22, 2);
const slopeOf = (A, p) => { const gx = (A[p + 1] - A[p - 1]) * 0.5, gz = (A[p + NX] - A[p - NX]) * 0.5; return Math.sqrt(gx * gx + gz * gz); };
const rockM = new Float32Array(N), load = new Float32Array(N);
for (let j = 1; j < NZ - 1; j++) for (let i = 1, p = j * NX + 1; i < NX - 1; i++, p++) {
  const s = slopeOf(H, p), sh = smooth(1.02, 1.42, s + 0.12 * vnoise(i / 13, j / 13, 71));
  const up = H[Math.max(0, j - 26) * NX + i] - H[p], fill = clamp((wide[p] - H[p]) * 0.35, 0, 2.2); // hollows fill, lee slopes load
  load[p] = sat(fill * 0.6 + smooth(9, 24, up) * 0.6);
  rockM[p] = sat(Math.max(sh, smooth(0.35, 1.4, rock[p] - H[p] - fill - 0.7)));
  H[p] += fill + 0.8;
}
for (let p = 0; p < N; p++) if (rockM[p] > 0) H[p] = lerp(H[p], Math.max(H[p] - 0.4, rock[p] + 0.2), rockM[p]);
say('snow');

// ---- 4. sculpted features -----------------------------------------------------------
const idx = (x, z) => clamp(Math.round(z), 0, NZ - 1) * NX + clamp(Math.round(x - MAP.ox), 0, NX - 1);
const each = (x0, x1, z0, z1, fn) => { for (let z = Math.max(1, Math.floor(z0)); z <= Math.min(NZ - 2, Math.ceil(z1)); z++) for (let x = Math.max(MAP.ox + 1, Math.floor(x0)); x <= Math.min(MAP.ox + NX - 2, Math.ceil(x1)); x++) fn(x, z, z * NX + x - MAP.ox); };
const calm = (mask, rad, amt = 1) => { const B = blur(H, NX, NZ, rad, 2); for (let p = 0; p < N; p++) if (mask[p] > 0) H[p] = lerp(H[p], B[p], mask[p] * amt); };
// riding surfaces: smooth pistes, lanes, the shoulder and bowl floor
{ const m = new Float32Array(N); const path = (l, soft) => { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const q of l) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); z0 = Math.min(z0, q[1]); z1 = Math.max(z1, q[1]); } const mw = Math.max(...l.map(q => q[2])) + soft + 6; each(x0 - mw, x1 + mw, z0 - mw, z1 + mw, (x, z, p) => { const s = segDist(l, x, z); m[p] = Math.max(m[p], 1 - smooth(s.w * 0.75, s.w + soft, s.d)); }); };
  for (const l of PISTES) path(l, 14); for (const l of LANES) path(l, 9);
  path([[-60, 100, 34], [-56, 180, 36], [-50, 310, 34]], 18); path([[-45, 330, 120], [-20, 700, 130], [0, 1020, 90]], 90);
  calm(m, 7, 0.92); globalThis.calmMask = m; }
// roads: a level bench cut into the slope
const roadM = new Float32Array(N);
for (const l of ROADS) { const src = H.slice(); const xs = l.map(q => q[0]); each(Math.min(...xs) - 8, Math.max(...xs) + 8, Math.min(...l.map(q => q[1])) - 26, Math.max(...l.map(q => q[1])) + 26, (x, z, p) => { const s = segDist(l, x, z); if (s.d > 22) return; let zc = z; { const a = l[Math.min(l.length - 2, Math.floor(s.t))], b = l[Math.min(l.length - 1, Math.floor(s.t) + 1)], t = s.t - Math.floor(s.t); zc = lerp(a[1], b[1], t); } const hc = src[idx(x, zc)] - 0.6, end = smooth(xs[0] - 6, xs[0] + 30, x) * (1 - smooth(xs[xs.length - 1] - 30, xs[xs.length - 1] + 6, x)); const dz = z - zc; const w = dz < 0 ? 1 - smooth(3.5, 9, -dz) : 1 - smooth(4.2, 7.5, dz); H[p] = lerp(H[p], hc - dz * 0.02, w * end); roadM[p] = Math.max(roadM[p], w * end); }); }
// gully: a half-pipe following the creek
{ const src = H.slice(), floor = blur(H, NX, NZ, 16, 2); let x0 = -140, x1 = 200;
  each(x0, x1, GULLY[0][1] - 40, GULLY[GULLY.length - 1][1] + 40, (x, z, p) => { const s = segDist(GULLY, x, z); if (s.d > 46) return; const ends = smooth(GULLY[0][1] - 20, GULLY[0][1] + 110, z) * (1 - smooth(2330, 2425, z)); const W = 19 + 4 * vnoise(z / 60, 1, 81), D = 10.5 + 2.2 * vnoise(z / 70, 2, 82); const u = s.d / W; let prof; if (u < 1) prof = -D + D * (1 - Math.sqrt(Math.max(0, 1 - Math.pow(u, 2.3)))) * 1.0; else prof = 1.2 * (1 - smooth(1, 1.9, u)); const b = 1 - smooth(W * 1.0, W * 2.1, s.d); H[p] = lerp(src[p], floor[p], b * ends) + prof * ends; }); H = (() => { const m = new Float32Array(N); each(-140, 200, 1060, 2440, (x, z, p) => { m[p] = 1 - smooth(24, 34, segDist(GULLY, x, z).d); }); calm(m, 2, 1); return H; })();
  // the frozen waterfall: everything downstream of it sits lower, fading out
  each(-60, 120, FALL.z - 40, FALL.z + 260, (x, z, p) => { const s = segDist(GULLY, x, z), wm = 1 - smooth(15, 27, s.d), dz = z - FALL.z; const cut = dz < 0 ? 0 : (FALL.h * 0.62 * smooth(0, 2.2, dz) + FALL.h * 0.38 * smooth(2, 26, dz)) * (1 - smooth(26, 250, dz)); const lip = dz < 0 ? 0.9 * smooth(-16, 0, dz) : 0; H[p] += (lip - cut) * wm; }); }
// rock steps
for (const [hx, hz, drop, w] of CLIFFS) { const s0 = hx * 7 + hz; each(hx - w * 2, hx + w * 2, hz - 34, hz + 60, (x, z, p) => { const v = Math.abs(x - hx) / w + 0.3 * vnoise(x / 6, z / 9, s0), side = 1 - smooth(0.6, 1.25, v), u = z - hz + 3.5 * vnoise(x / 8, 3, s0) + 1.4 * vnoise(x / 2.7, 7, s0) - 5 * (v - 0.4) ** 2; const up = 0.45, h = u < 0 ? drop * up * smooth(-30, -1, u) : lerp(drop * up, -drop * (1 - up), smooth(0, 1.5 + drop * 0.16, u)) * (1 - smooth(9, 56, u)); H[p] += h * side; if (u > -0.8 && u < 3.2) rockM[p] = Math.max(rockM[p], side > 0.35 ? 1 : 0); }); }
// hits: ramps with a clean lip and room to land
for (const [hx, hz, hh, L, w, kind] of HITS) {
  const p0 = idx(hx, hz); let gx = 0, gz = 0; for (let k = -6; k <= 6; k++) { gx += (H[idx(hx + 6, hz + k)] - H[idx(hx - 6, hz + k)]) / 12 / 13; gz += (H[idx(hx + k, hz + 6)] - H[idx(hx + k, hz - 6)]) / 12 / 13; }
  let dx = -gx, dz = -gz; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; const rad = L * 3 + w;
  each(hx - rad, hx + rad, hz - rad, hz + rad, (x, z, p) => {
    const ex = x - hx, ez = z - hz, u = ex * dx + ez * dz, v = Math.abs(ex * dz - ez * dx), side = 1 - smooth(w * 0.55, w * 1.1, v + 1.2 * vnoise(u / 5, v / 5, p0 & 255));
    if (side <= 0) return; let h = 0;
    if (kind === 'roller') h = hh * Math.exp(-((u / (L * 0.62)) ** 2)) - 0.25 * hh * Math.exp(-(((u - L * 1.7) / (L * 0.8)) ** 2)) - 0.2 * hh * Math.exp(-(((u + L * 1.6) / (L * 0.8)) ** 2));
    else { if (u <= 0 && u > -L * 1.7) { const t = sat(1 + u / L); h = hh * Math.pow(t, 1.9) - 0.12 * hh * Math.exp(-(((u + L * 1.15) / (L * 0.35)) ** 2)); } else if (u > 0) h = lerp(hh, -hh * 0.55, smooth(0, 2.4, u)) * (1 - smooth(5, L * 2.6, u)); }
    H[p] += h * side;
  });
}
// The Ninety
{ const K = KICKER; each(K.x - 40, K.x + 40, K.z - 100, K.z + 90, (x, z, p) => { const u = z - K.z, side = 1 - smooth(K.w, K.w + 15, Math.abs(x - K.x)); const mass = u < 0 ? 9 * smooth(-95, -6, u) : 9 * (1 - smooth(0, 74, u)); const near = 1 - smooth(K.w * 0.62, K.w * 0.62 + 2.2, Math.abs(x - K.x)); let k = 0; if (u <= 0 && u > -K.L) k = K.h * Math.pow(1 + u / K.L, 2.0); else if (u > 0 && u < 9) k = lerp(K.h, -1.6, smooth(0, 1.6, u)) * (1 - smooth(3, 9, u)); H[p] += mass * side + k * near; }); }
// lodge and cabin: a drift up the back, the roof itself, a drop off the front
function building(B, eave, ridgeH, drift) { const half = B.w / 2, zb = B.z - B.l / 2, ze = B.z + B.l / 2, hb = H[idx(B.x, zb)], src = H.slice(), sl = 0.10;
  each(B.x - half - 14, B.x + half + 14, zb - drift, ze + 16, (x, z, p) => { const ax = Math.abs(x - B.x), roof = hb + eave - (z - zb) * sl + ridgeH * (1 - ax / half);
    if (ax <= half && z >= zb && z <= ze) H[p] = roof; else if (z < zb && ax < half + 8) { const t = smooth(-drift, 0, z - zb), w = 1 - smooth(half - 1, half + 8, ax); const target = hb + eave + ridgeH * (1 - Math.min(1, ax / half)); H[p] = lerp(src[p], Math.max(src[p], target + (z - zb) * 0.02), t * w); }
    else { const m = Math.max(ax - half, z > ze ? z - ze : 0); H[p] = src[p] - 1.1 * Math.exp(-((m - 2) ** 2) / 3) + 0.5 * Math.exp(-((m - 6) ** 2) / 6); } });
  return { base: hb, eave, ridge: ridgeH, sl, front: src[idx(B.x, ze + 3)] }; }
const lodge = building(LODGE, 1.0, 1.5, 34), cabin = building(CABIN, 0.7, 1.1, 18);
// the ice cave's trench
{ const c = CAVE, l = [[c.ax, c.az], [c.bx, c.bz]], src = blur(H, NX, NZ, 4, 2); each(150, 270, 1050, 1190, (x, z, p) => { const s = segDist(l, x, z), t = sat(s.t), e = smooth(0, 0.22, t) * (1 - smooth(0.8, 1, t)); const w = 1 - smooth(c.w * 0.42, c.w * 0.72, s.d); if (s.d < c.w) H[p] = lerp(H[p], src[p] - c.d * e, w * smooth(-0.02, 0.05, t) * 1); }); }
// the couloir with a door
each(ARCH.x - 14, ARCH.x + 14, ARCH.z - 60, ARCH.z + 70, (x, z, p) => { const w = 1 - smooth(5, 13, Math.abs(x - ARCH.x)), e = smooth(-60, -20, z - ARCH.z) * (1 - smooth(30, 70, z - ARCH.z)); const B = lerp(H[idx(ARCH.x, ARCH.z - 60)], H[idx(ARCH.x, ARCH.z + 70)], sat((z - ARCH.z + 60) / 130)); H[p] = lerp(H[p], Math.min(H[p], B + 1.5), w * e); rockM[p] *= 1 - w * e; });
// pillows
const pillows = []; { const r = rng(99); for (const [px, pz, n, sp] of PILLOWS) for (let k = 0; k < n; k++) { const x = px + (r() - 0.5) * sp, z = pz + k * (5.2 + r() * 2), R = 2.6 + r() * 2.2, h = 1.5 + r() * 1.7; pillows.push([x, z, R]); each(x - R * 2, x + R * 2, z - R * 2, z + R * 2.4, (X, Z, p) => { const d = Math.hypot(X - x, (Z - z) * (Z > z ? 1.25 : 0.8)) / R; if (d < 1.35) H[p] += h * (1 - smooth(0.45, 1.3, d)); }); } }
// cornices along the crest
{ const crest = RIDGES[0]; each(-880, 330, 150, 380, (x, z, p) => { if (x > -115 && x < 25) return; const s = segDist(crest, x, z); if (s.d > 60) return; const down = z > lerp(...(() => { const i = Math.min(crest.length - 2, Math.floor(s.t)); return [crest[i][1], crest[i + 1][1], s.t - i]; })()) ? s.d : -s.d; const edge = 24 + 6 * vnoise(x / 40, 1, 85), a = smooth(-0.35, 0.3, vnoise(x / 70, 4, 86)) * smooth(-115, -160, x) + smooth(25, 70, x) * smooth(-0.3, 0.3, vnoise(x / 60, 7, 86)); const u = down - edge; const h = u < 0 ? 2.6 * smooth(-22, 0, u) : 2.6 - 6.2 * smooth(0, 2.2, u); H[p] += a * (u < 0 ? h : h * (1 - smooth(4, 34, u))); if (u > -8 && u < 6) rockM[p] *= 1 - a; }); }
say('features');
{ // take the last of the grid jitter out of rideable snow
  const B = blur(H, NX, NZ, 1, 1), keep = new Float32Array(N); for (const [hx, hz, , L, w] of HITS) each(hx - w - 4, hx + w + 4, hz - 5, hz + 5, (x, z, p) => { keep[p] = 1; });
  each(LODGE.x - 10, LODGE.x + 10, LODGE.z - 16, LODGE.z + 16, (x, z, p) => { keep[p] = 1; }); each(CABIN.x - 6, CABIN.x + 6, CABIN.z - 8, CABIN.z + 8, (x, z, p) => { keep[p] = 1; }); each(KICKER.x - 10, KICKER.x + 10, KICKER.z - 4, KICKER.z + 4, (x, z, p) => { keep[p] = 1; });
  for (let p = NX; p < N - NX; p++) if (rockM[p] < 0.5) H[p] = lerp(H[p], B[p], keep[p] ? 0.3 : 0.85); }
for (let p = NX + 1; p < N - NX - 1; p++) { const s = slopeOf(H, p); if (s < 0.8) rockM[p] *= smooth(0.45, 0.8, s); }
{ // nowhere to get stuck: fill every closed hollow until it drains downhill (priority flood)
  const F = new Float32Array(N).fill(1e9), heapV = new Float32Array(N), heapP = new Int32Array(N); let hn = 0;
  const push = (v, p) => { let i = hn++; while (i) { const q = (i - 1) >> 1; if (heapV[q] <= v) break; heapV[i] = heapV[q]; heapP[i] = heapP[q]; i = q; } heapV[i] = v; heapP[i] = p; };
  const popMin = () => { const p = heapP[0], v = heapV[--hn], l = heapP[hn]; let i = 0; for (;;) { let c = i * 2 + 1; if (c >= hn) break; if (c + 1 < hn && heapV[c + 1] < heapV[c]) c++; if (heapV[c] >= v) break; heapV[i] = heapV[c]; heapP[i] = heapP[c]; i = c; } heapV[i] = v; heapP[i] = l; return p; };
  for (let i = 0; i < NX; i++) { const p = (NZ - 1) * NX + i; F[p] = H[p]; push(F[p], p); }
  while (hn) { const p = popMin(), x = p % NX, z = (p / NX) | 0; for (const [dx, dz, e] of [[1, 0, .045], [-1, 0, .045], [0, 1, .045], [0, -1, .045], [1, 1, .064], [1, -1, .064], [-1, 1, .064], [-1, -1, .064]]) { const a = x + dx, b = z + dz; if (a < 0 || b < 0 || a >= NX || b >= NZ) continue; const q = b * NX + a; if (F[q] < 1e8) continue; F[q] = Math.max(H[q], F[p] + e); push(F[q], q); } }
  const add = new Float32Array(N); let n = 0, mx = 0; for (let p = 0; p < N; p++) { const d = F[p] - H[p]; if (d > 0.35 && p > NX * 130) { add[p] = d - 0.15; n++; mx = Math.max(mx, d); } }
  const A = blur(add, NX, NZ, 1, 1); for (let p = 0; p < N; p++) { H[p] += Math.max(A[p], add[p] * 0.9); if (add[p] > 0.5) rockM[p] *= 0.3; } say(`drained ${n} m2, deepest ${mx.toFixed(1)} m`); }

// ---- 5. snow types at 4 m: powder depth, groomed, crust, ice -------------------------
const snow = new Uint8Array(EN * EM * 4), hf = new HeightField(H, NX, NZ, 1, MAP.ox, 0);
for (let j = 0; j < EM; j++) for (let i = 0; i < EN; i++) {
  const x = MAP.ox + i * 4, z = j * 4, p = clamp(z, 1, NZ - 2) * NX + clamp(i * 4, 1, NX - 2), s = slopeOf(H, p), curv = wide[p] - H[p], n = fbm(x / 90, z / 90, 3, 101), gd = segDist(GULLY, x, z).d;
  let groom = 0; for (const l of PISTES) { const q = segDist(l, x, z); groom = Math.max(groom, 1 - smooth(q.w * 0.7, q.w + 4, q.d)); }
  groom = Math.max(groom * (0.72 + 0.5 * n), 0.95 * (1 - smooth(24, 46, Math.abs(x + 55))) * smooth(40, 90, z) * (1 - smooth(290, 330, z)), roadM[p] * 0.9);
  let crust = smooth(0.05, 0.6, smooth(420, 240, z) * 0.75 + smooth(0.6, -1.6, curv) * 0.5 + n * 0.8 - 0.25 - smooth(1100, 1500, z) * 0.7) * (1 - groom);
  crust = Math.max(crust, 0.9 * smooth(700, 850, Math.abs(x)) * smooth(-0.1, 0.4, n) * (1 - smooth(1500, 2200, z)));
  let ice = smooth(0.32, 0.55, fbm(x / 34, z / 60, 3, 103)) * (1 - smooth(6, 13, gd)) * smooth(1180, 1300, z) * (1 - smooth(2250, 2400, z));
  ice = Math.max(ice, (1 - smooth(8, 14, Math.hypot(x - FALL.x, (z - FALL.z + 8) * 0.6))) * 0.9, 0.85 * smooth(0.42, 0.6, fbm(x / 50, z / 50, 3, 105)) * smooth(1350, 1500, z) * smooth(200, 260, x) * groom);
  const cd = segDist([[CAVE.ax, CAVE.az], [CAVE.bx, CAVE.bz]], x, z).d; ice = Math.max(ice, 0.8 * (1 - smooth(4, 8, cd)));
  const dep = sat(0.55 + 0.45 * load[p] + 0.3 * n + 0.2 * smooth(-1, 3, curv) - 0.35 * smooth(260, 150, z) + 0.15 * smooth(1100, 1300, z)) * (1 - 0.92 * groom) * (1 - 0.8 * crust) * (1 - ice);
  const q = (j * EN + i) * 4; snow[q] = 255 * sat(dep); snow[q + 1] = 255 * sat(groom); snow[q + 2] = 255 * sat(crust); snow[q + 3] = 255 * sat(ice);
}
say('snow types');

// ---- 6. trees and rocks ---------------------------------------------------------------
const lineClear = (x, z) => { let m = 1; for (const l of PISTES) { const q = segDist(l, x, z); m = Math.min(m, smooth(q.w - 2, q.w + 5, q.d)); } for (const l of LANES) { const q = segDist(l, x, z); m = Math.min(m, 0.02 + 0.98 * smooth(q.w * 0.75, q.w + 5, q.d)); } return m; };
const lift = (t) => [lerp(LIFT.ax, LIFT.bx, t), lerp(LIFT.az, LIFT.bz, t)];
const trees = [], occ = new Map(), cellK = (x, z) => ((Math.floor(z / 4) << 12) + Math.floor((x + 2048) / 4));
{ const r = rng(777);
  const near = (x, z, d) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const l = occ.get(cellK(x + a * 4, z + b * 4)); if (l) for (const t of l) if ((t[0] - x) ** 2 + (t[1] - z) ** 2 < d * d) return true; } return false; };
  for (let k = 0; k < 900000 && trees.length < 26000; k++) {
    const x = -1015 + r() * 2030, z = 850 + r() * 2210, p = idx(x, z), h = H[p], s = slopeOf(H, p);
    const line = 2045 + 45 * fbm(x / 120, z / 120, 2, 111) + (Math.abs(x) > 500 ? 40 : 0);
    let d = (1 - smooth(line - 130, line, h)) * (1 - smooth(0.75, 0.95, s)) * (rockM[p] > 0.3 ? 0.2 : 1);
    const cl = fbm(x / 55, z / 55, 3, 113); d *= smooth(-0.22, 0.2, cl) * (x < 60 ? 1 : 0.85);
    d *= smooth(24, 33, segDist(GULLY, x, z).d) * lineClear(x, z) * (1 - roadM[p]);
    if (r() > d) continue;
    const L = segDist([lift(0), lift(1)], x, z); if (L.d < 9) continue;
    if (Math.hypot(x - LODGE.x, z - LODGE.z) < 34 && Math.abs(x - LODGE.x) < 22 || Math.hypot(x - CABIN.x, z - CABIN.z) < 17 || Math.hypot(x - CAVE.ax, z - CAVE.az) < 25 || Math.hypot(x - CAVE.bx, z - CAVE.bz) < 25 || pillows.some(q => Math.hypot(q[0] - x, q[1] - z) < q[2] + 1.4) || Math.abs(x - KICKER.x) < 24 && Math.abs(z - KICKER.z - 20) < 95) continue;
    if (CLIFFS.some(q => Math.abs(q[0] - x) < q[3] + 1 && z > q[1] - 12 && z < q[1] + 22) || HITS.some(q => Math.abs(q[0] - x) < 6 && z > q[1] - 16 && z < q[1] + 34) || RAILS.some(q => Math.abs(q[0] - x) < 5 && z > q[1] - 10 && z < q[1] + 26) || SPOTS.some(q => (q.id === 'gondola' || q.id === 'lookout') && Math.hypot(q.x - x, q.z - z) < 9)) continue;
    const alt = sat((line - h) / 260), size = lerp(0.28, 1, Math.pow(alt, 0.7)) * (0.62 + 0.55 * r()) * (r() < 0.12 ? 0.45 : 1), sp = lerp(1.6, 3.3, size) * lerp(1.7, 1.0, smooth(0, 0.5, cl));
    if (near(x, z, sp)) continue;
    const t = [x, z, size, r()]; trees.push(t); const c = cellK(x, z); (occ.get(c) || occ.set(c, []).get(c)).push(t);
  } }
const rocks = [];
{ const r = rng(555); for (let k = 0; k < 260000 && rocks.length < 5200; k++) { const x = -1010 + r() * 2020, z = 90 + r() * 2900, p = idx(x, z), s = slopeOf(H, p); let d = 0.004 + 0.75 * smooth(0.15, 0.7, rockM[p]) * smooth(0.6, 1.0, s) + 0.05 * smooth(0.75, 0.95, s); d *= lineClear(x, z) * (Math.abs(x + 45) < 60 && z < 420 ? 0 : 1) * smooth(16, 24, segDist(GULLY, x, z).d); if (z > 300 && z < 1080 && Math.abs(x + 20) < 330) d *= 0.25; if (r() > d || HITS.some(q => Math.abs(q[0] - x) < q[4] + 2 && z > q[1] - 20 && z < q[1] + 45) || Math.abs(x - ARCH.x) < 9 && Math.abs(z - ARCH.z) < 70 || Math.abs(x - KICKER.x) < 24 && Math.abs(z - KICKER.z - 20) < 95 || Math.hypot(x - CAVE.ax, z - CAVE.az) < 25 || Math.hypot(x - CAVE.bx, z - CAVE.bz) < 25) continue; rocks.push([x, z, (rockM[p] > 0.4 ? 0.9 : 0.5) + 2.6 * Math.pow(r(), 3) * (rockM[p] > 0.4 ? 1.3 : 0.6), r()]); } }
say(`trees ${trees.length} rocks ${rocks.length}`);

// ---- 7. far range, matched to the massif at its border ----------------------------------
const far = new Float32Array(FN * FN);
for (let j = 0; j < FN; j++) for (let i = 0; i < FN; i++) { const x = FO + i * FC, z = FZ + j * FC; let h = farBase(x, z); const ex = Math.max(0, Math.abs(x) - 1024), ez = Math.max(0, z < 0 ? -z : z - 3072), d = Math.hypot(ex, ez); const cx = clamp(x, -1023, 1022), cz = clamp(z, 1, 3070), inside = H[idx(cx, cz)]; const drift = (z > 3072 ? -0.16 : -0.55) * Math.min(ez, 800) - 0.42 * Math.min(ex, 600); far[j * FN + i] = lerp(inside + drift + (h - 1500) * 0.10 * smooth(0, 500, d), h, smooth(120, 1500, d)); }
{ const r = rng(5), W = FN, Hh = far; for (let n = 0; n < 90000; n++) { let x = 1 + r() * (W - 3), y = 1 + r() * (W - 3), dx = 0, dy = 0, v = 1, sed = 0; for (let k = 0; k < 40; k++) { const i = x | 0, j = y | 0, p = j * W + i, gx = Hh[p + 1] - Hh[p], gy = Hh[p + W] - Hh[p]; dx = dx * 0.2 - gx; dy = dy * 0.2 - gy; const l = Math.hypot(dx, dy); if (l < 1e-4) break; dx /= l; dy /= l; const nx = x + dx, ny = y + dy; if (nx < 1 || ny < 1 || nx > W - 3 || ny > W - 3) break; const wx = FO + x * FC, wz = FZ + y * FC; if (Math.abs(wx) < 1300 && wz > -300 && wz < 3400) break; const q = (ny | 0) * W + (nx | 0), dh = Hh[q] - Hh[p], cap = Math.max(-dh, 0.2) * v * 0.9; let e; if (dh > 0) { e = Math.min(dh * 0.5, sed, 4); } else if (sed > cap) e = (sed - cap) * 0.3; else e = -Math.min((cap - sed) * 0.18, -dh * 0.5); sed -= e; Hh[p] += e; v = Math.min(3, v * 0.95 + 0.1); x = nx; y = ny; } } }
{ const B = blur(far, FN, FN, 1, 1); for (let p = 0; p < far.length; p++) far[p] = lerp(far[p], B[p], 0.65); }
say('far');

// ---- 8. write ----------------------------------------------------------------------------
const gz = (name, buf) => { const z = zlib.gzipSync(buf, { level: 9 }); fs.writeFileSync(path.join(OUT, name), z); say(`${name} ${(z.length / 1e6).toFixed(2)} MB`); };
{ // heights: 16-bit residual against a 32 m base, second-difference coded, split into byte planes
  const BN = NX / 32 + 1, BM = NZ / 32 + 1, bse = new Float32Array(BN * BM), sm = blur(H, NX, NZ, 16, 1); for (let j = 0; j < BM; j++) for (let i = 0; i < BN; i++) bse[j * BN + i] = sm[Math.min(NZ - 1, j * 32) * NX + Math.min(NX - 1, i * 32)];
  const q = new Int32Array(N); let mx = 0; const SC = 200; // 5 mm
  for (let j = 0, p = 0; j < NZ; j++) for (let i = 0; i < NX; i++, p++) { const u = i / 32, v = j / 32, a = Math.floor(u), b = Math.floor(v), s = u - a, t = v - b, o = b * BN + a, bh = (bse[o] * (1 - s) + bse[o + 1] * s) * (1 - t) + (bse[o + BN] * (1 - s) + bse[o + BN + 1] * s) * t; q[p] = Math.round((H[p] - bh) * SC); mx = Math.max(mx, Math.abs(q[p])); }
  if (mx > 32767) throw new Error('residual overflow ' + mx);
  const lo = new Uint8Array(N * 2); for (let j = 0, p = 0; j < NZ; j++) for (let i = 0; i < NX; i++, p++) { const a = i ? q[p - 1] : 0, b = j ? q[p - NX] : 0, c = i && j ? q[p - NX - 1] : 0; let e = (q[p] - (a + b - c)) & 0xffff; if (e & 0x8000) e = ((~e & 0x7fff) << 1) | 1; else e <<= 1; lo[p] = e & 255; lo[N + p] = e >> 8; }
  gz('height.bin', Buffer.concat([Buffer.from(bse.buffer), Buffer.from(lo.buffer)])); }
gz('snow.bin', (() => { const o = Buffer.alloc(snow.length); for (let c = 0; c < 4; c++) for (let p = 0; p < EN * EM; p++) o[c * EN * EM + p] = (snow[p * 4 + c] - (p % EN ? snow[p * 4 - 4 + c] : 0)) & 255; return o; })());
{ const m = Buffer.alloc(N); let prev = 0; for (let p = 0; p < N; p++) m[p] = Math.round(rockM[p] * 15); gz('rock.bin', m); }
{ const f = new Uint16Array(FN * FN); for (let p = 0; p < f.length; p++) f[p] = Math.round(clamp(far[p], 0, 6500) * 10); const o = Buffer.alloc(f.length * 2); for (let p = 0; p < f.length; p++) { const e = (f[p] - (p % FN ? f[p - 1] : 0)) & 0xffff; o[p] = e & 255; o[f.length + p] = e >> 8; } gz('far.bin', o); }
{ const o = new Uint16Array(trees.length * 4 + rocks.length * 4); let k = 0; for (const l of [trees, rocks]) for (const t of l) { o[k++] = (t[0] + 1024) * 30; o[k++] = t[1] * 20; o[k++] = t[2] * 10000; o[k++] = t[3] * 65535; } gz('props.bin', Buffer.from(o.buffer)); }
const hAt = (x, z) => +hf.height(x, z).toFixed(2);
const rails = RAILS.map(([x, z, len, up, kind]) => { hf.sample(x, z, T0); const l = Math.hypot(T0.gx, T0.gz), dx = -T0.gx / l, dz = -T0.gz / l, bx = x + dx * len, bz = z + dz * len; let ay = hAt(x, z) + up, by = hAt(bx, bz) + up; for (let t = 0; t <= 1; t += 0.1) { const need = hAt(lerp(x, bx, t), lerp(z, bz, t)) + 0.25 - lerp(ay, by, t); if (need > 0) { ay += need; by += need; } } return { ax: x, ay, az: z, bx, by, bz, w: kind === 'box' ? 0.3 : kind === 'log' ? 0.24 : 0.06, kind }; });
const towers = []; for (let k = 0; k < LIFT.n; k++) { const [x, z] = lift(k / (LIFT.n - 1)); towers.push([+x.toFixed(2), hAt(x, z), +z.toFixed(2), k === 6 || k === 11 ? 1 : 0]); }
fs.writeFileSync(path.join(OUT, 'meta.json'), JSON.stringify({ trees: trees.length, rocks: rocks.length, rails, towers, lodge, cabin, far: { n: FN, cell: FC, ox: FO, oz: FZ }, pillows: pillows.map(q => q.map(v => +v.toFixed(2))) }));
if (process.argv.includes('--raw')) { fs.writeFileSync('/tmp/H.f32', Buffer.from(H.buffer)); fs.writeFileSync('/tmp/rock.f32', Buffer.from(rockM.buffer)); fs.writeFileSync('/tmp/snow.u8', snow); fs.writeFileSync('/tmp/far.f32', Buffer.from(far.buffer)); fs.writeFileSync('/tmp/trees.json', JSON.stringify(trees)); }
say('done');
