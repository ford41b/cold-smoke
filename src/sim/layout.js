// The mountain's plan: where things are. Shared by the bake (which sculpts them)
// and the game (which names, dresses and unlocks them). x is centred, z runs downhill.
export const MAP = { nx: 2048, nz: 3072, cell: 1, ox: -1024, oz: 0, baseZ: 2930 };

export const RIDGES = [
  // main crest, west to east
  [[-1024, 330, 2290], [-930, 270, 2352], [-700, 240, 2374], [-450, 215, 2392], [-250, 185, 2414], [-60, 112, 2447], [120, 150, 2441], [260, 205, 2438], [385, 240, 2476], [470, 262, 2456], [562, 250, 2506], [650, 285, 2464], [765, 270, 2492], [880, 300, 2412], [1024, 360, 2350]],
  [[-60, 112, 2447], [-56, 180, 2430], [-52, 250, 2412], [-48, 312, 2396]],                       // the shoulder you start on
  [[-930, 270, 2352], [-950, 700, 2232], [-930, 1200, 2082], [-960, 1700, 1902], [-940, 2300, 1682], [-960, 3072, 1420]],
  [[1024, 360, 2350], [985, 800, 2232], [960, 1300, 2062], [975, 1900, 1852], [950, 2500, 1622], [960, 3072, 1400]],
];
export const LINES = [
  [[-42, 420, 2333], [-34, 560, 2238], [-22, 700, 2154], [-10, 860, 2076], [0, 1000, 2026], [10, 1100, 1992]],                 // bowl floor
  [[-440, 330, 2352], [-445, 480, 2312], [-440, 700, 2240], [-420, 1000, 2098]],                                               // bowl, west flank
  [[225, 330, 2392], [235, 480, 2330], [250, 700, 2250], [240, 1000, 2088]],                                                   // bowl, east flank
  [[-760, 500, 2292], [-740, 800, 2196], [-720, 1100, 2098]],
  [[10, 1100, 1992], [-30, 1250, 1930], [40, 1400, 1869], [95, 1550, 1808], [30, 1700, 1746], [-40, 1850, 1674], [0, 2000, 1612], [70, 2150, 1553], [60, 2300, 1496], [110, 2500, 1424], [200, 2700, 1342], [300, 2880, 1258], [340, 2985, 1217], [350, 3072, 1206]],
  [[-480, 1200, 2036], [-500, 1600, 1880], [-480, 2000, 1722], [-430, 2400, 1560], [-300, 2750, 1398], [-120, 3000, 1276]],     // glades
  [[-760, 1400, 1994], [-760, 1900, 1802], [-700, 2500, 1562]],
  [[560, 620, 2172], [420, 620, 2170], [720, 640, 2172], [560, 1050, 2032]],                                                    // foot of the Teeth
  [[540, 1250, 1966], [520, 1500, 1874], [500, 1900, 1728], [470, 2300, 1578], [430, 2650, 1424], [380, 2900, 1276], [350, 2990, 1218]],
  [[760, 1200, 2010], [760, 1700, 1836], [740, 2300, 1620], [680, 2800, 1392]],
  [[-1024, 0, 2110], [-600, 0, 2210], [-200, 0, 2340], [0, 0, 2352], [300, 0, 2330], [560, 0, 2300], [1024, 0, 2150]],          // the back side
  [[-1024, 3072, 1400], [-500, 3072, 1290], [0, 3072, 1240], [350, 3072, 1206], [700, 3072, 1300], [1024, 3072, 1390]],
];

export const GULLY = LINES[4].slice(0, 9).map(([x, z]) => [x, z]).concat([[95, 2420]]);
export const FALL = { x: 32, z: 1702, h: 10 };            // the frozen waterfall
export const LODGE = { x: 335, z: 2478, w: 15, l: 27, yaw: 0 };
export const CABIN = { x: -610, z: 1980, w: 8, l: 10, yaw: 0 };
export const KICKER = { x: 455, z: 2085, h: 5.2, L: 24, w: 12 };
export const CAVE = { ax: 238, az: 1085, bx: 176, bz: 1150, w: 9, d: 6.5 };
export const LIFT = { ax: 560, az: 2905, bx: 625, bz: 1300, n: 15 };
export const ARCH = { x: 512, z: 452 };

// natural and built hits: x, z, height, ramp length, half-width, kind
export const HITS = [
  [-54, 208, 1.0, 13, 40, 'roller'], [-49, 306, 1.5, 12, 26, 'lip'],
  [-95, 520, 1.7, 11, 15, 'lip'], [-12, 640, 1.9, 12, 14, 'lip'], [48, 790, 1.6, 11, 14, 'lip'], [-62, 905, 2.2, 13, 16, 'lip'], [0, 1010, 1.4, 14, 34, 'roller'],
  [-262, 555, 2.0, 12, 16, 'lip'], [-232, 760, 1.8, 12, 15, 'lip'], [-205, 930, 2.2, 13, 15, 'lip'], [-330, 690, 1.5, 11, 14, 'lip'],
  [142, 540, 1.8, 11, 14, 'lip'], [150, 710, 2.0, 12, 15, 'lip'], [112, 890, 1.7, 12, 14, 'lip'],
  [540, 700, 2.0, 12, 16, 'lip'], [455, 830, 1.9, 12, 15, 'lip'], [640, 860, 2.2, 13, 16, 'lip'], [420, 1000, 1.6, 12, 16, 'lip'],
  [-352, 1350, 1.8, 10, 9, 'lip'], [-420, 1560, 1.7, 10, 9, 'lip'], [-350, 1690, 2.0, 11, 9, 'lip'], [-545, 1790, 1.9, 10, 9, 'lip'], [-470, 2050, 2.1, 11, 10, 'lip'], [-395, 2215, 1.8, 11, 10, 'lip'], [-250, 1905, 1.8, 11, 9, 'lip'], [-300, 2430, 2.0, 12, 12, 'lip'], [-180, 2620, 1.8, 12, 14, 'lip'],
  [530, 1400, 1.3, 15, 30, 'roller'], [520, 1470, 1.3, 15, 30, 'roller'], [505, 1640, 1.8, 13, 18, 'lip'], [470, 1800, 1.4, 16, 32, 'roller'], [640, 1980, 1.9, 13, 16, 'lip'],
  [440, 2320, 1.3, 15, 30, 'roller'], [560, 2390, 2.0, 13, 14, 'lip'], [430, 2700, 1.2, 15, 30, 'roller'], [300, 2790, 1.6, 13, 16, 'lip'], [150, 2560, 1.7, 13, 16, 'lip'],
];
// cat roads cut across the lower mountain; riding straight over one is a road gap
// rock steps to send or avoid: x, z, drop, half-width
export const CLIFFS = [
  [-300, 470, 5, 13], [205, 590, 6, 15], [-385, 850, 7, 17], [330, 760, 5, 14], [700, 760, 8, 20], [175, 1000, 6, 13], [-650, 900, 7, 22],
  [-440, 1440, 5, 13], [-690, 1690, 7, 18], [-215, 1610, 5, 12], [-590, 2060, 4, 11], [-330, 1985, 5, 12], [-540, 2360, 6, 16],
  [330, 1480, 5, 13], [190, 1480, 5, 11], [760, 1560, 8, 20], [340, 1960, 5, 12], [720, 2350, 6, 16], [215, 2400, 4, 12], [-380, 2560, 5, 14],
];
// the fins that make the Teeth: x, half-width, height, top z, bottom z
export const FINS = [
  [336, 15, 24, 262, 470], [402, 20, 40, 246, 588], [452, 11, 22, 262, 520], [566, 26, 54, 238, 640], [627, 13, 28, 275, 545], [682, 21, 40, 262, 600], [765, 25, 50, 250, 655], [842, 17, 30, 285, 560],
];
export const ROADS = [
  [[250, 1745], [420, 1722], [600, 1735], [800, 1700]],
  [[-700, 2150], [-480, 2128], [-260, 2140], [-90, 2165]],
  [[180, 2245], [330, 2262], [520, 2240], [760, 2262]],
];
export const PISTES = [ // cleared, once-groomed runs of the old resort: x, z, half-width
  [[600, 1180, 34], [545, 1350, 32], [515, 1550, 32], [500, 1800, 34], [470, 2050, 36], [440, 2300, 34], [420, 2550, 32], [375, 2800, 34], [350, 2960, 40]],
  [[640, 1600, 20], [650, 1850, 24], [600, 2150, 24], [560, 2450, 24], [470, 2680, 26], [400, 2850, 26]],
];
export const LANES = [ // ways through the trees
  [[-300, 1080, 26], [-345, 1300, 13], [-410, 1520, 11], [-350, 1680, 11], [-260, 1880, 10], [-330, 2080, 11], [-395, 2220, 12], [-300, 2430, 14], [-180, 2620, 18], [40, 2800, 26], [250, 2930, 40]],
  [[-600, 1100, 24], [-560, 1330, 12], [-520, 1600, 11], [-545, 1790, 11], [-610, 1960, 11], [-480, 2050, 11], [-430, 2300, 12], [-300, 2430, 14]],
  [[200, 1100, 22], [250, 1350, 12], [260, 1600, 12], [240, 1900, 13], [200, 2200, 14], [150, 2560, 18], [240, 2760, 22]],
  [[10, 2400, 24], [110, 2500, 22], [150, 2560, 20], [200, 2700, 24], [300, 2880, 34]],
];
export const PILLOWS = [ // pillow lines: x, z, count, spread
  [-372, 1395, 13, 24], [-600, 1870, 14, 26], [-300, 1780, 9, 18], [-505, 1690, 9, 18],
];
export const RAILS = [ // x, z, length, height over snow, kind; laid down the fall line
  [418, 2590, 14, 0.55, 'rail'], [446, 2618, 11, 0.4, 'box'], [398, 2655, 16, 0.6, 'rail'], [372, 2740, 12, 0.4, 'box'], [-352, 1462, 13, 0.55, 'log'], [-430, 2285, 15, 0.6, 'log'], [228, 1745, 14, 0.55, 'log'],
];

export const ZONES = [
  { id: 'ridge', name: 'Summit Ridge' }, { id: 'bowl', name: 'The Bowl' }, { id: 'teeth', name: 'The Teeth' },
  { id: 'glades', name: 'The Glades' }, { id: 'gully', name: 'The Gully' }, { id: 'resort', name: 'The Old Resort' },
];
export function gullyDist(x, z) {
  let best = 1e9;
  for (let i = 0; i < GULLY.length - 1; i++) {
    const [ax, az] = GULLY[i], [bx, bz] = GULLY[i + 1], dx = bx - ax, dz = bz - az;
    let t = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz); t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = x - ax - dx * t, ez = z - az - dz * t, d = ex * ex + ez * ez; if (d < best) best = d;
  }
  return Math.sqrt(best);
}
export function zoneAt(x, z) {
  if (z < 315 && x < 330) return 0;
  if (z < 1080 && x > 300) return 2;
  if (z < 1080) return 1;
  if (z < 2420 && gullyDist(x, z) < 34) return 4;
  if (x < 60 + Math.max(0, z - 2500) * 0.1) return 3;
  return 5;
}
export const SPOTS = [ // hidden places
  { id: 'cave', name: 'The Blue Room', x: 207, z: 1118, r: 16, hint: 'Cold light under the ice, east of the bowl floor' },
  { id: 'fall', name: 'The Curtain', x: FALL.x, z: FALL.z + 6, r: 14, hint: 'The creek froze mid-fall' },
  { id: 'gondola', name: 'Car 17', x: -668, z: 1552, r: 18, hint: 'It never reached the top' },
  { id: 'cabin', name: "The Keeper's Cabin", x: CABIN.x, z: CABIN.z, r: 14, hint: 'Smoke stain, deep in the Glades' },
  { id: 'lodge', name: 'Lodge Roof', x: LODGE.x, z: LODGE.z, r: 13, hint: 'The drift goes all the way up' },
  { id: 'kicker', name: 'The Ninety', x: KICKER.x, z: KICKER.z + 6, r: 16, hint: 'Built for a contest nobody won' },
  { id: 'arch', name: 'The Keyhole', x: ARCH.x, z: ARCH.z, r: 14, hint: 'One couloir has a door' },
  { id: 'lookout', name: 'Fire Lookout', x: -905, z: 1335, r: 26, hint: 'The west ridge was watched once' },
];
export const SPAWNS = [
  { id: 'dawn', name: 'First Light', x: -58, z: 128, yaw: 0.0, zone: 0 },
  { id: 'west', name: 'West Cornice', x: -420, z: 250, yaw: 0.35, zone: 1 },
  { id: 'teeth', name: 'The Teeth', x: 480, z: 300, yaw: 0.0, zone: 2 },
  { id: 'glades', name: 'Top of the Glades', x: -330, z: 1095, yaw: 0.0, zone: 3 },
  { id: 'gully', name: 'Gully Mouth', x: 8, z: 1080, yaw: -0.2, zone: 4 },
  { id: 'resort', name: 'Top Station', x: 600, z: 1200, yaw: -0.2, zone: 5 },
];
