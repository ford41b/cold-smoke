// Physically based sky, computed once per lighting change on the CPU: Rayleigh + Mie +
// ozone single scattering with a cheap multiple-scattering lift. Produces a small
// lat-long table used for the sky, the haze, reflections and the ambient light.
const RG = 6360e3, RA = 6420e3, HR = 8000, HM = 1200;
const BR = [5.802e-6, 13.558e-6, 33.1e-6], BO = [0.65e-6, 1.881e-6, 0.085e-6];
const { sqrt, exp, max, min, abs, PI, cos, sin, pow } = Math;
export const SKY_W = 192, SKY_H = 128;

function hitAtmos(x, y, z, dx, dy, dz, R) { const b = x * dx + y * dy + z * dz, c = x * x + y * y + z * z - R * R, d = b * b - c; return d < 0 ? -1 : -b + sqrt(d); }
function depth(x, y, z, dx, dy, dz, out, bm) { // optical depth to space, or huge if the earth blocks it
  const b = x * dx + y * dy + z * dz, c = x * x + y * y + z * z - RG * RG, d = b * b - c; if (d > 0 && -b - sqrt(d) > 0) { out[0] = out[1] = out[2] = 1e3; return; }
  const L = hitAtmos(x, y, z, dx, dy, dz, RA), n = 10; let r = 0, m = 0, o = 0, p = 0;
  for (let i = 0; i < n; i++) { const t0 = (i / n) ** 2 * L, t1 = ((i + 1) / n) ** 2 * L, t = (t0 + t1) / 2, h = sqrt((x + dx * t) ** 2 + (y + dy * t) ** 2 + (z + dz * t) ** 2) - RG, w = t1 - t0; r += exp(-h / HR) * w; m += exp(-h / HM) * w; o += max(0, 1 - abs(h - 25000) / 15000) * w; }
  for (let k = 0; k < 3; k++) out[k] = BR[k] * r + bm * 1.11 * m + BO[k] * o;
}
/** sun: unit vector. turbidity ~0.5 crisp .. 3 hazy. Returns {tex: Float32Array RGBA, sun: rgb, sh: [4][3]} */
export function buildSky(sun, { turbidity = 0.7, alt = 2300, sunI = 20, moon = false } = {}) {
  const bm = 3.996e-6 * turbidity, g = 0.80, tex = new Float32Array(SKY_W * SKY_H * 4), sh = [0, 1, 2, 3].map(() => [0, 0, 0]);
  const od = [0, 0, 0], v = [0, 0, 0], y0 = RG + alt; let wsum = 0;
  for (let j = 0; j < SKY_H; j++) {
    const q = (j + 0.5) / SKY_H * 2 - 1, el = (q < 0 ? -1 : 1) * q * q * PI / 2, dy = sin(el), ch = cos(el), dw = ch * abs(q) * PI * 2 / SKY_H * (2 * PI / SKY_W);
    for (let i = 0; i < SKY_W; i++) {
      const az = (i + 0.5) / SKY_W * 2 * PI - PI, dx = sin(az) * ch, dz = cos(az) * ch, mu = dx * sun[0] + dy * sun[1] + dz * sun[2];
      const pr = 3 / (16 * PI) * (1 + mu * mu), pm = 3 / (8 * PI) * ((1 - g * g) * (1 + mu * mu)) / ((2 + g * g) * pow(max(1e-4, 1 + g * g - 2 * g * mu), 1.5));
      let L = hitAtmos(0, y0, 0, dx, dy, dz, RA); { const b = y0 * dy, c = y0 * y0 - RG * RG, d = b * b - c; if (d > 0 && dy < 0) L = min(L, -b - sqrt(d)); }
      const n = 14; let r = 0, gg = 0, bb = 0, tr = 0, tm = 0, to = 0, mr = 0, mg = 0, mb = 0;
      for (let s = 0; s < n; s++) {
        const t0 = (s / n) ** 2 * L, t1 = ((s + 1) / n) ** 2 * L, t = (t0 + t1) / 2, w = t1 - t0, X = dx * t, Y = y0 + dy * t, Z = dz * t, h = sqrt(X * X + Y * Y + Z * Z) - RG;
        const er = exp(-h / HR), em = exp(-h / HM), eo = max(0, 1 - abs(h - 25000) / 15000); tr += er * w; tm += em * w; to += eo * w;
        depth(X, Y, Z, sun[0], sun[1], sun[2], od, bm);
        for (let k = 0; k < 3; k++) { const view = BR[k] * (tr - er * w * 0.5) + bm * 1.11 * (tm - em * w * 0.5) + BO[k] * (to - eo * w * .5), T = exp(-view - od[k]), Tv = exp(-view), a = (BR[k] * er * pr + bm * em * pm) * T * w, ms = (BR[k] * er + bm * em) * Tv * w * exp(-od[k] * 0.35) * (0.055 + 0.03 * max(0, sun[1])); if (k === 0) { r += a + ms; } else if (k === 1) { gg += a + ms; } else { bb += a + ms; } }
      }
      v[0] = r * sunI; v[1] = gg * sunI; v[2] = bb * sunI;
      const p = (j * SKY_W + i) * 4; tex[p] = v[0]; tex[p + 1] = v[1]; tex[p + 2] = v[2]; tex[p + 3] = 1;
      if (dy > 0) { wsum += dw; for (let k = 0; k < 3; k++) { sh[0][k] += v[k] * dw; sh[1][k] += v[k] * dw * dx; sh[2][k] += v[k] * dw * dy; sh[3][k] += v[k] * dw * dz; } }
    }
  }
  depth(0, y0, 0, sun[0], sun[1], sun[2], od, bm);
  const sc = od.map((o) => exp(-o) * sunI);
  // irradiance / pi, first two bands, from the sky dome
  const amb = sh.map((c, i) => c.map((x) => x / PI * (i ? 1.0 : 0.5)));
  if (moon) for (const a of [sc]) for (let k = 0; k < 3; k++) a[k] *= 1;
  return { tex, sun: sc, amb };
}
