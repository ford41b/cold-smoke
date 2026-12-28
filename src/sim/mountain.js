// The baked mountain as the simulation sees it: heights, snow, obstacles, rails.
import { MAP, ZONES, zoneAt } from './layout.js';
import { HeightField } from './terrain.js';
import { sat, lerp, smooth } from '../core/dmath.js';

export function decodeMountain(buf, meta) { // buf: {height, snow, rock, far, props} as Uint8Array
  const { nx, nz } = MAP, N = nx * nz, H = new Float32Array(N);
  { const BN = nx / 32 + 1, BM = nz / 32 + 1, b = buf.height, bse = new Float32Array(b.slice(0, BN * BM * 4).buffer), o = BN * BM * 4, q = new Int32Array(nx * 2);
    for (let j = 0, p = 0; j < nz; j++) {
      const cur = (j & 1) * nx, prv = nx - cur, v = j / 32, bj = Math.floor(v), t = v - bj;
      for (let i = 0; i < nx; i++, p++) {
        const e = b[o + p] | b[o + N + p] << 8, r = e & 1 ? -((e >> 1) + 1) : e >> 1;
        const a = i ? q[cur + i - 1] : 0, up = j ? q[prv + i] : 0, c = i && j ? q[prv + i - 1] : 0;
        let val = (a + up - c + r) & 0xffff; if (val & 0x8000) val -= 65536; q[cur + i] = val;
        const u = i / 32, ai = Math.floor(u), s = u - ai, k = bj * BN + ai;
        H[p] = (bse[k] * (1 - s) + bse[k + 1] * s) * (1 - t) + (bse[k + BN] * (1 - s) + bse[k + BN + 1] * s) * t + val / 200;
      }
    } }
  const SN = nx / 4, SM = nz / 4, snow = new Uint8Array(SN * SM * 4);
  for (let c = 0; c < 4; c++) for (let p = 0, a = 0; p < SN * SM; p++) { a = p % SN ? (a + buf.snow[c * SN * SM + p]) & 255 : buf.snow[c * SN * SM + p]; snow[p * 4 + c] = a; }
  const rock = buf.rock, F = meta.far.n, far = new Float32Array(F * F);
  for (let p = 0, a = 0; p < F * F; p++) { const e = buf.far[p] | buf.far[F * F + p] << 8; a = p % F ? (a + e) & 0xffff : e; far[p] = a / 10; }
  const pr = new Uint16Array(buf.props.slice().buffer), un = (o, n) => { const x = new Float32Array(n), z = new Float32Array(n), s = new Float32Array(n), r = new Float32Array(n); for (let i = 0; i < n; i++) { x[i] = pr[o + i * 4] / 30 - 1024; z[i] = pr[o + i * 4 + 1] / 20; s[i] = pr[o + i * 4 + 2] / 10000; r[i] = pr[o + i * 4 + 3] / 65535; } return { n, x, z, s, r }; };
  return { H, snow, SN, SM, rock, far, trees: un(0, meta.trees), rocks: un(meta.trees * 4, meta.rocks), meta };
}

const CELL = 8, GW = MAP.nx / CELL;
export class Mountain extends HeightField {
  constructor(data) {
    super(data.H, MAP.nx, MAP.nz, 1, MAP.ox, MAP.oz);
    this.data = data; this.meta = data.meta; this.rails = data.meta.rails;
    this.cond = { fresh: 0.6, warm: 0, icy: 0, wind: 0.3 }; // set by weather
    this.grid = new Map();
    const o = { h: 0, gx: 0, gz: 0 }, add = (x, z, r, top, kind) => { const k = Math.floor(z / CELL) * GW + Math.floor((x - MAP.ox) / CELL), e = { x, z, r, top, kind }; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const q = k + a * GW + b; let l = this.grid.get(q); if (!l) this.grid.set(q, l = []); l.push(e); } };
    const t = data.trees; t.y = new Float32Array(t.n); for (let i = 0; i < t.n; i++) { t.y[i] = this.sample(t.x[i], t.z[i], o).h; add(t.x[i], t.z[i], 0.12 + 0.24 * t.s[i], t.y[i] + 14 * t.s[i], 0); }
    const r = data.rocks; r.y = new Float32Array(r.n); for (let i = 0; i < r.n; i++) { r.y[i] = this.sample(r.x[i], r.z[i], o).h; if (r.s[i] > 0.75) add(r.x[i], r.z[i], r.s[i] * 0.55, r.y[i] + r.s[i] * 0.42, 1); }
    for (const q of data.meta.towers) add(q[0], q[2], 0.42, q[1] + 14, 2);
    // how skied-out each 2 m patch is: 0 untouched .. 255
    this.TN = MAP.nx / 2; this.TM = MAP.nz / 2; this.trk = new Uint8Array(this.TN * this.TM);
  }
  near(x, z) { return this.grid.get(Math.floor(z / CELL) * GW + Math.floor((x - MAP.ox) / CELL)); }
  tracked(x, z) { const i = Math.floor((x - MAP.ox) / 2), j = Math.floor(z / 2); return i < 0 || j < 0 || i >= this.TN || j >= this.TM ? 0 : this.trk[j * this.TN + i] / 255; }
  rockAt(x, z) { const i = Math.floor(x - MAP.ox), j = Math.floor(z); return i < 0 || j < 0 || i >= MAP.nx || j >= MAP.nz ? 0 : this.data.rock[j * MAP.nx + i] / 15; }
  snowAt(x, z, s) {
    const d = this.data, u = Math.min(d.SN - 1.01, Math.max(0, (x - MAP.ox) / 4)), v = Math.min(d.SM - 1.01, Math.max(0, z / 4)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, p = (j * d.SN + i) * 4, q = p + d.SN * 4, S = d.snow, C = this.cond;
    const f = (c) => ((S[p + c] * (1 - a) + S[p + 4 + c] * a) * (1 - b) + (S[q + c] * (1 - a) + S[q + 4 + c] * a) * b) / 255;
    let depth = f(0), groom = f(1), crust = f(2), ice = f(3);
    // weather: storms bury everything, warmth turns the lower mountain to slush, clear cold nights set ice
    const bury = sat(C.fresh * 1.5 - 0.65); groom *= 1 - bury; crust *= 1 - bury; ice = sat(ice * (1 + C.icy)) * (1 - bury * 0.85); ice = Math.max(ice, C.icy * 0.5 * groom);
    depth = sat(depth + bury * 0.8);
    const low = smooth(1500, 2500, z + 500 * C.warm) * C.warm, slush = low * (1 - ice * 0.4);
    const t = this.tracked(x, z), tr = smooth(0.18, 0.85, t) * (1 - groom);
    let left = 1; const take = (w) => { w = sat(w) * left; left -= w; return w; };
    s.ice = take(ice); s.slush = take(slush); s.groomed = take(groom); s.crust = take(crust); s.tracked = take(tr); s.powder = left;
    s.depth = depth * (1 - 0.8 * t); s.rock = this.rockAt(x, z);
  }
  /** Lay down use at a point (called as the rider moves). */
  wear(x, z, amt) { const i = Math.floor((x - MAP.ox) / 2), j = Math.floor(z / 2); if (i < 0 || j < 0 || i >= this.TN || j >= this.TM) return; const p = j * this.TN + i, v = this.trk[p] + amt; this.trk[p] = v > 255 ? 255 : v; }
  zone(x, z) { return zoneAt(x, z); }
}
export { ZONES };
