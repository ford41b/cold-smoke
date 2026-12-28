// Models the rider and board as signed distance fields, extracts a mesh, bakes folds into the
// normals and weights it to the skeleton. Writes public/rider.bin.   node tools/bake/rider.js
import fs from 'node:fs'; import zlib from 'node:zlib'; import { J, BONES, SEGS } from '../../src/rider/skeleton.js';
const { hypot, max, min, abs, sin, cos, sqrt } = Math, clamp = (x, a, b) => max(a, min(b, x)), mix = (a, b, t) => a + (b - a) * t;
const h3 = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647 & 1274126177); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
const noise = (x, y, z) => { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = (t) => t * t * (3 - 2 * t), u = f(x - i), v = f(y - j), w = f(z - k), L = mix; return L(L(L(h3(i, j, k), h3(i + 1, j, k), u), L(h3(i, j + 1, k), h3(i + 1, j + 1, k), u), v), L(L(h3(i, j, k + 1), h3(i + 1, j, k + 1), u), L(h3(i, j + 1, k + 1), h3(i + 1, j + 1, k + 1), u), v), w) * 2 - 1; };
const smin = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; };
const cap = (p, a, b, ra, rb) => { const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = p[0] - a[0], py = p[1] - a[1], pz = p[2] - a[2], t = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz), 0, 1); return hypot(px - bx * t, py - by * t, pz - bz * t) - mix(ra, rb, t); };
const ell = (p, c, r) => { const x = (p[0] - c[0]) / r[0], y = (p[1] - c[1]) / r[1], z = (p[2] - c[2]) / r[2], k0 = hypot(x, y, z), k1 = hypot(x / r[0], y / r[1], z / r[2]); return k1 ? k0 * (k0 - 1) / k1 : -min(...r); };
const box = (p, c, b, r) => { const x = abs(p[0] - c[0]) - b[0] + r, y = abs(p[1] - c[1]) - b[1] + r, z = abs(p[2] - c[2]) - b[2] + r; return hypot(max(x, 0), max(y, 0), max(z, 0)) + min(max(x, y, z), 0) - r; };
const at = (a, b, t) => [0, 1, 2].map((i) => mix(J[a][i], J[b][i], t));
// materials: 0 jacket 1 pants 2 glove 3 boot 4 helmet 5 goggle frame 6 lens 7 gaiter 8 strap 9 trim 10 board top 11 base 12 binding 13 edge
function folds(p, a, b, amp, wl) { // creases that wrap a limb, denser near the joint at b
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = hypot(...d), t = ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1] + (p[2] - a[2]) * d[2]) / l; const n = noise(p[0] * 7 + 3, p[1] * 7, p[2] * 7), m = noise(p[0] * 15, p[1] * 15 + 7, p[2] * 15); const s = sin(t / wl * 6.283 + n * 4.2 + p[0] * 9), e = 0.35 + 0.65 * clamp(1 - abs(t / l - 0.92) * 2.1, 0, 1) + 0.35 * clamp(1 - abs(t / l) * 4, 0, 1); return amp * e * ((s > 0 ? Math.pow(s, 1.5) : s * 0.4) + m * 0.5); }
function cloth(p, fine) {
  const out = []; const F = fine ? 1 : 0.55;
  { // jacket
    let d = ell(p, [0.015, 1.215, 0], [0.150, 0.27, 0.205]); d = smin(d, ell(p, [0.02, 1.0, 0], [0.165, 0.19, 0.195]), 0.10); d = smin(d, cap(p, [0.012, 1.375, -0.13], [0.012, 1.375, 0.13], 0.082, 0.082), 0.09); d = smin(d, cap(p, [0.0, 1.38, 0], [0.0, 1.475, 0], 0.092, 0.078), 0.05);
    const hem = ell(p, [0.022, 0.845, 0], [0.182, 0.13, 0.208]); d = smin(d, hem, 0.08); const cut = 0.785 + 0.015 * sin(p[2] * 9) - p[1]; d = max(d, cut);
    d = smin(d, ell(p, [0.115, 1.415, 0], [0.085, 0.085, 0.13]), 0.05); // hood, folded down the back
    for (const s of ['F', 'R']) { let a = cap(p, J['sh' + s], J['el' + s], 0.082, 0.070); a = smin(a, cap(p, J['el' + s], J['wr' + s], 0.069, 0.056), 0.03); a -= F * folds(p, J['sh' + s], J['el' + s], 0.0065, 0.062) * clamp(1 - (hypot(p[0] - J['el' + s][0], p[1] - J['el' + s][1], p[2] - J['el' + s][2]) - 0.2) * 9, 0, 1); d = smin(d, a, 0.055); }
    const n = noise(p[0] * 5, p[1] * 9 + p[2] * 4, p[2] * 6), n2 = noise(p[0] * 13, p[1] * 16, p[2] * 13); d -= F * (0.006 * n + 0.0035 * n2 + 0.0045 * sin(p[1] * 62 + n * 5 + p[2] * 11) * clamp(1.15 - (p[1] - 0.8) * 3.2, 0.15, 1));
    let m = 0; if (abs(p[1] - 1.255 - p[0] * .1) < 0.008 || abs(p[2]) < 0.007 && p[0] < -0.05) m = 9; if (p[1] < 0.80) m = 9; for (const s of ['F', 'R']) if (hypot(p[0] - J['wr' + s][0], p[1] - J['wr' + s][1], p[2] - J['wr' + s][2]) < 0.062) m = 9; if (p[1] > 1.262 + p[0] * .1 && abs(p[2]) < 0.6) m = m || 14; out.push([d, m]);
  }
  { // pants, cut loose
    let d = ell(p, [0.02, 0.86, 0], [0.142, 0.135, 0.172]); for (const s of ['F', 'R']) { let a = cap(p, J['hip' + s], J['kn' + s], 0.108, 0.088); a = smin(a, cap(p, J['kn' + s], at('kn' + s, 'an' + s, 0.86), 0.086, 0.094), 0.05); a -= F * (folds(p, J['hip' + s], J['kn' + s], 0.0085, 0.075) * (p[1] > J['kn' + s][1] ? 1 : 0.4) + (p[1] < 0.34 ? 0.010 * sin(p[1] * 78 + noise(p[0] * 8, p[1] * 8, p[2] * 8) * 4) : 0)); a = max(a, 0.150 + 0.012 * sin(p[2] * 30) - p[1]); d = smin(d, a, 0.055); } out.push([d, abs(p[1] - 0.49) < 0.16 && p[0] < -0.155 ? 15 : 1]);
  }
  for (const s of ['F', 'R']) {
    const w = J['wr' + s], t = J['tip' + s], sg = s === 'F' ? 1 : -1; let g = cap(p, at('wr' + s, 'tip' + s, -0.25), at('wr' + s, 'tip' + s, 0.25), 0.047, 0.047); g = smin(g, ell(p, at('wr' + s, 'tip' + s, 0.62), [0.034, 0.066, 0.045]), 0.035); g = smin(g, cap(p, at('wr' + s, 'tip' + s, 0.35), [t[0] - 0.050, mix(w[1], t[1], 0.62), mix(w[2], t[2], 0.45)], 0.021, 0.017), 0.02); g -= F * 0.003 * sin(p[1] * 130 + p[2] * 60); out.push([g, 2]);
    const a = J['an' + s], o = J['to' + s]; let b = cap(p, [a[0] + 0.01, 0.235, a[2]], [a[0] + 0.012, 0.09, a[2]], 0.068, 0.062); b = smin(b, ell(p, [mix(a[0], o[0], 0.45), 0.065, mix(a[2], o[2], 0.5)], [0.155, 0.058, 0.056]), 0.05); b = max(b, 0.022 - p[1]); b -= F * 0.002 * sin(p[1] * 150); out.push([b, p[1] < 0.043 ? 12 : 3]);
  }
  return out;
}
function head(p) {
  const c = [-0.012, 1.665, 0], out = []; let h = ell(p, [c[0] + 0.008, c[1] + 0.022, 0], [0.142, 0.132, 0.120]); h = smin(h, ell(p, [c[0] + 0.045, c[1] - 0.045, 0], [0.092, 0.095, 0.112]), 0.05); // back
  const brim = ell(p, [c[0] - 0.115, c[1] + 0.055, 0], [0.050, 0.013, 0.088]); h = max(h, -(p[0] - (-0.075)) - 0.0 > 0 ? -(p[1] - (c[1] + 0.045)) * 0.9 : -1); h = smin(h, brim, 0.02); h = max(h, c[1] - 0.115 - p[1]);
  const ear = min(ell(p, [c[0] + 0.012, c[1] - 0.052, 0.103], [0.055, 0.066, 0.024]), ell(p, [c[0] + 0.012, c[1] - 0.052, -0.103], [0.055, 0.066, 0.024])); let hm = 4; if (ear < h) hm = 9; h = smin(h, ear, 0.012); for (const z of [-0.045, 0, 0.045]) h = max(h, -(box(p, [c[0] + 0.01 + abs(z) * .3, c[1] + 0.148 - abs(z) * 0.22, z], [0.05, 0.02, 0.008], 0.007))); if (abs(p[1] - c[1] + 0.028 + (p[0] - c[0]) * 0.12) < 0.017 && p[0] > c[0] - 0.09) { h -= 0.0045; hm = 8; } out.push([h, hm]);
  const face = ell(p, [c[0] - 0.015, c[1] - 0.045, 0], [0.098, 0.122, 0.082]); out.push([face, 7]); let gait = cap(p, [0.0, 1.43, 0], [-0.012, 1.56, 0], 0.078, 0.070); gait = smin(gait, ell(p, [c[0] - 0.065, c[1] - 0.085, 0], [0.052, 0.058, 0.055]), 0.04); gait -= 0.004 * sin(p[1] * 95 + p[2] * 12 + noise(p[0] * 9, p[1] * 9, p[2] * 9) * 3); out.push([gait, 7]);
  const gc = [c[0] - 0.074, c[1] - 0.004, 0], R = 0.098; const cyl = hypot(p[0] - (gc[0] + 0.062), (p[2]) * 0.92) - R, body = max(cyl, abs(p[1] - gc[1]) - 0.044, p[0] - (gc[0] + 0.03)); const round = max(cyl + 0.006, hypot(max(abs(p[1] - gc[1]) - 0.026, 0), max(abs(p[2]) - 0.062, 0)) - 0.018, p[0] - gc[0] - 0.02); out.push([body + 0.0045, 5]); out.push([round - 0.0085, 6]);
  return out;
}
export const BOARD = { L: 1.56, nose: 0.146, waist: 0.125 };
const hw = (z) => { const e = 0.62, a = abs(z); if (a < e) { const t = z / e; return BOARD.waist + (BOARD.nose - BOARD.waist) * t * t; } const t = (a - e) / (BOARD.L / 2 - e); return BOARD.nose * sqrt(max(0, 1 - Math.pow(t, 2.3))); };
const lift = (z) => { const a = max(0, abs(z) - 0.57); return 1.05 * a * a * (1 + 0.8 * a); };
function binding(p) { const out = []; for (const s of ['F', 'R']) { const a = J['an' + s], z = a[2], sg = s === 'F' ? 1 : -1, q = [p[0], p[1], p[2] - z - sg * (-p[0]) * 0.13]; let d = box(q, [-0.02, 0.019, 0], [0.135, 0.012, 0.062], 0.008); d = min(d, max(box(q, [0.105, 0.14, 0], [0.016, 0.115, 0.058], 0.014) , -(ell(q, [0.09, 0.17, 0], [0.05, 0.035, 0.026])))); for (const [x, y, w] of [[-0.02, 0.118, 0.075], [-0.115, 0.075, 0.066]]) d = min(d, max(abs(hypot((q[1] - 0.03) * 1.0, q[2] * 1.12) - w - 0.006) - 0.005, abs(q[0] - x + (q[1] - y) * 0.45) - 0.021, 0.02 - q[1])); out.push([d, 12]); } return out; }

function extract(field, lo, hi, cell) { // surface nets
  const N = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / cell) + 1), [nx, ny, nz] = N, V = new Float32Array(nx * ny * nz), id = (i, j, k) => (k * ny + j) * nx + i;
  const f = (p) => { let m = 1e9; for (const [d] of field(p)) if (d < m) m = d; return m; };
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) V[id(i, j, k)] = f([lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell]);
  const idx = new Int32Array(nx * ny * nz).fill(-1), P = [], I = [];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { let n = 0, x = 0, y = 0, z = 0; const c = []; for (let q = 0; q < 8; q++) c.push(V[id(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2))]); for (const [a, b] of [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]) if (c[a] < 0 !== c[b] < 0) { const t = c[a] / (c[a] - c[b]); x += mix(a & 1, b & 1, t); y += mix(a >> 1 & 1, b >> 1 & 1, t); z += mix(a >> 2, b >> 2, t); n++; } if (n) { idx[id(i, j, k)] = P.length / 3; P.push(lo[0] + (i + x / n) * cell, lo[1] + (j + y / n) * cell, lo[2] + (k + z / n) * cell); } }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const s = V[id(i, j, k)] < 0; for (const [d, a, b, c, e] of [[id(i + 1, j, k), id(i, j - 1, k - 1), id(i, j, k - 1), id(i, j, k), id(i, j - 1, k)], [id(i, j + 1, k), id(i - 1, j, k - 1), id(i - 1, j, k), id(i, j, k), id(i, j, k - 1)], [id(i, j, k + 1), id(i - 1, j - 1, k), id(i, j - 1, k), id(i, j, k), id(i - 1, j, k)]]) if (s !== V[d] < 0) { const A = idx[a], B = idx[b], C = idx[c], D = idx[e]; if (s) I.push(A, B, C, A, C, D); else I.push(A, C, B, A, D, C); } }
  return { P, I };
}
const parts = [];
function part(field, fineField, lo, hi, cell, rigid) {
  const m = extract(field, lo, hi, cell), n = m.P.length / 3, Nn = [], M = [], W = [], AO = [];
  const f = (x, y, z) => { let a = 1e9; for (const [d] of fineField([x, y, z])) if (d < a) a = d; return a; };
  for (let i = 0; i < n; i++) {
    const p = [m.P[i * 3], m.P[i * 3 + 1], m.P[i * 3 + 2]]; let b = 1e9, mt = 0; for (const [d, t] of fineField(p)) if (d < b) { b = d; mt = t; } const e = 0.004, g = [f(p[0] + e, p[1], p[2]) - f(p[0] - e, p[1], p[2]), f(p[0], p[1] + e, p[2]) - f(p[0], p[1] - e, p[2]), f(p[0], p[1], p[2] + e) - f(p[0], p[1], p[2] - e)], l = hypot(...g) || 1; Nn.push(g[0] / l, g[1] / l, g[2] / l); M.push(mt);
    let o = 0; for (const s of [0.03, 0.08, 0.16]) o += clamp((s - f(p[0] + g[0] / l * s, p[1] + g[1] / l * s, p[2] + g[2] / l * s)) / s, 0, 1); AO.push(1 - 0.75 * o / 3);
    if (rigid !== undefined) { W.push([rigid, 1, 0, 0]); continue; }
    const c = BONES.map((nm, k) => { const [a, bb] = SEGS[nm]; let d = max(0.004, cap(p, J[a], J[bb], 0, 0)); if (/arm|hand/.test(nm)) { if (p[2] * (nm.endsWith('F') ? 1 : -1) < 0.10) d += 0.12; } if (/thigh|shin|foot/.test(nm) && p[2] * (nm.endsWith('F') ? 1 : -1) < -0.015) d += 0.2; if (nm === 'head') d += p[1] < 1.50 ? 0.2 : -0.04; if ((nm === 'pelvis' || nm === 'chest')) d = max(0.004, d - 0.075); return [k, Math.pow(1 / d, 5)]; }).sort((a, b) => b[1] - a[1]); const t = c[0][1] + c[1][1]; W.push([c[0][0], c[0][1] / t, c[1][0], c[1][1] / t]);
  }
  parts.push({ P: m.P, I: m.I, N: Nn, M, W, AO }); console.log('verts', n, 'tris', m.I.length / 3);
}
part((p) => cloth(p, false), (p) => cloth(p, true), [-0.34, 0.0, -0.64], [0.30, 1.52, 0.64], 0.0165);
part(head, head, [-0.22, 1.40, -0.17], [0.20, 1.86, 0.17], 0.0095, 2);
part(binding, binding, [-0.20, -0.01, -0.40], [0.16, 0.30, 0.40], 0.0095, 15);
{ // board, built directly so the edges stay crisp
  const P = [], I = [], N = [], M = [], W = [], AO = [], nz = 56, nx = 8, T = 0.011; const add = (x, y, z, n, m) => { P.push(x, y, z); N.push(...n); M.push(m); W.push([15, 1, 0, 0]); AO.push(1); return P.length / 3 - 1; };
  for (const [side, mt] of [[1, 10], [-1, 11]]) { const b0 = P.length / 3; for (let k = 0; k <= nz; k++) { const z = (k / nz - 0.5) * BOARD.L * 0.9999, w = hw(z), y = lift(z), s = 2.1 * max(0, abs(z) - 0.57) * Math.sign(z), l = hypot(1, s); for (let i = 0; i <= nx; i++) { const u = i / nx * 2 - 1; add(u * w, y + (side > 0 ? T : 0), z, [0, side / l, -s * side / l], mt); } } for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) { const a = b0 + k * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1; if (side > 0) I.push(a, c, b, b, c, d); else I.push(a, b, c, b, d, c); } }
  for (const s of [1, -1]) { const b0 = P.length / 3; for (let k = 0; k <= nz; k++) { const z = (k / nz - 0.5) * BOARD.L * 0.9999, w = hw(z), y = lift(z); add(s * w, y, z, [s, 0, 0], 13); add(s * w, y + T, z, [s, 0, 0], 13); } for (let k = 0; k < nz; k++) { const a = b0 + k * 2; if (s > 0) I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); else I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
  parts.push({ P, I, N, M, W, AO });
}
{ // merge and pack: pos i16x3 (0.1mm... scaled), nrm i8x3, mat u8, ao u8, bones u8x2, weight u8
  let nv = 0, ni = 0; for (const q of parts) { nv += q.P.length / 3; ni += q.I.length; } const pos = new Int16Array(nv * 3), b8 = new Uint8Array(nv * 8), ix = new Uint16Array(ni); if (nv > 65535) throw new Error('too many verts'); let v = 0, t = 0; const vol = (q) => { let s = 0; for (let i = 0; i < q.I.length; i += 3) { const a = q.I[i] * 3, b = q.I[i + 1] * 3, c = q.I[i + 2] * 3, P = q.P; s += P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) + P[a + 1] * (P[b + 2] * P[c] - P[b] * P[c + 2]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c]); } return s; };
  for (const q of parts) { const flip = vol(q) < 0; const n = q.P.length / 3; for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) { pos[(v + i) * 3 + k] = Math.round(q.P[i * 3 + k] * 16000); b8[(v + i) * 8 + k] = Math.round(q.N[i * 3 + k] * 127) & 255; } b8[(v + i) * 8 + 3] = q.M[i]; b8[(v + i) * 8 + 4] = Math.round(q.AO[i] * 255); b8[(v + i) * 8 + 5] = q.W[i][0]; b8[(v + i) * 8 + 6] = q.W[i][2]; b8[(v + i) * 8 + 7] = Math.round(q.W[i][1] * 255); } for (let i = 0; i < q.I.length; i += 3) { ix[t++] = v + q.I[i]; ix[t++] = v + q.I[i + (flip ? 2 : 1)]; ix[t++] = v + q.I[i + (flip ? 1 : 2)]; } v += n; }
  const z = zlib.gzipSync(Buffer.concat([Buffer.from(new Uint32Array([nv, ni]).buffer), Buffer.from(pos.buffer), Buffer.from(b8.buffer), Buffer.from(ix.buffer)]), { level: 9 }); fs.writeFileSync('public/rider.bin', z); console.log('rider', nv, 'verts', ni / 3, 'tris', (z.length / 1e3).toFixed() + ' kB');
}
