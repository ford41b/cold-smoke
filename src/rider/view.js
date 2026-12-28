import * as THREE from 'three/webgpu';
import { Fn, attribute, varying, uniformArray, uniform, texture, vec2, vec3, vec4, float, int, positionGeometry, normalGeometry, cameraPosition, mix, saturate, smoothstep, max, min, abs, dot, normalize, pow, reflect, sin, exp, step } from 'three/tsl';
import { env, ambient, air, cloudShade, skyAt, lamp, hg } from '../world/env.js';
import { tex } from '../world/terrain.js';
import { Pose } from './pose.js';

let geo = null, raw = null;
export async function loadRider(base) { let b = new Uint8Array(await (await fetch(base + 'rider.bin')).arrayBuffer()); if (b[0] === 31) b = new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); const [nv, ni] = new Uint32Array(b.buffer, 0, 2); raw = { nv, ni, pos: new Int16Array(b.slice(8, 8 + nv * 6).buffer), a: b.slice(8 + nv * 6, 8 + nv * 14), ix: new Uint16Array(b.slice(8 + nv * 14, 8 + nv * 14 + ni * 2).buffer) }; }
const hex = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
export const KITS = {
  allmtn: { jacket: '#b4571c', yoke: '#23262b', pants: '#2c3238', trim: '#15171a', helmet: '#17191c', lens: '#ff8a2b', board: ['#16181c', '#d9cbb0', '#c25a1e'] },
  powder: { jacket: '#2d5d66', yoke: '#d8cdb6', pants: '#4a4538', trim: '#14181a', helmet: '#d9d4c7', lens: '#3fa7c9', board: ['#e3dccb', '#245a66', '#d7772a'] },
  carve:  { jacket: '#8e1f22', yoke: '#1a1b1f', pants: '#1d1f24', trim: '#0f1012', helmet: '#8e1f22', lens: '#d8b13a', board: ['#0f1012', '#b8262a', '#e8e4da'] },
  park:   { jacket: '#c9a22c', yoke: '#3a4136', pants: '#6d6a5e', trim: '#1c1d1b', helmet: '#26302b', lens: '#8f6bd6', board: ['#c9a22c', '#1b1c1e', '#e8e2d4'] },
};
//            colour key, gloss, metal/lens, cloth
const MAT = [['jacket', .25, 0, 1], ['pants', .18, 0, 1], ['trim', .3, 0, 1], ['trim', .35, 0, .4], ['helmet', .62, 0, 0], ['trim', .5, 0, 0], ['lens', 1, 1, 0], ['trim', .1, 0, 1], ['trim', .2, 0, .6], ['trim', .35, 0, .3], ['board', .85, 0, 0], ['base', .9, 0, 0], ['trim', .5, 0, 0], ['edge', .9, .6, 0], ['yoke', .25, 0, 1], ['trim', .2, 0, 1]];

export class RiderView {
  constructor(shadows, { ghost = false } = {}) {
    this.pose = new Pose(); this.ghost = ghost; this.snow = uniform(0.15); this.flap = uniform(0); this.opacity = uniform(ghost ? 0.5 : 1); this.hideHead = uniform(0); this.flex = uniform(0); this.sunVis = uniform(1);
    const g = this.geo = new THREE.BufferGeometry(), n = raw.nv, p = new Float32Array(n * 3), nr = new Float32Array(n * 3), w = new Float32Array(n * 4), pr = new Float32Array(n * 4), col = this.col = new Float32Array(n * 3); for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) { p[i * 3 + k] = raw.pos[i * 3 + k] / 16000; nr[i * 3 + k] = (raw.a[i * 8 + k] << 24 >> 24) / 127; } const m = MAT[raw.a[i * 8 + 3]]; w[i * 4] = raw.a[i * 8 + 5]; w[i * 4 + 1] = raw.a[i * 8 + 6]; w[i * 4 + 2] = raw.a[i * 8 + 7] / 255; w[i * 4 + 3] = raw.a[i * 8 + 4] / 255; pr[i * 4] = m[1]; pr[i * 4 + 1] = m[2]; pr[i * 4 + 2] = m[3]; pr[i * 4 + 3] = raw.a[i * 8 + 5] === 2 ? 1 : 0; }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nr, 3)); g.setAttribute('skin', new THREE.BufferAttribute(w, 4)); g.setAttribute('prm', new THREE.BufferAttribute(pr, 4)); this.colA = new THREE.BufferAttribute(col, 3); g.setAttribute('tint', this.colA); g.setIndex(new THREE.BufferAttribute(raw.ix, 1)); this.setKit('allmtn');
    this.bones = uniformArray(this.pose.mats, 'mat4'); const sk = attribute('skin', 'vec4'), pm = attribute('prm', 'vec4'), ripple = sin(env.time.mul(31).add(positionGeometry.y.mul(37)).add(positionGeometry.z.mul(19))).mul(sin(env.time.mul(17).add(positionGeometry.x.mul(23)))).mul(0.0075).mul(this.flap).mul(pm.z), bend = positionGeometry.z.mul(positionGeometry.z).mul(this.flex).mul(step(14.5, sk.x)), lp = positionGeometry.add(normalGeometry.mul(ripple)).add(vec3(0, bend, 0)), A = this.bones.element(int(sk.x)), B = this.bones.element(int(sk.y));
    const wp0 = A.mul(vec4(lp, 1)).xyz.mul(sk.z).add(B.mul(vec4(lp, 1)).xyz.mul(sk.z.oneMinus())), wn0 = A.mul(vec4(normalGeometry, 0)).xyz.mul(sk.z).add(B.mul(vec4(normalGeometry, 0)).xyz.mul(sk.z.oneMinus())), hid = pm.w.mul(this.hideHead), pos = mix(wp0, vec3(0, -9999, 0), hid);
    const wp = varying(pos), wn = varying(wn0), rest = varying(positionGeometry), prm = varying(pm), tint = varying(attribute('tint', 'vec3')), ao = varying(sk.w);
    const m = this.mat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, transparent: ghost, depthWrite: true }); m.positionNode = pos;
    if (ghost) m.colorNode = Fn(() => { const N = normalize(wn), V = normalize(cameraPosition.sub(wp)), f = pow(abs(dot(N, V)).oneMinus(), 1.6); return vec4(air(ambient(N).mul(vec3(0.7, 1.0, 1.25)).mul(f.mul(1.5).add(0.35)).add(env.sunCol.mul(f).mul(0.10)), wp), f.mul(0.65).add(0.16).mul(this.opacity)); })();
    else m.colorNode = Fn(() => {
      const L = env.sunDir, V = normalize(cameraPosition.sub(wp)), cl = prm.z, t1 = texture(tex.grain, rest.xy.add(rest.zz).mul(2.3)), t2 = texture(tex.windy, vec2(rest.z.add(rest.x), rest.y).mul(1.25)), n0 = normalize(wn), nn = normalize(n0.add(vec3(t2.r.sub(0.5), t2.g.sub(0.5), t2.r.sub(t2.g)).mul(cl.mul(0.20))).add(vec3(t1.r.sub(0.5), t1.g.sub(0.5), t1.g.sub(t1.r)).mul(cl.mul(0.16)))), N = nn;
      const vis = shadows.rider.sample(wp.add(n0.mul(0.03)).add(L.mul(0.035)), [[-0.7, -0.35], [0.35, -0.7], [0.7, 0.35], [-0.35, 0.7]]).mul(shadows.trees.sample(wp, [[0, 0]])).mul(this.sunVis).mul(cloudShade(wp));
      const nl = dot(N, L), dif = saturate(nl.add(cl.mul(0.12)).div(cl.mul(0.12).add(1))), H = normalize(L.add(V)), nh = saturate(dot(N, H)), nv = saturate(dot(N, V)), fr = pow(nv.oneMinus(), 5);
      const alb = tint.mul(t2.b.sub(0.5).mul(0.28).mul(cl).add(1)).toVar(), o = ao.mul(ao).mul(0.35).add(ao.mul(0.65));
      // snow on shoulders, hood, laps, helmet, boots and the topsheet
      const leg = smoothstep(0.98, 0.78, rest.y).mul(step(prm.y, 0.5)), sn0 = smoothstep(0.80, 1.02, n0.y.mul(0.62).add(t1.b.mul(0.50)).add(this.snow.mul(0.30)).add(t2.b.sub(0.5).mul(0.20)).add(step(14.5, prm.w).mul(0)).sub(prm.y)).mul(smoothstep(0.02, 0.25, this.snow)), sn = mix(sn0, smoothstep(0.60, 0.95, t2.b.mul(0.45).add(t1.b.mul(0.35)).add(float(0.55).sub(rest.y).mul(0.55)).add(this.snow.mul(0.55))).mul(smoothstep(0.08, 0.4, this.snow)).mul(0.85), leg); alb.assign(mix(alb, vec3(0.88, 0.9, 0.93), sn));
      const light = env.sunCol.mul(dif).mul(vis).div(Math.PI).add(ambient(N).mul(o)), c = alb.mul(light).toVar();
      const gl = prm.x, ex = exp(gl.mul(8).add(1.5)), sp = pow(nh, ex).mul(ex.mul(0.02).add(0.05)).mul(gl); c.addAssign(env.sunCol.mul(vis).mul(sp.add(pow(saturate(dot(V.negate(), L)), 6).mul(pow(nv.oneMinus(), 2.5)).mul(0.20).mul(cl))).mul(sn.oneMinus()));
      const R = reflect(V.negate(), N), rs = mix(env.bounce, skyAt(normalize(vec3(R.x, max(R.y, 0.02), R.z))), smoothstep(-0.12, 0.10, R.y)); c.addAssign(rs.mul(fr.mul(0.75).add(0.035)).mul(gl).mul(o)); // clear coat
      const lens = rs.mul(mix(tint, vec3(1), fr)).mul(1.15).add(env.sunCol.mul(pow(nh, 500).mul(6)).mul(vis)).add(tint.mul(0.02)); c.assign(mix(c, lens, smoothstep(0.75, 0.95, prm.y)));
      c.addAssign(lamp(wp, N).mul(alb).mul(0.15)); return vec4(air(c, wp), 1);
    })();
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = ghost ? 8 : 0;
    if (!ghost) for (const map of [shadows.rider, shadows.trees].slice(0, 1)) { const d = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }); d.positionNode = pos; d.colorNode = vec4(varying(dot(pos.sub(map.c), env.sunDir)), 0, 0, 1); const s = new THREE.Mesh(g, d); s.frustumCulled = false; map.scene.add(s); this.caster = s; }
  }
  setKit(id) { const k = KITS[id] || KITS.allmtn, cols = {}; for (const n of ['jacket', 'yoke', 'pants', 'trim', 'helmet', 'lens']) cols[n] = hex(k[n]); cols.edge = [.55, .56, .58]; const bd = k.board.map(hex); cols.base = bd[2]; for (let i = 0; i < raw.nv; i++) { const m = MAT[raw.a[i * 8 + 3]][0]; let c = cols[m]; if (m === 'board') { const x = raw.pos[i * 3] / 16000, z = raw.pos[i * 3 + 2] / 16000, s = Math.sin(z * 5.2 + 0.6) * 0.085; c = Math.abs(x - s) < 0.016 ? bd[2] : (x > s) !== (z > 0.1) ? bd[0] : bd[1]; } this.col.set(c, i * 3); } this.colA.needsUpdate = true; }
  update(s, dt, look) { this.pose.update(s, dt, look); this.flap.value = s.mode === 1 ? 1.2 : Math.min(1.4, (s.speed / 16) ** 1.5); this.flex.value += ((s.mode === 0 ? Math.min(0.10, Math.abs(s.alat) * 0.0035 + (s.an - 9.8) * 0.0008) : s.mode === 1 ? 0.012 : 0) - this.flex.value) * Math.min(1, dt * 14); }
}
