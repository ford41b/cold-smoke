import { World } from './world/world.js'; import { loadMountain } from './data.js'; import { loadRider } from './rider/view.js'; import { Game } from './game/game.js'; import { Input } from './game/input.js'; import { Progress } from './game/progress.js'; import { silent } from './audio/stub.js';
export async function boot({ canvas, dev, gl, quality = 2, sky, cond, audio, ui, progress = () => {}, base = './' }) {
  const p = [0, 0, 0], on = (i) => (v) => { p[i] = v; progress(p[0] * .4 + p[1] * .5 + p[2] * .1); };
  const mp = loadMountain(base, on(0)), rp = loadRider(base).then(() => on(2)(1)), mtn = await mp, world = new World(canvas, { forceWebGL: gl, quality }); await world.init(mtn, base, on(1)); await rp;
  const P = new Progress(world, mtn); if (!dev) await P.load(); world.resize(innerWidth, innerHeight, devicePixelRatio || 1);
  world.setConditions(cond || P.cond()); world.setPreset(sky || P.sky);
  const game = new Game({ world, mtn, input: new Input(canvas, P.S), audio: audio || silent, ui: ui || silent, settings: P.S, progress: P }); return game;
}
