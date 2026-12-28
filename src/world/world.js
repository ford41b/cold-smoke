// Puts the mountain on screen: owns the renderer, the scene and the final grade.
import * as THREE from 'three/webgpu';
import { pass, Fn, vec2, vec3, vec4, float, uniform, screenUV, mix, max, min, dot, smoothstep, saturate, pow, length, renderOutput, mrt, output, texture, screenCoordinate, fract, exp, convertToTexture } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { env, setLighting, PRESETS, ign, hash21 } from './env.js';
import { TerrainView, farMesh, loadTerrainTextures, pixelAngle } from './terrain.js';
import { skyMesh } from './sky.js';
import { Tracks } from './tracks.js';
import { Shadows } from './shadows.js';
import { Structures, loadStructureTextures } from './structures.js';
import { Trees, Rocks, loadPropTextures, treeSnow } from './props.js';

export const QUALITY = [
  { name: 'Low',    dpr: 1.0,  K: 1.15, minTile: 4, samples: 1, bloom: false, treeRange: 24, nearTrees: 50,  rocks: 90,  rockRange: 140, treeShadow: 512,  riderShadow: 256, spray: 0.45 },
  { name: 'Medium', dpr: 1.35, K: 1.45, minTile: 2, samples: 4, bloom: false, treeRange: 32, nearTrees: 90,  rocks: 170, rockRange: 200, treeShadow: 1024, riderShadow: 512, spray: 0.75 },
  { name: 'High',   dpr: 1.8,  K: 1.75, minTile: 2, samples: 4, bloom: true,  treeRange: 42, nearTrees: 130, rocks: 260, rockRange: 260, treeShadow: 1024, riderShadow: 512, spray: 1 },
];
export const grade = { exposure: uniform(1), vignette: uniform(0.30), flash: uniform(0), warm: uniform(0), fade: uniform(1), sat: uniform(1), grain: uniform(0.013), speed: uniform(0), mono: uniform(0), bars: uniform(0) };

export class World {
  constructor(canvas, { forceWebGL = false, quality = 2 } = {}) {
    this.q = { ...QUALITY[quality] }; this.level = quality; this.canvas = canvas;
    this.renderer = new THREE.WebGPURenderer({ canvas, antialias: false, forceWebGL, powerPreference: 'high-performance' });
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(62, 9 / 19.5, 0.12, 18000); this.scale = 1;
  }
  async init(mtn, base, progress = () => {}) {
    await this.renderer.init(); this.backend = this.renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2';
    this.renderer.toneMapping = THREE.NoToneMapping; this.mtn = mtn; progress(0.1);
    await Promise.all([loadTerrainTextures(base), loadPropTextures(base), loadStructureTextures(base)]); progress(0.5);
    this.tracks = new Tracks(); this.shadows = new Shadows(this.q); this.terrain = new TerrainView(mtn, this.tracks, this.shadows); this.terrain.K = this.q.K; this.terrain.kU.value = this.q.K; this.terrain.minSize = this.q.minTile; progress(0.7);
    this.trees = new Trees(mtn, this.terrain, this.shadows, this.q); this.rocks = new Rocks(mtn, this.terrain, this.shadows, this.q);
    this.structures = new Structures(mtn, this.terrain, this.shadows);
    this.scene.add(this.terrain.mesh, farMesh(mtn), skyMesh(), this.trees.group, this.rocks.group, this.structures.group);
    this.trees.capture(this.renderer); progress(0.85); this.post();
  }
  post() {
    const p = this.pass = pass(this.scene, this.camera, { samples: this.q.samples }), c = p.getTextureNode(), G = grade; let col = c.rgb;
    if (this.q.bloom) { const b = bloom(c, 0.16, 0.85, 1.6); b.setResolutionScale?.(0.25); this.bloomNode = b; col = col.add(b.rgb); }
    const film = Fn(([x]) => { // filmic curve with a long shoulder: bright snow keeps its shape
      const v = max(x, 0).mul(0.74), a = v.mul(v.mul(2.51).add(0.03)), b = v.mul(v.mul(2.43).add(0.59)).add(0.14); return saturate(a.div(b));
    });
    const out = Fn(() => {
      const uv = screenUV, q = uv.sub(0.5), r = length(q.mul(vec2(0.9, 1))), x = col.mul(env.exposure).mul(env.wb).mul(G.exposure).toVar();
      x.mulAssign(float(1).sub(smoothstep(0.32, 0.95, r).mul(G.vignette)));
      x.mulAssign(mix(vec3(1), vec3(1.065, 1.0, 0.915), G.warm));
      const l = dot(x, vec3(0.2126, 0.7152, 0.0722)); x.assign(mix(vec3(l), x, G.sat.mul(1.10)));
      const pk = max(x.r, max(x.g, x.b)), y = film(x).toVar(); y.assign(mix(y, vec3(dot(y, vec3(0.33))), smoothstep(2.5, 9, pk).mul(0.6)));  // let highlights go white, not coloured
      y.assign(mix(y, y.mul(y).mul(float(3).sub(y.mul(2))), 0.30)); // a little print contrast
      y.addAssign(hash21(screenCoordinate.xy.add(fract(env.time.mul(7.1)).mul(911))).sub(0.5).mul(G.grain));
      y.assign(mix(y, vec3(1), G.flash)); y.mulAssign(G.fade); const bar = smoothstep(G.bars, G.bars.add(0.002), uv.y).mul(smoothstep(G.bars, G.bars.add(0.002), float(1).sub(uv.y))); y.mulAssign(mix(1, bar, G.bars.greaterThan(0.001).select(1, 0)));
      return vec4(pow(saturate(y), vec3(1 / 2.2)), 1);
    })();
    const PP = THREE.RenderPipeline ?? THREE.PostProcessing; this.pipeline = new PP(this.renderer); this.pipeline.outputColorTransform = false; this.pipeline.outputNode = out;
  }
  resize(w, h, dpr, force) { if (this.keep && !force) { this.keep = [w, h, dpr]; return; } this.w = w; this.h = h; this.dpr = dpr; const d = force || Math.min(dpr, this.q.dpr) * this.scale; this.renderer.setPixelRatio(d); this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.pxH = h * d; }
  /** Lock to a vertical 9:16 frame while an edit is being recorded. */
  film(on) { if (on) { this.keep = [this.w, this.h, this.dpr]; this.canvas.classList.add('film'); this.resize(405, 720, 9, 1.7778); } else if (this.keep) { this.canvas.classList.remove('film'); const k = this.keep; this.keep = null; this.resize(...k); } }
  setPreset(id, over = {}) {
    const p = { ...PRESETS[id], ...over }; this.preset = id; setLighting(p); this.terrain.bakeShade(env.sunDir.value); this.trees.relight(); this.shadows.dirty = true; this.rocks.lastX = 1e9;
    env.windK.value = over.wind ?? (p.mist > 0.5 ? 0.9 : 0.35);
  }
  setConditions(c) { Object.assign(this.mtn.cond, c); const t = this.terrain.cond; t.fresh.value = this.mtn.cond.fresh; t.warm.value = this.mtn.cond.warm; t.icy.value = this.mtn.cond.icy; treeSnow.value = 0.45 + 0.55 * this.mtn.cond.fresh; }
  /** focus: where detail matters (the rider) */
  update(dt, focus) {
    env.time.value += dt; const w = env.wind.value; env.cloudOff.value.x -= w.x * dt * 0.0011; env.cloudOff.value.y -= w.y * dt * 0.0011;
    const c = this.camera; c.updateMatrixWorld(); pixelAngle.value = 2 * Math.tan(c.fov * Math.PI / 360) / (this.pxH || 800);
    this.terrain.update(c); const fx = focus.x * 0.6 + c.position.x * 0.4, fz = focus.z * 0.6 + c.position.z * 0.4;
    if (this.trees.update(c.position.x, c.position.z)) this.shadows.dirty = this.shadows.dirty || false; this.rocks.update(c.position.x, c.position.z);
    this.tracks.update(this.renderer, fx, fz); this.shadows.update(this.renderer, focus, env.sunDir.value);
  }
  render() { this.pipeline.render(); }
}
