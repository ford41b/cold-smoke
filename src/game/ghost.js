// Ghosts: four dots a second, delta coded and squeezed, small enough to live in a link.
import { MAP } from '../sim/layout.js';
const HZ = 4, VER = 2, zz = (v) => (v < 0 ? -v * 2 - 1 : v * 2), uz = (v) => (v & 1 ? -(v + 1) / 2 : v / 2);
const squeeze = async (u8, dir) => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(dir ? new CompressionStream('deflate-raw') : new DecompressionStream('deflate-raw'))).arrayBuffer());
const b64 = (u) => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
/** meta: {t: seconds, s: spawn id, n: name, b: board, d: daily date, f: flow} */
export async function encodeGhost(tape, meta) {
  const col = Object.fromEntries(['px', 'pz', 'fy', 'py', 'psi', 'edge', 'mode', 'spin', 'd', 'load'].map((k) => [k, tape.col(k)])), step = tape.hz / HZ, n = Math.max(2, Math.ceil(tape.n / step)), S = [[], [], [], [], [], [], []]; let ax = 0, az = 0, vx = 0, vz = 0, ay = 0, ah = 0;
  const wr = (l, v) => { v = zz(v); while (v > 127) { l.push(v & 127 | 128); v >>>= 7; } l.push(v); };
  for (let i = 0; i < n; i++) {
    const p = Math.min(tape.n - 1, Math.round(i * step)), x = Math.round((col.px(p) - MAP.ox) * 10), z = Math.round(col.pz(p) * 10), y = Math.round(col.py(p) * 5), h = Math.round(col.psi(p) * 40), m = col.mode(p);
    if (!i) { wr(S[0], x); wr(S[1], z); wr(S[2], y); } else { const dx = x - ax, dz = z - az; wr(S[0], dx - vx); wr(S[1], dz - vz); wr(S[2], y - ay); vx = dx; vz = dz; } wr(S[3], h - ah); S[4].push(Math.round(col.edge(p) * 50) + 128 & 255); S[5].push(m | Math.round(Math.min(1, Math.max(0, col.load(p))) * 15) << 2); ax = x; az = z; ay = y; ah = h;
  }
  const head = new TextEncoder().encode(JSON.stringify(meta)), parts = [Uint8Array.of(VER, head.length & 255, head.length >> 8, n & 255, n >> 8), head]; for (const s of S.slice(0, 6)) parts.push(Uint8Array.of(s.length & 255, s.length >> 8), Uint8Array.from(s));
  const L = parts.reduce((a, b) => a + b.length, 0), out = new Uint8Array(L); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return b64(await squeeze(out, 1));
}
export async function decodeGhost(code) {
  if (typeof code !== 'string' || code.length > 60000) throw new Error('not a ghost'); const u = await squeeze(unb(code.trim()), 0); if (u[0] !== VER || u.length > 400000) throw new Error('not a ghost'); const hl = u[1] | u[2] << 8, n = u[3] | u[4] << 8, raw = JSON.parse(new TextDecoder().decode(u.subarray(5, 5 + hl))); let o = 5 + hl; if (n < 2 || n > 8000) throw new Error('not a ghost');
  const S = []; for (let k = 0; k < 6; k++) { const l = u[o] | u[o + 1] << 8; o += 2; S.push(u.subarray(o, o + l)); o += l; }
  const rd = (a) => { let i = 0; return () => { let v = 0, s = 0, b; do { b = a[i++] | 0; v |= (b & 127) << s; s += 7; } while (b & 128 && s < 32); return uz(v >>> 0); }; }, R = S.slice(0, 4).map(rd), P = new Float32Array(n * 6); let x = R[0](), z = R[1](), y = R[2](), h = R[3](), vx = 0, vz = 0;
  for (let i = 0; i < n; i++) { if (i) { vx += R[0](); vz += R[1](); x += vx; z += vz; y += R[2](); h += R[3](); } P.set([x / 10 + MAP.ox, z / 10, y / 5, h / 40, ((S[4][i] | 0) - 128) / 50, S[5][i] | 0], i * 6); }
  const str = (v, l) => String(v ?? '').replace(/[^\p{L}\p{N} .'_-]/gu, '').slice(0, l), num = (v) => (Number.isFinite(+v) ? +v : 0); return { code: code.trim(), n, P, meta: { t: num(raw.t), s: str(raw.s, 12), n: str(raw.n, 18), b: str(raw.b, 10), d: str(raw.d, 10), f: num(raw.f), c: str(raw.c, 12), g: raw.g ? 1 : 0 } };
}
/** Stands the dots back up as something the rider mesh can wear. */
export class GhostPlayer {
  constructor(g, mtn) { this.g = g; this.m = mtn; this.T = (g.n - 1) / HZ; this.s = { h: 0, gx: 0, gz: 0 }; this.v = { snow: { powder: 0.3 }, slip: 0, stress: 0, sliding: 0, lean: 0, wyaw: 0, switched: 0, grab: 0, airT: 0, airPred: 0, Lx: 0, Ly: 0, Lz: 0, spin: 0, crashT: 0, rough: 0, flow: 0 }; }
  at(t) {
    const { P, n } = this.g, u = Math.max(0, Math.min(n - 1.001, t * HZ)), i = Math.floor(u), f = u - i, g = (k, c) => P[Math.max(0, Math.min(n - 1, k)) * 6 + c], cr = (c) => { const a = g(i - 1, c), b = g(i, c), d = g(i + 1, c), e = g(i + 2, c); return b + 0.5 * f * (d - a + f * (2 * a - 5 * b + 4 * d - e + f * (3 * (b - d) + e - a))); }, dv = (c) => { const a = g(i - 1, c), b = g(i, c), d = g(i + 1, c), e = g(i + 2, c); return 0.5 * HZ * (d - a + 2 * f * (2 * a - 5 * b + 4 * d - e) + 3 * f * f * (3 * (b - d) + e - a)); }, li = (c) => g(i, c) * (1 - f) + g(i + 1, c) * f, v = this.v;
    v.px = cr(0); v.pz = cr(1); v.py = cr(2); v.psi = li(3); v.edge = li(4); v.vx = dv(0); v.vz = dv(1); v.vy = dv(2); v.yawRate = (g(i + 1, 3) - g(i, 3)) * HZ; const fl = g(i, 5); v.mode = Math.min(1, fl & 3); v.load = (fl >> 2) / 15; v.speed = Math.hypot(v.vx, v.vy, v.vz);
    const s = this.m.sample(v.px, v.pz, this.s), il = 1 / Math.sqrt(1 + s.gx * s.gx + s.gz * s.gz); v.nx = -s.gx * il; v.ny = il; v.nz = -s.gz * il; let h = (v.py - s.h) * il; if (v.mode === 0) { h = Math.min(1, Math.max(0.5, h)); } v.d = Math.min(0.95, Math.max(0.5, v.mode ? 0.8 : h)); v.an = 9.8; v.alat = Math.max(-14, Math.min(14, -v.yawRate * v.speed)); v.tuck = v.mode === 1 ? 0.7 : 0; v.airT = v.airPred = v.mode;
    if (v.mode === 1) v.edge *= 0.2; const ce = Math.cos(v.edge), se = Math.sin(v.edge); let sx = Math.sin(v.psi), sz = Math.cos(v.psi), nd = sx * v.nx + sz * v.nz, tx = sx - v.nx * nd, ty = -v.ny * nd, tz = sz - v.nz * nd; const l = 1 / Math.hypot(tx, ty, tz); tx *= l; ty *= l; tz *= l; const rx = ty * v.nz - tz * v.ny, ry = tz * v.nx - tx * v.nz, rz = tx * v.ny - ty * v.nx, ux = v.nx * ce + rx * se, uy = v.ny * ce + ry * se, uz_ = v.nz * ce + rz * se; Object.assign(v, { tx, ty, tz, rx, ry, rz, ux, uy, uz: uz_ });
    const lx = uy * tz - uz_ * ty, ly = uz_ * tx - ux * tz, lz = ux * ty - uy * tx, tr = lx + uy + tz; let q; if (tr > 0) { const S = Math.sqrt(tr + 1) * 2; q = [(uz_ - ty) / S, (tx - lz) / S, (ly - ux) / S, S / 4]; } else if (lx > uy && lx > tz) { const S = Math.sqrt(1 + lx - uy - tz) * 2; q = [S / 4, (ux + ly) / S, (tx + lz) / S, (uz_ - ty) / S]; } else if (uy > tz) { const S = Math.sqrt(1 + uy - lx - tz) * 2; q = [(ux + ly) / S, S / 4, (ty + uz_) / S, (tx - lz) / S]; } else { const S = Math.sqrt(1 + tz - lx - uy) * 2; q = [(tx + lz) / S, (ty + uz_) / S, S / 4, (ly - ux) / S]; }
    [v.qx, v.qy, v.qz, v.qw] = q; v.fx = v.px - ux * v.d; v.fy = v.py - uy * v.d; v.fz = v.pz - uz_ * v.d; if (v.mode === 0) v.fy = Math.max(v.fy, s.h - 0.15); return v;
  }
}
