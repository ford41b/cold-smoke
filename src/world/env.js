// Lighting state shared by every material, and the TSL helpers that use it.
import * as THREE from 'three/webgpu';
import { Fn, uniform, texture, vec2, vec3, vec4, float, mix, max, min, exp, dot, normalize, sqrt, abs, sign, asin, atan, length, smoothstep, saturate, pow, cameraPosition, select, fract, sin, screenCoordinate, exp2, clamp } from 'three/tsl';
import { buildSky, SKY_W, SKY_H } from './atmo.js';

const U = (v) => uniform(v);
export const env = {
  sunDir: U(new THREE.Vector3(0.5, 0.2, 0.8).normalize()), sunCol: U(new THREE.Vector3(1, 1, 1)),
  a0: U(new THREE.Vector3()), ax: U(new THREE.Vector3()), ay: U(new THREE.Vector3()), az: U(new THREE.Vector3()), bounce: U(new THREE.Vector3()),
  time: U(0), wind: U(new THREE.Vector2(0.8, 0.6)), windK: U(0.3), haze: U(1.0), mist: U(0), mistCol: U(new THREE.Vector3()), cloudCov: U(0.35), cloudAmt: U(1), cloudOff: U(new THREE.Vector2()), glow: U(1), flow: U(0), storm: U(0),
  aurora: U(0), night: U(0), lampPos: U(new THREE.Vector3()), lampDir: U(new THREE.Vector3(0, 0, 1)), lampI: U(0), exposure: U(1), sparkle: U(1), wb: U(new THREE.Vector3(1, 1, 1)),
};
const skyData = new Float32Array(SKY_W * SKY_H * 4);
export const skyTex = new THREE.DataTexture(new Uint16Array(SKY_W * SKY_H * 4), SKY_W, SKY_H, THREE.RGBAFormat, THREE.HalfFloatType);
skyTex.minFilter = skyTex.magFilter = THREE.LinearFilter; skyTex.wrapS = THREE.RepeatWrapping; skyTex.wrapT = THREE.ClampToEdgeWrapping; skyTex.needsUpdate = true;
export const cloudTex = new THREE.Texture(); cloudTex.wrapS = cloudTex.wrapT = THREE.RepeatWrapping;

const loader = new THREE.ImageBitmapLoader(); loader.setOptions({ imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
export function loadTex(t, url, srgb = false, aniso = 4) {
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = aniso; t.flipY = false;
  return loader.loadAsync(url).then((b) => { t.image = b; t.needsUpdate = true; return t; });
}

export const PRESETS = {
  //          azimuth from +z toward +x, elevation, haze ...
  dawn:   { name: 'Sunrise',    az: 38,  el: 9,   turb: 1.25, haze: 1.15, cov: 0.30, exp: 1.05, mist: 0.0, spark: 1.0 },
  day:    { name: 'Bluebird',   az: 66,  el: 31,  turb: 0.45, haze: 0.8, cov: 0.12, exp: 0.90, wb: 0.10, mist: 0.0, spark: 1.0 },
  golden: { name: 'Golden Hour', az: -52, el: 9, turb: 1.7,  haze: 1.2, cov: 0.42, exp: 0.78, mist: 0.0, spark: 1.0 },
  storm:  { name: 'Storm',      az: 30,  el: 22,  turb: 3.0,  haze: 6.0,  cov: 1.0,  exp: 0.85, mist: 1.0, spark: 0.15 },
  dawnstorm: { name: 'Dawn Storm', az: 34, el: 8, turb: 2.6,  haze: 4.0,  cov: 0.86, exp: 0.95, mist: 0.62, spark: 0.4 },
  night:  { name: 'Full Moon',  az: 48,  el: 34,  turb: 0.6,  haze: 0.9,  cov: 0.18, exp: 1.0, mist: 0.0, spark: 0.8, night: 1 },
};
const D = Math.PI / 180, toHalf = THREE.DataUtils.toHalfFloat;
export function setLighting(p) {
  const az = p.az * D, el = p.el * D, s = [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)];
  env.sunDir.value.set(...s);
  const sky = buildSky(s, { turbidity: p.turb }), st = p.mist, n = p.night ? 1 : 0;
  // overcast: fold the sky toward one even grey dome; night: moonlight is dim, blue sunlight
  const grey = (sky.amb[0][0] + sky.amb[0][1] + sky.amb[0][2]) / 3 + (sky.sun[0] + sky.sun[1] + sky.sun[2]) / 3 * 0.055;
  const nk = n ? [0.030, 0.040, 0.062] : [1, 1, 1], h = skyTex.image.data;
  for (let i = 0; i < SKY_W * SKY_H; i++) for (let k = 0; k < 3; k++) { const y = Math.floor(i / SKY_W) / SKY_H; const g = grey * [0.96, 1, 1.05][k] * (0.78 + 0.35 * y); h[i * 4 + k] = toHalf(Math.min(60000, (sky.tex[i * 4 + k] * (1 - st * 0.94) + g * st * 0.94) * nk[k])); h[i * 4 + 3] = 15360; }
  skyTex.needsUpdate = true;
  const sk = (1 - st * 0.93), set = (u, a, f) => u.value.set(a[0] * f[0], a[1] * f[1], a[2] * f[2]);
  env.sunCol.value.set(sky.sun[0] * sk * nk[0], sky.sun[1] * sk * nk[1], sky.sun[2] * sk * nk[2]).multiplyScalar(n ? 0.9 : 1);
  const A = sky.amb.map((c) => c.slice()); const G = [grey * 0.9, grey * 0.95, grey]; for (let k = 0; k < 3; k++) { A[0][k] = A[0][k] * (1 - st) + G[k] * st * 1.3; for (let q = 1; q < 4; q++) A[q][k] *= 1 - st * 0.8; }
  for (const c of A) for (let k = 0; k < 3; k++) c[k] *= 0.86; env.sunCol.value.multiplyScalar(1.3);
  set(env.a0, A[0], nk); set(env.ax, A[1], nk); set(env.ay, A[2], nk); set(env.az, A[3], nk);
  const b = env.bounce.value; b.set(0, 0, 0); for (let k = 0; k < 3; k++) { const v = (sky.sun[k] * sk * Math.max(0.05, s[1] + 0.25) * 0.24 + A[0][k] * 0.9) * nk[k]; if (k === 0) b.x = v; else if (k === 1) b.y = v; else b.z = v; }
  env.haze.value = p.haze; env.mist.value = st; env.mistCol.value.set(G[0] * nk[0], G[1] * nk[1], G[2] * nk[2]).multiplyScalar(1.02);
  env.cloudCov.value = p.cov; env.night.value = n; env.aurora.value = n; env.lampI.value = n ? 1 : 0; env.sparkle.value = p.spark; env.storm.value = st;
  // expose for sunlit snow on a slope that falls toward +z
  const nd = Math.pow(Math.max(0, (s[1] * 0.93 + s[2] * 0.37 + 0.16) / 1.16), 1.15), W = [0.3, 0.59, 0.11]; let lum = 0; const cs = []; for (let k = 0; k < 3; k++) { cs[k] = nk[k] * (sky.sun[k] * 1.3 * sk * nd / Math.PI * (n ? 0.9 : 1) + (A[0][k] + A[2][k] * 0.6)) * 0.9; lum += W[k] * cs[k]; }
  env.wb.value.set(...cs.map((c) => Math.pow(lum / c, n ? 0.35 : p.wb ?? 0.62))); // a camera half-corrects for the colour of the light
  env.exposure.value = (n ? 0.40 : 0.54) * p.exp / lum;
}

// ---- TSL ---------------------------------------------------------------------------
export const skyAt = Fn(([d]) => { const e = asin(clamp(d.y, -1, 1)).div(Math.PI / 2), v = sign(e).mul(sqrt(abs(e))).mul(0.5).add(0.5), u = atan(d.x, d.z).div(Math.PI * 2).add(0.5); return texture(skyTex, vec2(u, v), 0).rgb; });
export const ambient = Fn(([n]) => max(env.a0.add(env.ax.mul(n.x.mul(0.62))).add(env.ay.mul(n.y.mul(0.62))).add(env.az.mul(n.z.mul(0.62))).add(env.bounce.mul(n.y.mul(-0.5).add(0.5))), vec3(0)));
/** Air between the eye and a point: extinction plus sky-coloured in-scatter that glows toward the sun. */
export const air = Fn(([col, wp]) => {
  const v = wp.sub(cameraPosition), d = length(v), dir = v.div(max(d, 0.001));
  const alt = exp(wp.y.add(cameraPosition.y).mul(0.5).sub(1900).mul(-0.00075));       // thicker lower down
  const t = d.mul(env.haze).mul(alt).mul(0.000021);
  const ext = exp(vec3(0.62, 0.92, 1.5).mul(t).negate());
  const far = skyAt(normalize(vec3(dir.x, max(dir.y, 0.0).mul(0.6).add(0.015), dir.z)));
  const c1 = col.mul(ext).add(far.mul(vec3(1).sub(ext)));
  const m = float(1).sub(exp(d.mul(env.mist).mul(-0.0085))).mul(0.97);
  return mix(c1, env.mistCol, m);
});
export const hg = Fn(([mu, g]) => { const g2 = g.mul(g); return float(1).sub(g2).div(pow(max(float(1).add(g2).sub(g.mul(mu).mul(2)), 1e-3), 1.5)).mul(0.0796); });
export const cloudShade = Fn(([p]) => { // moving cloud shadows on the ground
  const q = p.xz.add(env.sunDir.xz.div(max(env.sunDir.y, 0.12)).mul(900)).mul(1 / 5200).add(env.cloudOff), c = texture(cloudTex, q).r.mul(0.7).add(texture(cloudTex, q.mul(2.7)).b.mul(0.3));
  const cov = env.cloudCov, s = smoothstep(float(0.72).sub(cov.mul(0.42)), float(0.86).sub(cov.mul(0.34)), c); return float(1).sub(s.mul(0.72).mul(float(1).sub(env.mist)));
});
export const lamp = Fn(([wp, n]) => { const v = env.lampPos.sub(wp), d2 = dot(v, v).add(0.6), l = v.div(sqrt(d2)), c = dot(l.negate(), env.lampDir); const sp = smoothstep(0.80, 0.985, c).mul(0.85).add(smoothstep(0.55, 0.9, c).mul(0.15)); return vec3(1.0, 0.93, 0.82).mul(sp.mul(saturate(dot(n, l).mul(0.8).add(0.2))).mul(env.lampI).mul(26).div(d2.add(6))); });
export const hash21 = Fn(([p]) => { const q = fract(p.mul(vec2(0.1031, 0.1030))), a = q.add(dot(q, q.yx.add(33.33))); return fract(a.x.add(a.y).mul(a.x)); });
export const ign = fract(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715))).mul(52.9829189)); // interleaved gradient noise
export const uniformOf = U;
