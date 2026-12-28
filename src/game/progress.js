// What riding has opened up. No currency, nothing to buy, nothing to wait for.
import { small, kv, saveMarks, loadMarks } from './store.js'; import { SPAWNS, SPOTS, ZONES, MAP } from '../sim/layout.js'; import { hash2 } from '../core/dmath.js';
const FRESH = () => ({ v: 1, born: (Date.now() / 1000 | 0) % 1e6, runs: 0, age: 0, storms: 0, spots: {}, zones: {}, best: {}, dist: 0, tricks: 0, day: {}, notes: {}, name: '', spawn: 'dawn', board: 'allmtn', sky: 'dawn', rode: 0, hints: {} });
export const SETTINGS = { sens: 1, tilt: false, goofy: false, left: false, helmet: false, calm: false, raw: false, music: true, sound: true, haptics: true, ghost: true, quality: 'auto' };
export const SKIES = [{ id: 'dawn', name: 'Sunrise' }, { id: 'day', name: 'Bluebird' }, { id: 'golden', name: 'Golden hour' }, { id: 'dawnstorm', name: 'Dawn storm' }, { id: 'night', name: 'Full moon' }];
export const BOARDS = ['allmtn', 'powder', 'carve', 'park'];
export class Progress {
  constructor(world, mtn) { this.W = world; this.M = mtn; const s = small.read(); this.d = { ...FRESH(), ...(s.d || {}) }; this.S = { ...SETTINGS, ...(s.s || {}) }; this.ghosts = {}; this.dirty = false; }
  async load() { this.had = await loadMarks(this.W.tracks, this.M.trk); this.ghosts = (await kv.get('ghosts')) || {}; navigator.storage?.persist?.().catch(() => {}); }
  save() { small.write({ d: this.d, s: this.S }); } markDirty() { this.dirty = true; }
  flush() { this.save(); if (!this.dirty) return this.pending; this.dirty = false; return (this.pending = saveMarks(this.W.tracks, this.M.trk)); }
  get spawn() { return this.d.spawn; } get board() { return this.d.board; } get sky() { return this.d.sky; }
  bestFor(id) { return this.ghosts[id] || null; }
  setBest(id, g) { this.ghosts[id] = g; kv.set('ghosts', this.ghosts); }
  open(kind, id) { const d = this.d, n = Object.keys(d.spots).length;
    if (kind === 'spawn') return id === 'dawn' || !!d.zones[{ west: 'bowl', teeth: 'teeth', glades: 'glades', gully: 'gully', resort: 'resort' }[id]];
    if (kind === 'sky') return id === 'dawn' || id === 'day' && d.runs >= 1 || id === 'golden' && !!d.zones.resort || id === 'dawnstorm' && (d.storms >= 1 || d.runs >= 5) || id === 'night' && n >= 3;
    if (kind === 'board') return id === 'allmtn' || id === 'powder' && !!d.zones.glades || id === 'carve' && !!d.zones.resort || id === 'park' && d.tricks >= 5; return false; }
  how(kind, id) { return { sky: { day: 'Finish a run', golden: 'Reach the Old Resort', dawnstorm: 'Ride until the first storm', night: 'Find three hidden places' }, board: { powder: 'Reach the Glades', carve: 'Reach the Old Resort', park: 'Land five tricks' }, spawn: { west: 'Ride the Bowl', teeth: 'Reach the Teeth', glades: 'Reach the Glades', gully: 'Reach the Gully', resort: 'Reach the Old Resort' } }[kind]?.[id] || ''; }
  opened(fn) { const all = () => [...SPAWNS.map((s) => ['spawn', s.id, s.name]), ...SKIES.map((s) => ['sky', s.id, s.name]), ...BOARDS.map((b) => ['board', b, { powder: 'Powder board', carve: 'Carving board', park: 'Park board' }[b]])].filter((k) => this.open(k[0], k[1])), a = new Set(all().map((k) => k[0] + k[1])); fn(); return all().filter((k) => !a.has(k[0] + k[1])).map((k) => k[2]); }
  zone(id) { if (this.d.zones[id]) return null; const n = this.opened(() => { this.d.zones[id] = 1; }); this.save(); return n.length ? 'Open now: ' + n.join(', ') : 'First time here'; }
  spot(id) { const n = this.opened(() => { this.d.spots[id] = 1; }); this.save(); return n.length ? 'Open now: ' + n.join(', ') : null; }
  trick() { const n = this.opened(() => { this.d.tricks++; }); if (n.length) this.save(); return n.length ? n.join(', ') : null; }
  note(k) { this.d.notes[k] = (this.d.notes[k] || 0) + 1; }
  finished(sum) { const n = this.opened(() => { this.d.runs++; this.d.age++; this.d.dist += sum.dist; }); this.save(); return n; }
  /** 0..1 how much of a zone has been ridden out. */
  worn() { const M = this.M, c = {}, n = {}; for (let j = 40; j < M.TM - 60; j += 5) for (let i = 60; i < M.TN - 60; i += 5) { const z = ZONES[M.zone(i * 2 + MAP.ox, j * 2)].id; n[z] = (n[z] || 0) + 1; if (M.trk[j * M.TN + i] > 45) c[z] = (c[z] || 0) + 1; } for (const k in n) n[k] = (c[k] || 0) / n[k]; return n; }
  get stormDue() { return this.d.age >= 6 + (hash2(this.d.storms, this.d.born, 3) * 4 | 0); }
  storm() { this.d.age = 0; this.d.storms++; this.W.tracks.wipe(); this.M.trk.fill(0); this.dirty = true; const n = this.opened(() => {}); this.flush(); return n; }
  /** The snow today: deep after a storm, then settling, crusting and softening. */
  cond(sky = this.sky) { const a = this.d.age, f = Math.max(0.12, 0.92 - a * 0.11 - (this.d.storms ? 0 : 0.14)); return sky === 'dawnstorm' || sky === 'storm' ? { fresh: 1, warm: 0, icy: 0 } : { fresh: f, warm: (sky === 'golden' ? 0.75 : sky === 'day' ? 0.55 : 0) * Math.min(1, a / 3), icy: (sky === 'dawn' ? 0.35 : sky === 'night' ? 0.6 : 0) * Math.min(1, a / 5) }; }
  report() { const a = this.d.age, w = this.worn(), un = ZONES.filter((z) => z.id !== 'ridge').sort((p, q) => (w[p.id] || 0) - (w[q.id] || 0)); const s = this.stormDue ? 'Storm tonight' : a === 0 && this.d.storms ? 'Untouched since the storm' : a <= 1 ? 'Deep and barely tracked' : a <= 4 ? 'Settled, still soft' : 'Skied out on the main lines'; return { line: s, fresh: un[0].name, worn: w }; }
}
export const nextHint = (d) => { const l = SPOTS.filter((s) => !d.spots[s.id]); return l.length ? l[(d.runs * 3 + d.storms) % l.length] : null; };
