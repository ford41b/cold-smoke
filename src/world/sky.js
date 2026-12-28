import * as THREE from 'three/webgpu';
import { Fn, vec2, vec3, vec4, float, texture, normalize, positionLocal, positionWorld, cameraPosition, varying, smoothstep, saturate, mix, max, dot, pow, exp, fract, floor, length, sin, abs, step } from 'three/tsl';
import { env, skyAt, cloudTex, hg, hash21 } from './env.js';

export function skyMesh() {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: true });
  m.colorNode = Fn(() => {
    const d = normalize(positionWorld.sub(cameraPosition)), L = env.sunDir, mu = dot(d, L), col = skyAt(d).toVar();
    // the disc, and the bloom a lens adds around it
    const clear = float(1).sub(env.mist);
    col.addAssign(env.sunCol.mul(smoothstep(0.99988, 0.99997, mu).mul(mix(30, 14, env.night)).add(pow(saturate(mu), 900).mul(0.55)).add(pow(saturate(mu), 60).mul(0.030))).mul(clear));
    // clouds: a high wispy sheet over a broken deck
    const up = max(d.y, 0.015), fade = smoothstep(0.015, 0.16, d.y), q1 = d.xz.div(up.add(0.10)), q2 = d.xz.div(up.add(0.06));
    const c1 = texture(cloudTex, q1.mul(0.085).add(env.cloudOff.mul(1.0))).r.mul(0.72).add(texture(cloudTex, q1.mul(0.31).add(env.cloudOff.mul(1.6))).b.mul(0.28));
    const cov = env.cloudCov, d1 = smoothstep(float(0.74).sub(cov.mul(0.42)), float(0.98).sub(cov.mul(0.34)), c1);
    const lit = texture(cloudTex, q1.add(L.xz.mul(0.35)).mul(0.085).add(env.cloudOff)).r, sil = saturate(c1.sub(lit).mul(3).add(0.62));
    const ph = hg(mu, float(0.72)).mul(1.6).add(0.10), aM = env.a0.add(env.ay.mul(0.4));
    const cc = env.sunCol.mul(sil.mul(0.12).add(ph)).mul(mix(0.55, 1, exp(d1.mul(-1.6)))).add(aM.mul(0.75));
    col.assign(mix(col, cc, d1.mul(fade).mul(0.92).mul(clear)));
    const c2 = texture(cloudTex, q2.mul(vec2(0.05, 0.035)).add(env.cloudOff.mul(0.4)).add(0.4)).g, d2 = smoothstep(0.50, 0.86, c2).mul(0.42);
    col.assign(mix(col, env.sunCol.mul(ph.mul(0.8).add(0.10)).add(aM.mul(0.7)), d2.mul(fade).mul(clear)));
    // night: stars and aurora
    const st = d.div(max(max(abs(d.x), abs(d.y)), abs(d.z))), sp = vec2(st.x.add(st.y.mul(1.7)), st.z.sub(st.y.mul(1.3))).mul(150), cell = floor(sp), r = hash21(cell);
    const star = smoothstep(0.988, 1, r).mul(smoothstep(0.30, 0.02, length(fract(sp).sub(0.5)))).mul(smoothstep(0, 0.2, d.y)).mul(float(1).sub(d1.mul(fade)));
    const a = d.xz.div(max(d.y, 0.08).add(0.12)), w = texture(cloudTex, a.mul(0.035).add(vec2(env.time.mul(0.0016), 0))).r, band = exp(abs(a.y.negate().sub(1.4).add(w.sub(0.5).mul(7)).add(sin(a.x.mul(0.7).add(env.time.mul(0.05))).mul(0.5))).mul(-1.5)).add(exp(abs(a.y.negate().sub(3.6).add(w.sub(0.5).mul(9))).mul(-1.1)).mul(0.6));
    const rays = texture(cloudTex, vec2(a.x.mul(0.16).add(w.mul(0.5)), env.time.mul(0.006))).b.mul(1.5);
    const au = mix(vec3(0.10, 0.95, 0.45), vec3(0.55, 0.20, 0.85), smoothstep(0.25, 0.75, d.y)).mul(band).mul(rays).mul(smoothstep(0.03, 0.22, d.y));
    col.addAssign(vec3(0.8, 0.9, 1).mul(star.mul(env.night)).mul(0.9).add(au.mul(env.aurora).mul(0.30)).mul(clear));
    return vec4(max(col, vec3(0)), 1);
  })();
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(15000, 40, 24), m); mesh.frustumCulled = false; mesh.renderOrder = 5;
  mesh.onBeforeRender = (r, s, cam) => { mesh.position.copy(cam.position); mesh.updateMatrixWorld(); };
  return mesh;
}
