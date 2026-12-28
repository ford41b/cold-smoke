// The Daily Drop: one date, one start, one sky, one job. Same for everybody, no server.
import { strSeed, rng } from '../core/dmath.js'; import { weight } from './tricks.js';
export const today = () => new Date().toISOString().slice(0, 10);
const STARTS = [
  { n: 'First Light to the creek', x: -58, z: 128, p: 0, end: 1085 }, { n: 'West Cornice', x: -420, z: 250, p: .35, end: 1080 }, { n: 'The Teeth, front door', x: 512, z: 372, p: 0, end: 1150 }, { n: 'Into the Glades', x: -330, z: 1095, p: 0, end: 2080 }, { n: 'Down the Gully', x: 8, z: 1080, p: -.2, end: 2050 }, { n: 'The Old Resort', x: 600, z: 1200, p: -.2, end: 2320 }, { n: 'East side to the Blue Room', x: 150, z: 300, p: .05, end: 1200 }, { n: 'The Ninety and the lodge', x: 480, z: 1850, p: 0, end: 2720 }, { n: 'Pillow country', x: -345, z: 1300, p: 0, end: 2440 },
];
const n = (e) => e.type === 'land' && e.quality >= 0, max = (l, f) => l.reduce((a, e) => Math.max(a, f(e)), 0);
const JOBS = [
  { t: 'Link 12 clean turns', f: (s) => s.turns, g: 12, u: ' turns' }, { t: 'Land a 360', f: (s) => max(s.log.filter(n), (e) => e.spin), g: 360, u: '°', big: 1 }, { t: 'Fly 25 metres', f: (s) => max(s.log.filter(n), (e) => e.len), g: 25, u: ' m' },
  { t: 'Hold your flow above half the way down', f: (s) => Math.round(s.flow * 100), g: 50, u: '%' }, { t: 'Reach 90 km/h without falling', f: (s) => (s.crashes ? 0 : Math.round(s.top)), g: 90, u: ' km/h' }, { t: 'Two seconds of air, all in', f: (s) => +s.airT.toFixed(1), g: 2, u: ' s', d: 1 },
  { t: 'Top to bottom, never falling', f: (s) => (s.crashes || s.rewound ? 0 : 1), g: 1, u: '' }, { t: 'Land three grabs', f: (s) => s.log.filter((e) => n(e) && e.grabT > .25).length, g: 3, u: ' grabs' }, { t: 'Brush past eight trees', f: (s) => s.log.filter((e) => e.type === 'nearMiss').length, g: 8, u: ' trees', w: 1 },
  { t: 'One flip, landed', f: (s) => max(s.log.filter(n), (e) => e.flips), g: 1, u: '' },
];
export function dailyFor(date = today()) {
  const r = rng(strSeed('cold smoke ' + date)), s = STARTS[(r() * STARTS.length) | 0], wood = s.x < 60 && s.z > 1000, jobs = JOBS.filter((j) => !j.w || wood), j = jobs[(r() * jobs.length) | 0], sky = ['dawn', 'day', 'golden', 'dawnstorm', 'dawn', 'day', 'golden', 'night'][(r() * 8) | 0], fresh = sky === 'dawnstorm' ? 1 : .35 + r() * .6;
  return { date, seed: strSeed(date + '!') | 0, start: s, job: j, sky, cond: { fresh, warm: sky === 'golden' ? r() * .8 : 0, icy: fresh < .6 ? r() * .8 : 0 }, slab: r() < .2 };
}
/** 0..1000: the job is most of it, style and pace the rest. */
export function scoreDaily(d, s) { const got = d.job.f(s), done = got >= d.job.g, pace = Math.min(1, (d.start.end - d.start.z) / Math.max(20, s.t) / 13), style = Math.min(1, s.log.reduce((a, e) => a + weight(e), 0) / 9); return { got, done, score: Math.round((done ? 450 : 300 * Math.min(1, got / d.job.g)) + 230 * s.flow + 170 * pace + 150 * style - Math.min(200, s.crashes * 70)) }; }
