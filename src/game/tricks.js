import { GRABS } from '../sim/rider.js';
/** Say a landing out loud. Returns null for a plain hop. */
export function trickName(e, goofy, switched) {
  const p = [], fr = e.dir * (goofy ? -1 : 1) * (switched ? -1 : 1) > 0;
  if (e.flips) { const f = e.flipDir > 0 ? 'Backflip' : 'Frontflip', n = e.flips > 1 ? 'Double ' : ''; p.push(e.spin >= 360 ? `${n}Cork ${e.spin}` : n + f); }
  else if (e.spin >= 180) p.push(`${fr ? 'Frontside' : 'Backside'} ${e.spin}`);
  if (e.grab && e.grabT > 0.18) p.push(GRABS[e.grab - 1]);
  if (!p.length && e.airT > 1.15) p.push(e.drop > 7 ? 'Cliff drop' : 'Big air');
  return p.length ? p.join(' ') : null;
}
/** How much a moment is worth to the edit and to a drawn line. */
export const weight = (e) => e.type !== 'land' || e.quality < 0 ? 0 : (e.airT * 1.0 + e.len * 0.03 + Math.max(0, e.drop) * 0.05 + e.spin / 360 * 0.9 + e.flips * 1.4 + (e.grabT > 0.3 ? 0.5 : 0)) * (0.55 + 0.45 * e.quality);
