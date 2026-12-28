// Deterministic maths. Only + - * / and sqrt are guaranteed identical between
// JavaScript engines, so the simulation never touches Math.sin and friends:
// a run recorded on one phone replays bit-for-bit on another.
export const PI = 3.141592653589793;
export const TAU = 6.283185307179586;
const HALF = 1.5707963267948966;

export function wrapPi(a) {
  if (a > PI || a < -PI) a -= TAU * Math.floor((a + PI) / TAU);
  return a;
}
function sinCore(x) { // |x| <= pi/2
  const s = x * x;
  return x * (1 + s * (-1.6666666666666666e-1 + s * (8.333333333333333e-3 + s * (-1.984126984126984e-4 +
    s * (2.7557319223985893e-6 + s * (-2.505210838544172e-8 + s * 1.6059043836821613e-10))))));
}
export function dsin(a) {
  a = wrapPi(a);
  if (a > HALF) a = PI - a; else if (a < -HALF) a = -PI - a;
  return sinCore(a);
}
export const dcos = (a) => dsin(a + HALF);
export const dtan = (a) => dsin(a) / dcos(a);
export function datan(x) {
  const neg = x < 0; if (neg) x = -x;
  const inv = x > 1; if (inv) x = 1 / x;
  let red = 0; // reduce to |x| < 0.268
  if (x > 0.2679491924311227) { x = (x * 1.7320508075688772 - 1) / (x + 1.7320508075688772); red = PI / 6; }
  const s = x * x;
  let r = red + x * (1 + s * (-0.3333333333333333 + s * (0.2 + s * (-0.14285714285714285 + s * (0.1111111111111111 +
    s * (-0.09090909090909091 + s * 0.07692307692307693))))));
  if (inv) r = HALF - r;
  return neg ? -r : r;
}
export function datan2(y, x) {
  if (x === 0) return y > 0 ? HALF : y < 0 ? -HALF : 0;
  const a = datan(y / x);
  return x > 0 ? a : y >= 0 ? a + PI : a - PI;
}
export const dasin = (x) => (x >= 1 ? HALF : x <= -1 ? -HALF : datan(x / Math.sqrt(1 - x * x)));
export const dacos = (x) => HALF - dasin(x);
export function dexp(x) {
  if (x < -60) return 0;
  if (x > 60) x = 60;
  const n = Math.floor(x * 1.4426950408889634 + 0.5);
  const r = x - n * 0.6931471805599453;
  let t = 1 + r * (1 + r * (0.5 + r * (1 / 6 + r * (1 / 24 + r * (1 / 120 + r * (1 / 720 + r / 5040))))));
  let k = n < 0 ? -n : n, b = n < 0 ? 0.5 : 2;
  while (k) { if (k & 1) t *= b; b *= b; k >>= 1; }
  return t;
}
export function dlog(x) {
  let e = 0;
  while (x > 1.4142135623730951) { x *= 0.5; e++; }
  while (x < 0.7071067811865476) { x *= 2; e--; }
  const y = (x - 1) / (x + 1), s = y * y;
  return e * 0.6931471805599453 + 2 * y * (1 + s * (1 / 3 + s * (1 / 5 + s * (1 / 7 + s * (1 / 9 + s / 11)))));
}
export const dpow = (x, p) => (x <= 0 ? 0 : dexp(p * dlog(x)));

export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Fraction to move toward a target this step for a first-order lag with the given rate. */
export const ease = (rate, dt) => { const x = rate * dt; return x / (1 + x + 0.48 * x * x) * (1 + 0.48 * x); };

// ---- integer hashing, noise and rng -------------------------------------
export function hash2(ix, iy, seed = 0) {
  let h = Math.imul(ix | 0, 0x27d4eb2d) ^ Math.imul(iy | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Value noise in [-1, 1] with quintic fade. */
export function vnoise(x, y, seed = 0) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const a = hash2(ix, iy, seed), b = hash2(ix + 1, iy, seed), c = hash2(ix, iy + 1, seed), d = hash2(ix + 1, iy + 1, seed);
  return ((a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v) * 2 - 1;
}
/** Gradient noise, roughly [-1, 1]; no grid-aligned creases. */
export function gnoise(x, y, seed = 0) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const g = (i, j, dx, dy) => { const a = hash2(ix + i, iy + j, seed) * 4 - 2, t = a < 0 ? -a : a, gx = t - 1, b = 1 - (gx < 0 ? -gx : gx), gy = a < 0 ? -b : b, l = 1 / Math.sqrt(gx * gx + gy * gy + 1e-9); return (gx * dx + gy * dy) * l; };
  const a = g(0, 0, fx, fy), b = g(1, 0, fx - 1, fy), c = g(0, 1, fx, fy - 1), d = g(1, 1, fx - 1, fy - 1);
  return ((a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v) * 1.55;
}
export function fbm(x, y, oct, seed = 0, gain = 0.5, lac = 2.03) {
  let s = 0, a = 1, n = 0;
  for (let i = 0; i < oct; i++) { s += a * gnoise(x, y, seed + i * 17); n += a; a *= gain; const t = x * 0.8 - y * 0.6; y = (x * 0.6 + y * 0.8) * lac; x = t * lac; }
  return s / n;
}
export function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function strSeed(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }
